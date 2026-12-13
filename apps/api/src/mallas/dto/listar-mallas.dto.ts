import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ListarMallasDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'La carrera no es válida.' })
  carreraId!: string;
}
