import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class EditarRegistroDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MinLength(20, { message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MaxLength(1000, { message: 'La retroalimentación admite como máximo 1000 caracteres.' })
  retroalimentacion?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  @MaxLength(300, { message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  resumenAjuste?: string;

  @IsOptional()
  @IsBoolean({ message: 'Indica si la modificación se incorpora o no.' })
  incorporacion?: boolean;
}
