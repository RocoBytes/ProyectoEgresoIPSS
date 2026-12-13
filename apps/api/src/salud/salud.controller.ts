import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { RespuestaSalud } from '@ipss/shared';
import { Publica } from '../acceso/roles';
import { SaludService } from './salud.service';

// Pública a propósito: lo consultan Compose y el balanceador antes de que exista sesión.
@ApiTags('salud')
@Publica()
@Controller('salud')
export class SaludController {
  constructor(private readonly salud: SaludService) {}

  @ApiOperation({ summary: 'Estado de la API y de la base' })
  @ApiOkResponse({ description: 'La API y la base responden (`RespuestaSalud` de @ipss/shared).' })
  @ApiResponse({ status: 503, description: 'La base no responde; el cuerpo trae `estado: error`.' })
  @Get()
  async consultar(@Res({ passthrough: true }) respuesta: Response): Promise<RespuestaSalud> {
    const resultado = await this.salud.verificar();
    if (resultado.estado === 'error') respuesta.status(HttpStatus.SERVICE_UNAVAILABLE);
    return resultado;
  }
}
