import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { ALMACENAMIENTO_EVIDENCIAS, type AlmacenamientoEvidencias } from '../src/evidencias/almacenamiento';
import { type AppDePruebas, conMigrador, levantarApp } from './ayudas/acceso';
import { type Escenario, PDF, cookiesDeUsuario, crearEscenario, llamar } from './ayudas/escenario';

interface Errores { message: string }

describe('GET /api/evidencias/:id/descarga y límites de la subida multipart', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let dir: string;
  let cSec: Record<string, string>;
  let cCal: Record<string, string>;

  const crearEvidencia = async (nombre: string, contenido: Buffer, mime: string): Promise<{ id: string; ruta: string }> => {
    const ruta = randomUUID();
    await writeFile(join(dir, ruta), contenido);
    const sha256 = createHash('sha256').update(contenido).digest('hex');
    const id = await conMigrador(async (c) => (await c.query<{ id: string }>(
      'INSERT INTO evidencia (nombre_original, mime, tamano, sha256, ruta, subido_por) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [nombre, mime, contenido.length, sha256, ruta, e.calidad.id],
    )).rows[0]?.id ?? '');
    return { id, ruta };
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ipss-evidencias-'));
    ap = await levantarApp([], dir);
    e = await crearEscenario();
    [cSec, cCal] = await Promise.all([cookiesDeUsuario(ap, e.sectorial), cookiesDeUsuario(ap, e.calidad)]);
  });
  afterAll(async () => {
    await ap.app.close();
    await rm(dir, { recursive: true, force: true });
  });

  describe('descarga', () => {
    let evidencia: { id: string; ruta: string };
    beforeAll(async () => {
      evidencia = await crearEvidencia('Acta comité Ñuñoa.pdf', PDF, 'application/pdf');
    });

    it('entrega los bytes con las cabeceras de seguridad y el nombre con acentos', async () => {
      const r = await llamar(ap.url, 'GET', `/api/evidencias/${evidencia.id}/descarga`, { cookies: cCal });
      expect(r.estado).toBe(200);
      expect(r.bytes.equals(PDF)).toBe(true);
      expect(r.cabeceras.get('content-type')).toBe('application/pdf');
      expect(r.cabeceras.get('content-disposition')).toBe(`attachment; filename="Acta comit_ _u_oa.pdf"; filename*=UTF-8''${encodeURIComponent('Acta comité Ñuñoa.pdf')}`);
      expect(r.cabeceras.get('x-content-type-options')).toBe('nosniff');
      expect(r.cabeceras.get('content-security-policy')).toBe("sandbox; default-src 'none'");
      expect(r.cabeceras.get('cache-control')).toBe('private, no-store');
    });

    it('sin sesión: 401; id inexistente: 404; id mal formado: 400', async () => {
      expect((await llamar(ap.url, 'GET', `/api/evidencias/${evidencia.id}/descarga`)).estado).toBe(401);
      expect((await llamar(ap.url, 'GET', `/api/evidencias/${randomUUID()}/descarga`, { cookies: cCal })).estado).toBe(404);
      expect((await llamar(ap.url, 'GET', '/api/evidencias/no-es-uuid/descarga', { cookies: cCal })).estado).toBe(400);
    });

    it('si el envío falla tras las cabeceras, se corta la conexión y la API sigue viva', async () => {
      const almacenamiento = ap.app.get<AlmacenamientoEvidencias>(ALMACENAMIENTO_EVIDENCIAS);
      const real = almacenamiento.abrir.bind(almacenamiento);
      const espia = jest.spyOn(almacenamiento, 'abrir').mockImplementationOnce(async (r) => {
        const manejador = await real(r);
        const original = manejador.createReadStream.bind(manejador);
        let llamadas = 0;
        // La primera lectura (hash) es la real; la del envío falla como si el disco se cayera a mitad de camino.
        manejador.createReadStream = ((opciones?: Parameters<typeof original>[0]) => (++llamadas === 2 ? new Readable({ read() { this.destroy(new Error('fallo de disco')); } }) : original(opciones))) as typeof manejador.createReadStream;
        return manejador;
      });
      await expect(llamar(ap.url, 'GET', `/api/evidencias/${evidencia.id}/descarga`, { cookies: cSec })).rejects.toThrow();
      espia.mockRestore();
      expect((await llamar(ap.url, 'GET', `/api/evidencias/${evidencia.id}/descarga`, { cookies: cSec })).estado).toBe(200);
    });

    it('un archivo alterado en disco da 500 con el mensaje y no se entrega', async () => {
      const alterada = await crearEvidencia('alterada.pdf', PDF, 'application/pdf');
      await writeFile(join(dir, alterada.ruta), Buffer.concat([PDF, Buffer.from('alterado')]));
      const r = await llamar(ap.url, 'GET', `/api/evidencias/${alterada.id}/descarga`, { cookies: cCal });
      expect(r.estado).toBe(500);
      expect(r.cuerpo).toMatchObject({ message: 'La evidencia está dañada; avisa al administrador del sistema.' });
    });
  });

  describe('límites compartidos de la subida multipart (ruta de mallas)', () => {
    it('un archivo en un campo ajeno responde 400 en español y no deja temporales en `.entrantes`', async () => {
      const f = new FormData();
      f.append('datos', JSON.stringify({ carreraId: e.carreraA, anio: 2024, vigenteDesde: '2024-03-01' }));
      f.append('otro', new Blob([new Uint8Array(PDF)], { type: 'application/pdf' }), 'otro.pdf');
      const r = await fetch(`${ap.url}/api/mallas`, { method: 'POST', headers: { cookie: Object.entries(cSec).map(([n, v]) => `${n}=${v}`).join('; '), 'x-forwarded-for': '10.8.2.2' }, body: f });
      expect(r.status).toBe(400);
      expect(((await r.json()) as Errores).message).toBe('La solicitud trae un archivo que no corresponde.');
      expect(await readdir(join(dir, '.entrantes'))).toEqual([]);
    });

    it('rechaza con 413 y mensaje claro un Content-Length mayor a 100 MB sin esperar el cuerpo', async () => {
      // fetch no deja falsear Content-Length: se usa node:http y no se envía ningún byte del cuerpo.
      const { estado, cuerpo } = await new Promise<{ estado: number; cuerpo: string }>((resolver, rechazar) => {
        const peticion = request(
          `${ap.url}/api/mallas`,
          {
            method: 'POST',
            headers: {
              cookie: Object.entries(cSec).map(([n, v]) => `${n}=${v}`).join('; '),
              'content-type': 'multipart/form-data; boundary=limite',
              'content-length': '100000001',
              'x-forwarded-for': '10.8.0.1',
            },
          },
          (respuesta) => {
            const partes: Buffer[] = [];
            respuesta.on('data', (parte: Buffer) => partes.push(parte));
            respuesta.on('end', () => {
              resolver({ estado: respuesta.statusCode ?? 0, cuerpo: Buffer.concat(partes).toString('utf8') });
              peticion.destroy();
            });
          },
        );
        peticion.on('error', rechazar);
        peticion.flushHeaders();
      });
      expect(estado).toBe(413);
      expect((JSON.parse(cuerpo) as Errores).message).toBe('El envío supera los 100 MB en total. Adjunta menos fotos o reduce su tamaño.');
      expect(await readdir(join(dir, '.entrantes'))).toEqual([]);
    });
  });
});
