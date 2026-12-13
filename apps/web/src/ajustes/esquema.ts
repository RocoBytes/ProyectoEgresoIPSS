import { z } from 'zod';

export interface AjusteForm {
  carreraId: string;
  asignaturaId: string;
  procedenciaId: string;
  tipoModificacionId: string;
  retroalimentacion: string;
  incorporacion: '' | 'SI' | 'NO';
  resumenAjuste: string;
  fechaSolicitud: string;
  fechaAplicacion: string;
}

export const MINIMO_RETROALIMENTACION = 20;
export const MAXIMO_RETROALIMENTACION = 1000;
export const MAXIMO_RESUMEN = 300;

/**
 * Mismas reglas y mensajes que la API (la API sigue siendo la autoridad). `hoy` entra como
 * parámetro para que la regla de la fecha futura sea comprobable sin tocar el reloj.
 * La fecha de aplicación es opcional: un ajuste puede registrarse antes de aplicarse.
 */
export function crearEsquemaAjuste(hoy: string) {
  return z
    .object({
      carreraId: z.string(),
      asignaturaId: z.string(),
      procedenciaId: z.string(),
      tipoModificacionId: z.string(),
      retroalimentacion: z.string(),
      incorporacion: z.custom<AjusteForm['incorporacion']>(),
      resumenAjuste: z.string(),
      fechaSolicitud: z.string(),
      fechaAplicacion: z.string(),
    })
    .superRefine((v, ctx) => {
      const falla = (path: keyof AjusteForm, message: string) => {
        ctx.addIssue({ code: 'custom', path: [path], message });
      };
      if (v.carreraId === '') falla('carreraId', 'Selecciona la carrera.');
      if (v.asignaturaId === '') falla('asignaturaId', 'Selecciona la asignatura.');
      if (v.procedenciaId === '') falla('procedenciaId', 'Selecciona la procedencia de la información.');
      if (v.tipoModificacionId === '') falla('tipoModificacionId', 'Selecciona el tipo de modificación.');
      const retroalimentacion = v.retroalimentacion.trim();
      if (retroalimentacion.length < MINIMO_RETROALIMENTACION) falla('retroalimentacion', 'La retroalimentación necesita al menos 20 caracteres.');
      else if (retroalimentacion.length > MAXIMO_RETROALIMENTACION) falla('retroalimentacion', 'La retroalimentación admite como máximo 1000 caracteres.');
      if (v.incorporacion === '') falla('incorporacion', 'Indica si la modificación se incorpora o no.');
      if (v.resumenAjuste.trim().length > MAXIMO_RESUMEN) falla('resumenAjuste', 'El resumen del ajuste admite hasta 300 caracteres.');
      if (v.fechaSolicitud === '') falla('fechaSolicitud', 'Indica la fecha de solicitud de la modificación.');
      else if (v.fechaSolicitud > hoy) falla('fechaSolicitud', 'La fecha de solicitud no puede ser posterior a hoy.');
      if (v.fechaAplicacion !== '') {
        if (v.fechaAplicacion > hoy) falla('fechaAplicacion', 'La fecha de aplicación no puede ser posterior a hoy.');
        else if (v.fechaSolicitud !== '' && v.fechaAplicacion < v.fechaSolicitud)
          falla('fechaAplicacion', 'La fecha de aplicación no puede ser anterior a la de solicitud.');
      }
    });
}
