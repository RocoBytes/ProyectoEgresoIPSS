import type { CambiosCuenta, CuentaAdministrada, DatosCuentaNueva, OpcionesUsuarios, RespuestaClaveTemporal, RespuestaCuentaCreada } from '@ipss/shared';
import { solicitarJson, solicitarSinContenido } from '../api/cliente';

export const CLAVE_CUENTAS = ['usuarios'] as const;

const rutaDe = (id: string, accion = ''): string => `/api/usuarios/${encodeURIComponent(id)}${accion === '' ? '' : `/${accion}`}`;

export const obtenerCuentas = () => solicitarJson<CuentaAdministrada[]>('/api/usuarios');
export const obtenerOpcionesUsuarios = () => solicitarJson<OpcionesUsuarios>('/api/usuarios/opciones');
export const crearCuenta = (datos: DatosCuentaNueva) => solicitarJson<RespuestaCuentaCreada>('/api/usuarios', { metodo: 'POST', cuerpo: datos });
export const cambiarCuenta = (id: string, cambios: CambiosCuenta) => solicitarJson<CuentaAdministrada>(rutaDe(id), { metodo: 'PATCH', cuerpo: cambios });
export const desactivarCuenta = (id: string) => solicitarSinContenido(rutaDe(id, 'desactivacion'), { metodo: 'POST' });
export const activarCuenta = (id: string) => solicitarSinContenido(rutaDe(id, 'activacion'), { metodo: 'POST' });
export const restablecerClave = (id: string) => solicitarJson<RespuestaClaveTemporal>(rutaDe(id, 'restablecimiento-clave'), { metodo: 'POST' });
