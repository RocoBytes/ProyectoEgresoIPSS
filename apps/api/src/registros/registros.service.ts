import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { DetalleRegistro, EdicionRegistro, EntradaHistorial, EvidenciaResumen, FilaRegistro, RespuestaAnios, RespuestaEdicion, RespuestaListadoRegistros } from '@ipss/shared';
import { AlcanceService } from '../acceso/alcance.service';
import type { UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { aFechaBd, deFechaBd, hoyEnSantiago } from '../comun/fecha-texto';
import { textoDelObjeto } from '../comun/objeto-registro';
import { RELOJ, type Reloj } from '../comun/reloj';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ListarRegistrosDto } from './dto/listar-registros.dto';
import { condicionesDeRegistros, ORDEN_DE_REGISTROS } from './filtros-registros';

export const POR_PAGINA = 10;

const camel = (columna: string): string => columna.replace(/_([a-z])/g, (_m, l: string) => l.toUpperCase());

const resumen = (e: { id: string; nombreOriginal: string; mime: string; tamano: number; sha256: string }): EvidenciaResumen => ({
  id: e.id,
  nombreOriginal: e.nombreOriginal,
  mime: e.mime,
  tamano: e.tamano,
  sha256: e.sha256,
});

@Injectable()
export class RegistrosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alcance: AlcanceService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async listar(filtros: ListarRegistrosDto): Promise<RespuestaListadoRegistros> {
    const hoy = aFechaBd(hoyEnSantiago(this.reloj));
    const pagina = filtros.pagina ?? 1;
    const donde = condicionesDeRegistros(filtros, hoy);
    const [total, filas] = await Promise.all([
      this.prisma.registro.count({ where: donde }),
      this.prisma.registro.findMany({
        where: donde,
        orderBy: ORDEN_DE_REGISTROS,
        skip: (pagina - 1) * POR_PAGINA,
        take: POR_PAGINA,
        select: {
          id: true, correlativo: true, nivelImpacto: true, recurso: true, estado: true,
          fechaSolicitud: true, fechaAplicacion: true, fechaComprometida: true,
          carrera: { select: { id: true, nombre: true } },
          asignatura: { select: { nombre: true } },
          versionMalla: { select: { anio: true } },
          procedencia: { select: { nombre: true } },
          tipoModificacion: { select: { nombre: true } },
          reunion: { select: { canal: { select: { nombre: true } } } },
        },
      }),
    ]);
    const resultado: FilaRegistro[] = filas.map((f) => ({
      id: f.id,
      correlativo: f.correlativo,
      fechaSolicitud: deFechaBd(f.fechaSolicitud),
      carrera: f.carrera,
      asignatura: f.asignatura?.nombre ?? null,
      // En el histórico la procedencia se rellenó desde el canal; el canal queda como último recurso.
      procedencia: f.procedencia?.nombre ?? f.reunion?.canal.nombre ?? null,
      tipoModificacion: f.tipoModificacion?.nombre ?? null,
      nivelImpacto: f.nivelImpacto,
      objeto: textoDelObjeto({ nivelImpacto: f.nivelImpacto, carrera: f.carrera.nombre, asignatura: f.asignatura?.nombre, anioMalla: f.versionMalla?.anio, recurso: f.recurso }),
      fechaAplicacion: f.fechaAplicacion === null ? null : deFechaBd(f.fechaAplicacion),
      fechaComprometida: f.fechaComprometida === null ? null : deFechaBd(f.fechaComprometida),
      estado: f.estado,
      vencido: f.estado === 'ABIERTO' && f.fechaComprometida !== null && f.fechaComprometida < hoy,
    }));
    return { filas: resultado, total, pagina, porPagina: POR_PAGINA };
  }

  async anios(): Promise<RespuestaAnios> {
    const filas = await this.prisma.$queryRaw<Array<{ anio: number }>>`SELECT DISTINCT EXTRACT(YEAR FROM r.fecha_solicitud)::int AS anio FROM registro r ORDER BY 1 DESC`;
    return filas.map((f) => f.anio);
  }

  async detalle(usuario: UsuarioAutenticado, id: string): Promise<DetalleRegistro> {
    const r = await this.prisma.registro.findUnique({
      where: { id },
      include: {
        carrera: { include: { sector: true } },
        asignatura: true,
        versionMalla: true,
        procedencia: true,
        tipoModificacion: true,
        evidenciaCierre: true,
        reunion: {
          include: {
            canal: true,
            creador: { select: { nombre: true } },
            evidencias: { orderBy: { creadoEn: 'asc' } },
            participantesEstructurados: { orderBy: { orden: 'asc' } },
            registros: { where: { id: { not: id } }, include: { carrera: true, asignatura: true, versionMalla: true }, orderBy: [{ anio: 'asc' }, { numero: 'asc' }] },
          },
        },
        historialEstados: { include: { usuario: { select: { nombre: true } } } },
        historialCambios: { include: { usuario: { select: { nombre: true } } } },
      },
    });
    if (r === null) throw new NotFoundException('No encontramos ese registro');
    const hoy = aFechaBd(hoyEnSantiago(this.reloj));
    const objeto = (x: typeof r): string => textoDelObjeto({ nivelImpacto: x.nivelImpacto, carrera: x.carrera.nombre, asignatura: x.asignatura?.nombre, anioMalla: x.versionMalla?.anio, recurso: x.recurso });

    const tiposEstado = { ABIERTO: 'CREACION', CERRADO: 'CIERRE', ANULADO: 'ANULACION' } as const;
    const estados: EntradaHistorial[] = r.historialEstados.map((h) => ({ tipo: tiposEstado[h.estadoNuevo], fecha: h.creadoEn.toISOString(), usuario: h.usuario.nombre }));
    // Un cierre o una anulación también deja un historial_cambio (fecha de aplicación, evidencia...) con la misma marca de tiempo: no es una edición.
    const marcasDeEstado = new Set(r.historialEstados.map((h) => h.creadoEn.getTime()));
    const ediciones: EntradaHistorial[] = r.historialCambios
      .filter((h) => !marcasDeEstado.has(h.creadoEn.getTime()))
      .map((h) => ({
        tipo: 'EDICION' as const,
        fecha: h.creadoEn.toISOString(),
        usuario: h.usuario.nombre,
        cambios: Object.fromEntries(Object.entries(h.cambios as Record<string, { antes: unknown; despues: unknown }>).map(([k, v]) => [camel(k), v])),
      }));
    const historial = [...estados, ...ediciones].sort((a, b) => b.fecha.localeCompare(a.fecha));

    const evidencias = r.reunion?.evidencias ?? [];
    const acta = evidencias.find((e) => e.mime === 'application/pdf');
    const modificable = r.estado === 'ABIERTO' && (await this.alcance.puedeModificarCarrera(usuario, r.carreraId));
    let motivoConsulta: string | undefined;
    if (r.estado === 'ABIERTO' && !modificable) {
      motivoConsulta = await this.motivoDeConsulta(usuario, r.carrera.nombre);
    }
    return {
      id: r.id,
      correlativo: r.correlativo,
      estado: r.estado,
      vencido: r.estado === 'ABIERTO' && r.fechaComprometida !== null && r.fechaComprometida < hoy,
      sector: { id: r.carrera.sector.id, nombre: r.carrera.sector.nombre },
      carrera: { id: r.carrera.id, nombre: r.carrera.nombre },
      nivelImpacto: r.nivelImpacto,
      objeto: objeto(r),
      recurso: r.recurso,
      procedencia: r.procedencia?.nombre ?? r.reunion?.canal.nombre ?? null,
      tipoModificacion: r.tipoModificacion?.nombre ?? null,
      retroalimentacion: r.retroalimentacion,
      resumenAjuste: r.resumenAjuste,
      incorporacion: r.incorporacion,
      fechaSolicitud: deFechaBd(r.fechaSolicitud),
      fechaAplicacion: r.fechaAplicacion === null ? null : deFechaBd(r.fechaAplicacion),
      fechaComprometida: r.fechaComprometida === null ? null : deFechaBd(r.fechaComprometida),
      comentarioCierre: r.comentarioCierre,
      motivoAnulacion: r.motivoAnulacion,
      evidenciaCierre: r.evidenciaCierre === null ? null : resumen(r.evidenciaCierre),
      creadoEn: r.creadoEn.toISOString(),
      reunion: r.reunion === null
        ? null
        : {
            id: r.reunion.id,
            canal: r.reunion.canal.nombre,
            fecha: deFechaBd(r.reunion.fecha),
            instancia: r.reunion.instancia,
            participantes: r.reunion.participantes,
            participantesEstructurados: r.reunion.participantesEstructurados,
            creadoPor: r.reunion.creador.nombre,
            evidencias: { acta: acta === undefined ? null : resumen(acta), fotos: evidencias.filter((e) => e.mime.startsWith('image/')).map(resumen) },
          },
      historial,
      otrosRegistros: (r.reunion?.registros ?? []).map((o) => ({ id: o.id, correlativo: o.correlativo, carrera: o.carrera.nombre, nivelImpacto: o.nivelImpacto, objeto: objeto(o as unknown as typeof r) })),
      permisos: modificable || motivoConsulta === undefined ? { puedeModificar: modificable } : { puedeModificar: false, motivoConsulta },
    };
  }

  motivoDeConsulta(usuario: UsuarioAutenticado, carrera: string): Promise<string> {
    return this.alcance.motivoDeConsulta(usuario, carrera, 'este registro');
  }

  async editar(usuario: UsuarioAutenticado, id: string, cambios: EdicionRegistro): Promise<RespuestaEdicion> {
    const actual = await this.prisma.registro.findUnique({
      where: { id },
      select: { retroalimentacion: true, resumenAjuste: true, incorporacion: true, carreraId: true, carrera: { select: { nombre: true } } },
    });
    if (actual === null) throw new NotFoundException('No encontramos ese registro');
    if (!(await this.alcance.puedeModificarCarrera(usuario, actual.carreraId))) {
      throw new ForbiddenException(await this.motivoDeConsulta(usuario, actual.carrera.nombre));
    }
    const data: Prisma.RegistroUpdateInput = {};
    if (cambios.retroalimentacion !== undefined && cambios.retroalimentacion !== actual.retroalimentacion) data.retroalimentacion = cambios.retroalimentacion;
    if (cambios.resumenAjuste !== undefined && cambios.resumenAjuste !== (actual.resumenAjuste ?? '')) data.resumenAjuste = cambios.resumenAjuste === '' ? null : cambios.resumenAjuste;
    if (cambios.incorporacion !== undefined && cambios.incorporacion !== actual.incorporacion) data.incorporacion = cambios.incorporacion;
    if (Object.keys(data).length === 0) return { sinCambios: true };
    // Un registro cerrado o anulado lo rechaza el trigger de la base y el filtro global lo traduce a 409.
    await this.prisma.registro.update({ where: { id }, data: { ...data, actualizador: { connect: { id: usuario.id } } } });
    return { sinCambios: false };
  }
}
