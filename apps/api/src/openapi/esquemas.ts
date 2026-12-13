import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { DURACION_BLOQUEO_MS, MAX_INTENTOS } from '../acceso/intentos-desconocidos.service';
import type { ErrorValidacion, RespuestaCambioClavePendiente, RespuestaCredencialesIncorrectas, RespuestaCuentaBloqueada, RespuestaErrorValidacion } from '@ipss/shared';

// Clases que solo existen para el documento OpenAPI: describen los cuerpos de error que arma el filtro global.
// Las que tienen tipo en @ipss/shared lo implementan, así que un campo que cambie allá no compila acá.

const ID_PETICION = 'Id de la petición (también en la cabecera X-Request-Id) para ubicarla en los registros del servidor.';

@ApiSchema({ name: 'RespuestaError', description: 'Cuerpo de cualquier error de la API.' })
export class RespuestaErrorDoc {
  @ApiProperty({ description: 'Código HTTP de la respuesta.', example: 404 })
  statusCode!: number;

  @ApiProperty({ description: 'Mensaje en español, listo para mostrar.', example: 'No encontramos ese registro' })
  message!: string;

  @ApiPropertyOptional({ description: ID_PETICION, format: 'uuid' })
  idPeticion?: string;
}

@ApiSchema({ name: 'ErrorValidacion', description: 'Un campo rechazado; los datos anidados usan rutas con puntos («participantes.0.nombre»).' })
export class ErrorValidacionDoc implements ErrorValidacion {
  @ApiProperty({ example: 'retroalimentacion' })
  campo!: string;

  @ApiProperty({ example: 'La retroalimentación necesita al menos 20 caracteres.' })
  mensaje!: string;
}

@ApiSchema({ name: 'RespuestaErrorValidacion', description: 'Datos inválidos: un mensaje por campo, que el formulario muestra junto al campo.' })
export class RespuestaErrorValidacionDoc implements RespuestaErrorValidacion {
  @ApiProperty({ enum: [400] })
  statusCode!: 400;

  @ApiProperty({ example: 'La solicitud tiene datos inválidos' })
  message!: string;

  @ApiProperty({ type: () => ErrorValidacionDoc, isArray: true })
  errores!: ErrorValidacionDoc[];

  @ApiPropertyOptional({ description: ID_PETICION, format: 'uuid' })
  idPeticion?: string;
}

@ApiSchema({ name: 'RespuestaCambioClavePendiente', description: 'La cuenta tiene una contraseña temporal: solo puede consultar su perfil y cambiarla (ADR 0025).' })
export class RespuestaCambioClavePendienteDoc implements RespuestaCambioClavePendiente {
  @ApiProperty({ enum: [403] })
  statusCode!: 403;

  @ApiProperty({ enum: ['Debes cambiar tu contraseña temporal antes de continuar.'] })
  message!: 'Debes cambiar tu contraseña temporal antes de continuar.';

  @ApiProperty({ enum: ['CAMBIO_DE_CLAVE_PENDIENTE'], description: 'Distingue este 403 del de falta de permisos.' })
  codigo!: 'CAMBIO_DE_CLAVE_PENDIENTE';

  @ApiPropertyOptional({ description: ID_PETICION, format: 'uuid' })
  idPeticion?: string;
}

@ApiSchema({ name: 'RespuestaCredencialesIncorrectas', description: 'Idéntica exista o no el correo.' })
export class RespuestaCredencialesIncorrectasDoc implements RespuestaCredencialesIncorrectas {
  @ApiProperty({ enum: [401] })
  statusCode!: 401;

  @ApiProperty({ example: 'Correo o contraseña incorrectos' })
  message!: string;

  @ApiProperty({ description: `Intentos que quedan antes de que la cuenta se bloquee ${DURACION_BLOQUEO_MS / 60_000} minutos.`, example: MAX_INTENTOS - 1 })
  intentosRestantes!: number;

  @ApiPropertyOptional({ description: ID_PETICION, format: 'uuid' })
  idPeticion?: string;
}

@ApiSchema({ name: 'RespuestaCuentaBloqueada', description: `Cuenta bloqueada tras ${MAX_INTENTOS} intentos fallidos (ADR 0010). La cabecera Retry-After trae los segundos que faltan.` })
export class RespuestaCuentaBloqueadaDoc implements RespuestaCuentaBloqueada {
  @ApiProperty({ enum: [429] })
  statusCode!: 429;

  @ApiProperty({ example: 'Cuenta bloqueada por intentos fallidos' })
  message!: string;

  @ApiProperty({ description: 'Momento (ISO 8601, UTC) desde el que se puede volver a intentar.', format: 'date-time' })
  bloqueadoHasta!: string;

  @ApiPropertyOptional({ description: ID_PETICION, format: 'uuid' })
  idPeticion?: string;
}

/** Modelos que el documento referencia aunque ninguna ruta los nombre directamente. */
export const ESQUEMAS_DE_ERROR = [RespuestaErrorDoc, ErrorValidacionDoc, RespuestaErrorValidacionDoc, RespuestaCambioClavePendienteDoc, RespuestaCredencialesIncorrectasDoc, RespuestaCuentaBloqueadaDoc];
