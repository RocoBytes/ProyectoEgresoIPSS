import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { RespuestaCambioClavePendiente } from '@ipss/shared';
import { RELOJ, type Reloj } from '../comun/reloj';
import { PrismaService } from '../prisma/prisma.service';
import { COOKIE_ACCESO } from './cookies';
import { CLAVE_ADMITE_CLAVE_TEMPORAL, CLAVE_PUBLICA } from './roles';
import { TokensService } from './tokens.service';

export const MENSAJE_SESION_INVALIDA = 'Sesión no válida o expirada';

/** El tipo compartido fija el texto y el código: la web reconoce este 403 por `codigo` (ADR 0025). */
const CAMBIO_CLAVE_PENDIENTE: Omit<RespuestaCambioClavePendiente, 'idPeticion'> = {
  statusCode: 403,
  message: 'Debes cambiar tu contraseña temporal antes de continuar.',
  codigo: 'CAMBIO_DE_CLAVE_PENDIENTE',
};

@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly prisma: PrismaService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(CLAVE_PUBLICA, objetivos) === true) return true;

    const peticion = contexto.switchToHttp().getRequest<Request>();
    const cookies = peticion.cookies as Record<string, unknown> | undefined;
    const jwt = cookies?.[COOKIE_ACCESO];
    if (typeof jwt !== 'string' || jwt === '') throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    const claims = await this.tokens.verificarAcceso(jwt);
    if (claims === null) throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);

    // Una consulta por petición (son unas 10 personas): el JWT solo dice quién es y de qué sesión;
    // si la sesión sigue viva, si el usuario sigue activo y qué rol tiene ahora lo dice la base.
    // Así desactivar a alguien, cambiarle el rol o cerrar sesión rigen de inmediato.
    const sesion = await this.prisma.refreshToken.findFirst({
      where: { familia: claims.familia, usuarioId: claims.id, revocadoEn: null, expiraEn: { gt: this.reloj.ahora() } },
      select: { usuario: { select: { activo: true, rol: true, esAdministrador: true, debeCambiarClave: true } } },
    });
    if (sesion === null || !sesion.usuario.activo) throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    // Con una clave temporal la cuenta solo ve su perfil y cambia la clave. Se niega por defecto: una ruta
    // nueva queda cerrada hasta que declare @AdmiteClaveTemporal(), igual que @Roles cierra las no declaradas.
    if (sesion.usuario.debeCambiarClave && this.reflector.getAllAndOverride<boolean | undefined>(CLAVE_ADMITE_CLAVE_TEMPORAL, objetivos) !== true) {
      throw new ForbiddenException(CAMBIO_CLAVE_PENDIENTE);
    }
    peticion.usuario = { id: claims.id, rol: sesion.usuario.rol, esAdministrador: sesion.usuario.esAdministrador };
    peticion.familiaSesion = claims.familia;
    return true;
  }
}
