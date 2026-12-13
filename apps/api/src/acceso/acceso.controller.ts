import { BadRequestException, Body, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { RespuestaCredencialesIncorrectas, RespuestaCuentaBloqueada, RespuestaErrorValidacion, UsuarioActual as PerfilUsuario } from '@ipss/shared';
import { MENSAJE_DATOS_INVALIDOS } from '../comun/errores-validacion';
import { BloqueoOLimiteDocumentado, LimitePorIpDocumentado, RespuestaDeError } from '../openapi/decoradores';
import { RespuestaCredencialesIncorrectasDoc } from '../openapi/esquemas';
import { RELOJ, type Reloj } from '../comun/reloj';
import { AccesoService, type CredencialesDeSesion } from './acceso.service';
import { MENSAJE_SESION_INVALIDA } from './autenticacion.guard';
import { COOKIE_RENOVACION, borrarCookies, fijarCookieAcceso, fijarCookieRenovacion } from './cookies';
import { CambiarClaveDto, POLITICA_CLAVE } from './dto/cambiar-clave.dto';
import { IngresarDto } from './dto/ingresar.dto';
import { LimitePorIpGuard } from './limite-por-ip.guard';
import { DURACION_ACCESO_SEGUNDOS } from './tokens.service';
import { AdmiteClaveTemporal, Publica, Roles, TODOS_LOS_ROLES } from './roles';
import { FamiliaSesion, UsuarioActual, type UsuarioAutenticado } from './usuario-autenticado';

const LIMITE_POR_IP = 20;
const VENTANA_POR_IP_MS = 15 * 60_000;
// Renovar y salir no hashean contraseñas, así que admiten más; el límite solo frena el abuso.
const LIMITE_SESION_POR_IP = 60;

function cookieDeRenovacion(peticion: Request): string | undefined {
  const valor = (peticion.cookies as Record<string, unknown> | undefined)?.[COOKIE_RENOVACION];
  return typeof valor === 'string' ? valor : undefined;
}

/** 400 con un solo campo, en el formato del ValidationPipe; el filtro global agrega `idPeticion`. */
function errorDeCampo(campo: string, mensaje: string): BadRequestException {
  const cuerpo: RespuestaErrorValidacion = { statusCode: 400, message: MENSAJE_DATOS_INVALIDOS, errores: [{ campo, mensaje }] };
  return new BadRequestException(cuerpo);
}

function fijarCookies(respuesta: Response, credenciales: CredencialesDeSesion): void {
  fijarCookieAcceso(respuesta, credenciales.jwt, credenciales.jwtSegundos);
  fijarCookieRenovacion(respuesta, credenciales.refresh, credenciales.refreshSegundos);
}

@ApiTags('acceso')
@Controller('acceso')
export class AccesoController {
  constructor(
    private readonly acceso: AccesoService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  // Pública porque aún no hay sesión. El límite por IP corre antes que el cuerpo y protege la CPU del hash.
  @ApiOperation({ summary: 'Inicia sesión', description: `Deja la cookie de acceso (JWT de ${DURACION_ACCESO_SEGUNDOS / 60} minutos) y la de renovación, ambas httpOnly, Secure y SameSite=Strict.` })
  @ApiOkResponse({ description: 'Perfil del usuario (`UsuarioActual` de @ipss/shared).' })
  @ApiResponse({ status: 401, description: 'Correo o contraseña incorrectos; la respuesta es idéntica exista o no el correo.', type: RespuestaCredencialesIncorrectasDoc })
  @BloqueoOLimiteDocumentado(LIMITE_POR_IP, VENTANA_POR_IP_MS)
  @Publica()
  @UseGuards(LimitePorIpGuard)
  @Throttle({ default: { limit: LIMITE_POR_IP, ttl: VENTANA_POR_IP_MS } })
  @Post('ingresar')
  @HttpCode(HttpStatus.OK)
  async ingresar(@Body() cuerpo: IngresarDto, @Res({ passthrough: true }) respuesta: Response): Promise<PerfilUsuario> {
    const resultado = await this.acceso.ingresar(cuerpo.correo, cuerpo.contrasena);
    switch (resultado.tipo) {
      case 'ok':
        fijarCookies(respuesta, resultado.credenciales);
        return resultado.usuario;
      case 'credenciales': {
        const cuerpoError: RespuestaCredencialesIncorrectas = {
          statusCode: 401,
          message: 'Correo o contraseña incorrectos',
          intentosRestantes: resultado.intentosRestantes,
        };
        throw new UnauthorizedException(cuerpoError);
      }
      case 'bloqueada':
        throw this.cuentaBloqueada(respuesta, resultado.bloqueadoHasta);
    }
  }

  // Exige sesión, y además el mismo límite por IP que el ingreso: verifica una contraseña, así que
  // es otra puerta para probarlas. Los fallos cuentan en el bloqueo de la cuenta (ADR 0025).
  // Admite una clave temporal: es justamente la salida de ese estado.
  @ApiOperation({ summary: 'Cambia la contraseña', description: 'Exige la contraseña actual. Quita la marca de contraseña temporal y cierra las demás sesiones de la cuenta (ADR 0025).' })
  @ApiNoContentResponse({ description: 'Contraseña cambiada.' })
  @BloqueoOLimiteDocumentado(LIMITE_POR_IP, VENTANA_POR_IP_MS)
  @AdmiteClaveTemporal()
  @Roles(...TODOS_LOS_ROLES)
  @UseGuards(LimitePorIpGuard)
  @Throttle({ default: { limit: LIMITE_POR_IP, ttl: VENTANA_POR_IP_MS } })
  @Post('cambiar-clave')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cambiarClave(
    @Body() cuerpo: CambiarClaveDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @FamiliaSesion() familia: string,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    const resultado = await this.acceso.cambiarClave(usuario.id, familia, cuerpo.claveActual, cuerpo.claveNueva);
    switch (resultado.tipo) {
      case 'ok':
        return;
      case 'igual':
        throw errorDeCampo('claveNueva', POLITICA_CLAVE.mensajes.nuevaIgual);
      case 'incorrecta':
        throw errorDeCampo('claveActual', POLITICA_CLAVE.mensajes.actualIncorrecta);
      case 'sin-sesion':
        throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
      case 'bloqueada':
        throw this.cuentaBloqueada(respuesta, resultado.bloqueadoHasta);
    }
  }

  // Pública: se llama cuando el JWT ya venció. Se autentica con la cookie de renovación (ADR 0009).
  @ApiOperation({
    summary: 'Renueva la sesión',
    description: `Se autentica con la cookie de renovación ${COOKIE_RENOVACION} (el navegador solo la envía a /api/acceso), no con el JWT, y rota las dos cookies (ADR 0009).`,
  })
  @ApiNoContentResponse({ description: 'Cookies renovadas.' })
  @RespuestaDeError(401, 'La cookie de renovación falta, venció o fue revocada.')
  @LimitePorIpDocumentado(LIMITE_SESION_POR_IP, VENTANA_POR_IP_MS)
  @Publica()
  @UseGuards(LimitePorIpGuard)
  @Throttle({ default: { limit: LIMITE_SESION_POR_IP, ttl: VENTANA_POR_IP_MS } })
  @Post('renovar')
  @HttpCode(HttpStatus.NO_CONTENT)
  async renovar(@Req() peticion: Request, @Res({ passthrough: true }) respuesta: Response): Promise<void> {
    const resultado = await this.acceso.renovar(cookieDeRenovacion(peticion));
    // Al rechazar no se borran las cookies: dentro de la ventana de rotación la otra pestaña
    // ya dejó una cookie nueva válida, y borrarla cerraría una sesión legítima.
    if (resultado.tipo === 'rechazada') throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    fijarCookies(respuesta, resultado.credenciales);
  }

  // Pública: cerrar sesión con un JWT vencido tiene que funcionar igual.
  @ApiOperation({ summary: 'Cierra la sesión', description: `Revoca la sesión de la cookie ${COOKIE_RENOVACION}, si viene, y borra las dos cookies. Funciona aunque el JWT haya vencido.` })
  @ApiNoContentResponse({ description: 'Sesión cerrada.' })
  @LimitePorIpDocumentado(LIMITE_SESION_POR_IP, VENTANA_POR_IP_MS)
  @Publica()
  @UseGuards(LimitePorIpGuard)
  @Throttle({ default: { limit: LIMITE_SESION_POR_IP, ttl: VENTANA_POR_IP_MS } })
  @Post('salir')
  @HttpCode(HttpStatus.NO_CONTENT)
  async salir(@Req() peticion: Request, @Res({ passthrough: true }) respuesta: Response): Promise<void> {
    await this.acceso.salir(cookieDeRenovacion(peticion));
    borrarCookies(respuesta);
  }

  // Admite una clave temporal: la web necesita saber que la cuenta debe cambiarla (`debeCambiarClave`).
  @ApiOperation({ summary: 'Perfil del usuario con sesión', description: 'Incluye `debeCambiarClave`: una cuenta con contraseña temporal también puede consultarlo.' })
  @ApiOkResponse({ description: 'Perfil del usuario (`UsuarioActual` de @ipss/shared).' })
  @AdmiteClaveTemporal()
  @Roles(...TODOS_LOS_ROLES)
  @Get('yo')
  async yo(@UsuarioActual() usuario: UsuarioAutenticado): Promise<PerfilUsuario> {
    const perfil = await this.acceso.perfil(usuario.id);
    // JWT válido de un usuario que ya no existe o fue desactivado: la sesión deja de servir.
    if (perfil === null) throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    return perfil;
  }

  /** El 429 de una cuenta bloqueada: idéntico desde /ingresar y desde /cambiar-clave. */
  private cuentaBloqueada(respuesta: Response, bloqueadoHasta: Date): HttpException {
    const segundos = Math.max(1, Math.ceil((bloqueadoHasta.getTime() - this.reloj.ahora().getTime()) / 1000));
    respuesta.setHeader('Retry-After', String(segundos));
    const cuerpoError: RespuestaCuentaBloqueada = {
      statusCode: 429,
      message: 'Cuenta bloqueada por intentos fallidos',
      bloqueadoHasta: bloqueadoHasta.toISOString(),
    };
    return new HttpException(cuerpoError, HttpStatus.TOO_MANY_REQUESTS);
  }
}
