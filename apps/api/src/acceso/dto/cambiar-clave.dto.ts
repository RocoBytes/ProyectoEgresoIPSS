import { IsString, MaxLength, MinLength } from 'class-validator';
import type { CambioClave } from '@ipss/shared';

export const CLAVE_ACTUAL_VACIA = 'Escribe tu contraseña actual.';
export const CLAVE_ACTUAL_INCORRECTA = 'La contraseña actual no es correcta.';
export const CLAVE_NUEVA_CORTA = 'Usa al menos 15 caracteres.';
export const CLAVE_NUEVA_LARGA = 'Usa como máximo 256 caracteres.';
export const CLAVE_NUEVA_IGUAL = 'La contraseña nueva debe ser distinta de la actual.';

// Política del ADR 0025 (NIST SP 800-63B-4 para una contraseña que es el único factor): solo largo,
// sin reglas de composición. No se recortan espacios: una frase con espacios es una contraseña válida.
// Como en IngresarDto, los decoradores se evalúan de abajo hacia arriba y se informa el primero que falla.
export class CambiarClaveDto implements CambioClave {
  // Ninguna contraseña guardada supera 256 caracteres; el tope evita gastar el hash en un texto gigante.
  @MaxLength(256, { message: 'La contraseña es demasiado larga.' })
  @MinLength(1, { message: CLAVE_ACTUAL_VACIA })
  @IsString({ message: CLAVE_ACTUAL_VACIA })
  claveActual!: string;

  @MaxLength(256, { message: CLAVE_NUEVA_LARGA })
  @MinLength(15, { message: CLAVE_NUEVA_CORTA })
  @IsString({ message: CLAVE_NUEVA_CORTA })
  claveNueva!: string;
}
