import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { INestApplication, Type } from '@nestjs/common';
import { MetadataScanner, ModulesContainer, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, getSchemaPath, SwaggerModule, type OpenAPIObject, type OperationObject, type ReferenceObject, type ResponseObject, type SchemaObject } from '@nestjs/swagger';
import { COOKIE_ACCESO } from '../acceso/cookies';
import { CLAVE_ADMITE_CLAVE_TEMPORAL, CLAVE_CON_SESION, CLAVE_PUBLICA, CLAVE_ROLES, CLAVE_SOLO_ADMINISTRADOR, TODOS_LOS_ROLES } from '../acceso/roles';
import { DURACION_ACCESO_SEGUNDOS } from '../acceso/tokens.service';
import { configurarApp } from '../app';
import { AppModule } from '../app.module';
import { CONFIGURACION, type Configuracion } from '../configuracion';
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
  /** Cualquier cuenta con sesión, con o sin rol (ADR 0028). */
  conSesion: boolean;
  /** Solo cuentas con permiso de administración (ADR 0028). */
  soloAdministrador: boolean;
  roles: readonly Rol[];
  admiteClaveTemporal: boolean;
}

function json(esquema: SchemaObject | ReferenceObject): ResponseObject['content'] {
  return { 'application/json': { schema: esquema } };
}

const ref = (modelo: Type): ReferenceObject => ({ $ref: getSchemaPath(modelo) });

type Esquema = SchemaObject | ReferenceObject;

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
          conSesion: leer(CLAVE_CON_SESION) === true,
          soloAdministrador: leer(CLAVE_SOLO_ADMINISTRADOR) === true,
          roles: Array.isArray(roles) ? (roles as Rol[]) : [],
          admiteClaveTemporal: leer(CLAVE_ADMITE_CLAVE_TEMPORAL) === true,
        });
      }
    }
  }
  return accesos;
}

/**
 * Suma a la respuesta `estado` los motivos y esquemas que deduce el documento, después de los que la ruta declara ella
 * misma: así una descripción propia (un 401 o un 403 particular) se conserva en vez de quedar sobrescrita.
 */
export function fusionarRespuesta(respuestas: OperationObject['responses'], estado: string, motivos: string[], esquemas: Esquema[]): void {
  const propia = respuestas[estado] as ResponseObject | undefined;
  const esquemaPropio = propia?.content?.['application/json']?.schema;
  const descripciones = [...(propia === undefined ? [] : [propia.description]), ...motivos];
  if (descripciones.length === 0) return;
  const unicos: Esquema[] = [];
  for (const esquema of [...(esquemaPropio === undefined ? [] : [esquemaPropio]), ...esquemas]) {
    if (!unicos.some((otro) => JSON.stringify(otro) === JSON.stringify(esquema))) unicos.push(esquema);
  }
  const [unico] = unicos;
  respuestas[estado] = {
    description: descripciones.join(' '),
    ...(unico === undefined ? {} : { content: json(unicos.length === 1 ? unico : { oneOf: unicos }) }),
  };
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
  fusionarRespuesta(respuestas, '401', ['Sin sesión, o la sesión venció o se cerró.'], [ref(RespuestaErrorDoc)]);

  const motivos: string[] = [];
  const esquemas: Esquema[] = [];
  if (acceso.soloAdministrador) {
    motivos.push('La cuenta no tiene permiso de administración.');
    esquemas.push(ref(RespuestaErrorDoc));
  } else if (!acceso.conSesion) {
    // Una ruta con @Roles rechaza también a la cuenta sin rol, que solo administra cuentas.
    motivos.push(
      TODOS_LOS_ROLES.every((rol) => acceso.roles.includes(rol))
        ? 'La cuenta no tiene rol de trabajo: solo administra cuentas.'
        : `El rol no tiene permiso para esta acción (admite: ${acceso.roles.join(', ')}); una cuenta sin rol tampoco.`,
    );
    esquemas.push(ref(RespuestaErrorDoc));
  }
  if (!acceso.admiteClaveTemporal) {
    motivos.push('La cuenta debe cambiar su contraseña temporal (`codigo`: CAMBIO_DE_CLAVE_PENDIENTE).');
    esquemas.push(ref(RespuestaCambioClavePendienteDoc));
  }
  fusionarRespuesta(respuestas, '403', motivos, esquemas);
}

/** Arma el documento OpenAPI 3 a partir de los controladores y DTO de la app. No consulta la base ni abre puertos. */
async function construirDocumentoOpenApi(app: INestApplication): Promise<OpenAPIObject> {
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
    .addCookieAuth(COOKIE_ACCESO, { type: 'apiKey', in: 'cookie', name: COOKIE_ACCESO, description: `JWT de acceso de ${DURACION_ACCESO_SEGUNDOS / 60} minutos, emitido por POST /acceso/ingresar y renovado por POST /acceso/renovar.` }, ESQUEMA_SESION)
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
function serializarDocumentoOpenApi(documento: OpenAPIObject): string {
  return `${JSON.stringify(ordenarClaves(documento), null, 2)}\n`;
}

// El documento sale solo de los decoradores, pero ConfiguracionModule exige estas variables al crear los proveedores.
// Son de relleno: la app no se inicia, no escucha ni se conecta a ninguna base. Multer crea su carpeta de entrantes
// al instanciar los interceptores, por eso las evidencias apuntan fuera del repositorio.
const ENTORNO_DE_RELLENO: Readonly<Record<string, string>> = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://documentacion@127.0.0.1:1/sin-conexion',
  JWT_SECRETO: 'solo-para-armar-el-documento-openapi-sin-uso',
  DIRECTORIO_EVIDENCIAS: join(tmpdir(), 'ipss-documentacion-openapi'),
};

/**
 * Único camino para generar el documento: lo usan `npm run openapi` y la prueba que lo compara con docs/openapi.json,
 * así que no pueden apartarse. Crea la app como main.ts (AppModule y configurarApp), sin iniciarla, y devuelve el JSON.
 */
export async function generarDocumentoOpenApi(): Promise<string> {
  const anterior = Object.keys(ENTORNO_DE_RELLENO).map((clave) => [clave, process.env[clave]] as const);
  Object.assign(process.env, ENTORNO_DE_RELLENO);
  let app: NestExpressApplication;
  try {
    app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'], abortOnError: false });
  } finally {
    // La configuración se leyó al crear los proveedores: el entorno vuelve a como estaba.
    for (const [clave, valor] of anterior) {
      if (valor === undefined) Reflect.deleteProperty(process.env, clave);
      else process.env[clave] = valor;
    }
  }
  try {
    configurarApp(app, app.get<Configuracion>(CONFIGURACION));
    return serializarDocumentoOpenApi(await construirDocumentoOpenApi(app));
  } finally {
    await app.close();
  }
}
