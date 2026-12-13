import type { PoliticaClave } from '@ipss/shared';

// El tipo de @ipss/shared fija cada largo y cada texto: la API declara la misma constante y no
// compila si alguna de las dos se aparta (el paquete solo lleva tipos, ADR 0001).
export const POLITICA_CLAVE: PoliticaClave = {
  largoMinimo: 15,
  largoMaximo: 256,
  mensajes: {
    actualVacia: 'Escribe tu contraseña actual.',
    actualLarga: 'La contraseña es demasiado larga.',
    actualIncorrecta: 'La contraseña actual no es correcta.',
    nuevaCorta: 'Usa al menos 15 caracteres.',
    nuevaLarga: 'Usa como máximo 256 caracteres.',
    nuevaIgual: 'La contraseña nueva debe ser distinta de la actual.',
  },
};

/**
 * Largo de un texto contado como la API, que usa `isLength` de validator.js (detrás de MinLength y
 * MaxLength de class-validator): un par sustituto vale uno y un selector de variante tras otro
 * carácter no suma. zod cuenta puntos de código y sí suma el selector, así que con «☺️» la web
 * aceptaría lo que la API rechaza.
 */
export function largoComoLaApi(texto: string): number {
  const selectores = texto.match(/[^️︎][️︎]/g)?.length ?? 0;
  const pares = texto.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  return texto.length - selectores - pares;
}
