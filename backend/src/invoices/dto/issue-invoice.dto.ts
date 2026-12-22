import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ExportDestination, FiscalRegime, InvoiceType } from '@prisma/client';

export class BuyerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  taxId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  country: string;
}

export class IssueInvoiceDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsEnum(InvoiceType)
  type: InvoiceType;

  /** Si no se indica, se usa el régimen de venta del producto. */
  @IsEnum(FiscalRegime)
  @IsOptional()
  fiscalRegime?: FiscalRegime;

  @IsEnum(ExportDestination)
  @IsOptional()
  exportDestination?: ExportDestination;

  /** Obligatorio en las facturas completas. */
  @ValidateNested()
  @Type(() => BuyerDto)
  @IsOptional()
  buyer?: BuyerDto;
}

/**
 * Registrar una factura hecha fuera de la app (por ejemplo, con la plantilla
 * manual): se indica su número y sus fechas, y luego se sube su PDF.
 */
export class RegisterManualDto extends IssueInvoiceDto {
  /** Número dentro de su serie: 6 para FG-0006. */
  @IsInt()
  @Min(1)
  @Max(999999)
  number: number;

  @IsDateString()
  issueDate: string;

  @IsDateString()
  operationDate: string;

  /** Importe total de la factura. Si no se indica, el precio de venta. */
  @IsNumber()
  @Min(0.01)
  @IsOptional()
  total?: number;
}

export class BatchItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsEnum(FiscalRegime)
  @IsOptional()
  fiscalRegime?: FiscalRegime;

  /** Simplificada (FS) si no se indica. */
  @IsEnum(InvoiceType)
  @IsOptional()
  type?: InvoiceType;

  /** Obligatorio en las facturas completas (FG). */
  @ValidateNested()
  @Type(() => BuyerDto)
  @IsOptional()
  buyer?: BuyerDto;
}

/** Emisión en lote: simplificadas (FS) y completas (FG), cada serie en su orden. */
export class IssueBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BatchItemDto)
  items: BatchItemDto[];
}

export class LinkProductDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  productId: string;
}

export class SetPdfDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  pdfPath: string;
}
