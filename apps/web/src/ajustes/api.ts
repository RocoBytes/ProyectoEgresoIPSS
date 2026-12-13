import type { NuevoAjuste, RespuestaAjusteCreado } from '@ipss/shared';
import { solicitarJson } from '../api/cliente';

/** Un ajuste por formulario: el cuerpo viaja como JSON, sin sesión ni archivos. */
export const crearAjuste = (ajuste: NuevoAjuste) =>
  solicitarJson<RespuestaAjusteCreado>('/api/ajustes', { metodo: 'POST', cuerpo: ajuste });
