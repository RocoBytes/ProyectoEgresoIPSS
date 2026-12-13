import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication, Type } from '@nestjs/common';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { DocumentBuilder, getSchemaPath, SwaggerModule, type OpenAPIObject, type OperationObject, type ReferenceObject, type ResponseObject, type SchemaObject } from '@nestjs/swagger';
import { COOKIE_ACCESO } from '../acceso/cookies';
import { CLAVE_ADMITE_CLAVE_TEMPORAL, CLAVE_PUBLICA, CLAVE_ROLES, TODOS_LOS_ROLES } from '../acceso/roles';
import type { Rol } from '../generated/prisma/enums';
import { ESQUEMAS_DE_ERROR, RespuestaCambioClavePendienteDoc, RespuestaErrorDoc, RespuestaErrorValidacionDoc } from './esquemas';

/** Nombre del esquema de seguridad: la cookie httpOnly con el JWT de acceso (ADR 0009). */
export const ESQUEMA_SESION = 'cookieAcceso';

// Igual desde src/openapi (pruebas) que desde dist/openapi (`npm run openapi`): cuatro niveles hasta la raíz del repositorio.
export const RUTA_DOCUMENTO_OPENAPI = resolve(__dirname, '..', '..', '..', '..', 'docs', 'openapi.json');
const RUTA_PAQUETE_API = resolve(__dirname, '..', '..', 'package.json');

const METODOS_HTTP = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

interface Acceso {
  publica: boolean;
  roles: readonly Rol[];
  admiteClaveTemporal: boolean;
}

function json(esquema: SchemaObject | ReferenceObject): ResponseObject['content'] {
  return { 'application/json': { schema: esquema } };
}

const ref = (modelo: Type): ReferenceObject => ({ $ref: getSchemaPath(modelo) });

/**
 * Lo que exige cada handler, leído de los mismos metadatos que usan los guards (@Publica, @Roles,
 * @AdmiteClaveTemporal). Así la seguridad del documento no se puede apartar de la que se aplica.
 */
function accesoPorOperacion(app: INestApplication): Map<string, Acceso> {
  const escaner = new MetadataScanner();
  const accesos = new Map<string, Acceso>();
  for (const modulo of app.get(ModulesContainer).values()) {
    for (const envoltorio of modulo.controllers.values()) {
      const controlador = envoltorio.metatype as Type | null;
      if (controlador === null) continue;
      const prototipo = controlador.prototype as Record<string, unknown>;
      for (const handler of escaner.getAllMethodNames(prototipo)) {
        const funcion = prototipo[handler];
        if (typeof funcion !== 'function') continue;
        const leer = (clave: string): unknown => (Reflect.getMetadata(clave, funcion) as unknown) ?? Reflect.getMetadata(clave, controlador);
        const roles = leer(CLAVE_ROLES);
        accesos.set(`${controlador.name}_${handler}`, {
          publica: leer(CLAVE_PUBLICA) === true,
          roles: Array.isArray(roles) ? (roles as Rol[]) : [],
          admiteClaveTemporal: leer(CLAVE_ADMITE_CLAVE_TEMPORAL) === true,
        });
      }
    }
  }
  return accesos;
}

