import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { EsFechaTexto } from '../../comun/fecha-texto';

const recortar = Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

// Cada propiedad repite su mensaje en todos sus decoradores: el aplanador de errores toma el primero y no importa cuál falle.
export class NuevoAjusteDto {
  @IsUUID('all', { message: 'Selecciona la carrera.' })
  carreraId!: string;

  @IsUUID('all', { message: 'Selecciona la asignatura.' })
  asignaturaId!: string;

  @IsUUID('all', { message: 'Selecciona la procedencia de la información.' })
  procedenciaId!: string;

  @IsUUID('all', { message: 'Selecciona el tipo de modificación.' })
  tipoModificacionId!: string;

  @recortar
  @IsString({ message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MinLength(20, { message: 'La retroalimentación necesita al menos 20 caracteres.' })
  @MaxLength(1000, { message: 'La retroalimentación admite como máximo 1000 caracteres.' })
  retroalimentacion!: string;

  @IsBoolean({ message: 'Indica si la modificación se incorpora o no.' })
  incorporacion!: boolean;

  @IsOptional()
  @recortar
  @IsString({ message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  @MaxLength(300, { message: 'El resumen del ajuste admite hasta 300 caracteres.' })
  resumenAjuste?: string;

  @EsFechaTexto({ message: 'Indica la fecha de solicitud de la modificación.' })
  fechaSolicitud!: string;

  @IsOptional()
  @EsFechaTexto({ message: 'Indica la fecha de aplicación de la modificación.' })
  fechaAplicacion?: string;
}
