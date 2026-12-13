import { Inject, Injectable } from '@nestjs/common';
import type { ConteoPorEstado, PanelAjuste, PanelAnio, PanelGrupo, PanelMes, PanelProcedencia, PanelTipoModificacion, PanelVinculo, RespuestaPanel, TipoVinculo } from '@ipss/shared';
import { porNombre } from '../catalogos/catalogos.service';
import { hoyEnSantiago } from '../comun/fecha-texto';
import { RELOJ, type Reloj } from '../comun/reloj';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { PanelDto } from './dto/panel.dto';

const MAXIMO_AJUSTES = 5;

type Estado = 'ABIERTO' | 'CERRADO' | 'ANULADO';

const sinConteo = (): ConteoPorEstado => ({ cerrados: 0, abiertos: 0, anulados: 0 });
const sumar = (c: ConteoPorEstado, estado: Estado, n: number): void => {
  if (estado === 'CERRADO') c.cerrados += n;
  else if (estado === 'ABIERTO') c.abiertos += n;
  else c.anulados += n;
};
const totalDe = (c: ConteoPorEstado): number => c.cerrados + c.abiertos + c.anulados;

/** Indicadores del panel. Todo se agrega en la base; el año de un ajuste es el de su fecha de solicitud. */
@Injectable()
export class ReportesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async panel(filtros: PanelDto): Promise<RespuestaPanel> {
    const hoy = hoyEnSantiago(this.reloj);
    const aniosDisponibles = await this.aniosDisponibles();
    const anio = filtros.anio ?? this.anioPorDefecto(aniosDisponibles, Number(hoy.slice(0, 4)));

    // Siempre valores enlazados (`${}`), nunca texto concatenado.
    const alcance = Prisma.sql`${filtros.sectorId === undefined ? Prisma.empty : Prisma.sql`AND ca.sector_id = ${filtros.sectorId}::uuid`} ${filtros.carreraId === undefined ? Prisma.empty : Prisma.sql`AND ca.id = ${filtros.carreraId}::uuid`} ${filtros.procedenciaId === undefined ? Prisma.empty : Prisma.sql`AND r.procedencia_id = ${filtros.procedenciaId}::uuid`}`;
    const delAnio = Prisma.sql`AND EXTRACT(YEAR FROM r.fecha_solicitud)::int = ${anio}::int`;

    const [mensual, cifras, procedencias, tipos, grupos, vinculos, ajustes, carrerasEnAlcance] = await Promise.all([
      this.mensual(alcance),
      this.cifras(alcance, delAnio, hoy),
      this.porProcedencia(alcance, delAnio),
      this.porTipoModificacion(alcance, delAnio),
      this.porGrupo(alcance, delAnio, filtros.sectorId !== undefined),
      this.porVinculo(alcance, delAnio),
      this.ultimosAjustes(alcance, delAnio),
      this.prisma.carrera.count({ where: { ...(filtros.sectorId === undefined ? {} : { sectorId: filtros.sectorId }), ...(filtros.carreraId === undefined ? {} : { id: filtros.carreraId }) } }),
    ]);

