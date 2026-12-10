import type { NuevaReunion, RespuestaReunionCreada } from '@ipss/shared';
import { solicitarJson } from '../api/cliente';

/**
 * Alta de una reunión en un multipart: `datos` viaja como JSON y el acta como archivo.
 * El acta es obligatoria; las fotos son opcionales y comparten el campo `fotos`.
 */
export function crearReunion(datos: NuevaReunion, acta: File, fotos: File[] = []): Promise<RespuestaReunionCreada> {
  const formulario = new FormData();
  formulario.append('datos', JSON.stringify(datos));
  formulario.append('acta', acta);
  for (const foto of fotos) formulario.append('fotos', foto);
  return solicitarJson<RespuestaReunionCreada>('/api/reuniones', { metodo: 'POST', formulario });
}
