import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { OmitType } from '@nestjs/mapped-types';
import { AccountStatus, AccountType } from '@prisma/client';

// Los campos opcionales aceptan null para vaciarlos. Los secretos solo se
// cambian si llegan en la petición (undefined = no tocar).

export class HolderDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @IsString() @IsOptional() @MaxLength(60) relation?: string | null;
}

export class LineDto {
  @IsString() @IsNotEmpty() @MaxLength(120) device: string;
  @IsString() @IsOptional() @MaxLength(40) phone?: string | null;
  @IsString() @IsOptional() @MaxLength(60) operator?: string | null;
  @IsString() @IsOptional() @MaxLength(20) pin?: string | null;
  @IsString() @IsOptional() @MaxLength(20) puk?: string | null;
  @IsString() @IsOptional() @MaxLength(2000) notes?: string | null;
  @IsString() @IsOptional() holderId?: string | null;
}

export class CardDto {
  @IsString() @IsNotEmpty() @MaxLength(80) bank: string;
  @IsString()
  @IsOptional()
  @Matches(/^[\d ]{12,23}$/, {
    message: 'El número de tarjeta solo puede tener cifras.',
  })
  number?: string | null;
  @IsString()
  @IsOptional()
  @Matches(/^\d{2}\/\d{2}$/, { message: 'La caducidad debe ser MM/AA.' })
  expiry?: string | null;
  @IsString()
  @IsOptional()
  @Matches(/^\d{3,4}$/, { message: 'El CVV debe tener 3 o 4 cifras.' })
  cvv?: string | null;
  @IsString() @IsOptional() @Matches(/^\d{4}$/) last4?: string | null;
  @IsString() @IsOptional() @MaxLength(2000) notes?: string | null;
  @IsString() @IsOptional() holderId?: string | null;
}

export class SectionDto {
  @IsString() @IsNotEmpty() @MaxLength(80) name: string;
  @IsEnum(AccountType) type: AccountType;
}

export class AccountDto {
  @IsString() @IsNotEmpty() sectionId: string;
  @IsString() @IsNotEmpty() @MaxLength(200) email: string;
  @IsString() @IsOptional() @MaxLength(20) alias?: string | null;
  @IsString() @IsOptional() @MaxLength(300) password?: string | null;
  @IsEnum(AccountStatus) @IsOptional() status?: AccountStatus;
  @IsBoolean() @IsOptional() goodQueue?: boolean;
  @IsString() @IsOptional() @MaxLength(300) address?: string | null;
  @IsDateString() @IsOptional() lastUsedAt?: string | null;
  @IsString() @IsOptional() @MaxLength(2000) notes?: string | null;
  @IsString() @IsOptional() holderId?: string | null;
  @IsString() @IsOptional() lineId?: string | null;
  @IsString() @IsOptional() cardId?: string | null;
}

export const SECRET_FIELDS = {
  account: ['password'],
  card: ['number', 'cvv'],
  line: ['pin', 'puk'],
} as const;

export class SecretQueryDto {
  @IsIn(['account', 'card', 'line']) kind: 'account' | 'card' | 'line';
  @IsString() @IsNotEmpty() id: string;
  @IsIn(['password', 'number', 'cvv', 'pin', 'puk']) field: string;
}

// --- Importación: referencias por clave temporal («ref») dentro del lote ---

export class ImportHolderDto extends HolderDto {
  @IsString() @IsNotEmpty() ref: string;
}
export class ImportLineDto extends LineDto {
  @IsString() @IsNotEmpty() ref: string;
  @IsString() @IsOptional() holderRef?: string;
}
export class ImportCardDto extends CardDto {
  @IsString() @IsNotEmpty() ref: string;
  @IsString() @IsOptional() holderRef?: string;
}
export class ImportAccountDto extends OmitType(AccountDto, [
  'sectionId',
] as const) {
  // La sección se busca por nombre; si no existe, se crea con este tipo.
  @IsString() @IsNotEmpty() @MaxLength(80) platform: string;
  @IsEnum(AccountType) type: AccountType;
  @IsString() @IsOptional() holderRef?: string;
  @IsString() @IsOptional() lineRef?: string;
  @IsString() @IsOptional() cardRef?: string;
}

export class ImportDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportHolderDto)
  holders: ImportHolderDto[];
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ImportLineDto)
  lines: ImportLineDto[];
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ImportCardDto)
  cards: ImportCardDto[];
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => ImportAccountDto)
  accounts: ImportAccountDto[];
}
