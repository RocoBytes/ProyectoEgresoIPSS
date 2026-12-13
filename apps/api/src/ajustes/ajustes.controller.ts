import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RespuestaAjusteCreado } from '@ipss/shared';
import { Roles } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { RespuestaDeError } from '../openapi/decoradores';
import { AjustesService } from './ajustes.service';
import { NuevoAjusteDto } from './dto/nuevo-ajuste.dto';

@ApiTags('ajustes')
@Controller('ajustes')
export class AjustesController {
  constructor(private readonly ajustes: AjustesService) {}

  @ApiOperation({ summary: 'Registra un ajuste', description: 'Crea un registro con su folio R-AAAA-NNN.' })
  @ApiCreatedResponse({ description: 'Ajuste creado (`RespuestaAjusteCreado` de @ipss/shared).' })
  @RespuestaDeError(403, 'La carrera está fuera del alcance del usuario.')
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  crear(@UsuarioActual() usuario: UsuarioAutenticado, @Body() cuerpo: NuevoAjusteDto): Promise<RespuestaAjusteCreado> {
    return this.ajustes.crear(usuario, cuerpo);
  }
}
