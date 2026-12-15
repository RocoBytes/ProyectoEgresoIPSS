import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import type { DatosCuentaNueva } from '@ipss/shared';
import { TODOS_LOS_ROLES } from '../../acceso/roles';
import { CORREO } from '../../cli/administrar-usuarios';
import type { Rol } from '../../generated/prisma/enums';

const recortar = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

// Los decoradores se evalúan de abajo hacia arriba y el error informa la primera restricción que falla.
export class CrearCuentaDto implements DatosCuentaNueva {
  // Igual que al ingresar: sin espacios y en minúsculas, así «Ana@x.cl » y «ana@x.cl» son la misma cuenta.
  @ApiProperty({ format: 'email', maxLength: 254, description: 'Se guarda sin espacios y en minúsculas.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @MaxLength(254, { message: 'El correo es demasiado largo.' })
  @Matches(CORREO, { message: 'El correo no está completo. Debe tener la forma nombre@dominio.' })
  @IsString({ message: 'Escribe el correo de la persona.' })
  correo!: string;

  @ApiProperty({ minLength: 1, maxLength: 120 })
  @Transform(recortar)
  @MaxLength(120, { message: 'El nombre admite como máximo 120 caracteres.' })
  @MinLength(1, { message: 'Escribe el nombre de la persona.' })
  @IsString({ message: 'Escribe el nombre de la persona.' })
  nombre!: string;

  @ApiProperty({ enum: TODOS_LOS_ROLES, description: 'Desde la aplicación toda cuenta nueva lleva rol: el permiso de administración solo se da por línea de comandos.' })
  @IsIn(TODOS_LOS_ROLES, { message: 'Elige el rol de la cuenta.' })
  rol!: Rol;

  @ApiProperty({ type: 'string', format: 'uuid', isArray: true, maxItems: 100, description: 'Sectores del alcance: uno o más para Dirección Sectorial, ninguno para los demás roles.' })
  @IsArray({ message: 'Indica los sectores del alcance.' })
  @ArrayMaxSize(100, { message: 'Son demasiados sectores.' })
  @IsUUID('all', { each: true, message: 'Alguno de los sectores elegidos no es válido.' })
  sectorIds!: string[];

  @ApiProperty({ type: 'string', format: 'uuid', isArray: true, maxItems: 200, description: 'Carreras del alcance: una o más para Dirección de Carrera, ninguna para los demás roles.' })
  @IsArray({ message: 'Indica las carreras del alcance.' })
  @ArrayMaxSize(200, { message: 'Son demasiadas carreras.' })
  @IsUUID('all', { each: true, message: 'Alguna de las carreras elegidas no es válida.' })
  carreraIds!: string[];
}
