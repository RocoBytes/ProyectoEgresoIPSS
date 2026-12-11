import type { TipoVinculo } from '@ipss/shared';

/** Etiquetas en pantalla del enum `tipo_vinculo`; el valor guardado es el de la izquierda. */
export const ETIQUETAS_VINCULO: Readonly<Record<TipoVinculo, string>> = {
  ACADEMICO: 'Académico',
  EMPLEADOR: 'Empleador',
  EGRESADO: 'Egresado',
  COLEGIO_PROFESIONAL: 'Colegio profesional',
  OTRO: 'Otro',
};

/** Orden en que se ofrecen los vínculos: primero quienes forman el comité, «Otro» al final. */
export const TIPOS_VINCULO: readonly TipoVinculo[] = ['ACADEMICO', 'EMPLEADOR', 'EGRESADO', 'COLEGIO_PROFESIONAL', 'OTRO'];

/** Empleadores y colegios profesionales no identifican a nadie sin cargo y organización (S4). */
export function exigeCargoYOrganizacion(tipo: '' | TipoVinculo): boolean {
  return tipo === 'EMPLEADOR' || tipo === 'COLEGIO_PROFESIONAL';
}
