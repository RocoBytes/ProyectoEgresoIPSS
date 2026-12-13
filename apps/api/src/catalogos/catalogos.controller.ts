import { BadRequestException, Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RespuestaCatalogos, RespuestaObjetosCarrera } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { ParametroId, RespuestaDeError } from '../openapi/decoradores';
import { CatalogosService } from './catalogos.service';

@ApiTags('catalogos')
@Controller('catalogos')
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  @ApiOperation({ summary: 'Catálogos de los formularios y los filtros' })
  @ApiOkResponse({ description: '`RespuestaCatalogos` de @ipss/shared.' })
  @Roles(...TODOS_LOS_ROLES)
  @Get()
  listar(): Promise<RespuestaCatalogos> {
    return this.catalogos.catalogos();
  }

  @ApiOperation({ summary: 'Asignaturas y módulos de una carrera' })
  @ParametroId('Id de la carrera.')
  @ApiOkResponse({ description: '`RespuestaObjetosCarrera` de @ipss/shared.' })
  @RespuestaDeError(400, 'El identificador de la carrera no es válido.')
  @RespuestaDeError(404, 'No encontramos esa carrera.')
  @Roles(...TODOS_LOS_ROLES)
  @Get('carreras/:id/objetos')
  objetos(@Param('id', new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('El identificador de la carrera no es válido') })) id: string): Promise<RespuestaObjetosCarrera> {
    return this.catalogos.objetosDeCarrera(id);
  }
}
