import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RespuestaPanel } from '@ipss/shared';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { PanelDto } from './dto/panel.dto';
import { ReportesService } from './reportes.service';

@ApiTags('reportes')
@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  @ApiOperation({ summary: 'Indicadores del panel', description: 'Cifras de ajustes según los filtros.' })
  @ApiOkResponse({ description: '`RespuestaPanel` de @ipss/shared.' })
  @Roles(...TODOS_LOS_ROLES)
  @Get('panel')
  panel(@Query() filtros: PanelDto): Promise<RespuestaPanel> {
    return this.reportes.panel(filtros);
  }
}
