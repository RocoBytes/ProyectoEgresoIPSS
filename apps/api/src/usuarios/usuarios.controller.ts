import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CuentaAdministrada, OpcionesUsuarios, RespuestaClaveTemporal, RespuestaCuentaCreada } from '@ipss/shared';
import { SoloAdministrador } from '../acceso/roles';
import { ParametroId, RespuestaDeError } from '../openapi/decoradores';
import { CuentasService } from './cuentas.service';
import { CambiarCuentaDto } from './dto/cambiar-cuenta.dto';
import { CrearCuentaDto } from './dto/crear-cuenta.dto';

// Un id mal formado es, para quien administra, una cuenta que no existe.
const idDeCuenta = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('No encontramos esa cuenta.') });
const NO_ENCONTRADA = 'No encontramos esa cuenta (también con un id mal formado).';
const ADMINISTRADORA = 'La cuenta es administradora: esta acción sobre ella va solo por línea de comandos.';

/** Administración de cuentas desde la aplicación: solo cuentas con el permiso de administración (ADR 0028). */
@ApiTags('usuarios')
@SoloAdministrador()
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly cuentas: CuentasService) {}

  @ApiOperation({ summary: 'Cuentas de la plataforma', description: 'Con rol, permiso, estado, tipo de clave y alcance. Nunca trae el hash.' })
  @ApiOkResponse({ description: '`CuentaAdministrada[]` de @ipss/shared.' })
  @Get()
  listar(): Promise<CuentaAdministrada[]> {
    return this.cuentas.listar();
  }

  @ApiOperation({ summary: 'Sectores y carreras que se pueden asignar como alcance' })
  @ApiOkResponse({ description: '`OpcionesUsuarios` de @ipss/shared.' })
  @Get('opciones')
  opciones(): Promise<OpcionesUsuarios> {
    return this.cuentas.opciones();
  }

  @ApiOperation({ summary: 'Crea una cuenta', description: 'Con clave temporal, que se devuelve una sola vez; la persona debe cambiarla en su primer ingreso.' })
  @ApiCreatedResponse({ description: '`RespuestaCuentaCreada` de @ipss/shared.' })
  @RespuestaDeError(409, 'Ya existe una cuenta con ese correo.')
  @Post()
  crear(@Body() cuerpo: CrearCuentaDto): Promise<RespuestaCuentaCreada> {
    return this.cuentas.crear(cuerpo);
  }

  @ApiOperation({ summary: 'Cambia el nombre, el rol o el alcance', description: 'Una lista de alcance reemplaza la anterior completa; el cambio rige en la petición siguiente de esa cuenta.' })
  @ParametroId('Id de la cuenta.')
  @ApiOkResponse({ description: '`CuentaAdministrada` de @ipss/shared, ya actualizada.' })
  @RespuestaDeError(404, NO_ENCONTRADA)
  @Patch(':id')
  cambiar(@Param('id', idDeCuenta) id: string, @Body() cuerpo: CambiarCuentaDto): Promise<CuentaAdministrada> {
    return this.cuentas.actualizar(id, cuerpo);
  }

  @ApiOperation({ summary: 'Desactiva la cuenta', description: 'Cierra todas sus sesiones al instante.' })
  @ParametroId('Id de la cuenta.')
  @ApiNoContentResponse({ description: 'Cuenta desactivada.' })
  @RespuestaDeError(404, NO_ENCONTRADA)
  @RespuestaDeError(403, ADMINISTRADORA)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post(':id/desactivacion')
  desactivar(@Param('id', idDeCuenta) id: string): Promise<void> {
    return this.cuentas.desactivar(id);
  }

  @ApiOperation({ summary: 'Activa la cuenta' })
  @ParametroId('Id de la cuenta.')
  @ApiNoContentResponse({ description: 'Cuenta activada.' })
  @RespuestaDeError(404, NO_ENCONTRADA)
  @RespuestaDeError(403, ADMINISTRADORA)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post(':id/activacion')
  activar(@Param('id', idDeCuenta) id: string): Promise<void> {
    return this.cuentas.activar(id);
  }

  @ApiOperation({ summary: 'Restablece la clave', description: 'Devuelve una clave temporal nueva, una sola vez; cierra las sesiones y obliga a cambiarla.' })
  @ParametroId('Id de la cuenta.')
  @ApiOkResponse({ description: '`RespuestaClaveTemporal` de @ipss/shared.' })
  @RespuestaDeError(404, NO_ENCONTRADA)
  @RespuestaDeError(403, ADMINISTRADORA)
  @HttpCode(HttpStatus.OK)
  @Post(':id/restablecimiento-clave')
  restablecerClave(@Param('id', idDeCuenta) id: string): Promise<RespuestaClaveTemporal> {
    return this.cuentas.restablecerClave(id);
  }
}
