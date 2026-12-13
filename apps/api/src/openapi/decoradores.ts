import { applyDecorators, SetMetadata, type Type } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiExtraModels, ApiParam, ApiResponse, getSchemaPath, type SchemaObject } from '@nestjs/swagger';
import { RespuestaCuentaBloqueadaDoc, RespuestaErrorDoc, RespuestaErrorValidacionDoc } from './esquemas';

/** Metadato con el DTO que valida el campo JSON de una subida multipart; lo lee la prueba del documento. */
export const CLAVE_DTO_MULTIPART = 'ipss:openapi:dto-multipart';

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Cuerpo binario: archivos que se suben o se descargan. */
export const BINARIO: SchemaObject = { type: 'string', format: 'binary' };

interface ArchivoMultipart {
  nombre: string;
  descripcion: string;
  obligatorio: boolean;
  /** 1 es un solo archivo; más de 1, una lista. */
  maximo: number;
}

interface OpcionesMultipart {
  /** DTO con que el servicio valida el campo `datos` después de leer el JSON. */
  dto: Type;
  descripcion: string;
  archivos: ArchivoMultipart[];
}

/**
 * Cuerpo multipart/form-data de las subidas: el campo `datos` es texto JSON validado por `dto` dentro del servicio
 * (el handler lo recibe como texto), y cada archivo es binario. El documento no puede deducirlo del handler.
 */
export function CuerpoMultipart({ dto, descripcion, archivos }: OpcionesMultipart): MethodDecorator {
  const propiedades: Record<string, SchemaObject | { $ref: string }> = { datos: { $ref: getSchemaPath(dto) } };
  for (const archivo of archivos) {
    propiedades[archivo.nombre] = archivo.maximo === 1 ? { ...BINARIO, description: archivo.descripcion } : { type: 'array', items: BINARIO, maxItems: archivo.maximo, description: archivo.descripcion };
  }
  return applyDecorators(
    ApiConsumes('multipart/form-data'),
    ApiExtraModels(dto),
    ApiBody({
      required: true,
      description: `${descripcion} El campo \`datos\` es un texto JSON con la forma de ${dto.name}. Cada archivo pesa como máximo 20 MB y el envío completo, 100 MB.`,
      schema: { type: 'object', required: ['datos', ...archivos.filter((a) => a.obligatorio).map((a) => a.nombre)], properties: propiedades },
      encoding: { datos: { contentType: 'application/json' } },
    }),
    SetMetadata(CLAVE_DTO_MULTIPART, dto),
  );
}

/** Respuesta de error con el cuerpo común (`statusCode`, `message`, `idPeticion`). */
export function RespuestaDeError(estado: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500, descripcion: string): MethodDecorator {
  return ApiResponse({ status: estado, description: descripcion, type: RespuestaErrorDoc });
}

const MENSAJE_LIMITE_POR_IP = 'Demasiados intentos desde esta conexión en 15 minutos (límite por IP, distinto del bloqueo de la cuenta).';

/** 429 del límite por IP de las rutas de acceso (LimitePorIpGuard). */
export const LimitePorIpDocumentado = (): MethodDecorator => RespuestaDeError(429, MENSAJE_LIMITE_POR_IP);

/** 429 de las rutas que verifican una contraseña: la cuenta bloqueada o el límite por IP. */
export function BloqueoOLimiteDocumentado(): MethodDecorator {
  return ApiResponse({
    status: 429,
    description: `La cuenta quedó bloqueada 15 minutos tras cinco intentos fallidos (\`bloqueadoHasta\` y cabecera Retry-After), o bien: ${MENSAJE_LIMITE_POR_IP}`,
    schema: { oneOf: [{ $ref: getSchemaPath(RespuestaCuentaBloqueadaDoc) }, { $ref: getSchemaPath(RespuestaErrorDoc) }] },
  });
}

/** 400 que puede venir por campo (`errores`) o con solo `message` (un límite de la subida, un resultado demasiado grande). */
export function DatosInvalidosOLimite(descripcion: string): MethodDecorator {
  return ApiResponse({ status: 400, description: descripcion, schema: { oneOf: [{ $ref: getSchemaPath(RespuestaErrorValidacionDoc) }, { $ref: getSchemaPath(RespuestaErrorDoc) }] } });
}

/** Errores propios de toda subida multipart: datos o archivos inválidos y el peso. */
export function ErroresDeSubida(): MethodDecorator {
  return applyDecorators(
    DatosInvalidosOLimite('Datos o archivos inválidos: un mensaje por campo en `errores` (incluidos `datos` y cada archivo), o un límite de la subida, como un campo o un archivo de más (solo `message`).'),
    RespuestaDeError(413, 'Un archivo supera los 20 MB o el envío completo, los 100 MB.'),
  );
}

/** Parámetro `:id` de la ruta: un UUID. */
export function ParametroId(descripcion: string): MethodDecorator {
  return ApiParam({ name: 'id', format: 'uuid', description: descripcion });
}
