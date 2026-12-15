import { expect, test } from '@playwright/test';

// index.html no lleva hash en el nombre: si el navegador la guarda por su cuenta (caché heurístico), después de un
// despliegue sigue cargando el código anterior durante horas. Pasó el 15-12-2026 al instalar v1.3.0. Los archivos
// de /assets sí llevan el hash de su contenido y se guardan un año.
test('la página de entrada se revalida en cada visita y los archivos con hash quedan en caché', async ({ request }) => {
  for (const ruta of ['/', '/usuarios', '/registros?estado=ABIERTO']) {
    const respuesta = await request.get(ruta);
    expect(respuesta.status()).toBe(200);
    expect([ruta, respuesta.headers()['cache-control']]).toEqual([ruta, 'no-cache']);
  }

  const html = await (await request.get('/')).text();
  const activo = /\/assets\/[^"]+\.js/.exec(html)?.[0];
  if (activo === undefined) throw new Error('index.html no referencia ningún script de /assets');
  const respuesta = await request.get(activo);
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});
