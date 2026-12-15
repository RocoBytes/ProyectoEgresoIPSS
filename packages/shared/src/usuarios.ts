// Contratos de /api/usuarios: la administración de cuentas desde la aplicación (ADR 0028).
import type { ReferenciaNombrada, Rol } from './acceso.js';

/** Una cuenta tal como la ve una administradora. Nunca trae el hash de la contraseña. */
export interface CuentaAdministrada {
  id: string;
  correo: string;
  nombre: string;
  /** null en una cuenta que solo administra cuentas. */
  rol: Rol | null;
  etiquetaRol: string | null;
  esAdministrador: boolean;
  activo: boolean;
  /** «temporal»: la entregó una administradora o un operador y la persona todavía no la cambia (ADR 0025). */
  clave: 'temporal' | 'propia';
  sectores: ReferenciaNombrada[];
  carreras: ReferenciaNombrada[];
}

/** Respuesta de GET /api/usuarios/opciones: lo que se puede asignar como alcance. */
export interface OpcionesUsuarios {
  sectores: ReferenciaNombrada[];
  carreras: Array<ReferenciaNombrada & { sectorId: string }>;
}

/** Cuerpo de POST /api/usuarios. Desde la aplicación el rol es obligatorio: sin rol solo queda una administradora, y ese permiso no se da aquí. */
export interface DatosCuentaNueva {
  correo: string;
  nombre: string;
  rol: Rol;
  sectorIds: string[];
  carreraIds: string[];
}

/** Cuerpo de PATCH /api/usuarios/:id. Una lista de alcance reemplaza la anterior completa; si falta, se conserva. */
export interface CambiosCuenta {
  nombre?: string;
  /** null solo para una cuenta administradora. */
  rol?: Rol | null;
  sectorIds?: string[];
  carreraIds?: string[];
}

/** Respuesta de POST /api/usuarios: la clave temporal existe en claro solo en esta respuesta. */
export interface RespuestaCuentaCreada {
  cuenta: CuentaAdministrada;
  claveTemporal: string;
}

/** Respuesta de POST /api/usuarios/:id/restablecimiento-clave. */
export interface RespuestaClaveTemporal {
  claveTemporal: string;
}
