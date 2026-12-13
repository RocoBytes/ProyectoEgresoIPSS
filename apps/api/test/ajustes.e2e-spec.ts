import type { RespuestaAjusteCreado } from '@ipss/shared';
import { hoyEnSantiago } from '../src/comun/fecha-texto';
import { type AppDePruebas, conMigrador, levantarApp } from './ayudas/acceso';
import { type Escenario, cookiesDeUsuario, crearEscenario, llamar, sumarDias } from './ayudas/escenario';

interface Errores { message: string; errores: Array<{ campo: string; mensaje: string }> }
type Cuerpo = RespuestaAjusteCreado & Errores;

const RETRO = 'Los docentes piden reforzar pruebas unitarias durante el semestre.';

describe('POST /api/ajustes', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let hoy: string;
  let cSec: Record<string, string>;
  let cCar: Record<string, string>;
  let cCal: Record<string, string>;

  const ajuste = (extra: Record<string, unknown> = {}) => ({
    carreraId: e.carreraA,
    asignaturaId: e.asignaturaA,
    procedenciaId: e.procedencia,
    tipoModificacionId: e.tipoModificacion,
    retroalimentacion: RETRO,
    incorporacion: true,
    fechaSolicitud: hoy,
    ...extra,
  });
  const crear = (json: unknown, c?: Record<string, string>) => llamar<Cuerpo>(ap.url, 'POST', '/api/ajustes', { cookies: c ?? cSec, json });
  const campos = (r: { cuerpo: Errores }) => Object.fromEntries(r.cuerpo.errores.map((x) => [x.campo, x.mensaje]));

  beforeAll(async () => {
    ap = await levantarApp();
    e = await crearEscenario();
    hoy = hoyEnSantiago(ap.reloj);
    [cSec, cCar, cCal] = await Promise.all([cookiesDeUsuario(ap, e.sectorial), cookiesDeUsuario(ap, e.directorCarrera), cookiesDeUsuario(ap, e.calidad)]);
  });
  afterAll(() => ap.app.close());

  it('crea el ajuste con sus nueve campos, sin sesión, abierto y con correlativo', async () => {
    const r = await crear(ajuste({ resumenAjuste: '  Incorporar pruebas unitarias.  ', fechaSolicitud: sumarDias(hoy, -2), fechaAplicacion: sumarDias(hoy, -1), incorporacion: false }));
    expect(r.estado).toBe(201);
    expect(r.cuerpo.ajuste).toMatchObject({
      correlativo: expect.stringMatching(/^R-\d{4}-\d{3,}$/) as string,
      carrera: { id: e.carreraA, nombre: expect.stringContaining('Carrera A') as string },
      asignatura: expect.stringContaining('Bases de Datos') as string,
      procedencia: expect.stringContaining('Procedencia') as string,
      tipoModificacion: expect.stringContaining('Tipo') as string,
      estado: 'ABIERTO',
      fechaSolicitud: sumarDias(hoy, -2),
      fechaAplicacion: sumarDias(hoy, -1),
    });
    const fila = await conMigrador(
      async (c) =>
        (
          await c.query<{
            reunion_id: string | null; nivel_impacto: string; procedencia_id: string; tipo_modificacion_id: string;
            retroalimentacion: string; resumen_ajuste: string | null; incorporacion: boolean;
            fecha_solicitud: string; fecha_aplicacion: string | null; actualizado_por: string;
          }>(
            `SELECT reunion_id, nivel_impacto::text AS nivel_impacto, procedencia_id, tipo_modificacion_id, retroalimentacion, resumen_ajuste,
                    incorporacion, to_char(fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud,
                    to_char(fecha_aplicacion, 'YYYY-MM-DD') AS fecha_aplicacion, actualizado_por
               FROM registro WHERE id = $1`,
            [r.cuerpo.ajuste.id],
          )
        ).rows[0],
    );
    expect(fila).toEqual({
      reunion_id: null,
      nivel_impacto: 'ASIGNATURA',
      procedencia_id: e.procedencia,
      tipo_modificacion_id: e.tipoModificacion,
      retroalimentacion: RETRO,
      resumen_ajuste: 'Incorporar pruebas unitarias.',
      incorporacion: false,
      fecha_solicitud: sumarDias(hoy, -2),
      fecha_aplicacion: sumarDias(hoy, -1),
      actualizado_por: e.sectorial.id,
    });
  });

  it('el resumen y la fecha de aplicación son opcionales', async () => {
    const r = await crear(ajuste());
    expect(r.estado).toBe(201);
    expect(r.cuerpo.ajuste.fechaAplicacion).toBeNull();
    const fila = await conMigrador((c) => c.query<{ resumen_ajuste: string | null }>('SELECT resumen_ajuste FROM registro WHERE id = $1', [r.cuerpo.ajuste.id]));
    expect(fila.rows[0]?.resumen_ajuste).toBeNull();
  });

  it('cada regla de validación aparece en su campo exacto', async () => {
    const r = await crear({
      carreraId: 'x',
      asignaturaId: 'x',
      procedenciaId: 'x',
      tipoModificacionId: 'x',
      retroalimentacion: 'corta',
      incorporacion: 'sí',
      resumenAjuste: 'x'.repeat(301),
      fechaSolicitud: 'mañana',
      fechaAplicacion: '2026-02-30',
    });
    expect(r.estado).toBe(400);
    expect(campos(r)).toEqual({
      carreraId: 'Selecciona la carrera.',
      asignaturaId: 'Selecciona la asignatura.',
      procedenciaId: 'Selecciona la procedencia de la información.',
      tipoModificacionId: 'Selecciona el tipo de modificación.',
      retroalimentacion: 'La retroalimentación necesita al menos 20 caracteres.',
      incorporacion: 'Indica si la modificación se incorpora o no.',
      resumenAjuste: 'El resumen del ajuste admite hasta 300 caracteres.',
      fechaSolicitud: 'Indica la fecha de solicitud de la modificación.',
      fechaAplicacion: 'Indica la fecha de aplicación de la modificación.',
    });
  });

  it('respeta los límites de longitud de la retroalimentación y del resumen', async () => {
    expect(campos(await crear(ajuste({ retroalimentacion: 'y'.repeat(1001) })))).toEqual({ retroalimentacion: 'La retroalimentación admite como máximo 1000 caracteres.' });
    expect((await crear(ajuste({ retroalimentacion: 'y'.repeat(1000) }))).estado).toBe(201);
    expect(campos(await crear(ajuste({ resumenAjuste: 'z'.repeat(301) })))).toEqual({ resumenAjuste: 'El resumen del ajuste admite hasta 300 caracteres.' });
    // El recorte deja 19 caracteres: sigue siendo insuficiente.
    expect(campos(await crear(ajuste({ retroalimentacion: `   ${'w'.repeat(19)}   ` })))).toEqual({ retroalimentacion: 'La retroalimentación necesita al menos 20 caracteres.' });
  });

  it('las fechas: no posteriores a hoy y la aplicación no anterior a la solicitud', async () => {
    expect(campos(await crear(ajuste({ fechaSolicitud: sumarDias(hoy, 1) })))).toEqual({ fechaSolicitud: 'La fecha de solicitud no puede ser posterior a hoy.' });
    expect(campos(await crear(ajuste({ fechaAplicacion: sumarDias(hoy, 1) })))).toEqual({ fechaAplicacion: 'La fecha de aplicación no puede ser posterior a hoy.' });
    const solicitud = sumarDias(hoy, -5);
    expect(campos(await crear(ajuste({ fechaSolicitud: solicitud, fechaAplicacion: sumarDias(solicitud, -1) })))).toEqual({ fechaAplicacion: 'La fecha de aplicación no puede ser anterior a la de solicitud.' });
    // La misma fecha es válida en ambas.
    expect((await crear(ajuste({ fechaSolicitud: solicitud, fechaAplicacion: solicitud }))).estado).toBe(201);
  });

  it('rechaza una procedencia o un tipo de modificación inactivos', async () => {
    expect(campos(await crear(ajuste({ procedenciaId: e.procedenciaInactiva })))).toEqual({ procedenciaId: 'Selecciona la procedencia de la información.' });
    expect(campos(await crear(ajuste({ tipoModificacionId: e.tipoModificacionInactivo })))).toEqual({ tipoModificacionId: 'Selecciona el tipo de modificación.' });
  });

  it('la asignatura debe ser de la carrera elegida y de tipo ASIGNATURA', async () => {
    expect(campos(await crear(ajuste({ asignaturaId: e.asignaturaB })))).toEqual({ asignaturaId: 'Selecciona la asignatura.' });
    expect(campos(await crear(ajuste({ asignaturaId: e.moduloA })))).toEqual({ asignaturaId: 'Selecciona la asignatura.' });
    expect(campos(await crear(ajuste({ carreraId: e.carreraA2, asignaturaId: e.asignaturaA })))).toEqual({ asignaturaId: 'Selecciona la asignatura.' });
  });

  it('una carrera inexistente responde 400 en su campo', async () => {
    const r = await crear(ajuste({ carreraId: '00000000-0000-4000-8000-000000000000' }));
    expect(r.estado).toBe(400);
    expect(campos(r)).toEqual({ carreraId: 'Selecciona la carrera.' });
  });

  it('el director de carrera crea para su carrera; fuera del alcance y Calidad reciben 403', async () => {
    expect((await crear(ajuste(), cCar)).estado).toBe(201);
    const fuera = await crear(ajuste({ carreraId: e.carreraB, asignaturaId: e.asignaturaB }));
    expect(fuera.estado).toBe(403);
    expect(fuera.cuerpo).toMatchObject({ message: `No puedes crear ajustes para ${e.nombreCarreraB}: está fuera de tu alcance.` });
    expect((await crear(ajuste(), cCal)).estado).toBe(403);
    expect((await llamar(ap.url, 'POST', '/api/ajustes', { json: ajuste() })).estado).toBe(401);
  });

  it('rechaza propiedades de más en el cuerpo', async () => {
    const r = await crear(ajuste({ intruso: 1 }));
    expect(r.estado).toBe(400);
    expect(campos(r)).toEqual({ intruso: 'Campo no permitido' });
  });

  it('el correlativo avanza sin repetirse', async () => {
    const a = await crear(ajuste());
    const b = await crear(ajuste());
    expect(a.estado).toBe(201);
    expect(b.estado).toBe(201);
    expect(a.cuerpo.ajuste.correlativo).not.toBe(b.cuerpo.ajuste.correlativo);
    const numero = (c: string) => Number(c.split('-')[2]);
    expect(numero(b.cuerpo.ajuste.correlativo)).toBe(numero(a.cuerpo.ajuste.correlativo) + 1);
  });
});
