import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { InvestmentKind, InvestmentTxType, PriceSource } from '@prisma/client';

export class AssetDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @IsString() @IsNotEmpty() @MaxLength(60) broker: string;
  @IsEnum(InvestmentKind) kind: InvestmentKind;
  @IsString() @IsOptional() @MaxLength(20) isin?: string | null;
  @IsEnum(PriceSource) @IsOptional() priceSource?: PriceSource;
  @IsString() @IsOptional() @MaxLength(40) quoteSymbol?: string | null;
  /** Solo para precio manual. */
  @IsNumber() @Min(0) @IsOptional() lastPrice?: number | null;
  @IsBoolean() @IsOptional() archived?: boolean;
}

export class TxDto {
  @IsEnum(InvestmentTxType) type: InvestmentTxType;
  @IsDateString() date: string;
  @IsNumber() @Min(0.00000001) units: number;
  @IsNumber() @Min(0) price: number;
  @IsNumber() @Min(0) @IsOptional() fee?: number;
  @IsString() @IsOptional() @MaxLength(300) note?: string | null;
}

export class SearchDto {
  @IsString() @IsNotEmpty() @MaxLength(60) q: string;
}
