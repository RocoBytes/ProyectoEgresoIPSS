import { z } from 'zod';

// Mismos textos que la API, que sigue siendo la autoridad: esto solo evita viajes inútiles (ADR 0025).
// Solo «no coinciden» es propio de la web, porque la API no recibe la repetición.
export const esquemaCambioClave = z
  .object({
    claveActual: z.string().min(1, 'Escribe tu contraseña actual.'),
    claveNueva: z.string().min(15, 'Usa al menos 15 caracteres.').max(256, 'Usa como máximo 256 caracteres.'),
    repetirClave: z.string(),
  })
  .superRefine((valores, contexto) => {
    if (valores.claveActual !== '' && valores.claveNueva === valores.claveActual) {
      contexto.addIssue({ code: 'custom', path: ['claveNueva'], message: 'La contraseña nueva debe ser distinta de la actual.' });
    }
    if (valores.repetirClave !== valores.claveNueva) {
      contexto.addIssue({ code: 'custom', path: ['repetirClave'], message: 'Las contraseñas no coinciden.' });
    }
  });

export type ValoresCambioClave = z.infer<typeof esquemaCambioClave>;
