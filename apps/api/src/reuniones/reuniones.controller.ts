import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DetalleReunion, RespuestaListadoReuniones, RespuestaReunionCreada } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { MAXIMO_FOTOS, SubidaEvidenciasInterceptor } from '../evidencias/subida-evidencias.interceptor';
import { CuerpoMultipart, ErroresDeSubida, ParametroId, RespuestaDeError } from '../openapi/decoradores';
import { DatosReunionDto } from './dto/datos-reunion.dto';
import { ListarReunionesDto } from './dto/listar-reuniones.dto';
import { VinculosReunionDto } from './dto/vinculos-reunion.dto';
import { type ArchivosSubidos, ReunionesService } from './reuniones.service';

// Un id mal formado es, para el usuario, una reunión que no existe.
const idDeReunion = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('No encontramos esa reunión') });
const NO_ENCONTRADA = 'No encontramos esa reunión (también con un id mal formado).';

@ApiTags('reuniones')
@Controller('reuniones')
export class ReunionesController {
  constructor(private readonly reuniones: ReunionesService) {}

  @ApiOperation({ summary: 'Listado de reuniones', description: 'Paginado.' })
  @ApiOkResponse({ description: '`RespuestaListadoReuniones` de @ipss/shared.' })
  @Roles(...TODOS_LOS_ROLES)
  @Get()
  listar(@Query() filtros: ListarReunionesDto): Promise<RespuestaListadoReuniones> {
    return this.reuniones.listar(filtros.pagina);
  }

  @ApiOperation({ summary: 'Detalle de una reunión' })
  @ParametroId('Id de la reunión.')
  @ApiOkResponse({ description: '`DetalleReunion` de @ipss/shared.' })
  @RespuestaDeError(404, NO_ENCONTRADA)
  @Roles(...TODOS_LOS_ROLES)
  @Get(':id')
  detalle(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', idDeReunion) id: string): Promise<DetalleReunion> {
    return this.reuniones.detalle(usuario, id);
  }

  // multipart/form-data: el campo `datos` trae el JSON y `acta` / `fotos` los archivos.
  @ApiOperation({ summary: 'Registra una reunión', description: 'Con sus participantes, su acta y sus fotos.' })
  @CuerpoMultipart({
    dto: DatosReunionDto,
    descripcion: 'Reunión con su acta y sus fotos.',
    archivos: [
      { nombre: 'acta', descripcion: 'Acta de la reunión en PDF.', obligatorio: true, maximo: 1 },
      { nombre: 'fotos', descripcion: 'Fotos de la reunión: JPG o PNG.', obligatorio: false, maximo: MAXIMO_FOTOS },
    ],
  })
  @ApiCreatedResponse({ description: '`RespuestaReunionCreada` de @ipss/shared.' })
  @ErroresDeSubida()
  @RespuestaDeError(403, 'El sector está fuera del alcance del usuario.')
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
  @ApiOperation({ summary: 'Reemplaza los ajustes vinculados a una reunión', description: 'Recibe el conjunto completo: agrega y quita en una sola operación, y repetirla no cambia nada.' })
  @ParametroId('Id de la reunión.')
  @ApiOkResponse({ description: '`DetalleReunion` de @ipss/shared, ya actualizado.' })
  @RespuestaDeError(403, 'La reunión o alguno de los ajustes está fuera del alcance del usuario.')
  @RespuestaDeError(404, NO_ENCONTRADA)
  @RespuestaDeError(409, 'La reunión no tiene sector, o se quiere desvincular un ajuste cerrado o anulado.')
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