function completarOperacion(operacion: OperationObject, acceso: Acceso): void {
  const respuestas = operacion.responses;
  // Lo que se valida con un DTO (cuerpo o consulta) responde 400 con un error por campo, salvo que la ruta lo describa ella misma.
  const tieneConsulta = (operacion.parameters ?? []).some((p) => 'in' in p && p.in === 'query');
  if ((operacion.requestBody !== undefined || tieneConsulta) && respuestas['400'] === undefined) {
    respuestas['400'] = { description: 'Datos inválidos: un mensaje por campo en `errores`.', content: json(ref(RespuestaErrorValidacionDoc)) };
  }
  if (acceso.publica) {
    operacion.security = [];
    return;
  }
  operacion.security = [{ [ESQUEMA_SESION]: [] }];
  respuestas['401'] = { description: 'Sin sesión, o la sesión venció o se cerró.', content: json(ref(RespuestaErrorDoc)) };

  const motivos: string[] = [];
  const modelos: Type[] = [];
  const propio = respuestas['403'] as ResponseObject | undefined;
  if (propio !== undefined) {
    motivos.push(propio.description);
    modelos.push(RespuestaErrorDoc);
  }
  const todosLosRoles = TODOS_LOS_ROLES.every((rol) => acceso.roles.includes(rol));
  if (!todosLosRoles) {
    motivos.push(`El rol no tiene permiso para esta acción (admite: ${acceso.roles.join(', ')}).`);
    if (!modelos.includes(RespuestaErrorDoc)) modelos.push(RespuestaErrorDoc);
  }
  if (!acceso.admiteClaveTemporal) {
    motivos.push('La cuenta debe cambiar su contraseña temporal (`codigo`: CAMBIO_DE_CLAVE_PENDIENTE).');
    modelos.push(RespuestaCambioClavePendienteDoc);
  }
  if (motivos.length === 0) return;
  const [unico] = modelos;
  respuestas['403'] = { description: motivos.join(' '), content: json(modelos.length === 1 && unico !== undefined ? ref(unico) : { oneOf: modelos.map(ref) }) };
}

/** Arma el documento OpenAPI 3 a partir de los controladores y DTO de la app. No consulta la base ni abre puertos. */
export async function construirDocumentoOpenApi(app: INestApplication): Promise<OpenAPIObject> {
  const { version } = JSON.parse(await readFile(RUTA_PAQUETE_API, 'utf8')) as { version: string };
  const base = new DocumentBuilder()
    .setTitle('API de la plataforma de validación del perfil de egreso')
    .setDescription(
      'API interna del IPSS para registrar las reuniones de retroalimentación curricular y los ajustes de cada carrera. ' +
        'Las rutas con sesión se autentican con la cookie httpOnly del JWT de acceso; el ingreso, la renovación, la salida y la salud son públicos. ' +
        'Los errores traen `statusCode`, `message` en español e `idPeticion`.',
    )
    .setVersion(version)
    .addServer('/api', 'Prefijo de todas las rutas de la API.')
    .addCookieAuth(COOKIE_ACCESO, { type: 'apiKey', in: 'cookie', name: COOKIE_ACCESO, description: 'JWT de acceso de 15 minutos, emitido por POST /acceso/ingresar y renovado por POST /acceso/renovar.' }, ESQUEMA_SESION)
    .build();
  const documento = SwaggerModule.createDocument(app, base, {
    // Las rutas se escriben sin `/api`: ese prefijo es el servidor declarado arriba.
    ignoreGlobalPrefix: true,
    extraModels: ESQUEMAS_DE_ERROR,
    operationIdFactory: (controlador, metodo) => `${controlador}_${metodo}`,
  });

  const accesos = accesoPorOperacion(app);
  for (const item of Object.values(documento.paths)) {
    for (const metodo of METODOS_HTTP) {
      const operacion = item[metodo];
      if (operacion === undefined) continue;
      const acceso = operacion.operationId === undefined ? undefined : accesos.get(operacion.operationId);
      if (acceso === undefined) throw new Error(`La operación ${operacion.operationId ?? metodo} no corresponde a ningún handler`);
      completarOperacion(operacion, acceso);
    }
  }
  return documento;
}

function ordenarClaves(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenarClaves);
  if (typeof valor !== 'object' || valor === null) return valor;
  return Object.fromEntries(
    Object.keys(valor)
      .sort()
      .map((clave) => [clave, ordenarClaves((valor as Record<string, unknown>)[clave])]),
  );
}

/** JSON con las claves ordenadas y salto de línea final: generar dos veces seguidas no deja diferencias en git. */
export function serializarDocumentoOpenApi(documento: OpenAPIObject): string {
  return `${JSON.stringify(ordenarClaves(documento), null, 2)}\n`;
}
