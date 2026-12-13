import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { FiltroEstado } from '@ipss/shared';

export const ESTADOS_FILTRO: readonly FiltroEstado[] = ['ABIERTO', 'VENCIDO', 'CERRADO', 'ANULADO'];

// Un filtro vacío (`?q=`) equivale a no filtrar.
const vacioEsAusente = Transform(({ value }: { value: unknown }) => (value === '' ? undefined : value));

export class ListarRegistrosDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 2000, maximum: 2100 })
  @IsOptional() @vacioEsAusente @Type(() => Number) @IsInt({ message: 'El año no es válido.' }) @Min(2000, { message: 'El año no es válido.' }) @Max(2100, { message: 'El año no es válido.' })
  anio?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'El sector no es válido.' })
  sectorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'La carrera no es válida.' })
  carreraId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'La asignatura no es válida.' })
  asignaturaId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'La procedencia no es válida.' })
  procedenciaId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'El tipo de modificación no es válido.' })
  tipoModificacionId?: string;

  @ApiPropertyOptional({ enum: [...ESTADOS_FILTRO], description: 'VENCIDO es un registro abierto con la fecha comprometida ya pasada.' })
  @IsOptional() @vacioEsAusente @IsIn(ESTADOS_FILTRO, { message: 'El estado no es válido.' })
  estado?: FiltroEstado;

  @ApiPropertyOptional({ maxLength: 100, description: 'Texto a buscar.' })
  @IsOptional() @vacioEsAusente @IsString({ message: 'La búsqueda no es válida.' }) @MaxLength(100, { message: 'La búsqueda es demasiado larga.' })
  q?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10000, default: 1 })
  @IsOptional() @vacioEsAusente @Type(() => Number) @IsInt({ message: 'La página no es válida.' }) @Min(1, { message: 'La página no es válida.' }) @Max(10000, { message: 'La página no es válida.' })
  pagina?: number;
}
