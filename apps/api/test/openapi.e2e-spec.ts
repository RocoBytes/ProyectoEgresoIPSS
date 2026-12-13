import { readFile } from 'node:fs/promises';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { getMetadataStorage, ValidationTypes } from 'class-validator';
import { CLAVE_PUBLICA } from '../src/acceso/roles';
import { configurarApp } from '../src/app';
import { AppModule } from '../src/app.module';
import { CONFIGURACION, type Configuracion } from '../src/configuracion';
import { CLAVE_DTO_MULTIPART } from '../src/openapi/decoradores';
import { construirDocumentoOpenApi, ESQUEMA_SESION, RUTA_DOCUMENTO_OPENAPI, serializarDocumentoOpenApi } from '../src/openapi/documento';
import { DIRECTORIO_EVIDENCIAS_PRUEBAS, JWT_SECRETO_PRUEBAS, URL_API } from './ayudas/acceso';

// Lo justo del documento que leen estas pruebas; el resto se ignora.
interface Referencia {
  $ref?: string;
  items?: Referencia;
}
interface Esquema extends Referencia {
  properties?: Record<string, Referencia>;
  required?: string[];
}
interface Operacion {
  requestBody?: { content: Record<string, { schema: Esquema }> };
  responses: Record<string, unknown>;
  security?: Array<Record<string, string[]>>;
}
interface Documento {
  paths: Record<string, Record<string, Operacion>>;
  components: { schemas: Record<string, Esquema> };
}

interface Ruta {
  controlador: Type;
  handler: string;
  metodo: string;
  ruta: string;
}

const config: Configuracion = { urlBaseDeDatos: URL_API, puerto: 0, host: '127.0.0.1', saltosProxy: 1, jwtSecreto: JWT_SECRETO_PRUEBAS, directorioEvidencias: DIRECTORIO_EVIDENCIAS_PRUEBAS };

/** Ruta OpenAPI de un handler: controlador + método, sin el prefijo global y con `{id}` en vez de `:id`. */
function rutaOpenApi(...partes: unknown[]): string {
  const tramos = partes.flatMap((p) => (typeof p === 'string' ? p.split('/') : [])).filter((t) => t !== '');
  return `/${tramos.map((t) => (t.startsWith(':') ? `{${t.slice(1)}}` : t)).join('/')}`;
}

// Las rutas salen del enrutador de Nest y no de una lista escrita a mano: una ruta nueva entra sola en la prueba.
function rutasDeLaApp(descubrimiento: DiscoveryService): Ruta[] {
  const escaner = new MetadataScanner();
  const rutas: Ruta[] = [];
  for (const envoltorio of descubrimiento.getControllers()) {
    const controlador = envoltorio.metatype as Type | null;
    if (controlador === null) continue;
    const prototipo = controlador.prototype as Record<string, unknown>;
    for (const handler of escaner.getAllMethodNames(prototipo)) {
      const funcion = prototipo[handler];
      if (typeof funcion !== 'function') continue;
      const ruta: unknown = Reflect.getMetadata(PATH_METADATA, funcion);
      const metodo: unknown = Reflect.getMetadata(METHOD_METADATA, funcion);
      const nombreMetodo = typeof metodo === 'number' ? RequestMethod[metodo] : undefined;
      if (ruta === undefined || nombreMetodo === undefined) continue;
      rutas.push({ controlador, handler, metodo: nombreMetodo.toLowerCase(), ruta: rutaOpenApi(Reflect.getMetadata(PATH_METADATA, controlador), ruta) });
    }
  }
  return rutas;
}

/** Cuerpos de una ruta: `@Body()` completo (JSON con su DTO) o `@Body('campo')` (multipart con el DTO declarado aparte). */
function cuerposDe({ controlador, handler }: Ruta): Array<{ campo: string | undefined; dto: unknown }> {
  const argumentos = (Reflect.getMetadata(ROUTE_ARGS_METADATA, controlador, handler) ?? {}) as Record<string, { index: number; data?: unknown }>;
  const prototipo = controlador.prototype as Record<string, object>;
  const tipos = (Reflect.getMetadata('design:paramtypes', prototipo, handler) ?? []) as unknown[];
  return Object.entries(argumentos)
    .filter(([clave]) => clave.split(':')[0] === String(RouteParamtypes.BODY))
    .map(([, argumento]) =>
      typeof argumento.data === 'string'
        ? { campo: argumento.data, dto: Reflect.getMetadata(CLAVE_DTO_MULTIPART, prototipo[handler] ?? {}) as unknown }
        : { campo: undefined, dto: tipos[argumento.index] },
    );
}

/** Propiedades validadas del DTO; son obligatorias las que no llevan @IsOptional ni @ValidateIf. */
function camposDe(dto: Type): { todos: string[]; obligatorios: string[]; anidados: string[] } {
  const metadatos = getMetadataStorage().getTargetValidationMetadatas(dto, '', true, false);
  const todos = [...new Set(metadatos.map((m) => m.propertyName))].sort();
  const condicionales = new Set(metadatos.filter((m) => m.type === ValidationTypes.CONDITIONAL_VALIDATION).map((m) => m.propertyName));
  const anidados = [...new Set(metadatos.filter((m) => m.type === ValidationTypes.NESTED_VALIDATION).map((m) => m.propertyName))];
  return { todos, obligatorios: todos.filter((p) => !condicionales.has(p)), anidados };
}

