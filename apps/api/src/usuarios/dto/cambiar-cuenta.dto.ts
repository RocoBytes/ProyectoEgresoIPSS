import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { CambiosCuenta } from '@ipss/shared';
import { TODOS_LOS_ROLES } from '../../acceso/roles';
import type { Rol } from '../../generated/prisma/enums';

/** Cada campo es opcional: lo que no viene no cambia. Una lista de alcance reemplaza la anterior completa. */
export class CambiarCuentaDto implements CambiosCuenta {
  @ApiPropertyOptional({ minLength: 1, maxLength: 120 })
  // No @IsOptional(): dejaría pasar null hasta la base. Solo se omite si no viene.
  @ValidateIf((_cuerpo: unknown, valor: unknown) => valor !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(120, { message: 'El nombre admite como máximo 120 caracteres.' })
  @MinLength(1, { message: 'Escribe el nombre de la persona.' })
  @IsString({ message: 'Escribe el nombre de la persona.' })
  nombre?: string;

  // null deja la cuenta sin rol: solo vale para una administradora, y eso lo decide el servicio.
  @ApiPropertyOptional({ enum: TODOS_LOS_ROLES, nullable: true, description: 'null solo para una cuenta administradora.' })
  @IsOptional()
  @IsIn(TODOS_LOS_ROLES, { message: 'Elige el rol de la cuenta.' })
  rol?: Rol | null;

  @ApiPropertyOptional({ type: 'string', format: 'uuid', isArray: true, maxItems: 100 })
  @IsOptional()
  @IsArray({ message: 'Indica los sectores del alcance.' })
  @ArrayMaxSize(100, { message: 'Son demasiados sectores.' })
  @IsUUID('all', { each: true, message: 'Alguno de los sectores elegidos no es válido.' })
  sectorIds?: string[];

  @ApiPropertyOptional({ type: 'string', format: 'uuid', isArray: true, maxItems: 200 })
  @IsOptional()
  @IsArray({ message: 'Indica las carreras del alcance.' })
  @ArrayMaxSize(200, { message: 'Son demasiadas carreras.' })
  @IsUUID('all', { each: true, message: 'Alguna de las carreras elegidas no es válida.' })
  carreraIds?: string[];
}
