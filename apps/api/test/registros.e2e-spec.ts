import { randomUUID } from 'node:crypto';
import type { DetalleRegistro, RespuestaListadoRegistros } from '@ipss/shared';
import { hoyEnSantiago } from '../src/comun/fecha-texto';
import { type AppDePruebas, conMigrador, levantarApp } from './ayudas/acceso';
import { type Escenario, cookiesDeUsuario, crearEscenario, llamar, sumarDias } from './ayudas/escenario';

const DESC = 'Descripción de prueba con más de veinte caracteres';

interface OpcionesRegistro {
  reunion?: string | null;
  carrera: string;
  nivel: string;
  asignatura?: string | null;
  malla?: string | null;
  recurso?: string | null;
  retro: string;
  fechaSolicitud: string;
  comprometida?: string | null;
  procedencia?: string | null;
  tipo?: string | null;
  incorporacion?: boolean | null;
  resumen?: string | null;
}

describe('registros: listado, años, detalle y edición', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let hoy: string;
  let cSec: Record<string, string>;
  let cCar: Record<string, string>;
  let cCal: Record<string, string>;
  const ids: Record<string, string> = {};
  let reunionId: string;
  let reunion2: string;
  let unico: string;

  const reunion = (fecha: string, instancia: string) =>
    conMigrador(async (c) => (await c.query<{ id: string }>("INSERT INTO reunion (canal_id, fecha, instancia, participantes, creado_por) VALUES ($1, $2, $3, ARRAY['Ana','Luis'], $4) RETURNING id", [e.canal, fecha, instancia, e.sectorial.id])).rows[0]?.id ?? '');
  const reg = (o: OpcionesRegistro) =>
    conMigrador(async (c) => (await c.query<{ id: string }>(
      `INSERT INTO registro (reunion_id, carrera_id, nivel_impacto, asignatura_id, version_malla_id, recurso, retroalimentacion,
                             fecha_solicitud, fecha_comprometida, procedencia_id, tipo_modificacion_id, incorporacion, resumen_ajuste, actualizado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [o.reunion ?? null, o.carrera, o.nivel, o.asignatura ?? null, o.malla ?? null, o.recurso ?? null, o.retro,
        o.fechaSolicitud, o.comprometida ?? null, o.procedencia ?? null, o.tipo ?? null, o.incorporacion ?? null, o.resumen ?? null, e.sectorial.id],
    )).rows[0]?.id ?? '');
  const listar = async (q: string, cookies = cCal) => (await llamar<RespuestaListadoRegistros>(ap.url, 'GET', `/api/registros?${q}`, { cookies })).cuerpo;
  const idsDe = (r: RespuestaListadoRegistros) => r.filas.map((f) => f.id);

  beforeAll(async () => {
    ap = await levantarApp();
    e = await crearEscenario();
    hoy = hoyEnSantiago(ap.reloj);
    [cSec, cCar, cCal] = await Promise.all([cookiesDeUsuario(ap, e.sectorial), cookiesDeUsuario(ap, e.directorCarrera), cookiesDeUsuario(ap, e.calidad)]);
    unico = `Zq${randomUUID().slice(0, 6)}`;
    reunionId = await reunion('2025-03-10', `Comité ${unico}`);
    reunion2 = await reunion('2026-05-20', 'Consejo de empresas');
    ids['vencido'] = await reg({ reunion: reunionId, carrera: e.carreraA, nivel: 'ASIGNATURA', asignatura: e.asignaturaA, retro: `${DESC} ${unico}`, fechaSolicitud: '2025-03-10', comprometida: sumarDias(hoy, -1), procedencia: e.procedencia });
    ids['hoy'] = await reg({ reunion: reunionId, carrera: e.carreraA, nivel: 'RECURSO', asignatura: e.asignaturaA, recurso: `Guía ${unico}`, retro: DESC, fechaSolicitud: '2025-03-10', comprometida: hoy, procedencia: e.procedencia });
    ids['malla'] = await reg({ reunion: reunion2, carrera: e.carreraA, nivel: 'MALLA', malla: e.mallaA, retro: 'Detalle 100% literal_', fechaSolicitud: '2026-05-20', comprometida: sumarDias(hoy, 10) });
    ids['literal'] = await reg({ reunion: reunion2, carrera: e.carreraA2, nivel: 'PERFIL_INGRESO', retro: 'Ruta C:\\datos\\x con guion_bajo literal', fechaSolicitud: '2026-05-20', comprometida: sumarDias(hoy, 10) });
    ids['otra'] = await reg({ reunion: reunion2, carrera: e.carreraB, nivel: 'PERFIL_EGRESO', retro: DESC, fechaSolicitud: '2026-05-20', comprometida: sumarDias(hoy, 10) });
    ids['cerrado'] = await reg({ reunion: reunion2, carrera: e.carreraA, nivel: 'MODULO', asignatura: e.moduloA, retro: DESC, fechaSolicitud: '2026-05-20', comprometida: sumarDias(hoy, -20) });
    // Un ajuste nuevo: sin reunión, sin fecha comprometida, con procedencia y tipo.
    ids['sinReunion'] = await reg({ carrera: e.carreraA, nivel: 'ASIGNATURA', asignatura: e.asignaturaA, retro: `Ajuste sin reunión ${unico}`, fechaSolicitud: hoy, procedencia: e.procedencia, tipo: e.tipoModificacion, incorporacion: true, resumen: 'Resumen del ajuste nuevo' });
    await conMigrador(async (c) => {
      const ev = (await c.query<{ id: string }>("INSERT INTO evidencia (nombre_original, mime, tamano, sha256, ruta, subido_por) VALUES ('c.pdf','application/pdf',1,$1,$2,$3) RETURNING id", ['0'.repeat(64), randomUUID(), e.sectorial.id])).rows[0]?.id;
      await c.query("UPDATE registro SET estado='CERRADO', fecha_aplicacion=$2, evidencia_cierre_id=$3 WHERE id=$1", [ids['cerrado'], hoy, ev]);
    });
  });
  afterAll(() => ap.app.close());

  const filtroCarrera = () => `carreraId=${e.carreraA}`;

  it('filtra por carrera, sector, asignatura, procedencia, tipo y año de la fecha de solicitud', async () => {
    expect((await listar(filtroCarrera())).total).toBe(5);
    expect(idsDe(await listar(`sectorId=${e.sectorB}`))).toEqual([ids['otra']]);
    expect(idsDe(await listar(`${filtroCarrera()}&asignaturaId=${e.asignaturaA}`)).sort()).toEqual([ids['vencido'], ids['hoy'], ids['sinReunion']].sort());
    expect(idsDe(await listar(`procedenciaId=${e.procedencia}`)).sort()).toEqual([ids['vencido'], ids['hoy'], ids['sinReunion']].sort());
    expect(idsDe(await listar(`tipoModificacionId=${e.tipoModificacion}`))).toEqual([ids['sinReunion']]);
    expect((await listar(`${filtroCarrera()}&anio=2025`)).total).toBe(2);
    expect(idsDe(await listar(`${filtroCarrera()}&anio=2026`)).sort()).toEqual([ids['malla'], ids['cerrado'], ids['sinReunion']].sort());
  });

  it('estado: VENCIDO es abierto con fecha comprometida anterior a hoy; ABIERTO incluye vencidos y sin fecha', async () => {
    expect(idsDe(await listar(`${filtroCarrera()}&estado=VENCIDO`))).toEqual([ids['vencido']]);
    const abiertos = await listar(`${filtroCarrera()}&estado=ABIERTO`);
    expect(idsDe(abiertos).sort()).toEqual([ids['vencido'], ids['hoy'], ids['malla'], ids['sinReunion']].sort());
    expect(abiertos.filas.find((f) => f.id === ids['hoy'])?.vencido).toBe(false);
    expect(abiertos.filas.find((f) => f.id === ids['vencido'])?.vencido).toBe(true);
    expect(abiertos.filas.find((f) => f.id === ids['sinReunion'])?.vencido).toBe(false);
    expect(idsDe(await listar(`${filtroCarrera()}&estado=CERRADO`))).toEqual([ids['cerrado']]);
    expect((await listar(`${filtroCarrera()}&estado=ANULADO`)).total).toBe(0);
    // El reloj manda: un día después, el que vencía hoy ya está vencido.
    ap.reloj.avanzar(24 * 3_600_000);
    // Con el reloj un día adelante el JWT original ya venció: se ingresa de nuevo.
    const cookiesManana = await cookiesDeUsuario(ap, e.calidad);
    expect(idsDe(await listar(`${filtroCarrera()}&estado=VENCIDO`, cookiesManana)).sort()).toEqual([ids['vencido'], ids['hoy']].sort());
    ap.reloj.avanzar(-24 * 3_600_000);
  });

  it('el filtro por nivel de impacto ya no existe: llega como campo no permitido', async () => {
    const r = await llamar(ap.url, 'GET', `/api/registros?nivel=MALLA`, { cookies: cCal });
    expect(r.estado).toBe(400);
    expect(r.cuerpo).toMatchObject({ errores: [{ campo: 'nivel', mensaje: 'Campo no permitido' }] });
  });

  it('búsqueda sin distinguir mayúsculas en cada campo y con % y _ literales', async () => {
    const q = (t: string) => listar(`${filtroCarrera()}&q=${encodeURIComponent(t)}`).then(idsDe);
    expect(await q(unico.toLowerCase())).toEqual(expect.arrayContaining([ids['vencido'], ids['hoy'], ids['sinReunion']])); // retroalimentación y recurso
    expect(await q('bases de datos')).toEqual(expect.arrayContaining([ids['vencido']])); // asignatura
    expect(await q('carrera a')).toHaveLength(5); // carrera
    expect(await q('R-')).toHaveLength(5); // correlativo
    expect(await q('DESCRIPCIÓN DE PRUEBA')).toContain(ids['vencido']); // retroalimentación
    expect(await q('100% literal_')).toEqual([ids['malla']]);
    expect(await q('%')).toEqual([ids['malla']]); // un % suelto no es comodín
    expect(await q('_')).toEqual([ids['malla']]);
    const enA2 = (await listar(`carreraId=${e.carreraA2}&q=${encodeURIComponent('guion_bajo')}`)).filas.map((f) => f.id);
    expect(enA2).toEqual([ids['literal']]);
    expect(idsDe(await listar(`carreraId=${e.carreraA2}&q=${encodeURIComponent('guion\\bajo')}`))).toEqual([]);
    expect(idsDe(await listar(`carreraId=${e.carreraA2}&q=${encodeURIComponent('C:\\datos\\x')}`))).toEqual([ids['literal']]);
    expect(idsDe(await listar(`carreraId=${e.carreraA2}&q=${encodeURIComponent('guion%bajo')}`))).toEqual([]);
  });

  it('pagina de 10 en 10, de la fecha de solicitud más reciente a la más antigua', async () => {
    await conMigrador((c) => c.query("INSERT INTO registro (carrera_id, nivel_impacto, retroalimentacion, fecha_solicitud, actualizado_por) SELECT $1, 'PERFIL_INGRESO', 'Registro masivo de prueba', '2026-06-15', $2 FROM generate_series(1, 12)", [e.carreraA2, e.sectorial.id]));
    const p1 = await listar(`carreraId=${e.carreraA2}`);
    expect(p1).toMatchObject({ total: 13, pagina: 1, porPagina: 10 });
    expect(p1.filas).toHaveLength(10);
    const p2 = await listar(`carreraId=${e.carreraA2}&pagina=2`);
    expect(p2.filas).toHaveLength(3);
    const orden = (await listar(`carreraId=${e.carreraA2}`)).filas.map((f) => f.fechaSolicitud);
    expect(orden).toEqual([...orden].sort().reverse());
    expect((await llamar(ap.url, 'GET', '/api/registros?pagina=0', { cookies: cCal })).estado).toBe(400);
  });

  it.each(['1e300', '100001', '0', '1.5', 'abc'])('pagina=%s responde 400', async (pagina) => {
    const r = await llamar(ap.url, 'GET', `/api/registros?pagina=${pagina}`, { cookies: cCal });
    expect(r.estado).toBe(400);
  });

  it('años de las fechas de solicitud con registros, de mayor a menor', async () => {
    const r = await llamar<number[]>(ap.url, 'GET', '/api/registros/anios', { cookies: cCal });
    expect(r.cuerpo).toEqual(expect.arrayContaining([2026, 2025]));
    expect(r.cuerpo).toEqual([...r.cuerpo].sort((a, b) => b - a));
  });

  it('con 1.000 registros, un listado filtrado y con búsqueda responde en menos de 1 s', async () => {
    // La carga se inserta con el trigger del correlativo apagado y numeración propia: el trigger
    // actual da el mismo R-AAAA-999 a partir del registro 1.000 del año (lpad recorta a 3 cifras).
    const anioFicticio = 10_000 + Math.floor(Math.random() * 900_000);
    await conMigrador(async (c) => {
      await c.query('ALTER TABLE registro DISABLE TRIGGER registro_correlativo');
      try {
        await c.query("INSERT INTO registro (carrera_id, nivel_impacto, asignatura_id, retroalimentacion, fecha_solicitud, fecha_comprometida, actualizado_por, anio, numero, correlativo) SELECT $1, 'ASIGNATURA', $2, 'Registro de carga número ' || g, '2026-06-01', '2027-02-01', $3, $4::int, g, 'R-' || $4::text || '-' || g FROM generate_series(1, 1000) g", [e.carreraA, e.asignaturaA2, e.sectorial.id, anioFicticio]);
      } finally {
        await c.query('ALTER TABLE registro ENABLE TRIGGER registro_correlativo');
      }
    });
    const t = Date.now();
    const r = await listar(`carreraId=${e.carreraA}&estado=ABIERTO&anio=2026&q=${encodeURIComponent('Número 99')}`);
    const ms = Date.now() - t;
    expect(r.total).toBeGreaterThan(0);
    expect(ms).toBeLessThan(1000);
  });

  describe('detalle', () => {
    it('trae reunión, otros registros, permisos y el historial con la edición', async () => {
      expect((await llamar(ap.url, 'PATCH', `/api/registros/${ids['hoy']}`, { cookies: cSec, json: { retroalimentacion: 'Nueva descripción con más de veinte letras' } })).estado).toBe(200);
      const r = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['hoy']}`, { cookies: cSec });
      expect(r.estado).toBe(200);
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- los asimétricos de Jest devuelven any
      expect(r.cuerpo).toMatchObject({ estado: 'ABIERTO', vencido: false, objeto: expect.stringMatching(/ · Guía /), fechaAplicacion: null, procedencia: expect.stringContaining('Procedencia') as string, permisos: { puedeModificar: true }, reunion: { fecha: '2025-03-10', participantes: ['Ana', 'Luis'], creadoPor: e.sectorial.nombre } });
      expect(r.cuerpo.reunion?.evidencias).toEqual({ acta: null, fotos: [] });
      expect(r.cuerpo.otrosRegistros.map((o) => o.id)).toEqual([ids['vencido']]);
      expect(r.cuerpo.historial.map((h) => h.tipo)).toEqual(['EDICION', 'CREACION']);
      expect(r.cuerpo.historial[0]?.cambios).toEqual({ retroalimentacion: { antes: DESC, despues: 'Nueva descripción con más de veinte letras' } });
    });

    it('un ajuste nuevo no tiene reunión ni otros registros, y sí procedencia, tipo, resumen e incorporación', async () => {
      const r = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['sinReunion']}`, { cookies: cSec });
      expect(r.estado).toBe(200);
      expect(r.cuerpo).toMatchObject({
        reunion: null, otrosRegistros: [], fechaComprometida: null, fechaAplicacion: null,
        resumenAjuste: 'Resumen del ajuste nuevo', incorporacion: true,
        procedencia: expect.stringContaining('Procedencia') as string,
        tipoModificacion: expect.stringContaining('Tipo') as string,
      });
      expect(r.cuerpo.historial.map((h) => h.tipo)).toEqual(['CREACION']);
    });

    it('registro cerrado: fecha de aplicación y evidencia de cierre, historial con CIERRE y sin edición falsa', async () => {
      const r = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['cerrado']}`, { cookies: cSec });
      expect(r.cuerpo).toMatchObject({ estado: 'CERRADO', fechaAplicacion: hoy, evidenciaCierre: { nombreOriginal: 'c.pdf' }, vencido: false });
      expect(r.cuerpo.historial.map((h) => h.tipo)).toEqual(['CIERRE', 'CREACION']);
      expect(r.cuerpo.permisos).toEqual({ puedeModificar: false });
    });

    it('permisos por rol: calidad y fuera de alcance traen el motivo', async () => {
      const cal = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['hoy']}`, { cookies: cCal });
      expect(cal.cuerpo.permisos).toEqual({ puedeModificar: false, motivoConsulta: 'Tu perfil es de consulta: puedes revisar y descargar este registro, pero no modificar.' });
      const fuera = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['otra']}`, { cookies: cCar });
      expect(fuera.cuerpo.permisos.motivoConsulta).toBe(`${e.nombreCarreraB} está fuera de tu alcance (${e.nombreCarreraB.replace('Carrera B', 'Carrera A')}). Puedes consultar este registro, pero no modificar.`);
    });

    it('id desconocido o mal formado: 404 con el mensaje', async () => {
      for (const id of [randomUUID(), 'no-es-uuid']) {
        const r = await llamar(ap.url, 'GET', `/api/registros/${id}`, { cookies: cSec });
        expect(r.estado).toBe(404);
        expect(r.cuerpo).toMatchObject({ message: 'No encontramos ese registro' });
      }
    });
  });

  describe('PATCH', () => {
    const editar = (id: string, json: unknown, c = cSec) => llamar<{ sinCambios?: boolean; errores?: Array<{ campo: string; mensaje: string }>; message?: string }>(ap.url, 'PATCH', `/api/registros/${id}`, { cookies: c, json });

    it('sin cambios no escribe; con cambios actualiza y deja historial', async () => {
      expect((await editar(ids['malla'] ?? '', { retroalimentacion: 'Detalle 100% literal_' })).cuerpo).toEqual({ sinCambios: true });
      expect((await editar(ids['malla'] ?? '', {})).cuerpo).toEqual({ sinCambios: true });
      expect((await editar(ids['malla'] ?? '', { resumenAjuste: 'Un resumen nuevo de prueba' })).cuerpo).toEqual({ sinCambios: false });
      expect((await editar(ids['malla'] ?? '', { incorporacion: true })).cuerpo).toEqual({ sinCambios: false });
      const d = await llamar<DetalleRegistro>(ap.url, 'GET', `/api/registros/${ids['malla']}`, { cookies: cSec });
      expect(d.cuerpo.resumenAjuste).toBe('Un resumen nuevo de prueba');
      expect(d.cuerpo.incorporacion).toBe(true);
      expect(d.cuerpo.historial).toContainEqual({ tipo: 'EDICION', fecha: expect.any(String) as string, usuario: e.sectorial.nombre, cambios: { resumenAjuste: { antes: null, despues: 'Un resumen nuevo de prueba' } } });
    });

    it('400 con los mensajes del formulario', async () => {
      expect((await editar(ids['malla'] ?? '', { retroalimentacion: 'corta' })).cuerpo.errores).toEqual([{ campo: 'retroalimentacion', mensaje: 'La retroalimentación necesita al menos 20 caracteres.' }]);
      expect((await editar(ids['malla'] ?? '', { resumenAjuste: 'x'.repeat(301) })).cuerpo.errores).toEqual([{ campo: 'resumenAjuste', mensaje: 'El resumen del ajuste admite hasta 300 caracteres.' }]);
      expect((await editar(ids['malla'] ?? '', { incorporacion: 'sí' })).cuerpo.errores).toEqual([{ campo: 'incorporacion', mensaje: 'Indica si la modificación se incorpora o no.' }]);
    });

    it('403 fuera de alcance, 403 calidad, 404 inexistente, 409 cerrado', async () => {
      const fuera = await editar(ids['otra'] ?? '', { retroalimentacion: 'Otra descripción suficientemente larga' }, cCar);
      expect(fuera.estado).toBe(403);
      expect(fuera.cuerpo.message).toMatch(/está fuera de tu alcance/);
      expect((await editar(ids['hoy'] ?? '', { retroalimentacion: 'Otra descripción suficientemente larga' }, cCal)).estado).toBe(403);
      expect((await editar(randomUUID(), {})).estado).toBe(404);
      const cerrado = await editar(ids['cerrado'] ?? '', { retroalimentacion: 'Otra descripción suficientemente larga' });
      expect(cerrado.estado).toBe(409);
      expect(cerrado.cuerpo.message).toMatch(/cerrado y no admite modificaciones/);
    });
  });
});
