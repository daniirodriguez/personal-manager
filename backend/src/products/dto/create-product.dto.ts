import { IsString, IsNumber, IsOptional, IsBoolean, IsDateString, IsEnum, IsInt, Min, Max, } from 'class-validator';
import { ProductStatus, FiscalRegime, ExportDestination, } from '@prisma/client';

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
  accrualDate?: string;

  @IsString()
  @IsOptional()
  inboundCourier?: string;

  @IsString()
  @IsOptional()
  inboundTracking?: string;

  // CONTROL DE DEVOLUCIONES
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
}
