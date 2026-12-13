import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

/** El conjunto completo de ajustes de la reunión, no un incremento: así el mismo PATCH sirve para agregar y para quitar. */
export class VinculosReunionDto {
  @ApiProperty({ type: 'string', format: 'uuid', isArray: true, maxItems: 200, description: 'Ids de los ajustes (registros) que quedan vinculados; una lista vacía los desvincula todos.' })
  @IsArray({ message: 'Indica los ajustes que quieres vincular.' })
  @ArrayMaxSize(200, { message: 'No se pueden vincular tantos ajustes a la vez.' })
  @IsUUID('all', { each: true, message: 'El ajuste no es válido.' })
  registroIds!: string[];
}
