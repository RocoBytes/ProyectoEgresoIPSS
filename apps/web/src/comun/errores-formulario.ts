import type { FieldErrors } from 'react-hook-form';

/** Resumen de errores de un formulario: ruta del campo con puntos («participantes.0.cargo») y mensaje. */
export function aplanarErroresDeFormulario(errores: FieldErrors, ruta = ''): Array<[string, string]> {
  const salida: Array<[string, string]> = [];
  for (const [clave, valor] of Object.entries(errores)) {
    if (typeof valor !== 'object' || valor === null) continue;
    const camino = ruta === '' ? clave : `${ruta}.${clave}`;
    if ('message' in valor && typeof valor.message === 'string') salida.push([camino, valor.message]);
    else salida.push(...aplanarErroresDeFormulario(valor as FieldErrors, camino));
  }
  return salida;
}
