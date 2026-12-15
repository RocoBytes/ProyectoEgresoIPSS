import type { Rol } from '../generated/prisma/enums';

/**
 * Regla de alcance de cada rol (ADR 0018 y 0028), compartida por la línea de comandos y la API, que la
 * explican con sus propios textos:
 * - Dirección Sectorial: uno o más sectores y ninguna carrera.
 * - Dirección de Carrera: una o más carreras y ningún sector.
 * - Calidad y la cuenta sin rol, que solo administra: ningún alcance.
 *
 * Devuelve la lista que no cumple, o null si el alcance es válido.
 */
export function listaDeAlcanceInvalida(rol: Rol | null, sectores: number, carreras: number): 'sectores' | 'carreras' | null {
  switch (rol) {
    case 'DIRECTOR_SECTORIAL':
      if (sectores === 0) return 'sectores';
      return carreras > 0 ? 'carreras' : null;
    case 'DIRECTOR_CARRERA':
      if (carreras === 0) return 'carreras';
      return sectores > 0 ? 'sectores' : null;
    case 'ASEGURAMIENTO_CALIDAD':
    case null:
      if (sectores > 0) return 'sectores';
      return carreras > 0 ? 'carreras' : null;
  }
}
