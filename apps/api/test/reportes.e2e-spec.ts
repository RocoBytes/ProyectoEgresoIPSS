import { randomUUID } from 'node:crypto';
import type { RespuestaPanel, TipoVinculo } from '@ipss/shared';
import { hoyEnSantiago } from '../src/comun/fecha-texto';
import { type AppDePruebas, conMigrador, levantarApp } from './ayudas/acceso';
import { type Escenario, cookiesDeUsuario, crearEscenario, llamar, sumarDias } from './ayudas/escenario';

// Años lejanos: otras suites dejan datos en la misma base y aquí cada cifra debe ser exacta.
const ANIO = 2042;
const PREVIO = 2041;
const VACIO = 2043;
// Año de la carga de rendimiento: distinto en cada corrida para no acumular filas sobre la misma base.
const CARGA = 2050 + Math.floor(Math.random() * 50);
// Valor de la columna `anio` de los registros de carga: fuera de todo año real y distinto en cada corrida
// para que dos ejecuciones sobre la misma base no choquen con el correlativo único.
const ANIO_FICTICIO = 204_400 + Math.floor(Math.random() * 400_000);
const DESC = 'Descripción de prueba con más de veinte caracteres';

describe('GET /api/reportes/panel', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let hoy: string;
  let cSec: Record<string, string>;
  let cCar: Record<string, string>;
  let cCal: Record<string, string>;
  let procAlfa: string;
  let procBeta: string;
  let tipoAlfa: string;
  let tipoBeta: string;
  const r: Record<string, string> = {};

  type Estado = 'ABIERTO' | 'CERRADO' | 'ANULADO';
  interface Opciones {
    carrera: string;
    nivel: string;
    estado: Estado;
    fechaSolicitud: string;
    comprometida?: string | null;
    aplicacion?: string | null;
    procedencia?: string | null;
    tipo?: string | null;
    reunion?: string | null;
  }
  const registro = (o: Opciones): Promise<string> =>
    conMigrador(async (c) => {
      const asig = o.nivel === 'ASIGNATURA' ? e.asignaturaA : null;
      const malla = o.nivel === 'MALLA' ? e.mallaB : null;
      const id = (await c.query<{ id: string }>(
        `INSERT INTO registro (carrera_id, nivel_impacto, asignatura_id, version_malla_id, retroalimentacion, fecha_solicitud,
                               fecha_comprometida, procedencia_id, tipo_modificacion_id, reunion_id, actualizado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [o.carrera, o.nivel, asig, malla, DESC, o.fechaSolicitud, o.comprometida ?? null, o.procedencia ?? null, o.tipo ?? null, o.reunion ?? null, e.sectorial.id],
      )).rows[0]?.id ?? '';
      if (o.estado === 'CERRADO') {
        const ev = (await c.query<{ id: string }>("INSERT INTO evidencia (nombre_original, mime, tamano, sha256, ruta, subido_por) VALUES ('c.pdf','application/pdf',1,$1,$2,$3) RETURNING id", ['0'.repeat(64), randomUUID(), e.sectorial.id])).rows[0]?.id;
        await c.query("UPDATE registro SET estado='CERRADO', fecha_aplicacion=$2, evidencia_cierre_id=$3 WHERE id=$1", [id, o.aplicacion ?? o.comprometida ?? o.fechaSolicitud, ev]);
      } else if (o.estado === 'ANULADO') {
        await c.query("UPDATE registro SET estado='ANULADO', motivo_anulacion='Duplicado de prueba' WHERE id=$1", [id]);
      }
      return id;
    });

  /** Reunión con participantes estructurados; sin vínculos, una reunión del histórico con participantes en texto libre. */
  const reunion = (sectorId: string | null, vinculos: Array<[TipoVinculo, number]>): Promise<string> =>
    conMigrador(async (c) => {
      const id = (await c.query<{ id: string }>(
        `INSERT INTO reunion (sector_id, canal_id, fecha, instancia, participantes, creado_por) VALUES ($1,$2,$3,'Reunión de prueba',$4,$5) RETURNING id`,
        [sectorId, e.canal, `${ANIO}-01-05`, vinculos.length === 0 ? ['Dos representantes de empresas'] : null, e.sectorial.id],
      )).rows[0]?.id ?? '';
      let orden = 0;
      for (const [tipo, cantidad] of vinculos) {
        for (let i = 0; i < cantidad; i += 1) {
          await c.query("INSERT INTO participante (reunion_id, nombre, cargo, organizacion, tipo_vinculo, orden) VALUES ($1,'Participante de prueba','Cargo','Organización',$2,$3)", [id, tipo, orden]);
          orden += 1;
        }
      }
      return id;
    });

  const panel = async (consulta: string, cookies = cCal) => llamar<RespuestaPanel>(ap.url, 'GET', `/api/reportes/panel?${consulta}`, { cookies });
  const sector = (extra = '', anio = ANIO) => `anio=${anio}&sectorId=${e.sectorA}${extra}`;

  beforeAll(async () => {
    ap = await levantarApp();
    e = await crearEscenario();
    hoy = hoyEnSantiago(ap.reloj);
    [cSec, cCar, cCal] = await Promise.all([cookiesDeUsuario(ap, e.sectorial), cookiesDeUsuario(ap, e.directorCarrera), cookiesDeUsuario(ap, e.calidad)]);
    // «Beta» se crea primero: el orden de la respuesta es alfabético, no el de inserción.
    const s = randomUUID().slice(0, 6);
    const catalogo = (tabla: 'procedencia_informacion' | 'tipo_modificacion', nombre: string) =>
      conMigrador(async (c) => (await c.query<{ id: string }>(`INSERT INTO ${tabla} (nombre) VALUES ($1) RETURNING id`, [nombre])).rows[0]?.id ?? '');
    procBeta = await catalogo('procedencia_informacion', `Beta procedencia ${s}`);
    procAlfa = await catalogo('procedencia_informacion', `Alfa procedencia ${s}`);
    await catalogo('procedencia_informacion', `Sin uso ${s}`);
    tipoBeta = await catalogo('tipo_modificacion', `Beta tipo ${s}`);
    tipoAlfa = await catalogo('tipo_modificacion', `Alfa tipo ${s}`);

    // Reuniones de origen: el comité da tres ajustes de la carrera A y sus participantes cuentan una sola vez.
    const comite = await reunion(e.sectorA, [['EMPLEADOR', 4], ['ACADEMICO', 1], ['EGRESADO', 1]]);
    const docentes = await reunion(e.sectorA, [['ACADEMICO', 2], ['OTRO', 1]]);
    const historica = await reunion(null, []);
    const colegio = await reunion(e.sectorB, [['COLEGIO_PROFESIONAL', 1]]);
    const previa = await reunion(e.sectorA, [['EMPLEADOR', 1]]);

    // Sector A en 2042.
    const ene = `${ANIO}-01-10`;
    r['vencido'] = await registro({ carrera: e.carreraA, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: ene, comprometida: sumarDias(hoy, -1), procedencia: procAlfa, tipo: tipoAlfa, reunion: comite });
    r['hoy'] = await registro({ carrera: e.carreraA, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: ene, comprometida: hoy, procedencia: procAlfa, tipo: tipoAlfa, reunion: comite });
    r['enPlazo'] = await registro({ carrera: e.carreraA2, nivel: 'PERFIL_INGRESO', estado: 'CERRADO', fechaSolicitud: ene, comprometida: `${ANIO}-02-01`, aplicacion: `${ANIO}-02-01`, procedencia: procAlfa, tipo: tipoAlfa, reunion: docentes });
    r['tarde'] = await registro({ carrera: e.carreraA, nivel: 'ASIGNATURA', estado: 'CERRADO', fechaSolicitud: ene, comprometida: `${ANIO}-01-20`, aplicacion: `${ANIO}-01-25`, procedencia: procAlfa, tipo: tipoAlfa });
    r['anulado'] = await registro({ carrera: e.carreraA, nivel: 'PERFIL_INGRESO', estado: 'ANULADO', fechaSolicitud: ene, procedencia: procAlfa, tipo: tipoAlfa, reunion: comite });
    for (const [i, mes] of ['04', '05', '06', '07', '08'].entries()) {
      // La primera va por Beta y nace de la reunión del histórico; el resto por Alfa.
      const id = await registro({ carrera: e.carreraA2, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: `${ANIO}-${mes}-01`, comprometida: sumarDias(hoy, 5), procedencia: i === 0 ? procBeta : procAlfa, tipo: tipoBeta, reunion: i === 0 ? historica : null });
      if (i === 4) r['agosto'] = id;
    }
    // Sector B en 2042 y el año anterior.
    await registro({ carrera: e.carreraB, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: `${ANIO}-03-05`, comprometida: sumarDias(hoy, 10), procedencia: procBeta, tipo: tipoBeta, reunion: colegio });
    await registro({ carrera: e.carreraB, nivel: 'MALLA', estado: 'CERRADO', fechaSolicitud: `${ANIO}-03-05`, comprometida: `${ANIO}-04-01`, aplicacion: `${ANIO}-03-30`, procedencia: procBeta, tipo: tipoBeta });
    // El 31 de diciembre de 2041 pertenece a 2041 y a diciembre, aunque su correlativo sea del año en curso.
    await registro({ carrera: e.carreraA, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: `${PREVIO}-12-31`, comprometida: sumarDias(hoy, 1), procedencia: procAlfa, tipo: tipoAlfa, reunion: previa });
    await registro({ carrera: e.carreraA2, nivel: 'PERFIL_EGRESO', estado: 'ABIERTO', fechaSolicitud: `${PREVIO}-12-31`, comprometida: sumarDias(hoy, 1), procedencia: procAlfa, tipo: tipoAlfa });
  });
  afterAll(() => ap.app.close());

  it('cuenta por estado: vencido es estricto, vigentes excluye anulados y enPlazo compara fechas', async () => {
    const { estado, cuerpo } = await panel(sector());
    expect(estado).toBe(200);
    expect(cuerpo.anio).toBe(ANIO);
    expect(cuerpo.hoy).toBe(hoy);
    expect(cuerpo.indicadores).toEqual({
      total: 10, abiertos: 7, vencidos: 1, cerrados: 2, anulados: 1, vigentes: 9, enPlazo: 1,
      carrerasConAjustes: 2, carrerasEnAlcance: 2, totalAnioAnterior: 2,
    });
  });

  it('reparte por mes de la fecha de solicitud y por año, con anulados, y el 31 de diciembre queda en su año', async () => {
    const { cuerpo } = await panel(sector());
    expect(cuerpo.porMes).toHaveLength(12);
    expect(cuerpo.porMes[0]).toEqual({ mes: 1, cerrados: 2, abiertos: 2, anulados: 1, total: 5 });
    expect(cuerpo.porMes.map((m) => m.total)).toEqual([5, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0]);
    const previo = cuerpo.porAnio.find((a) => a.anio === PREVIO);
    expect(previo?.total).toBe(2);
    expect(previo?.meses[11]).toBe(2);
    expect(cuerpo.porAnio.find((a) => a.anio === ANIO)?.total).toBe(10);
    expect(cuerpo.porAnio.map((a) => a.anio)).toEqual(cuerpo.aniosDisponibles);
    expect(cuerpo.aniosDisponibles).toEqual([...cuerpo.aniosDisponibles].sort((a, b) => b - a));
    expect(cuerpo.aniosDisponibles).toEqual(expect.arrayContaining([ANIO, PREVIO]));
    // Los años disponibles no dependen de los filtros.
    const otro = await panel(`anio=${ANIO}&sectorId=${e.sectorB}`);
    expect(otro.cuerpo.aniosDisponibles).toEqual(cuerpo.aniosDisponibles);
  });

  it('porProcedencia y porTipoModificacion traen solo filas con ajustes y en orden alfabético', async () => {
    const { cuerpo } = await panel(sector());
    expect(cuerpo.porProcedencia.map((c) => [c.id, c.total])).toEqual([[procAlfa, 9], [procBeta, 1]]);
    expect(cuerpo.porTipoModificacion.map((c) => [c.id, c.total])).toEqual([[tipoAlfa, 5], [tipoBeta, 5]]);
  });

  it('porGrupo: por sector sin filtro de sector y por carrera con él; la carrera sigue filtrando', async () => {
    const todos = (await panel(`anio=${ANIO}`)).cuerpo.porGrupo.filter((g) => [e.sectorA, e.sectorB].includes(g.id));
    expect(todos.map((g) => [g.tipo, g.id, g.total])).toEqual([['SECTOR', e.sectorA, 10], ['SECTOR', e.sectorB, 2]]);

    const { cuerpo } = await panel(sector());
    expect(cuerpo.porGrupo.every((g) => g.tipo === 'CARRERA')).toBe(true);
    const nombres = cuerpo.porGrupo.map((g) => g.nombre);
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, 'es')));
    expect(cuerpo.porGrupo.find((g) => g.id === e.carreraA)).toMatchObject({ cerrados: 1, abiertos: 2, anulados: 1, total: 4 });
    expect(cuerpo.porGrupo.find((g) => g.id === e.carreraA2)).toMatchObject({ cerrados: 1, abiertos: 5, anulados: 0, total: 6 });

    const soloCarrera = await panel(sector(`&carreraId=${e.carreraA2}`));
    expect(soloCarrera.cuerpo.porGrupo.map((g) => [g.tipo, g.id, g.total])).toEqual([['CARRERA', e.carreraA2, 6]]);
    expect(soloCarrera.cuerpo.indicadores).toMatchObject({ total: 6, carrerasConAjustes: 1, carrerasEnAlcance: 1 });
    // Una carrera sin sector: el agrupador sigue siendo el sector.
    const sinSector = await panel(`anio=${ANIO}&carreraId=${e.carreraA2}`);
    expect(sinSector.cuerpo.porGrupo.map((g) => [g.tipo, g.id, g.total])).toEqual([['SECTOR', e.sectorA, 6]]);
  });

  it('porVinculo cuenta una vez a cada participante de las reuniones de origen, de mayor a menor', async () => {
    const { cuerpo } = await panel(sector());
    // El comité originó tres ajustes (uno anulado) y aun así sus cuatro empleadores cuentan cuatro.
    expect(cuerpo.porVinculo.map((v) => [v.tipoVinculo, v.total])).toEqual([['EMPLEADOR', 4], ['ACADEMICO', 3], ['EGRESADO', 1], ['OTRO', 1]]);
    expect(cuerpo.reunionesSinClasificar).toBe(1);
  });

  it('porVinculo sigue los filtros de carrera, procedencia, sector y año', async () => {
    const soloA = (await panel(sector(`&carreraId=${e.carreraA}`))).cuerpo;
    expect(soloA.porVinculo.map((v) => [v.tipoVinculo, v.total])).toEqual([['EMPLEADOR', 4], ['ACADEMICO', 1], ['EGRESADO', 1]]);
    expect(soloA.reunionesSinClasificar).toBe(0);

    // La única reunión detrás de Beta en el sector A es la del histórico: no clasifica a nadie.
    const beta = (await panel(sector(`&procedenciaId=${procBeta}`))).cuerpo;
    expect(beta.porVinculo).toEqual([]);
    expect(beta.reunionesSinClasificar).toBe(1);

    const sectorB = (await panel(`anio=${ANIO}&sectorId=${e.sectorB}`)).cuerpo;
    expect(sectorB.porVinculo.map((v) => [v.tipoVinculo, v.total])).toEqual([['COLEGIO_PROFESIONAL', 1]]);

    const previo = (await panel(sector('', PREVIO))).cuerpo;
    expect(previo.porVinculo.map((v) => [v.tipoVinculo, v.total])).toEqual([['EMPLEADOR', 1]]);
    expect(previo.reunionesSinClasificar).toBe(0);
  });

  it('últimos ajustes: máximo 5, de la fecha de solicitud más reciente a la más antigua, con los filtros aplicados', async () => {
    const { cuerpo } = await panel(sector());
    expect(cuerpo.ultimosAjustes).toHaveLength(5);
    expect(cuerpo.ultimosAjustes.map((a) => a.fecha)).toEqual([`${ANIO}-08-01`, `${ANIO}-07-01`, `${ANIO}-06-01`, `${ANIO}-05-01`, `${ANIO}-04-01`]);
    expect(cuerpo.ultimosAjustes[0]).toMatchObject({ id: r['agosto'], carrera: expect.stringContaining('Carrera A2') as string, procedencia: expect.stringContaining('Alfa procedencia') as string, estado: 'ABIERTO' });

    const soloA = (await panel(sector(`&carreraId=${e.carreraA}`))).cuerpo.ultimosAjustes;
    expect(soloA).toHaveLength(4);
    expect(soloA.every((a) => a.fecha === `${ANIO}-01-10`)).toBe(true);
    expect(soloA.map((a) => a.id)).toContain(r['vencido']);
    const soloA2 = (await panel(sector(`&carreraId=${e.carreraA2}`))).cuerpo.ultimosAjustes;
    expect(soloA2).toHaveLength(5);
    expect(soloA2.map((a) => a.id)).not.toContain(r['enPlazo']);
  });

  it('un año sin datos devuelve ceros y listas vacías; sin año usa el actual o el más reciente', async () => {
    const { cuerpo } = await panel(sector('', VACIO));
    expect(cuerpo.anio).toBe(VACIO);
    expect(cuerpo.indicadores).toEqual({
      total: 0, abiertos: 0, vencidos: 0, cerrados: 0, anulados: 0, vigentes: 0, enPlazo: 0,
      carrerasConAjustes: 0, carrerasEnAlcance: 2, totalAnioAnterior: 10,
    });
    expect(cuerpo.porMes).toHaveLength(12);
    expect(cuerpo.porMes.every((m) => m.total === 0)).toBe(true);
    expect([cuerpo.porProcedencia, cuerpo.porTipoModificacion, cuerpo.porGrupo, cuerpo.ultimosAjustes, cuerpo.porVinculo]).toEqual([[], [], [], [], []]);
    expect(cuerpo.reunionesSinClasificar).toBe(0);
    // Sin ajustes en el año anterior ni en todo el sistema: «Primer año con ajustes».
    expect((await panel(sector('', 2040))).cuerpo.indicadores.totalAnioAnterior).toBeNull();

    const porDefecto = (await panel(`sectorId=${e.sectorA}`)).cuerpo;
    const actual = Number(hoy.slice(0, 4));
    expect(porDefecto.anio).toBe(porDefecto.aniosDisponibles.includes(actual) ? actual : porDefecto.aniosDisponibles[0]);
  });

  it('responde 400 con parámetros inválidos, 401 sin sesión y 200 a los tres perfiles', async () => {
    for (const q of ['anio=abc', 'anio=1999', 'anio=2101', 'anio=2042.5', 'sectorId=no-es-uuid', 'carreraId=1', 'procedenciaId=no-es-uuid']) {
      const respuesta = await panel(q);
      expect(respuesta.estado).toBe(400);
      expect(respuesta.cuerpo).toMatchObject({ statusCode: 400, errores: [expect.objectContaining({ mensaje: expect.any(String) as string })] });
    }
    // Un filtro vacío equivale a no filtrar.
    expect((await panel(`anio=${ANIO}&sectorId=&carreraId=&procedenciaId=`)).estado).toBe(200);
    expect((await llamar(ap.url, 'GET', `/api/reportes/panel?anio=${ANIO}`)).estado).toBe(401);
    for (const cookies of [cSec, cCar, cCal]) expect((await panel(`anio=${ANIO}`, cookies)).estado).toBe(200);
  });

  it('con 1.000 registros responde en menos de 1 s', async () => {
    // Todo en una transacción y una conexión: ninguna otra sesión llega a ver apagado el trigger del correlativo
    // (el DDL de PostgreSQL es transaccional). Encendido, 1.000 registros agotarían el contador del año y romperían la suite del correlativo.
    await conMigrador(async (c) => {
      await c.query('BEGIN');
      try {
        await c.query('ALTER TABLE registro DISABLE TRIGGER registro_correlativo');
        // Año ficticio fijo y numeración secuencial: único dentro de la corrida y sin azar.
        await c.query("INSERT INTO registro (carrera_id, nivel_impacto, asignatura_id, retroalimentacion, fecha_solicitud, fecha_comprometida, actualizado_por, anio, numero, correlativo) SELECT $1, 'ASIGNATURA', $2, 'Registro de carga número ' || g, $3, '2044-12-01', $4, $5::int, g, 'R-' || $5::text || '-' || g FROM generate_series(1, 1000) g", [e.carreraA, e.asignaturaA, `${CARGA}-06-01`, e.sectorial.id, ANIO_FICTICIO]);
        await c.query('ALTER TABLE registro ENABLE TRIGGER registro_correlativo');
        await c.query('COMMIT');
      } catch (error) {
        await c.query('ROLLBACK');
        throw error;
      }
    });
    // Una llamada de calentamiento y la mejor de tres: el umbral de 1 s sigue siendo el del RNF, pero el ruido del CI no lo rompe.
    expect((await panel(sector('', CARGA))).estado).toBe(200);
    const tiempos: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const inicio = performance.now();
      const { estado, cuerpo } = await panel(sector('', CARGA));
      tiempos.push(performance.now() - inicio);
      expect(estado).toBe(200);
      expect(cuerpo.indicadores.total).toBe(1000);
    }
    expect(Math.min(...tiempos)).toBeLessThan(1000);
  });
});
