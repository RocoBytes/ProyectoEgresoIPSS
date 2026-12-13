import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

// Un filtro vacío equivale a no filtrar.
const vacioEsAusente = Transform(({ value }: { value: unknown }) => (value === '' ? undefined : value));

export class PanelDto {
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
  @IsOptional() @vacioEsAusente @IsUUID('all', { message: 'La procedencia no es válida.' })
  procedenciaId?: string;
}
