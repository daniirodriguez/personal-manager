import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BudgetBlock, DebtDirection, FinAccountKind } from '@prisma/client';

export class FinAccountDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name: string;
  @IsEnum(FinAccountKind) @IsOptional() kind?: FinAccountKind;
  @IsNumber() @IsOptional() balance?: number;
  @IsInt() @IsOptional() order?: number;
  @IsBoolean() @IsOptional() archived?: boolean;
  /** Notas libres de la cuenta: hasta 100.000 caracteres. */
  @IsString() @IsOptional() @MaxLength(100_000) notes?: string | null;
}

export class CategoryDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name: string;
  @IsEnum(BudgetBlock) block: BudgetBlock;
  @IsNumber() @Min(0) @IsOptional() monthlyBudget?: number | null;
  @IsInt() @IsOptional() order?: number;
  @IsBoolean() @IsOptional() archived?: boolean;
}

export class EntryDto {
  @IsString() @IsNotEmpty() categoryId: string;
  @IsNumber() @Min(0.01) amount: number;
  @IsDateString() date: string;
  @IsString() @IsOptional() accountId?: string | null;
  @IsString() @IsOptional() @MaxLength(300) note?: string | null;
}

export class DebtDto {
  @IsString() @IsNotEmpty() @MaxLength(80) person: string;
  @IsEnum(DebtDirection) direction: DebtDirection;
  @IsNumber() @Min(0.01) total: number;
  @IsString() @IsOptional() @MaxLength(300) note?: string | null;
  @IsDateString() since: string;
}

export class DebtPaymentDto {
  @IsNumber() @Min(0.01) amount: number;
  @IsDateString() date: string;
  @IsString() @IsOptional() @MaxLength(300) note?: string | null;
}

export class MonthQueryDto {
  @IsString() @Matches(/^\d{4}-\d{2}$/) month: string;
}

// --- Importación de la hoja de Excel ---

export class ImportAccountDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name: string;
  @IsEnum(FinAccountKind) kind: FinAccountKind;
  @IsNumber() balance: number;
}
export class ImportCategoryDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name: string;
  @IsEnum(BudgetBlock) block: BudgetBlock;
}
export class ImportEntryDto {
  @IsString() @IsNotEmpty() @MaxLength(80) category: string;
  @IsEnum(BudgetBlock) block: BudgetBlock;
  @IsString() @Matches(/^\d{4}-\d{2}$/) month: string;
  @IsNumber() @Min(0.01) amount: number;
}
export class ImportYearDto {
  @IsInt() year: number;
  @IsNumber() netWorth: number;
}
export class FinanceImportDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ImportAccountDto)
  accounts: ImportAccountDto[];
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportCategoryDto)
  categories: ImportCategoryDto[];
  @IsArray()
  @ArrayMaxSize(3000)
  @ValidateNested({ each: true })
  @Type(() => ImportEntryDto)
  entries: ImportEntryDto[];
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ImportYearDto)
  years: ImportYearDto[];
}

/** Punto de partida del seguimiento: saldo de los bancos al empezar ese día. */
export class TrackingDto {
  @IsDateString() startDate: string;
  @IsNumber() startAmount: number;
}
