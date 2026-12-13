import type { RespuestaCatalogos, RespuestaObjetosCarrera } from '@ipss/shared';
import { solicitarJson } from '../api/cliente';

export const obtenerCatalogos = () => solicitarJson<RespuestaCatalogos>('/api/catalogos');

export const obtenerObjetos = (carreraId: string) =>
  solicitarJson<RespuestaObjetosCarrera>(`/api/catalogos/carreras/${carreraId}/objetos`);
