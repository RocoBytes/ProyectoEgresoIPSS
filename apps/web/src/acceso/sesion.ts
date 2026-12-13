import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { CambioClave, UsuarioActual } from '@ipss/shared';
import { alExigirCambioDeClave, alExpirarSesion, renovarSesion, solicitarJson, solicitarSinContenido } from '../api/cliente';

export const CLAVE_SESION = ['yo'] as const;

export interface Credenciales {
  correo: string;
  contrasena: string;
}

export type MotivoSalida = 'salida' | 'expirada';

/**
 * /yo también intenta renovar ante un 401 (el JWT dura 15 min y el refresh sigue vivo),
 * pero su 401 final no es "sesión expirada": solo significa que nadie ha iniciado sesión.
 */
export function obtenerYo(): Promise<UsuarioActual> {
  return solicitarJson<UsuarioActual>('/api/acceso/yo', { renovarAlExpirar: true, avisarExpiracion: false });
}

export function ingresar(credenciales: Credenciales): Promise<UsuarioActual> {
  return solicitarJson<UsuarioActual>('/api/acceso/ingresar', { metodo: 'POST', cuerpo: credenciales });
}

export function salir(): Promise<void> {
  return solicitarSinContenido('/api/acceso/salir', { metodo: 'POST' });
}

/**
 * Exige sesión, así que, a diferencia del resto de /api/acceso/*, renueva ante un 401 y, si no
 * puede, avisa que la sesión expiró. Una contraseña actual equivocada es un 400, no un 401.
 */
export function cambiarClave(datos: CambioClave): Promise<void> {
  return solicitarSinContenido('/api/acceso/cambiar-clave', { metodo: 'POST', cuerpo: datos, renovarAlExpirar: true });
}

/** Comparte la llamada con la renovación automática de las peticiones; `true` si se renovó. */
export function renovar(): Promise<boolean> {
  return renovarSesion();
}

export function useSesion() {
  return useQuery({
    queryKey: CLAVE_SESION,
    queryFn: obtenerYo,
    retry: false,
    // Evita volver a pedir /yo justo después de iniciar sesión o al cambiar de ruta.
    staleTime: 30_000,
  });
}

/** Ruta actual con su query, para volver a ella después de iniciar sesión de nuevo. */
function rutaActual(ubicacion: { pathname: string; search: string }): string {
  return `${ubicacion.pathname}${ubicacion.search}`;
}

export function rutaDeIngreso(motivo: MotivoSalida | null, volver: string | null): string {
  const parametros = new URLSearchParams();
  if (motivo !== null) parametros.set('motivo', motivo);
  if (volver !== null) parametros.set('volver', volver);
  const texto = parametros.toString();
  return texto === '' ? '/ingresar' : `/ingresar?${texto}`;
}

/** Cierra la sesión en la API, limpia lo que hay en memoria y lleva a la pantalla de ingreso. */
export function useCerrarSesion(): (motivo: MotivoSalida) => Promise<void> {
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const ubicacion = useLocation();
  const ruta = useRef(rutaActual(ubicacion));
  useEffect(() => {
    ruta.current = rutaActual(ubicacion);
  }, [ubicacion]);

  return useCallback(
    async (motivo) => {
      try {
        await salir();
      } catch {
        // Aunque la API no responda, el usuario pidió salir: se limpia el lado del navegador.
      }
      const volver = motivo === 'expirada' ? ruta.current : null;
      cliente.clear();
      void navegar(rutaDeIngreso(motivo, volver), { replace: true });
    },
    [cliente, navegar],
  );
}

/** Cuando el cliente HTTP no logra recuperar la sesión, vuelve al ingreso recordando la ruta. */
export function useExpiracionDeSesion(): void {
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const ubicacion = useLocation();
  const ruta = useRef(rutaActual(ubicacion));
  useEffect(() => {
    ruta.current = rutaActual(ubicacion);
  }, [ubicacion]);

  useEffect(
    () =>
      alExpirarSesion(() => {
        void navegar(rutaDeIngreso('expirada', ruta.current), { replace: true });
        cliente.clear();
      }),
    [cliente, navegar],
  );
}

/** Marca la sesión en memoria; con la marca, RutaProtegida lleva al cambio de clave en modo obligatorio. */
export function marcarCambioDeClave(cliente: QueryClient, debeCambiarClave: boolean): void {
  cliente.setQueryData<UsuarioActual>(CLAVE_SESION, (usuario) => (usuario === undefined ? usuario : { ...usuario, debeCambiarClave }));
}

/**
 * Si una petición responde 403 CAMBIO_DE_CLAVE_PENDIENTE, la sesión en memoria está desactualizada
 * (un operador restableció la clave después de cargar /yo): se marca y se vuelve a pedir /yo, para que
 * RutaProtegida lleve al cambio de clave.
 */
export function useCambioDeClaveExigido(): void {
  const cliente = useQueryClient();
  useEffect(
    () =>
      alExigirCambioDeClave(() => {
        marcarCambioDeClave(cliente, true);
        void cliente.invalidateQueries({ queryKey: CLAVE_SESION });
      }),
    [cliente],
  );
}
