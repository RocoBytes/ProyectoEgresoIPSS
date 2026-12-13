import { IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import type { CambioClave, PoliticaClave } from '@ipss/shared';

// El tipo de @ipss/shared fija cada largo y cada texto: la web declara la misma constante y no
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

const { largoMinimo, largoMaximo, mensajes } = POLITICA_CLAVE;

// Política del ADR 0025 (NIST SP 800-63B-4 para una contraseña que es el único factor): solo largo,
// sin reglas de composición. No se recortan espacios: una frase con espacios es una contraseña válida.
// Como en IngresarDto, los decoradores se evalúan de abajo hacia arriba y se informa el primero que falla.
export class CambiarClaveDto implements CambioClave {
  // Ninguna contraseña guardada supera el máximo; el tope evita gastar el hash en un texto gigante.
  @ApiProperty({ format: 'password', minLength: 1, maxLength: largoMaximo })
  @MaxLength(largoMaximo, { message: mensajes.actualLarga })
  @MinLength(1, { message: mensajes.actualVacia })
  @IsString({ message: mensajes.actualVacia })
  claveActual!: string;

  @ApiProperty({ format: 'password', minLength: largoMinimo, maxLength: largoMaximo, description: 'Solo se exige el largo; los espacios cuentan. Debe ser distinta de la actual.' })
  @MaxLength(largoMaximo, { message: mensajes.nuevaLarga })
  @MinLength(largoMinimo, { message: mensajes.nuevaCorta })
  @IsString({ message: mensajes.nuevaCorta })
  claveNueva!: string;
}
