import { z } from 'zod';
import type { Rol } from '@ipss/shared';

export const ETIQUETAS_ROL: Record<Rol, string> = {
  DIRECTOR_SECTORIAL: 'Dirección Sectorial',
  DIRECTOR_CARRERA: 'Dirección de Carrera',
  ASEGURAMIENTO_CALIDAD: 'Aseguramiento de la Calidad',
};

/** Opción del selector para dejar sin rol a una administradora: solo se ofrece al editar una (ADR 0028). */
export const SIN_ROL = 'SIN_ROL';

// La API es la autoridad: aquí solo se evita enviar un formulario a medio llenar.
export const esquemaCuenta = z.object({
  correo: z.string().trim().min(1, 'Escribe el correo de la persona.'),
  nombre: z.string().trim().min(1, 'Escribe el nombre de la persona.'),
  rol: z.enum(['DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA', 'ASEGURAMIENTO_CALIDAD', SIN_ROL], { message: 'Elige el rol de la cuenta.' }),
});

export type ValoresCuenta = z.input<typeof esquemaCuenta>;
