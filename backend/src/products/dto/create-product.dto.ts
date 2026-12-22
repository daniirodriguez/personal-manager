import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import {
  ProductStatus,
  FiscalRegime,
  ExportDestination,
  PurchaseFiscalRegime,
  PurchaseInvoiceRequest,
} from '@prisma/client';

export class CreateProductDto {
  @IsString()
  name: string;

  @IsString()
  sku: string;

  @IsString()
  size: string;

  @IsNumber()
  purchasePrice: number;

  @IsNumber()
  @IsOptional()
  additionalPrice?: number;

  @IsString()
  @IsOptional()
  category?: string;

  @IsEnum(ProductStatus)
  @IsOptional()
  status?: ProductStatus;

  @IsBoolean()
  @IsOptional()
  isPaid?: boolean;

  @IsBoolean()
  @IsOptional()
  isCollected?: boolean;

  @IsString()
  @IsOptional()
  facturaUrl?: string;

  @IsString()
  location: string;

  @IsString()
  @IsOptional()
  supplier?: string;

  @IsDateString()
  @IsOptional()
  purchaseDate?: string;

  @IsDateString()
  @IsOptional()
  accrualDate?: string;

  @IsString()
  @IsOptional()
  inboundCourier?: string;

  @IsString()
  @IsOptional()
  inboundTracking?: string;

  // CONTROL DE DEVOLUCIONES
  @IsDateString({ strict: true })
  @IsOptional()
  reservationReleaseDate?: string | null;

  @IsBoolean()
  @IsOptional()
  returnEligible?: boolean;

  @IsDateString()
  @IsOptional()
  receivedDate?: string;

  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  returnWindowDays?: number;

  // Datos de venta
  @IsNumber()
  @IsOptional()
  sellPrice?: number;

  @IsString()
  @IsOptional()
  sellPlatform?: string;

  @IsDateString()
  @IsOptional()
  sellDate?: string;

  // Datos económicos
  @IsNumber()
  @IsOptional()
  salePayout?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  outboundShippingCost?: number;

  // Datos fiscales
  @IsEnum(PurchaseFiscalRegime)
  @IsOptional()
  purchaseFiscalRegime?: PurchaseFiscalRegime | null;

  // Factura de compra pendiente: pedida o que el vendedor no emite.
  @IsEnum(PurchaseInvoiceRequest)
  @IsOptional()
  invoiceRequest?: PurchaseInvoiceRequest | null;

  @IsString()
  @MaxLength(300)
  @IsOptional()
  invoiceRequestNote?: string | null;

  // Venta con devengo pendiente (entradas sin entregar ni cobrar).
  @IsBoolean()
  @IsOptional()
  accrualPending?: boolean;

  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  purchaseVatRate?: number | null;

  @IsEnum(FiscalRegime)
  @IsOptional()
  fiscalRegime?: FiscalRegime;

  @IsEnum(ExportDestination)
  @IsOptional()
  exportDestination?: ExportDestination;
}
