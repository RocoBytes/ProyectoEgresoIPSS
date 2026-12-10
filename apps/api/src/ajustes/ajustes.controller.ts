import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { RespuestaAjusteCreado } from '@ipss/shared';
import { Roles } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { AjustesService } from './ajustes.service';
import { NuevoAjusteDto } from './dto/nuevo-ajuste.dto';

@Controller('ajustes')
export class AjustesController {
  constructor(private readonly ajustes: AjustesService) {}

  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  crear(@UsuarioActual() usuario: UsuarioAutenticado, @Body() cuerpo: NuevoAjusteDto): Promise<RespuestaAjusteCreado> {
    return this.ajustes.crear(usuario, cuerpo);
  }
}
