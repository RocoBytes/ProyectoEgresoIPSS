import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EsFechaTexto } from '../../comun/fecha-texto';

const MENSAJE_FECHA = 'Indica la fecha en que el ajuste se aplicó.';
const MENSAJE_COMENTARIO = 'El comentario admite hasta 2.000 caracteres.';

/** Campo `datos` (JSON) del cierre; la evidencia viaja aparte como archivo. */
export class CerrarRegistroDto {
  @ApiProperty({ format: 'date', description: 'AAAA-MM-DD; no puede ser futura.' })
  @EsFechaTexto({ message: MENSAJE_FECHA })
  fechaAplicacion!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: MENSAJE_COMENTARIO })
  @MaxLength(2000, { message: MENSAJE_COMENTARIO })
  comentario?: string;
}
