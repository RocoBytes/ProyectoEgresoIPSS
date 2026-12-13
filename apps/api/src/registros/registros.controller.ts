import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { DetalleRegistro, RespuestaAnios, RespuestaCambioEstado, RespuestaEdicion, RespuestaListadoRegistros } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { SubidaEvidenciaCierreInterceptor } from '../evidencias/subida-evidencias.interceptor';
import { BINARIO, CuerpoMultipart, DatosInvalidosOLimite, ErroresDeSubida, ParametroId, RespuestaDeError, TIPO_XLSX } from '../openapi/decoradores';
import { AnularRegistroDto } from './dto/anular-registro.dto';
import { CierreAnulacionService } from './cierre-anulacion.service';
import { CerrarRegistroDto } from './dto/cerrar-registro.dto';
import { EditarRegistroDto } from './dto/editar-registro.dto';
import { ListarRegistrosDto } from './dto/listar-registros.dto';
import { ExportacionRegistrosService } from './exportacion-registros.service';
import { RegistrosService } from './registros.service';

// Un id mal formado es, para el usuario, un registro que no existe.
const idDeRegistro = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('No encontramos ese registro') });
const NO_ENCONTRADO = 'No encontramos ese registro (también con un id mal formado).';
const FUERA_DE_ALCANCE = 'La carrera del registro está fuera del alcance del usuario.';

@ApiTags('registros')
@Controller('registros')
export class RegistrosController {
  constructor(
    private readonly registros: RegistrosService,
    private readonly cierres: CierreAnulacionService,
    private readonly exportacion: ExportacionRegistrosService,
  ) {}

  @ApiOperation({ summary: 'Listado de registros', description: 'Paginado y con filtros.' })
  @ApiOkResponse({ description: '`RespuestaListadoRegistros` de @ipss/shared.' })
  @Roles(...TODOS_LOS_ROLES)
  @Get()
  listar(@Query() filtros: ListarRegistrosDto): Promise<RespuestaListadoRegistros> {
    return this.registros.listar(filtros);
  }

  // Mismos filtros y orden que el listado, sin paginar. Declarada antes que ':id'.
  @ApiOperation({ summary: 'Exporta los registros a Excel', description: 'Mismos filtros y orden que el listado, sin paginar.' })
  @ApiOkResponse({ description: 'Planilla .xlsx como adjunto.', content: { [TIPO_XLSX]: { schema: BINARIO } } })
  @DatosInvalidosOLimite('Filtros inválidos (un mensaje por campo en `errores`), o el resultado supera el máximo de filas por archivo (solo `message`).')
  @Roles(...TODOS_LOS_ROLES)
  @Get('exportar')
  exportar(@Query() filtros: ListarRegistrosDto, @Res() respuesta: Response): Promise<void> {
    return this.exportacion.exportar(filtros, respuesta);
  }

  // Declarada antes que ':id' para que 'anios' no se lea como un id.
  @ApiOperation({ summary: 'Años con registros' })
  @ApiOkResponse({ description: '`RespuestaAnios` de @ipss/shared.' })
  @Roles(...TODOS_LOS_ROLES)
  @Get('anios')
  anios(): Promise<RespuestaAnios> {
    return this.registros.anios();
  }

  @ApiOperation({ summary: 'Detalle de un registro' })
  @ParametroId('Id del registro.')
  @ApiOkResponse({ description: '`DetalleRegistro` de @ipss/shared.' })
  @RespuestaDeError(404, NO_ENCONTRADO)
  @Roles(...TODOS_LOS_ROLES)
  @Get(':id')
  detalle(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', idDeRegistro) id: string): Promise<DetalleRegistro> {
    return this.registros.detalle(usuario, id);
  }

  @ApiOperation({ summary: 'Edita un registro abierto' })
  @ParametroId('Id del registro.')
  @ApiOkResponse({ description: '`RespuestaEdicion` de @ipss/shared.' })
  @RespuestaDeError(403, FUERA_DE_ALCANCE)
  @RespuestaDeError(404, NO_ENCONTRADO)
  @RespuestaDeError(409, 'El registro está cerrado o anulado.')
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @Patch(':id')
  editar(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', idDeRegistro) id: string, @Body() cuerpo: EditarRegistroDto): Promise<RespuestaEdicion> {
    return this.registros.editar(usuario, id, cuerpo);
  }

  // multipart/form-data: `datos` trae el JSON ({ fechaAplicacion, comentario? }) y `evidencia` el archivo.
  @ApiOperation({ summary: 'Cierra un registro', description: 'Con la fecha en que el ajuste se aplicó y su evidencia (ADR 0016).' })
  @ParametroId('Id del registro.')
  @CuerpoMultipart({ dto: CerrarRegistroDto, descripcion: 'Cierre con su evidencia.', archivos: [{ nombre: 'evidencia', descripcion: 'Evidencia del cierre: PDF, JPG o PNG.', obligatorio: true, maximo: 1 }] })
  @ApiOkResponse({ description: '`RespuestaCambioEstado` de @ipss/shared.' })
  @ErroresDeSubida()
  @RespuestaDeError(403, FUERA_DE_ALCANCE)
  @RespuestaDeError(404, NO_ENCONTRADO)
  @RespuestaDeError(409, 'El registro ya está cerrado o anulado.')
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @UseInterceptors(SubidaEvidenciaCierreInterceptor)
  @Post(':id/cierre')
  @HttpCode(HttpStatus.OK)
  cerrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', idDeRegistro) id: string,
    @Body('datos') datos: string | undefined,
    @UploadedFiles() archivos: { evidencia?: Express.Multer.File[] } | undefined,
  ): Promise<RespuestaCambioEstado> {
    return this.cierres.cerrar(usuario, id, datos, archivos?.evidencia?.[0]);
  }

  @ApiOperation({ summary: 'Anula un registro', description: 'Nada se borra: el registro queda anulado con su motivo.' })
  @ParametroId('Id del registro.')
  @ApiOkResponse({ description: '`RespuestaCambioEstado` de @ipss/shared.' })
  @RespuestaDeError(403, FUERA_DE_ALCANCE)
  @RespuestaDeError(404, NO_ENCONTRADO)
  @RespuestaDeError(409, 'El registro ya está cerrado o anulado.')
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @Post(':id/anulacion')
  @HttpCode(HttpStatus.OK)
  anular(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', idDeRegistro) id: string, @Body() cuerpo: AnularRegistroDto): Promise<RespuestaCambioEstado> {
    return this.cierres.anular(usuario, id, cuerpo.motivo);
  }
}
