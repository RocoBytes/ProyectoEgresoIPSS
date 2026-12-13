import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { construirDocumentoOpenApi, RUTA_DOCUMENTO_OPENAPI, serializarDocumentoOpenApi } from '../openapi/documento';

// `npm run openapi`: escribe docs/openapi.json (ADR 0026). La prueba test/openapi.e2e-spec.ts falla si queda desactualizado.
async function generar(): Promise<void> {
  // El documento sale solo de los decoradores, pero el módulo de configuración exige estas variables al crear los
  // proveedores. Son de relleno: la app no se inicia, no escucha ni se conecta a ninguna base.
  Object.assign(process.env, {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://documentacion@127.0.0.1:1/sin-conexion',
    JWT_SECRETO: 'solo-para-armar-el-documento-openapi-sin-uso',
  });
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'], abortOnError: false });
  try {
    const texto = serializarDocumentoOpenApi(await construirDocumentoOpenApi(app));
    await writeFile(RUTA_DOCUMENTO_OPENAPI, texto, 'utf8');
    console.log(`Documento OpenAPI escrito en ${relative(resolve(RUTA_DOCUMENTO_OPENAPI, '..', '..'), RUTA_DOCUMENTO_OPENAPI)}`);
  } finally {
    await app.close();
  }
}

generar().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
