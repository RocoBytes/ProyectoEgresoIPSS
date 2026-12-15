import { SetMetadata } from '@nestjs/common';
import { Rol } from '../generated/prisma/enums';

export const CLAVE_ROLES = 'ipss:roles';
export const CLAVE_PUBLICA = 'ipss:publica';

export const TODOS_LOS_ROLES: readonly Rol[] = Object.values(Rol);

/** Rutas que exigen sesión y uno de estos roles. */
export const Roles = (...roles: Rol[]): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_ROLES, roles);

/**
 * Rutas sin sesión de acceso: el ingreso, /api/salud, y renovar/salir, que se autentican
 * con la cookie de renovación y no con el JWT (que puede haber vencido justo cuando se renueva).
 */
export const Publica = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_PUBLICA, true);

export const CLAVE_CON_SESION = 'ipss:con-sesion';

/**
 * Rutas para cualquier cuenta con sesión, tenga o no rol de trabajo: solo el perfil y el cambio de clave
 * (ADR 0028). Una administradora sin rol las necesita para entrar; @Roles la rechazaría.
 */
export const ConSesion = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_CON_SESION, true);

export const CLAVE_SOLO_ADMINISTRADOR = 'ipss:solo-administrador';

/** Rutas de la administración de cuentas: exigen el permiso de administración, no un rol (ADR 0028). */
export const SoloAdministrador = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_SOLO_ADMINISTRADOR, true);

export const CLAVE_ADMITE_CLAVE_TEMPORAL = 'ipss:admite-clave-temporal';

/**
 * Rutas con sesión que una cuenta con clave temporal puede usar antes de cambiarla: solo /yo y
 * /cambiar-clave (ADR 0025). Las demás le responden 403 `CAMBIO_DE_CLAVE_PENDIENTE`.
 */
export const AdmiteClaveTemporal = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_ADMITE_CLAVE_TEMPORAL, true);
