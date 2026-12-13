import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RespuestaMallas, VersionMallaListada } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { UsuarioActual, type UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { SubidaMallaInterceptor } from '../evidencias/subida-evidencias.interceptor';
import { CuerpoMultipart, ErroresDeSubida, RespuestaDeError } from '../openapi/decoradores';
import { DatosMallaDto } from './dto/datos-malla.dto';
import { ListarMallasDto } from './dto/listar-mallas.dto';
import { MallasService } from './mallas.service';

@ApiTags('mallas')
@Controller('mallas')
export class MallasController {
  constructor(private readonly mallas: MallasService) {}

  @ApiOperation({ summary: 'Versiones de malla de una carrera' })
  @ApiOkResponse({ description: '`RespuestaMallas` de @ipss/shared; la vigente es la de año más reciente.' })
  @RespuestaDeError(404, 'No encontramos esa carrera.')
  @Roles(...TODOS_LOS_ROLES)
  @Get()
  listar(@UsuarioActual() usuario: UsuarioAutenticado, @Query() filtros: ListarMallasDto): Promise<RespuestaMallas> {
    return this.mallas.listar(usuario, filtros.carreraId);
  }

  // multipart/form-data: `datos` trae el JSON { carreraId, anio, vigenteDesde } y `archivo` el PDF.
  @ApiOperation({ summary: 'Sube una versión de malla' })
  @CuerpoMultipart({ dto: DatosMallaDto, descripcion: 'Versión de malla con su PDF.', archivos: [{ nombre: 'archivo', descripcion: 'La malla en PDF.', obligatorio: true, maximo: 1 }] })
  @ApiCreatedResponse({ description: 'Versión creada (`VersionMallaListada` de @ipss/shared).' })
  @ErroresDeSubida()
  @RespuestaDeError(403, 'La carrera está fuera del alcance del usuario.')
  @RespuestaDeError(404, 'No encontramos esa carrera (también con un `carreraId` ausente o mal formado).')
  @Roles('DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA')
  @UseInterceptors(SubidaMallaInterceptor)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  subir(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body('datos') datos: string | undefined,
    @UploadedFiles() archivos: { archivo?: Express.Multer.File[] } | undefined,
  ): Promise<VersionMallaListada> {
    return this.mallas.subir(usuario, datos, archivos?.archivo?.[0]);
  }
}