/** Clase del DTO anidado, tal como la resuelve class-transformer con @Type al validar. */
function claseAnidada(dto: Type, propiedad: string): Type {
  const instancia = plainToInstance(dto, { [propiedad]: [{}] }) as Record<string, unknown>;
  const valor = instancia[propiedad];
  const elemento: unknown = Array.isArray(valor) ? valor[0] : valor;
  return (elemento as object).constructor as Type;
}

function verificarEsquema(documento: Documento, referencia: Referencia | undefined, dto: Type): void {
  expect(referencia?.$ref).toBe(`#/components/schemas/${dto.name}`);
  const esquema = documento.components.schemas[dto.name];
  const { todos, obligatorios, anidados } = camposDe(dto);
  expect({ dto: dto.name, propiedades: Object.keys(esquema?.properties ?? {}).sort() }).toEqual({ dto: dto.name, propiedades: todos });
  expect({ dto: dto.name, obligatorios: [...(esquema?.required ?? [])].sort() }).toEqual({ dto: dto.name, obligatorios });
  for (const propiedad of anidados) {
    const definicion = esquema?.properties?.[propiedad];
    verificarEsquema(documento, definicion?.items ?? definicion, claseAnidada(dto, propiedad));
  }
}

describe('OpenAPI (e2e)', () => {
  let app: NestExpressApplication;
  let rutas: Ruta[];
  let documento: Documento;
  let generado: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule, DiscoveryModule] })
      .overrideProvider(CONFIGURACION)
      .useValue(config)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app, config);
    rutas = rutasDeLaApp(app.get(DiscoveryService));
    generado = serializarDocumentoOpenApi(await construirDocumentoOpenApi(app));
    documento = JSON.parse(generado) as Documento;
  });
  afterAll(async () => {
    await app.close();
  });

  it('docs/openapi.json está al día con el código', async () => {
    const versionado = await readFile(RUTA_DOCUMENTO_OPENAPI, 'utf8').catch(() => undefined);
    if (versionado !== generado) {
      throw new Error('docs/openapi.json no coincide con lo que genera el código. Corre `npm run openapi` y versiona el archivo.');
    }
  });

  it('describe cada ruta de los controladores con su método, y ninguna más', () => {
    expect(rutas.length).toBeGreaterThan(0);
    const esperadas = rutas.map((r) => `${r.metodo} ${r.ruta}`).sort();
    const documentadas = Object.entries(documento.paths)
      .flatMap(([ruta, operaciones]) => Object.keys(operaciones).map((metodo) => `${metodo} ${ruta}`))
      .sort();
    expect(documentadas).toEqual(esperadas);
  });

  it('cada cuerpo de petición tiene el esquema de su DTO con sus campos obligatorios', () => {
    let cuerpos = 0;
    for (const ruta of rutas) {
      for (const { campo, dto } of cuerposDe(ruta)) {
        cuerpos += 1;
        const contenido = documento.paths[ruta.ruta]?.[ruta.metodo]?.requestBody?.content;
        if (campo === undefined) {
          verificarEsquema(documento, contenido?.['application/json']?.schema, dto as Type);
          continue;
        }
        // Multipart: el DTO valida el campo JSON dentro del servicio, así que la ruta lo declara con @CuerpoMultipart.
        expect({ ruta: `${ruta.metodo} ${ruta.ruta}`, declaraDto: typeof dto === 'function' }).toEqual({ ruta: `${ruta.metodo} ${ruta.ruta}`, declaraDto: true });
        const multipart = contenido?.['multipart/form-data']?.schema;
        expect(multipart?.required).toContain(campo);
        verificarEsquema(documento, multipart?.properties?.[campo], dto as Type);
      }
    }
    expect(cuerpos).toBeGreaterThan(0);
  });

  it('las rutas públicas no exigen sesión y las demás exigen la cookie de acceso y responden 401 sin ella', () => {
    for (const ruta of rutas) {
      const operacion = documento.paths[ruta.ruta]?.[ruta.metodo];
      const publica = Reflect.getMetadata(CLAVE_PUBLICA, (ruta.controlador.prototype as Record<string, object>)[ruta.handler] ?? {}) === true || Reflect.getMetadata(CLAVE_PUBLICA, ruta.controlador) === true;
      const nombre = `${ruta.metodo} ${ruta.ruta}`;
      expect({ nombre, security: operacion?.security }).toEqual({ nombre, security: publica ? [] : [{ [ESQUEMA_SESION]: [] }] });
      if (!publica) expect({ nombre, tiene401: operacion?.responses['401'] !== undefined }).toEqual({ nombre, tiene401: true });
    }
  });
});
