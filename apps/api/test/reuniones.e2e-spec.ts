import { randomUUID } from 'node:crypto';
import type { DetalleReunion, RespuestaListadoReuniones, RespuestaReunionCreada } from '@ipss/shared';
import { hoyEnSantiago } from '../src/comun/fecha-texto';
import { type AppDePruebas, conMigrador, levantarApp } from './ayudas/acceso';
import { type ArchivoForm, type Escenario, PDF, PNG, cookiesDeUsuario, crearEscenario, llamar, sumarDias } from './ayudas/escenario';

interface Errores { message: string; errores: Array<{ campo: string; mensaje: string }> }
type CuerpoCreado = RespuestaReunionCreada & Errores;

const ACTA: ArchivoForm = { nombre: 'Acta comité.pdf', contenido: PDF, tipo: 'application/pdf' };

describe('reuniones: alta con acta, listado y detalle', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let hoy: string;
  let cSec: Record<string, string>;
  let cCar: Record<string, string>;
  let cCal: Record<string, string>;

  // Empleador completo: el caso que el cliente pidió poder registrar con profesión, cargo y empresa.
  const empleador = (extra: Record<string, unknown> = {}) => ({
    nombre: 'Ana Pérez',
    profesion: 'Ingeniera civil industrial',
    cargo: 'Gerente de operaciones',
    organizacion: 'Empresa X',
    tipoVinculo: 'EMPLEADOR',
    ...extra,
  });
  const datos = (extra: Record<string, unknown> = {}) => ({
    sectorId: e.sectorA,
    canalId: e.canal,
    fecha: sumarDias(hoy, -3),
    instancia: 'Comité sectorial de ingeniería',
    participantes: [empleador()],
    ...extra,
  });
  const crear = (d: unknown, c?: Record<string, string>, acta: ArchivoForm | null = ACTA) =>
    llamar<CuerpoCreado>(ap.url, 'POST', '/api/reuniones', { cookies: c ?? cSec, datos: d, acta });
  const campos = (r: { cuerpo: Errores }) => Object.fromEntries(r.cuerpo.errores.map((x) => [x.campo, x.mensaje]));

  beforeAll(async () => {
    ap = await levantarApp();
    e = await crearEscenario();
    hoy = hoyEnSantiago(ap.reloj);
    [cSec, cCar, cCal] = await Promise.all([cookiesDeUsuario(ap, e.sectorial), cookiesDeUsuario(ap, e.directorCarrera), cookiesDeUsuario(ap, e.calidad)]);
  });
  afterAll(() => ap.app.close());

  it('crea la reunión con su sector, su acta y los participantes estructurados', async () => {
    const r = await crear(datos({ participantes: [empleador(), { nombre: 'Marta Ruiz', profesion: 'Académica', tipoVinculo: 'ACADEMICO' }] }));
    expect(r.estado).toBe(201);
    expect(r.cuerpo.reunion).toMatchObject({
      fecha: sumarDias(hoy, -3),
      sector: { id: e.sectorA },
      instancia: 'Comité sectorial de ingeniería',
      canal: expect.stringContaining('Canal') as string,
      participantes: 2,
      ajustes: 0,
      creadoPor: expect.any(String) as string,
    });

    const filas = await conMigrador(
      async (c) =>
        (
          await c.query<{ nombre: string; profesion: string | null; cargo: string | null; organizacion: string | null; tipo_vinculo: string; orden: number }>(
            'SELECT nombre, profesion, cargo, organizacion, tipo_vinculo::text AS tipo_vinculo, orden FROM participante WHERE reunion_id = $1 ORDER BY orden',
            [r.cuerpo.reunion.id],
          )
        ).rows,
    );
    expect(filas).toEqual([
      { nombre: 'Ana Pérez', profesion: 'Ingeniera civil industrial', cargo: 'Gerente de operaciones', organizacion: 'Empresa X', tipo_vinculo: 'EMPLEADOR', orden: 0 },
      { nombre: 'Marta Ruiz', profesion: 'Académica', cargo: null, organizacion: null, tipo_vinculo: 'ACADEMICO', orden: 1 },
    ]);

    const evidencias = await conMigrador(
      async (c) =>
        (
          await c.query<{ nombre_original: string; mime: string }>('SELECT nombre_original, mime FROM evidencia WHERE reunion_id = $1', [r.cuerpo.reunion.id])
        ).rows,
    );
    expect(evidencias).toEqual([{ nombre_original: 'Acta comité.pdf', mime: 'application/pdf' }]);
  });

  it('no guarda nada cuando falta el acta', async () => {
    const antes = await conMigrador(async (c) => (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM reunion')).rows[0]?.n ?? 0);
    const r = await crear(datos(), cSec, null);
    expect(r.estado).toBe(400);
    expect(campos(r)).toEqual({ acta: 'Adjunta el acta en PDF: es la evidencia de origen de la reunión.' });
    const despues = await conMigrador(async (c) => (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM reunion')).rows[0]?.n ?? 0);
    expect(despues).toBe(antes);
  });

  it('rechaza un acta que no es PDF', async () => {
    const r = await crear(datos(), cSec, { nombre: 'foto.png', contenido: PNG, tipo: 'image/png' });
    expect(r.estado).toBe(400);
    expect(campos(r).acta).toBe('“foto.png” no es un PDF. El acta debe adjuntarse en PDF.');
  });

  it('solo exige cargo y organización a empleadores y colegios profesionales', async () => {
    const sinCargo = await crear(datos({ participantes: [empleador({ cargo: undefined })] }));
    expect(sinCargo.estado).toBe(400);
    expect(campos(sinCargo)['participantes.0.cargo']).toBe('Indica el cargo: es obligatorio para empleadores y colegios profesionales.');

    const sinOrganizacion = await crear(datos({ participantes: [{ nombre: 'Luis Soto', tipoVinculo: 'COLEGIO_PROFESIONAL', cargo: 'Presidente' }] }));
    expect(sinOrganizacion.estado).toBe(400);
    expect(campos(sinOrganizacion)['participantes.0.organizacion']).toBe('Indica la organización: es obligatoria para empleadores y colegios profesionales.');

    // «   » no es un cargo: se recorta antes de validar.
    const espacios = await crear(datos({ participantes: [empleador({ cargo: '   ' })] }));
    expect(espacios.estado).toBe(400);

    const egresado = await crear(datos({ participantes: [{ nombre: 'Camila Díaz', tipoVinculo: 'EGRESADO' }] }));
    expect(egresado.estado).toBe(201);
  });

  it('valida los campos de la reunión y del participante', async () => {
    expect(campos(await crear(datos({ canalId: e.canalInactivo })))).toEqual({ canalId: 'Selecciona el tipo de instancia.' });
    expect(campos(await crear(datos({ fecha: sumarDias(hoy, 1) })))).toEqual({ fecha: 'La fecha de la reunión no puede ser posterior a hoy.' });
    expect(campos(await crear(datos({ instancia: 'Cort' })))).toEqual({ instancia: 'Escribe el nombre de la reunión.' });
    expect(campos(await crear(datos({ participantes: [] })))).toEqual({ participantes: 'Anota al menos un participante.' });
    expect(campos(await crear(datos({ participantes: [{ nombre: '   ', tipoVinculo: 'OTRO' }] })))).toEqual({ 'participantes.0.nombre': 'Escribe el nombre del participante.' });
    expect(campos(await crear(datos({ participantes: [{ nombre: 'X', tipoVinculo: 'JEFE' }] })))).toEqual({ 'participantes.0.tipoVinculo': 'Selecciona el tipo de vínculo.' });
    expect(campos(await crear(datos({ sectorId: 'no-es-uuid' })))).toEqual({ sectorId: 'Selecciona el sector.' });

    const datosRotos = await llamar<CuerpoCreado>(ap.url, 'POST', '/api/reuniones', { cookies: cSec, datos: 'no es json', acta: ACTA });
    expect(datosRotos.estado).toBe(400);
    expect(campos(datosRotos)).toEqual({ datos: 'Los datos de la reunión no se pudieron leer.' });
  });

  it('solo deja crear en un sector del alcance; Calidad no crea', async () => {
    const fuera = await crear(datos({ sectorId: e.sectorB }));
    expect(fuera.estado).toBe(403);
    expect(fuera.cuerpo.message).toContain('está fuera de tu alcance');
    expect((await crear(datos(), cCal)).estado).toBe(403);
    expect((await crear(datos(), cCar)).estado).toBe(201);
  });

  it('lista las reuniones por fecha descendente con el conteo de participantes y ajustes', async () => {
    const reciente = await crear(datos({ fecha: sumarDias(hoy, -1), instancia: `Reunión reciente ${hoy}` }));
    const antigua = await crear(datos({ fecha: sumarDias(hoy, -20), instancia: `Reunión antigua ${hoy}` }));
    expect(reciente.estado).toBe(201);
    expect(antigua.estado).toBe(201);

    // Se recorren las páginas hasta agotar el listado: otras suites dejan reuniones sembradas con fechas cercanas.
    const todas: RespuestaListadoReuniones['filas'] = [];
    for (let pagina = 1; pagina <= 5; pagina += 1) {
      const r = await llamar<RespuestaListadoReuniones>(ap.url, 'GET', `/api/reuniones?pagina=${pagina}`, { cookies: cCal });
      expect(r.estado).toBe(200);
      expect(r.cuerpo.porPagina).toBe(10);
      expect(r.cuerpo.pagina).toBe(pagina);
      todas.push(...r.cuerpo.filas);
      if (r.cuerpo.filas.length < r.cuerpo.porPagina) break;
    }
    const ids = todas.map((f) => f.id);
    expect(ids).toContain(reciente.cuerpo.reunion.id);
    expect(ids).toContain(antigua.cuerpo.reunion.id);
    expect(ids.indexOf(reciente.cuerpo.reunion.id)).toBeLessThan(ids.indexOf(antigua.cuerpo.reunion.id));
    const fechas = todas.map((f) => f.fecha);
    expect(fechas).toEqual([...fechas].sort().reverse());

    const fila = todas.find((f) => f.id === reciente.cuerpo.reunion.id);
    expect(fila).toMatchObject({ participantes: 1, ajustes: 0, sector: { id: e.sectorA } });

    // Página fuera de rango: lista vacía, sin romper.
    const lejana = await llamar<RespuestaListadoReuniones>(ap.url, 'GET', '/api/reuniones?pagina=999', { cookies: cCal });
    expect(lejana.estado).toBe(200);
    expect(lejana.cuerpo.filas).toEqual([]);
    expect((await llamar(ap.url, 'GET', '/api/reuniones?pagina=0', { cookies: cCal })).estado).toBe(400);
  });

  it('el detalle trae participantes ordenados, el acta y los ajustes vinculados', async () => {
    const creada = await crear(
      datos({ participantes: [empleador(), { nombre: 'Marta Ruiz', tipoVinculo: 'ACADEMICO' }] }),
    );
    const id = creada.cuerpo.reunion.id;
    // Vínculo por SQL: el endpoint de vínculos es la tarea siguiente. Aquí solo se comprueba la lectura.
    const ajuste = await conMigrador(
      async (c) =>
        (
          await c.query<{ id: string; correlativo: string }>(
            `INSERT INTO registro (reunion_id, carrera_id, nivel_impacto, asignatura_id, retroalimentacion, fecha_solicitud, fecha_comprometida, actualizado_por)
             VALUES ($1, $2, 'ASIGNATURA', $3, 'Lectura de reunión', '2026-11-05', '2026-12-05', $4) RETURNING id, correlativo`,
            [id, e.carreraA, e.asignaturaA, e.sectorial.id],
          )
        ).rows[0],
    );

    const r = await llamar<DetalleReunion & Errores>(ap.url, 'GET', `/api/reuniones/${id}`, { cookies: cCar });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ id, instancia: 'Comité sectorial de ingeniería', canal: expect.stringContaining('Canal') as string });
    expect(r.cuerpo.participantes.map((p) => [p.nombre, p.tipoVinculo, p.orden])).toEqual([
      ['Ana Pérez', 'EMPLEADOR', 0],
      ['Marta Ruiz', 'ACADEMICO', 1],
    ]);
    expect(r.cuerpo.participantesTexto).toEqual([]);
    expect(r.cuerpo.evidencias.acta).toMatchObject({ nombreOriginal: 'Acta comité.pdf', mime: 'application/pdf' });
    expect(r.cuerpo.ajustes).toEqual([
      expect.objectContaining({ id: ajuste?.id, correlativo: ajuste?.correlativo, carrera: expect.stringContaining('Carrera A') as string, estado: 'ABIERTO' }),
    ]);

    // El director de carrera ve el detalle de su sector, pero Calidad solo consulta.
    expect(r.cuerpo.permisos).toEqual({ puedeVincular: true });
    const calidad = await llamar<DetalleReunion>(ap.url, 'GET', `/api/reuniones/${id}`, { cookies: cCal });
    expect(calidad.cuerpo.permisos.puedeVincular).toBe(false);

    expect((await llamar(ap.url, 'GET', '/api/reuniones/no-es-uuid', { cookies: cSec })).estado).toBe(404);
    expect((await llamar(ap.url, 'GET', `/api/reuniones/${randomUUID()}`, { cookies: cSec })).estado).toBe(404);
    expect((await llamar(ap.url, 'GET', '/api/reuniones')).estado).toBe(401);
  });
});
