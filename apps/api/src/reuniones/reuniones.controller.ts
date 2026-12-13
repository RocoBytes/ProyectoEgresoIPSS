import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import type { DetalleReunion, RespuestaListadoReuniones, RespuestaReunionCreada } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { SubidaEvidenciasInterceptor } from '../evidencias/subida-evidencias.interceptor';
import { ListarReunionesDto } from './dto/listar-reuniones.dto';
import { VinculosReunionDto } from './dto/vinculos-reunion.dto';
import { type ArchivosSubidos, ReunionesService } from './reuniones.service';

// Un id mal formado es, para el usuario, una reunión que no existe.
const idDeReunion = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('No encontramos esa reunión') });

@Controller('reuniones')
export class ReunionesController {
  constructor(private readonly reuniones: ReunionesService) {}

  @Roles(...TODOS_LOS_ROLES)
  @Get()
  listar(@Query() filtros: ListarReunionesDto): Promise<RespuestaListadoReuniones> {
    return this.reuniones.listar(filtros.pagina);
  }

  @Roles(...TODOS_LOS_ROLES)
  @Get(':id')
  detalle(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', idDeReunion) id: string): Promise<DetalleReunion> {
    return this.reuniones.detalle(usuario, id);
  }

  // multipart/form-data: el campo `datos` trae el JSON y `acta` / `fotos` los archivos.
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @UseInterceptors(SubidaEvidenciasInterceptor)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  crear(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body('datos') datos: string | undefined,
    @UploadedFiles() archivos: ArchivosSubidos | undefined,
  ): Promise<RespuestaReunionCreada> {
    return this.reuniones.crear(usuario, datos, archivos ?? {});
  }

  // Reemplaza el conjunto completo: el mismo PATCH agrega y quita, y repetirlo no cambia nada.
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @Patch(':id/vinculos')
  reemplazarVinculos(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', idDeReunion) id: string,
    @Body() cuerpo: VinculosReunionDto,
  ): Promise<DetalleReunion> {
    return this.reuniones.reemplazarVinculos(usuario, id, cuerpo.registroIds);
  }
}
