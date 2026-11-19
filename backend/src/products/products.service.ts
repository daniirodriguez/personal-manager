import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import type { Product } from '@prisma/client';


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
    if (input.purchaseFiscalRegime === undefined && input.purchaseVatRate === undefined) {
      return {};
    }
    const regime = input.purchaseFiscalRegime === undefined
      ? current?.purchaseFiscalRegime ?? null
      : input.purchaseFiscalRegime;
    const rate = input.purchaseVatRate === undefined
      ? current?.purchaseVatRate ?? null
      : input.purchaseVatRate;

    if (regime === 'CUSTOM_VAT' &&
      (rate == null || !Number.isFinite(rate) || rate < 0 || rate > 100)) {
      throw new BadRequestException('Indica un IVA de compra personalizado entre 0 y 100 %.');
    }

    return {
      purchaseFiscalRegime: regime,
      purchaseVatRate: regime === 'CUSTOM_VAT' ? rate : null,
    };
  }

  async create(createProductDto: CreateProductDto) {
    const {
      receivedDate,
      returnWindowDays,
      returnEligible,
      ...productData
    } = createProductDto;

    const eligible = returnEligible ?? false;

    if (
      eligible &&
      (!receivedDate || returnWindowDays == null)
    ) {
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
        ? new Date(
            received.getTime() +
              returnWindowDays * 24 * 60 * 60 * 1000,
          )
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
        ...(productData.status === 'VENDIDO'
          ? { isCollected: true }
          : {}),
      },
    });
  }

  findAll() {
    return this.prisma.product.findMany();
  }

  findOne(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
    });
  }

  async update(id: string, updateProductDto: UpdateProductDto) {
    const current = await this.prisma.product.findUnique({
      where: { id },
    });

    if (!current) {
      throw new BadRequestException('El producto no existe.');
    }

    const {
      receivedDate,
      returnWindowDays,
      returnEligible,
      ...productData
    } = updateProductDto;

    const becomingSold =
      productData.status === 'VENDIDO';

    // Al pasar a devolución, el reembolso empieza pendiente aunque el producto
    // viniera de una venta cobrada. «Reembolso recibido» lo marca después.
    const startingReturn =
      productData.status === 'DEVOLUCION' &&
      current.status !== 'DEVOLUCION' &&
      productData.isCollected === undefined;

    const receivedDateChanged =
      receivedDate !== undefined;

    const windowDaysChanged =
      returnWindowDays !== undefined;

    const eligibilityChanged =
      returnEligible !== undefined;

    const effectiveEligible = becomingSold
      ? false
      : returnEligible ?? current.returnEligible;

    const effectiveReceivedDate = receivedDateChanged
      ? receivedDate
        ? new Date(receivedDate)
        : null
      : current.receivedDate;

    const effectiveWindowDays = windowDaysChanged
      ? returnWindowDays ?? null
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
      effectiveEligible &&
      effectiveReceivedDate &&
      effectiveWindowDays != null
        ? new Date(
            effectiveReceivedDate.getTime() +
              effectiveWindowDays * 24 * 60 * 60 * 1000,
          )
        : null;

    const returnDataChanged =
      receivedDateChanged ||
      windowDaysChanged ||
      eligibilityChanged;

    return this.prisma.product.update({
      where: { id },
      data: {
        ...productData,
        ...this.purchaseTaxData(updateProductDto, current),
        ...this.reservationData(updateProductDto, current.reservationReleaseDate),
        returnEligible: effectiveEligible,
        receivedDate: effectiveReceivedDate,
        returnWindowDays: effectiveEligible
          ? effectiveWindowDays
          : null,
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

  remove(id: string) {
    return this.prisma.product.delete({
      where: { id }
    });
  }
}
