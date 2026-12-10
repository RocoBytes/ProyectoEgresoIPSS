import { z } from 'zod';
import type { TipoVinculo } from '@ipss/shared';

export interface ParticipanteForm {
  nombre: string;
  profesion: string;
  cargo: string;
  organizacion: string;
  tipoVinculo: '' | TipoVinculo;
}

export interface ReunionForm {
  sectorId: string;
  canalId: string;
  fecha: string;
  instancia: string;
  participantes: ParticipanteForm[];
}

export const MAXIMO_PARTICIPANTES = 50;
export const MINIMO_INSTANCIA = 5;
export const MAXIMO_INSTANCIA = 200;
export const MAXIMO_NOMBRE = 120;
export const MAXIMO_PROFESION = 120;
export const MAXIMO_CARGO = 120;
export const MAXIMO_ORGANIZACION = 160;

/** Fila nueva en blanco: al abrir el alta ya hay una, y «Agregar participante» usa la misma. */
export const participanteVacio = (): ParticipanteForm => ({
  nombre: '',
  profesion: '',
  cargo: '',
  organizacion: '',
  tipoVinculo: '',
});

/**
 * Mismas reglas y mensajes que la API (la API sigue siendo la autoridad). `hoy` entra como parámetro
 * para que la regla de la fecha futura sea comprobable sin tocar el reloj. Cargo y organización solo
 * se exigen cuando el vínculo los necesita; con el vínculo sin elegir basta ese error para la fila.
 */
export function crearEsquemaReunion(hoy: string) {
  return z
    .object({
      sectorId: z.string(),
      canalId: z.string(),
      fecha: z.string(),
      instancia: z.string(),
      participantes: z.array(
        z.object({
          nombre: z.string(),
          profesion: z.string(),
          cargo: z.string(),
          organizacion: z.string(),
          tipoVinculo: z.custom<ParticipanteForm['tipoVinculo']>(),
        }),
      ),
    })
    .superRefine((v, ctx) => {
      const falla = (path: Array<string | number>, message: string) => {
        ctx.addIssue({ code: 'custom', path, message });
      };

      if (v.sectorId === '') falla(['sectorId'], 'Selecciona el sector.');
      if (v.canalId === '') falla(['canalId'], 'Selecciona el tipo de instancia.');
      if (v.fecha === '') falla(['fecha'], 'Indica la fecha de la reunión.');
      else if (v.fecha > hoy) falla(['fecha'], 'La fecha de la reunión no puede ser posterior a hoy.');

      const instancia = v.instancia.trim();
      if (instancia.length < MINIMO_INSTANCIA) falla(['instancia'], 'Escribe el nombre de la reunión.');
      else if (instancia.length > MAXIMO_INSTANCIA) falla(['instancia'], 'El nombre de la reunión admite como máximo 200 caracteres.');

      if (v.participantes.length === 0) falla(['participantes'], 'Anota al menos un participante.');
      else if (v.participantes.length > MAXIMO_PARTICIPANTES) falla(['participantes'], 'Una reunión admite como máximo 50 participantes.');

      v.participantes.forEach((p, i) => {
        if (p.nombre.trim() === '') falla(['participantes', i, 'nombre'], 'Escribe el nombre del participante.');
        else if (p.nombre.trim().length > MAXIMO_NOMBRE) falla(['participantes', i, 'nombre'], 'El nombre del participante admite como máximo 120 caracteres.');
        if (p.profesion.trim().length > MAXIMO_PROFESION) falla(['participantes', i, 'profesion'], 'La profesión admite como máximo 120 caracteres.');
        if (p.tipoVinculo === '') falla(['participantes', i, 'tipoVinculo'], 'Selecciona el tipo de vínculo.');

        const exige = p.tipoVinculo === 'EMPLEADOR' || p.tipoVinculo === 'COLEGIO_PROFESIONAL';
        if (exige && p.cargo.trim() === '') falla(['participantes', i, 'cargo'], 'Indica el cargo: es obligatorio para empleadores y colegios profesionales.');
        else if (p.cargo.trim().length > MAXIMO_CARGO) falla(['participantes', i, 'cargo'], 'El cargo admite como máximo 120 caracteres.');
        if (exige && p.organizacion.trim() === '') falla(['participantes', i, 'organizacion'], 'Indica la organización: es obligatoria para empleadores y colegios profesionales.');
        else if (p.organizacion.trim().length > MAXIMO_ORGANIZACION) falla(['participantes', i, 'organizacion'], 'La organización admite como máximo 160 caracteres.');
      });
    });
}
