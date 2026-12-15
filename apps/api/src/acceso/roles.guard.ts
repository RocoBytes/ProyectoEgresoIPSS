import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Rol } from '../generated/prisma/enums';
import { CLAVE_CON_SESION, CLAVE_PUBLICA, CLAVE_ROLES, CLAVE_SOLO_ADMINISTRADOR } from './roles';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly registro = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const declara = (clave: string): boolean => this.reflector.getAllAndOverride<boolean | undefined>(clave, objetivos) === true;
    if (declara(CLAVE_PUBLICA)) return true;

    const usuario = contexto.switchToHttp().getRequest<Request>().usuario;
    if (declara(CLAVE_CON_SESION)) return this.permitirSi(usuario !== undefined);
    // El permiso de administración no depende del rol: una administradora sin rol llega aquí y a nada más.
    if (declara(CLAVE_SOLO_ADMINISTRADOR)) return this.permitirSi(usuario?.esAdministrador === true);

    const roles = this.reflector.getAllAndOverride<readonly Rol[] | undefined>(CLAVE_ROLES, objetivos);
    if (roles === undefined) {
      // Falla cerrada: una ruta nueva sin declarar su permiso queda inaccesible en vez de abierta a todos.
      this.registro.error(`Error de programación: ${contexto.getClass().name}.${contexto.getHandler().name} no declara su permiso (@Roles, @Publica, @ConSesion o @SoloAdministrador)`);
      throw new ForbiddenException('No tienes permisos para esta acción');
    }
    // Una cuenta sin rol nunca pasa @Roles: solo administra cuentas.
    return this.permitirSi(usuario !== undefined && usuario.rol !== null && roles.includes(usuario.rol));
  }

  private permitirSi(condicion: boolean): true {
    if (!condicion) throw new ForbiddenException('No tienes permisos para esta acción');
    return true;
  }
}
