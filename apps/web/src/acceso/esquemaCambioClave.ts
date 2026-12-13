import { z } from 'zod';
import { largoComoLaApi, POLITICA_CLAVE } from './politicaClave';

const { largoMinimo, largoMaximo, mensajes } = POLITICA_CLAVE;

// Mismos largos y textos que la API, que sigue siendo la autoridad: esto solo evita viajes inútiles
// (ADR 0025). Solo «no coinciden» es propio de la web, porque la API no recibe la repetición.
export const esquemaCambioClave = z
  .object({
    claveActual: z.string().min(1, mensajes.actualVacia),
    // Con `refine` y no con min/max de zod, para contar los caracteres igual que la API.
    claveNueva: z
      .string()
      .refine((texto) => largoComoLaApi(texto) >= largoMinimo, mensajes.nuevaCorta)
      .refine((texto) => largoComoLaApi(texto) <= largoMaximo, mensajes.nuevaLarga),
    repetirClave: z.string(),
  })
  .superRefine((valores, contexto) => {
    if (valores.claveActual !== '' && valores.claveNueva === valores.claveActual) {
      contexto.addIssue({ code: 'custom', path: ['claveNueva'], message: mensajes.nuevaIgual });
    }
    if (valores.repetirClave !== valores.claveNueva) {
      contexto.addIssue({ code: 'custom', path: ['repetirClave'], message: 'Las contraseñas no coinciden.' });
    }
  });

export type ValoresCambioClave = z.infer<typeof esquemaCambioClave>;
