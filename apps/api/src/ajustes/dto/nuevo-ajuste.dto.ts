import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EsFechaTexto } from '../../comun/fecha-texto';

const recortar = Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

// Cada propiedad repite su mensaje en todos sus decoradores: el aplanador de errores toma el primero y no importa cuál falle.
export class NuevoAjusteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Selecciona la carrera.' })
  carreraId!: string;

  @ApiProperty({ format: 'uuid', description: 'Asignatura o módulo de la carrera.' })
  @IsUUID('all', { message: 'Selecciona la asignatura.' })
  asignaturaId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Selecciona la procedencia de la información.' })
  procedenciaId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Selecciona el tipo de modificación.' })
  tipoModificacionId!: string;

  @ApiProperty({ minLength: 20, maxLength: 1000, description: 'Se recortan los espacios de los extremos antes de medir.' })
  @recortar
  @IsString({ message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MinLength(20, { message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MaxLength(1000, { message: 'La retroalimentación admite como máximo 1000 caracteres.' })
  retroalimentacion!: string;

  @ApiProperty({ description: 'Si la modificación se incorpora o no.' })
  @IsBoolean({ message: 'Indica si la modificación se incorpora o no.' })
  incorporacion!: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @recortar
  @IsString({ message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  @MaxLength(300, { message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  resumenAjuste?: string;

  @ApiProperty({ format: 'date', description: 'AAAA-MM-DD.' })
  @EsFechaTexto({ message: 'Indica la fecha de solicitud de la modificación.' })
  fechaSolicitud!: string;

  @ApiPropertyOptional({ format: 'date', description: 'AAAA-MM-DD.' })
  @IsOptional()
  @EsFechaTexto({ message: 'Indica la fecha de aplicación de la modificación.' })
  fechaAplicacion?: string;
}
