import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ExportDestination,
  FiscalRegime,
  InvoiceType,
  Prisma,
  Product,
  SaleInvoice,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { madridCalendarDate } from '../products/reservation-reminders.service';
import { SOLD_STATUSES } from '../products/sold-statuses';
import {
  BuyerDto,
  IssueBatchDto,
  IssueInvoiceDto,
  RegisterManualDto,
} from './dto/issue-invoice.dto';

const SERIES: Record<InvoiceType, string> = {
  SIMPLIFICADA: 'FS',
  COMPLETA: 'FG',
};

const VAT_RATES: Partial<Record<FiscalRegime, number>> = {
  GENERAL_21: 21,
  GENERAL_10: 10,
};

export interface Issuer {
  name: string;
  taxId: string;
  address: string;
}

interface IssueRequest {
  product: Product;
  type: InvoiceType;
  fiscalRegime?: FiscalRegime;
  exportDestination?: ExportDestination;
  buyer?: BuyerDto;
  /** Factura hecha fuera de la app: número, fechas e importe ya decididos. */
  manual?: {
    number: number;
    issueDate: Date;
    operationDate: Date;
    total: number;
  };
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function formatInvoiceNumber(series: string, number: number) {
  return `${series}-${String(number).padStart(4, '0')}`;
}

/** Base e IVA de una venta según su régimen. En REBU no se desglosa. */
export function invoiceAmounts(total: number, regime: FiscalRegime) {
  if (regime === 'REBU') {
    return { vatRate: null, baseAmount: null, vatAmount: null };
  }
  const rate = VAT_RATES[regime] ?? 0;
  const base = round2(total / (1 + rate / 100));
  return { vatRate: rate, baseAmount: base, vatAmount: round2(total - base) };
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Datos del emisor. Viven en la configuración del servidor, no en el código. */
  issuer(): Issuer {
    const get = (key: string) => this.config.get<string>(key)?.trim() || '';
    const issuer = {
      name: get('ISSUER_NAME'),
      taxId: get('ISSUER_TAX_ID'),
      address: get('ISSUER_ADDRESS'),
    };
    const missing = [
      !issuer.name && 'ISSUER_NAME',
      !issuer.taxId && 'ISSUER_TAX_ID',
      !issuer.address && 'ISSUER_ADDRESS',
    ].filter(Boolean);
    if (missing.length) {
      throw new ServiceUnavailableException(
        `Faltan los datos del emisor en la configuración: ${missing.join(', ')}.`,
      );
    }
    return issuer;
  }

  list() {
    return this.prisma.saleInvoice.findMany({
      orderBy: [{ series: 'asc' }, { number: 'asc' }],
      include: { linkedProducts: { select: { id: true, name: true } } },
    });
  }

  /**
   * Incluye otro artículo de la misma venta en una factura ya emitida o
   * registrada (por ejemplo, dos consolas vendidas juntas en una sola factura).
   * El artículo toma el régimen de la factura y queda protegido como facturado.
   */
  async linkProduct(invoiceId: string, productId: string) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.saleInvoice.findUnique({
        where: { id: invoiceId },
      });
      if (!invoice) throw new NotFoundException('La factura no existe.');
      const product = await this.lockProduct(tx, productId);
      const label = `«${product.name}»`;
      if (invoice.productId === product.id) {
        throw new BadRequestException(
          `${label} ya es el artículo principal de ${invoice.fullNumber}.`,
        );
      }
      if (!(SOLD_STATUSES as readonly string[]).includes(product.status)) {
        throw new BadRequestException(`${label} no está vendido.`);
      }
      if (product.fiscalRegime === 'NO_APTO') {
        throw new BadRequestException(
          `${label} está marcada como «No apto» (venta personal): no lleva factura.`,
        );
      }
      const own = await tx.saleInvoice.findFirst({
        where: { productId: product.id },
        select: { fullNumber: true },
      });
      if (own) {
        throw new ConflictException(
          `${label} ya tiene su propia factura ${own.fullNumber}.`,
        );
      }
      if (product.invoiceLinkId && product.invoiceLinkId !== invoice.id) {
        throw new ConflictException(
          `${label} ya está incluida en otra factura: desvincúlala primero.`,
        );
      }
      await tx.product.update({
        where: { id: product.id },
        data: {
          invoiceLinkId: invoice.id,
          fiscalRegime: invoice.fiscalRegime,
          exportDestination: invoice.exportDestination,
        },
      });
      return { linked: true, fullNumber: invoice.fullNumber };
    });
  }

  /** Saca un artículo de la factura en la que estaba incluido. */
  async unlinkProduct(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { invoiceLinkId: true },
    });
    if (!product) throw new NotFoundException('El producto no existe.');
    if (!product.invoiceLinkId) return { unlinked: false };
    await this.prisma.product.update({
      where: { id: productId },
      data: { invoiceLinkId: null },
    });
    return { unlinked: true };
  }

  async findOne(id: string) {
    const invoice = await this.prisma.saleInvoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException('La factura no existe.');
    return invoice;
  }

  async issue(dto: IssueInvoiceDto) {
    const issuer = this.issuer();
    return this.prisma.$transaction(async (tx) => {
      const product = await this.lockProduct(tx, dto.productId);
      return this.create(tx, issuer, { ...dto, product });
    });
  }

  /**
   * Registra una factura hecha a mano con su número y sus fechas. Si el número
   * es mayor que el último de la serie, la serie sigue desde él.
   */
  async registerManual(dto: RegisterManualDto) {
    const issueDate = madridCalendarDate(new Date(dto.issueDate));
    const operationDate = madridCalendarDate(new Date(dto.operationDate));
    if (operationDate > issueDate) {
      throw new BadRequestException(
        'La fecha de la operación no puede ser posterior a la de expedición.',
      );
    }
    const issuer = this.issuer();
    return this.prisma.$transaction(async (tx) => {
      const product = await this.lockProduct(tx, dto.productId);
      return this.create(tx, issuer, {
        ...dto,
        product,
        manual: {
          number: dto.number,
          issueDate,
          operationDate,
          total: round2(dto.total ?? product.sellPrice ?? 0),
        },
      });
    });
  }

  /**
   * Emite en lote facturas simplificadas y completas, por orden de fecha de
   * la operación (cada serie con su numeración). Todas o ninguna.
   */
  async issueBatch(dto: IssueBatchDto) {
    const issuer = this.issuer();
    const ids = dto.items.map((item) => item.productId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Hay productos repetidos en la lista.');
    }
    const items = new Map(dto.items.map((i) => [i.productId, i]));

    return this.prisma.$transaction(
      async (tx) => {
        const products: Product[] = [];
        for (const id of ids) products.push(await this.lockProduct(tx, id));
        products.sort(
          (a, b) =>
            ((a.accrualDate ?? a.sellDate)?.getTime() ?? 0) -
              ((b.accrualDate ?? b.sellDate)?.getTime() ?? 0) ||
            a.id.localeCompare(b.id),
        );
        const invoices: SaleInvoice[] = [];
        for (const product of products) {
          const item = items.get(product.id);
          invoices.push(
            await this.create(tx, issuer, {
              product,
              type: item?.type ?? 'SIMPLIFICADA',
              fiscalRegime: item?.fiscalRegime,
              buyer: item?.buyer,
            }),
          );
        }
        return invoices;
      },
      { timeout: 60_000 },
    );
  }

  /** Ruta del PDF en el bucket. Lleva el id para que un número reutilizado no choque. */
  static pdfPathFor(invoice: Pick<SaleInvoice, 'id' | 'fullNumber'>) {
    return `ventas/${invoice.fullNumber}-${invoice.id}.pdf`;
  }

  /** Guarda la ruta del PDF una sola vez. */
  async setPdf(id: string, pdfPath: string) {
    const invoice = await this.findOne(id);
    if (invoice.pdfPath) {
      throw new ConflictException(
        `La factura ${invoice.fullNumber} ya tiene su PDF guardado.`,
      );
    }
    const expected = InvoicesService.pdfPathFor(invoice);
    if (pdfPath !== expected) {
      throw new BadRequestException(`La ruta del PDF debe ser ${expected}.`);
    }
    return this.prisma.saleInvoice.update({ where: { id }, data: { pdfPath } });
  }

  /**
   * Borra una factura (para corregir errores). Si es la última de su serie,
   * el contador baja y el número se reutiliza; si no, queda un hueco.
   * El PDF lo borra el frontend con la ruta devuelta.
   */
  async remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.saleInvoice.findUnique({ where: { id } });
      if (!invoice) throw new NotFoundException('La factura no existe.');
      // Los artículos incluidos en ella se desvinculan solos (ON DELETE SET NULL).
      const unlinked = await tx.product.count({
        where: { invoiceLinkId: id },
      });
      const [series] = await tx.$queryRaw<{ lastNumber: number }[]>`
        SELECT "lastNumber" FROM "InvoiceSeries"
        WHERE series = ${invoice.series} FOR UPDATE`;
      await tx.saleInvoice.delete({ where: { id } });
      const wasLast = series?.lastNumber === invoice.number;
      if (wasLast) {
        await tx.invoiceSeries.update({
          where: { series: invoice.series },
          data: { lastNumber: invoice.number - 1 },
        });
      }
      return {
        fullNumber: invoice.fullNumber,
        pdfPath: invoice.pdfPath,
        numberReused: wasLast,
        unlinked,
        lastNumber: wasLast
          ? null
          : formatInvoiceNumber(invoice.series, series?.lastNumber ?? 0),
      };
    });
  }

  /** Bloquea el producto durante la transacción: evita dos facturas a la vez. */
  private async lockProduct(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) throw new NotFoundException('El producto no existe.');
    return tx.product.findUniqueOrThrow({ where: { id } });
  }

  private async create(
    tx: Prisma.TransactionClient,
    issuer: Issuer,
    request: IssueRequest,
  ) {
    const { product, type, buyer } = request;
    const label = `«${product.name}»`;

    if (!(SOLD_STATUSES as readonly string[]).includes(product.status)) {
      throw new BadRequestException(`${label} no está vendido.`);
    }
    if (
      product.sellPrice == null ||
      product.sellPrice <= 0 ||
      !product.sellDate
    ) {
      throw new BadRequestException(
        `${label} no tiene precio o fecha de venta.`,
      );
    }
    const existing = await tx.saleInvoice.findFirst({
      where: { productId: product.id },
      select: { fullNumber: true },
    });
    if (existing) {
      throw new ConflictException(
        `${label} ya tiene la factura ${existing.fullNumber}.`,
      );
    }
    if (product.invoiceLinkId) {
      const linked = await tx.saleInvoice.findUnique({
        where: { id: product.invoiceLinkId },
        select: { fullNumber: true },
      });
      throw new ConflictException(
        `${label} ya está incluida en la factura ${linked?.fullNumber ?? ''}: desvincúlala si quieres hacerle una propia.`,
      );
    }

    const regime = request.fiscalRegime ?? product.fiscalRegime;
    if (!regime) {
      throw new BadRequestException(
        `${label} no tiene régimen de venta: indícalo para emitir la factura.`,
      );
    }
    if (regime === 'NO_APTO') {
      throw new BadRequestException(
        `${label} está marcada como «No apto» (venta personal, no es del negocio): no lleva factura.`,
      );
    }
    if (regime === 'INTRACOMUNITARIA' && type !== 'COMPLETA') {
      throw new BadRequestException(
        `${label}: una entrega intracomunitaria necesita factura completa con el NIF-IVA del comprador.`,
      );
    }
    if (type === 'COMPLETA' && !buyer) {
      throw new BadRequestException(
        'La factura completa necesita los datos del comprador.',
      );
    }
    const exportDestination =
      regime === 'EXPORTACION'
        ? (request.exportDestination ?? product.exportDestination)
        : null;

    const series = SERIES[type];
    const { manual } = request;
    let number: number;
    if (manual) {
      // Número elegido a mano: no puede existir ya, y la serie no retrocede.
      const fullNumber = formatInvoiceNumber(series, manual.number);
      if (await tx.saleInvoice.findUnique({ where: { fullNumber } })) {
        throw new ConflictException(`La factura ${fullNumber} ya existe.`);
      }
      const [row] = await tx.$queryRaw<{ lastNumber: number }[]>`
        SELECT "lastNumber" FROM "InvoiceSeries" WHERE series = ${series} FOR UPDATE`;
      if (manual.number > (row?.lastNumber ?? 0)) {
        await tx.invoiceSeries.update({
          where: { series },
          data: { lastNumber: manual.number },
        });
      }
      number = manual.number;
    } else {
      const counter = await tx.invoiceSeries.update({
        where: { series },
        data: { lastNumber: { increment: 1 } },
      });
      number = counter.lastNumber;
    }
    const total = manual?.total ?? round2(product.sellPrice);
    const isCash = product.sellPlatform?.trim().toLowerCase() === 'efectivo';
    const today = madridCalendarDate(new Date());

    const invoice = await tx.saleInvoice.create({
      data: {
        series,
        number,
        fullNumber: formatInvoiceNumber(series, number),
        type,
        issueDate: manual?.issueDate ?? today,
        operationDate:
          manual?.operationDate ??
          madridCalendarDate(product.accrualDate ?? product.sellDate),
        productId: product.id,
        description: product.name,
        sku: product.sku || null,
        size: product.size || null,
        quantity: 1,
        total,
        fiscalRegime: regime,
        exportDestination,
        ...invoiceAmounts(total, regime),
        paymentMethod: isCash ? 'Efectivo' : 'Plataforma / transferencia',
        platform: isCash ? null : product.sellPlatform || null,
        buyerName: type === 'COMPLETA' ? buyer.name.trim() : null,
        buyerTaxId:
          type === 'COMPLETA' ? buyer.taxId.trim().toUpperCase() : null,
        buyerAddress: type === 'COMPLETA' ? buyer.address.trim() : null,
        buyerCountry: type === 'COMPLETA' ? buyer.country.trim() : null,
        issuerName: issuer.name,
        issuerTaxId: issuer.taxId,
        issuerAddress: issuer.address,
      },
    });
    // La venta pasa a tener el régimen de su factura (el documento oficial), para
    // que el IVA, el Excel y «Ventas por revisar» cuadren con lo facturado.
    await tx.product.update({
      where: { id: product.id },
      data: { fiscalRegime: regime, exportDestination },
    });
    return invoice;
  }
}