    const porMes: PanelMes[] = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ...sinConteo(), total: 0 }));
    const totalesAnio = sinConteo();
    const porAnio: PanelAnio[] = aniosDisponibles.map((a) => ({ anio: a, total: 0, meses: Array<number>(12).fill(0) }));
    for (const f of mensual) {
      const fila = porAnio.find((x) => x.anio === f.anio);
      if (fila !== undefined) {
        fila.total += f.n;
        fila.meses[f.mes - 1] = (fila.meses[f.mes - 1] ?? 0) + f.n;
      }
      if (f.anio === anio) {
        const m = porMes[f.mes - 1];
        if (m !== undefined) {
          sumar(m, f.estado, f.n);
          m.total += f.n;
        }
        sumar(totalesAnio, f.estado, f.n);
      }
    }
    const total = totalDe(totalesAnio);
    const previo = anio - 1;

    return {
      anio,
      hoy,
      aniosDisponibles,
      indicadores: {
        total,
        abiertos: totalesAnio.abiertos,
        vencidos: cifras.vencidos,
        cerrados: totalesAnio.cerrados,
        anulados: totalesAnio.anulados,
        vigentes: total - totalesAnio.anulados,
        enPlazo: cifras.enPlazo,
        carrerasConAjustes: cifras.carreras,
        carrerasEnAlcance,
        totalAnioAnterior: aniosDisponibles.includes(previo) ? (porAnio.find((x) => x.anio === previo)?.total ?? 0) : null,
      },
      porMes,
      porAnio,
      porProcedencia: procedencias,
      porTipoModificacion: tipos,
      porGrupo: grupos,
      porVinculo: vinculos.porVinculo,
      reunionesSinClasificar: vinculos.sinClasificar,
      ultimosAjustes: ajustes,
    };
  }

  /** El año en curso si tiene registros; si no, el más reciente que los tenga; sin datos, el año en curso. */
  private anioPorDefecto(disponibles: number[], actual: number): number {
    return disponibles.includes(actual) ? actual : (disponibles[0] ?? actual);
  }

  private async aniosDisponibles(): Promise<number[]> {
    const filas = await this.prisma.$queryRaw<Array<{ anio: number }>>`SELECT DISTINCT EXTRACT(YEAR FROM r.fecha_solicitud)::int AS anio FROM registro r ORDER BY 1 DESC`;
    return filas.map((f) => f.anio);
  }

  /** Un solo recorrido por año, mes y estado alimenta las series por mes y por año y el comparativo con el año anterior. */
  private async mensual(alcance: Prisma.Sql): Promise<Array<{ anio: number; mes: number; estado: Estado; n: number }>> {
    return this.prisma.$queryRaw`
      SELECT EXTRACT(YEAR FROM r.fecha_solicitud)::int AS anio, EXTRACT(MONTH FROM r.fecha_solicitud)::int AS mes, r.estado::text AS estado, count(*)::int AS n
      FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
      WHERE TRUE ${alcance}
      GROUP BY 1, 2, 3`;
  }

  private async cifras(alcance: Prisma.Sql, delAnio: Prisma.Sql, hoy: string): Promise<{ vencidos: number; enPlazo: number; carreras: number }> {
    // Vencidos y en plazo solo cuentan los registros con fecha comprometida (el histórico);
    // los ajustes nuevos no fijan una, así que no participan de esas dos métricas.
    const filas = await this.prisma.$queryRaw<Array<{ vencidos: number; en_plazo: number; carreras: number }>>`
      SELECT count(*) FILTER (WHERE r.estado = 'ABIERTO' AND r.fecha_comprometida < ${hoy}::date)::int AS vencidos,
             count(*) FILTER (WHERE r.estado = 'CERRADO' AND r.fecha_aplicacion <= r.fecha_comprometida)::int AS en_plazo,
             count(DISTINCT r.carrera_id)::int AS carreras
      FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
      WHERE TRUE ${alcance} ${delAnio}`;
    const f = filas[0];
    return { vencidos: f?.vencidos ?? 0, enPlazo: f?.en_plazo ?? 0, carreras: f?.carreras ?? 0 };
  }

  /** Ajustes por procedencia de la información; los históricos sin procedencia se agrupan aparte. */
  private async porProcedencia(alcance: Prisma.Sql, delAnio: Prisma.Sql): Promise<PanelProcedencia[]> {
    const filas = await this.prisma.$queryRaw<Array<{ id: string | null; nombre: string | null; n: number }>>`
      SELECT pi.id, pi.nombre, count(*)::int AS n
      FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
           LEFT JOIN procedencia_informacion pi ON pi.id = r.procedencia_id
      WHERE TRUE ${alcance} ${delAnio}
      GROUP BY pi.id, pi.nombre`;
    return filas
      .map((f) => ({ id: f.id ?? '', nombre: f.nombre ?? 'Sin procedencia', total: f.n }))
      .sort((a, b) => (a.nombre === 'Sin procedencia' ? 1 : b.nombre === 'Sin procedencia' ? -1 : porNombre(a, b)));
  }

  /** Ajustes por tipo de modificación; los históricos anteriores al catálogo se agrupan aparte. */
  private async porTipoModificacion(alcance: Prisma.Sql, delAnio: Prisma.Sql): Promise<PanelTipoModificacion[]> {
    const filas = await this.prisma.$queryRaw<Array<{ id: string | null; nombre: string | null; n: number }>>`
      SELECT tm.id, tm.nombre, count(*)::int AS n
      FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
           LEFT JOIN tipo_modificacion tm ON tm.id = r.tipo_modificacion_id
      WHERE TRUE ${alcance} ${delAnio}
      GROUP BY tm.id, tm.nombre`;
    return filas
      .map((f) => ({ id: f.id ?? '', nombre: f.nombre ?? 'Sin tipo', total: f.n }))
      .sort((a, b) => (a.nombre === 'Sin tipo' ? 1 : b.nombre === 'Sin tipo' ? -1 : porNombre(a, b)));
  }

  /** Por sector; con un sector elegido, por carrera de ese sector. */
  private async porGrupo(alcance: Prisma.Sql, delAnio: Prisma.Sql, porCarrera: boolean): Promise<PanelGrupo[]> {
    const filas = porCarrera
      ? await this.prisma.$queryRaw<Array<{ id: string; nombre: string; estado: Estado; n: number }>>`
          SELECT ca.id, ca.nombre, r.estado::text AS estado, count(*)::int AS n
          FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
          WHERE TRUE ${alcance} ${delAnio}
          GROUP BY ca.id, ca.nombre, r.estado`
      : await this.prisma.$queryRaw<Array<{ id: string; nombre: string; estado: Estado; n: number }>>`
          SELECT se.id, se.nombre, r.estado::text AS estado, count(*)::int AS n
          FROM registro r JOIN carrera ca ON ca.id = r.carrera_id JOIN sector se ON se.id = ca.sector_id
          WHERE TRUE ${alcance} ${delAnio}
          GROUP BY se.id, se.nombre, r.estado`;
    const grupos = new Map<string, PanelGrupo>();
    for (const f of filas) {
      const g = grupos.get(f.id) ?? { tipo: porCarrera ? ('CARRERA' as const) : ('SECTOR' as const), id: f.id, nombre: f.nombre, ...sinConteo(), total: 0 };
      sumar(g, f.estado, f.n);
      g.total += f.n;
      grupos.set(f.id, g);
    }
    // Mismo orden que GET /api/catalogos, en JS y no en la base.
    return [...grupos.values()].sort(porNombre);
  }

  /**
   * Quién está detrás de los ajustes filtrados: los participantes de sus reuniones de origen, por vínculo.
   * La reunión se toma una sola vez aunque haya originado varios ajustes, para no multiplicar a las personas.
   */
  private async porVinculo(alcance: Prisma.Sql, delAnio: Prisma.Sql): Promise<{ porVinculo: PanelVinculo[]; sinClasificar: number }> {
    const origen = Prisma.sql`
      SELECT DISTINCT r.reunion_id FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
      WHERE r.reunion_id IS NOT NULL ${alcance} ${delAnio}`;
    const [filas, sinClasificar] = await Promise.all([
      // Un enum de PostgreSQL ordena por su declaración: los empates quedan en un orden fijo.
      this.prisma.$queryRaw<Array<{ tipo: TipoVinculo; n: number }>>`
        SELECT p.tipo_vinculo::text AS tipo, count(*)::int AS n
        FROM participante p JOIN (${origen}) o ON o.reunion_id = p.reunion_id
        GROUP BY p.tipo_vinculo
        ORDER BY n DESC, p.tipo_vinculo`,
      this.prisma.$queryRaw<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM (${origen}) o
        WHERE NOT EXISTS (SELECT 1 FROM participante p WHERE p.reunion_id = o.reunion_id)`,
    ]);
    return { porVinculo: filas.map((f) => ({ tipoVinculo: f.tipo, total: f.n })), sinClasificar: sinClasificar[0]?.n ?? 0 };
  }

  private async ultimosAjustes(alcance: Prisma.Sql, delAnio: Prisma.Sql): Promise<PanelAjuste[]> {
    const filas = await this.prisma.$queryRaw<Array<{ id: string; correlativo: string; fecha: string; carrera: string; asignatura: string | null; procedencia: string | null; estado: Estado }>>`
      SELECT r.id, r.correlativo, to_char(r.fecha_solicitud, 'YYYY-MM-DD') AS fecha, ca.nombre AS carrera,
             a.nombre AS asignatura, COALESCE(pi.nombre, cn.nombre) AS procedencia, r.estado::text AS estado
      FROM registro r JOIN carrera ca ON ca.id = r.carrera_id
           LEFT JOIN asignatura a ON a.id = r.asignatura_id
           LEFT JOIN procedencia_informacion pi ON pi.id = r.procedencia_id
           LEFT JOIN reunion s ON s.id = r.reunion_id
           LEFT JOIN canal cn ON cn.id = s.canal_id
      WHERE TRUE ${alcance} ${delAnio}
      ORDER BY r.fecha_solicitud DESC, r.creado_en DESC, r.id DESC
      LIMIT ${MAXIMO_AJUSTES}::int`;
    return filas;
  }
}
