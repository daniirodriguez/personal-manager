import { IsBase64, IsIn, IsNotEmpty, MaxLength } from 'class-validator';

export const LOGO_MIMES = ['image/png', 'image/jpeg'] as const;
/** 512 KB de imagen; en base64 ocupa un tercio más. */
export const LOGO_MAX_BYTES = 512 * 1024;

export class LogoDto {
  @IsIn(LOGO_MIMES) mime: (typeof LOGO_MIMES)[number];
  @IsBase64()
  @IsNotEmpty()
  @MaxLength(Math.ceil(LOGO_MAX_BYTES / 3) * 4)
  data: string;
}
