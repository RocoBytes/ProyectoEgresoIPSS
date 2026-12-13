import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { generarDocumentoOpenApi, RUTA_DOCUMENTO_OPENAPI } from '../openapi/documento';

// `npm run openapi`: escribe docs/openapi.json (ADR 0026). La prueba test/openapi.e2e-spec.ts arma el documento por
// la misma función y falla si el archivo quedó desactualizado.
async function generar(): Promise<void> {
  await writeFile(RUTA_DOCUMENTO_OPENAPI, await generarDocumentoOpenApi(), 'utf8');
  console.log(`Documento OpenAPI escrito en ${relative(resolve(RUTA_DOCUMENTO_OPENAPI, '..', '..'), RUTA_DOCUMENTO_OPENAPI)}`);
}

generar().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
