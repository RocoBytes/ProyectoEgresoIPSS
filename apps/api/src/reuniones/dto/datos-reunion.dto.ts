import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import type { TipoVinculo } from '@ipss/shared';
import { EsFechaTexto } from '../../comun/fecha-texto';

export const TIPOS_VINCULO: readonly TipoVinculo[] = ['ACADEMICO', 'EMPLEADOR', 'EGRESADO', 'COLEGIO_PROFESIONAL', 'OTRO'];

// Empleadores y colegios profesionales sin cargo ni organización no identifican a nadie; el académico,
// el egresado y el «otro» bastan con su nombre y su vínculo.
const exigeCargoYOrganizacion = (p: ParticipanteDto): boolean => p.tipoVinculo === 'EMPLEADOR' || p.tipoVinculo === 'COLEGIO_PROFESIONAL';

// El aplanador de errores se queda con la primera restricción que falle, y class-validator registra
// los decoradores de abajo hacia arriba: el largo va arriba para que un valor ausente diga «escribe…»
// y no «admite como máximo…». Un texto demasiado largo sí llega al mensaje del largo.
export class ParticipanteDto {
  @MaxLength(120, { message: 'El nombre del participante admite como máximo 120 caracteres.' })
  @IsString({ message: 'Escribe el nombre del participante.' })
  @MinLength(1, { message: 'Escribe el nombre del participante.' })
  nombre!: string;

  @IsOptional()
  @IsString({ message: 'La profesión admite como máximo 120 caracteres.' })
  @MaxLength(120, { message: 'La profesión admite como máximo 120 caracteres.' })
  profesion?: string;

  @MaxLength(120, { message: 'El cargo admite como máximo 120 caracteres.' })
  @ValidateIf(exigeCargoYOrganizacion)
  @IsString({ message: 'Indica el cargo: es obligatorio para empleadores y colegios profesionales.' })
  @MinLength(1, { message: 'Indica el cargo: es obligatorio para empleadores y colegios profesionales.' })
  cargo?: string;

  @MaxLength(160, { message: 'La organización admite como máximo 160 caracteres.' })
  @ValidateIf(exigeCargoYOrganizacion)
  @IsString({ message: 'Indica la organización: es obligatoria para empleadores y colegios profesionales.' })
  @MinLength(1, { message: 'Indica la organización: es obligatoria para empleadores y colegios profesionales.' })
  organizacion?: string;

  @IsIn(TIPOS_VINCULO, { message: 'Selecciona el tipo de vínculo.' })
  tipoVinculo!: TipoVinculo;
}

export class DatosReunionDto {
  @IsUUID('all', { message: 'Selecciona el sector.' })
  sectorId!: string;

  @IsUUID('all', { message: 'Selecciona el tipo de instancia.' })
  canalId!: string;

  @EsFechaTexto({ message: 'Indica la fecha de la reunión.' })
  fecha!: string;

  @MaxLength(200, { message: 'El nombre de la reunión admite como máximo 200 caracteres.' })
  @IsString({ message: 'Escribe el nombre de la reunión.' })
  @MinLength(5, { message: 'Escribe el nombre de la reunión.' })
  instancia!: string;

  @IsArray({ message: 'Anota al menos un participante.' })
  @ArrayMinSize(1, { message: 'Anota al menos un participante.' })
  @ArrayMaxSize(50, { message: 'Una reunión admite como máximo 50 participantes.' })
  @ValidateNested({ each: true })
  @Type(() => ParticipanteDto)
  participantes!: ParticipanteDto[];
}
