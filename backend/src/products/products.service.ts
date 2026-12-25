import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import type { Product } from '@prisma/client';
import { SOLD_STATUSES } from './sold-statuses';

// La ficha reenvía la fecha de venta como el día a las 00:00 UTC: se compara
// solo el día para no bloquear ventas guardadas con otra hora.
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

const INVOICE_SUMMARY = {
  id: true,
  fullNumber: true,
  type: true,
  pdfPath: true,
} as const;

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  private reservationData(input: UpdateProductDto, currentDate?: Date | null) {
    if (input.reservationReleaseDate === undefined) return {};
    const date = input.reservationReleaseDate
      ? new Date(input.reservationReleaseDate.slice(0, 10) + 'T00:00:00.000Z')
      : null;
    if (date && !Number.isFinite(date.getTime())) {
      throw new BadRequestException('La fecha de lanzamiento no es válida.');
    }
    return {
      reservationReleaseDate: date,
      ...(date?.getTime() !== currentDate?.getTime()
        ? { reservationReminder20SentAt: null }
        : {}),
    };
  }

  private purchaseTaxData(
    input: UpdateProductDto,
    current?: Pick<Product, 'purchaseFiscalRegime' | 'purchaseVatRate'>,
  ) {
    if (
      input.purchaseFiscalRegime === undefined &&
      input.purchaseVatRate === undefined
    ) {
      return {};
    }
    const regime =
      input.purchaseFiscalRegime === undefined
        ? (current?.purchaseFiscalRegime ?? null)
        : input.purchaseFiscalRegime;
    const rate =
      input.purchaseVatRate === undefined
        ? (current?.purchaseVatRate ?? null)
        : input.purchaseVatRate;

    if (
      regime === 'CUSTOM_VAT' &&
      (rate == null || !Number.isFinite(rate) || rate < 0 || rate > 100)
    ) {
      throw new BadRequestException(
        'Indica un IVA de compra personalizado entre 0 y 100 %.',
      );
    }

    return {
      purchaseFiscalRegime: regime,
      purchaseVatRate: regime === 'CUSTOM_VAT' ? rate : null,
    };
  }

  async create(createProductDto: CreateProductDto) {
    const { receivedDate, returnWindowDays, returnEligible, ...productData } =
      createProductDto;

    const eligible = returnEligible ?? false;

    if (eligible && (!receivedDate || returnWindowDays == null)) {
      throw new BadRequestException(
        'Para activar las devoluciones debes indicar la fecha de recepción y los días disponibles.',
      );
    }

    if (productData.status === 'VENDIDO' && eligible) {
      throw new BadRequestException(
        'No se puede activar el seguimiento de devoluciones en un producto vendido.',
      );
    }

    const received = receivedDate ? new Date(receivedDate) : null;

    const returnDeadline =
      eligible && received && returnWindowDays != null
        ? new Date(received.getTime() + returnWindowDays * 24 * 60 * 60 * 1000)
        : null;

    const locationCheck: string = productData.location;

    return this.prisma.product.create({
      data: {
        ...productData,
        ...this.purchaseTaxData(createProductDto),
        ...this.reservationData(createProductDto),
        returnEligible: eligible,
        receivedDate: received,
        returnWindowDays: eligible ? returnWindowDays : null,
        returnDeadline,
        ...(productData.status === 'VENDIDO' ? { isCollected: true } : {}),
      },
    });
  }

  // Cada producto lleva el número de su factura de venta, si la tiene. Los
  // datos del comprador no salen de /invoices (solo administrador).
  findAll() {
    return this.prisma.product.findMany({
      include: {
        saleInvoices: { select: INVOICE_SUMMARY },
        linkedInvoice: { select: INVOICE_SUMMARY },
      },
    });
  }

  findOne(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
    });
  }

  async update(id: string, updateProductDto: UpdateProductDto) {
    const [current, ownInvoice] = await Promise.all([
      this.prisma.product.findUnique({ where: { id } }),
      this.prisma.saleInvoice.findFirst({
        where: { productId: id },
        select: { fullNumber: true },
      }),
    ]);

    if (!current) {
      throw new BadRequestException('El producto no existe.');
    }

    await this.assertInvoiceAllowsUpdate(current, ownInvoice, updateProductDto);

    const { receivedDate, returnWindowDays, returnEligible, ...productData } =
      updateProductDto;

    const becomingSold = productData.status === 'VENDIDO';

    // Al pasar a devolución, el reembolso empieza pendiente aunque el producto
    // viniera de una venta cobrada. «Reembolso recibido» lo marca después.
    const startingReturn =
      productData.status === 'DEVOLUCION' &&
      current.status !== 'DEVOLUCION' &&
      productData.isCollected === undefined;

    const receivedDateChanged = receivedDate !== undefined;

    const windowDaysChanged = returnWindowDays !== undefined;

    const eligibilityChanged = returnEligible !== undefined;

    const effectiveEligible = becomingSold
      ? false
      : (returnEligible ?? current.returnEligible);

    const effectiveReceivedDate = receivedDateChanged
      ? receivedDate
        ? new Date(receivedDate)
        : null
      : current.receivedDate;

    const effectiveWindowDays = windowDaysChanged
      ? (returnWindowDays ?? null)
      : current.returnWindowDays;

    if (
      effectiveEligible &&
      (!effectiveReceivedDate || effectiveWindowDays == null)
    ) {
      throw new BadRequestException(
        'Para activar las devoluciones debes indicar la fecha de recepción y los días disponibles.',
      );
    }

    const returnDeadline =
      effectiveEligible && effectiveReceivedDate && effectiveWindowDays != null
        ? new Date(
            effectiveReceivedDate.getTime() +
              effectiveWindowDays * 24 * 60 * 60 * 1000,
          )
        : null;

    const returnDataChanged =
      receivedDateChanged || windowDaysChanged || eligibilityChanged;

    return this.prisma.product.update({
      where: { id },
      data: {
        ...productData,
        ...this.purchaseTaxData(updateProductDto, current),
        ...this.reservationData(
          updateProductDto,
          current.reservationReleaseDate,
        ),
        returnEligible: effectiveEligible,
        receivedDate: effectiveReceivedDate,
        returnWindowDays: effectiveEligible ? effectiveWindowDays : null,
        returnDeadline,
        ...(startingReturn ? { isCollected: false } : {}),
        ...(becomingSold
          ? {
              isCollected: true,
              returnReminder7SentAt: null,
              returnReminder3SentAt: null,
            }
          : returnDataChanged
            ? {
                returnReminder7SentAt: null,
                returnReminder3SentAt: null,
              }
            : {}),
      },
    });
  }

  async remove(id: string) {
    const invoice = await this.prisma.saleInvoice.findFirst({
      where: { productId: id },
      select: { fullNumber: true },
    });
    if (invoice) {
      throw new ConflictException(
        `Este producto tiene la factura ${invoice.fullNumber} emitida y no se puede borrar.`,
      );
    }
    const linked = await this.prisma.product.findUnique({
      where: { id },
      select: { linkedInvoice: { select: { fullNumber: true } } },
    });
    if (linked?.linkedInvoice) {
      throw new ConflictException(
        `Este producto está incluido en la factura ${linked.linkedInvoice.fullNumber}: desvincúlalo antes de borrarlo.`,
      );
    }
    return this.prisma.product.delete({ where: { id } });
  }

  /**
   * Una venta con factura emitida no se puede deshacer ni cambiar en lo que
   * recoge la factura (precio, fecha, régimen). Para corregirla hará falta una
   * factura rectificativa. Se compara con el valor actual porque la ficha
   * envía todos los campos al guardar.
   */
  private async assertInvoiceAllowsUpdate(
    current: Product,
    ownInvoice: { fullNumber: string } | null,
    dto: UpdateProductDto,
  ) {
    // Su propia factura o la factura en la que está incluido.
    const invoice =
      ownInvoice ??
      (current.invoiceLinkId
        ? await this.prisma.saleInvoice.findUnique({
            where: { id: current.invoiceLinkId },
            select: { fullNumber: true },
          })
        : null);
    if (!invoice) return;

    const changes: string[] = [];
    if (
      dto.status !== undefined &&
      !(SOLD_STATUSES as readonly string[]).includes(dto.status)
    ) {
      changes.push('deshacer la venta');
    }
    if (dto.sellPrice !== undefined && dto.sellPrice !== current.sellPrice) {
      changes.push('el precio de venta');
    }
    if (
      dto.sellDate !== undefined &&
      day(dto.sellDate ? new Date(dto.sellDate) : null) !==
        day(current.sellDate)
    ) {
      changes.push('la fecha de venta');
    }
    if (
      dto.fiscalRegime !== undefined &&
      (dto.fiscalRegime ?? null) !== current.fiscalRegime
    ) {
      changes.push('el régimen de venta');
    }
    if (changes.length) {
      throw new ConflictException(
        `Esta venta tiene la factura ${invoice.fullNumber} emitida: no se puede cambiar ${changes.join(', ')}. Para corregirla hace falta una factura rectificativa.`,
      );
    }
  }
}
