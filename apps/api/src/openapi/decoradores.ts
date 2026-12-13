import { applyDecorators, SetMetadata, type Type } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiExtraModels, ApiParam, ApiResponse, getSchemaPath, type SchemaObject } from '@nestjs/swagger';
import { DURACION_BLOQUEO_MS, MAX_INTENTOS } from '../acceso/intentos-desconocidos.service';
import { MAXIMO_BYTES_ARCHIVO, MAXIMO_BYTES_ENVIO } from '../evidencias/subida-evidencias.interceptor';
import { RespuestaCuentaBloqueadaDoc, RespuestaErrorDoc, RespuestaErrorValidacionDoc } from './esquemas';

/** Metadato con el DTO que valida el campo JSON de una subida multipart; lo lee la prueba del documento. */
export const CLAVE_DTO_MULTIPART = 'ipss:openapi:dto-multipart';

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Cuerpo binario: archivos que se suben o se descargan. */
export const BINARIO: SchemaObject = { type: 'string', format: 'binary' };

// Los topes salen de las mismas constantes que aplica el interceptor: el archivo en MiB y el envío en MB decimales, como sus mensajes.
const MB_POR_ARCHIVO = MAXIMO_BYTES_ARCHIVO / (1024 * 1024);
const MB_POR_ENVIO = MAXIMO_BYTES_ENVIO / (1000 * 1000);

const minutos = (ms: number): number => ms / 60_000;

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
      description: `${descripcion} El campo \`datos\` es un texto JSON con la forma de ${dto.name}. Cada archivo pesa como máximo ${MB_POR_ARCHIVO} MB y el envío completo, ${MB_POR_ENVIO} MB.`,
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

const mensajeLimitePorIp = (limite: number, ventanaMs: number): string =>
  `Más de ${limite} solicitudes desde esta conexión en ${minutos(ventanaMs)} minutos (límite por IP, distinto del bloqueo de la cuenta).`;

/** 429 del límite por IP de las rutas de acceso (LimitePorIpGuard), con el límite y la ventana que declara la ruta en @Throttle. */
export const LimitePorIpDocumentado = (limite: number, ventanaMs: number): MethodDecorator => RespuestaDeError(429, mensajeLimitePorIp(limite, ventanaMs));

/** 429 de las rutas que verifican una contraseña: la cuenta bloqueada o el límite por IP. */
export function BloqueoOLimiteDocumentado(limite: number, ventanaMs: number): MethodDecorator {
  return ApiResponse({
    status: 429,
    description: `La cuenta quedó bloqueada ${minutos(DURACION_BLOQUEO_MS)} minutos tras ${MAX_INTENTOS} intentos fallidos (\`bloqueadoHasta\` y cabecera Retry-After), o bien: ${mensajeLimitePorIp(limite, ventanaMs)}`,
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
    RespuestaDeError(413, `Un archivo supera los ${MB_POR_ARCHIVO} MB o el envío completo, los ${MB_POR_ENVIO} MB.`),
  );
}

/** Parámetro `:id` de la ruta: un UUID. */
export function ParametroId(descripcion: string): MethodDecorator {
  return ApiParam({ name: 'id', format: 'uuid', description: descripcion });
}
