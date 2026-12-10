import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { stream } from 'exceljs';
import type { Response } from 'express';
import { aFechaBd, deFechaBd, hoyEnSantiago } from '../comun/fecha-texto';
import { textoDelObjeto } from '../comun/objeto-registro';
import { RELOJ, type Reloj } from '../comun/reloj';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ListarRegistrosDto } from './dto/listar-registros.dto';
import { condicionesDeRegistros, ORDEN_DE_REGISTROS } from './filtros-registros';

export const MAXIMO_FILAS_EXPORTACION = 20_000;
const TAMANO_LOTE = 1000;
export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const ESTADOS = { ABIERTO: 'Abierto', CERRADO: 'Cerrado', ANULADO: 'Anulado' } as const;

const COLUMNAS: ReadonlyArray<{ titulo: string; ancho: number }> = [
  { titulo: 'N°', ancho: 14 },
  { titulo: 'Fecha de solicitud', ancho: 16 },
  { titulo: 'Fecha de aplicación', ancho: 16 },
  { titulo: 'Sector', ancho: 24 },
  { titulo: 'Carrera', ancho: 34 },
  { titulo: 'Asignatura', ancho: 36 },
  { titulo: 'Objeto afectado', ancho: 36 },
  { titulo: 'Procedencia de la información', ancho: 30 },
  { titulo: 'Tipo de modificación', ancho: 28 },
  { titulo: 'Incorporación', ancho: 13 },
  { titulo: 'Retroalimentación', ancho: 60 },
  { titulo: 'Resumen del ajuste', ancho: 40 },
  { titulo: 'Estado', ancho: 11 },
  { titulo: 'Vencido', ancho: 9 },
  { titulo: 'Comentario de cierre', ancho: 40 },
  { titulo: 'Motivo de anulación', ancho: 40 },
  { titulo: 'Registrado por', ancho: 26 },
  { titulo: 'Registrado el', ancho: 18 },
];

const ddmmaaaa = (fecha: string): string => fecha.split('-').reverse().join('-');
const FORMATO_SANTIAGO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Marca de tiempo en Santiago como `dd-mm-aaaa hh:mm`. */
function marcaEnSantiago(fecha: Date): string {
  const p = Object.fromEntries(FORMATO_SANTIAGO.formatToParts(fecha).map((x) => [x.type, x.value]));
  return `${p['day'] ?? ''}-${p['month'] ?? ''}-${p['year'] ?? ''} ${p['hour'] ?? ''}:${p['minute'] ?? ''}`;
}

/** Exportación a Excel (RF-10): las mismas filas y el mismo orden que el listado filtrado, sin paginar. */
@Injectable()
export class ExportacionRegistrosService {
  private readonly registro = new Logger(ExportacionRegistrosService.name);
  /** Público para que una prueba pueda bajarlo sin crear miles de filas. */
  maximoFilas = MAXIMO_FILAS_EXPORTACION;
  /** Filas por lote; público por la misma razón. */
  tamanoLote = TAMANO_LOTE;
  /** Gancho de pruebas: se llama al terminar cada lote (con su número) para provocar cambios concurrentes entre lotes. */
  despuesDeCadaLote?: (lote: number) => Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async exportar(filtros: ListarRegistrosDto, respuesta: Response): Promise<void> {
    const hoyTexto = hoyEnSantiago(this.reloj);
    const hoy = aFechaBd(hoyTexto);
    const donde = condicionesDeRegistros(filtros, hoy);
    let iniciado = false;
    let libro: InstanceType<typeof stream.xlsx.WorkbookWriter> | undefined;
    try {
      // Conteo y lotes en una misma transacción REPEATABLE READ: todos ven la misma foto de la base. Sin esto, un registro
      // creado, cerrado o anulado mientras se exporta correría las páginas y duplicaría u omitiría filas. Es solo lectura
      // y sigue siendo streaming: cada lote se escribe a la respuesta antes de leer el siguiente.
      await this.prisma.$transaction(
        async (tx) => {
          // Antes de escribir nada: si el resultado no cabe, se responde un 400 normal y no un archivo a medias.
          const total = await tx.registro.count({ where: donde });
          if (total > this.maximoFilas) {
            throw new BadRequestException({
              statusCode: 400,
              message: `Hay ${total.toLocaleString('es-CL')} registros con estos filtros y el máximo por archivo es ${this.maximoFilas.toLocaleString('es-CL')}. Acota los filtros (año, sector, carrera o estado) y vuelve a exportar.`,
            });
          }
          iniciado = true;
          respuesta.setHeader('Content-Type', TIPO_XLSX);
          respuesta.setHeader('Content-Disposition', `attachment; filename="registros-${filtros.anio === undefined ? 'todos' : String(filtros.anio)}.xlsx"`);
          respuesta.setHeader('Cache-Control', 'private, no-store');
          libro = new stream.xlsx.WorkbookWriter({ stream: respuesta, useStyles: true, useSharedStrings: false });
          const hoja = libro.addWorksheet('Registros', { views: [{ state: 'frozen', ySplit: 1 }] });
          hoja.columns = COLUMNAS.map((c) => ({ width: c.ancho }));
          const encabezado = hoja.addRow(COLUMNAS.map((c) => c.titulo));
          encabezado.font = { bold: true };
          encabezado.commit();

          for (let desde = 0; desde < total; desde += this.tamanoLote) {
            const filas = await tx.registro.findMany({
              where: donde,
              orderBy: ORDEN_DE_REGISTROS,
              skip: desde,
              take: this.tamanoLote,
              select: {
                correlativo: true, nivelImpacto: true, recurso: true, retroalimentacion: true, resumenAjuste: true, incorporacion: true, estado: true,
                fechaSolicitud: true, fechaAplicacion: true, fechaComprometida: true,
                comentarioCierre: true, motivoAnulacion: true, creadoEn: true,
                reunion: { select: { canal: { select: { nombre: true } } } },
                procedencia: { select: { nombre: true } },
                tipoModificacion: { select: { nombre: true } },
                actualizador: { select: { nombre: true } },
                carrera: { select: { nombre: true, sector: { select: { nombre: true } } } },
                asignatura: { select: { nombre: true } },
                versionMalla: { select: { anio: true } },
              },
            });
            for (const r of filas) {
              // Solo textos y números: un valor que empiece por = + - o @ queda como texto, nunca como fórmula.
              hoja
                .addRow([
                  r.correlativo,
                  ddmmaaaa(deFechaBd(r.fechaSolicitud)),
                  r.fechaAplicacion === null ? '' : ddmmaaaa(deFechaBd(r.fechaAplicacion)),
                  r.carrera.sector.nombre,
                  r.carrera.nombre,
                  r.asignatura?.nombre ?? '',
                  textoDelObjeto({ nivelImpacto: r.nivelImpacto, carrera: r.carrera.nombre, asignatura: r.asignatura?.nombre, anioMalla: r.versionMalla?.anio, recurso: r.recurso }),
                  r.procedencia?.nombre ?? r.reunion?.canal.nombre ?? '',
                  r.tipoModificacion?.nombre ?? '',
                  r.incorporacion === null ? '' : r.incorporacion ? 'Sí' : 'No',
                  r.retroalimentacion,
                  r.resumenAjuste ?? '',
                  ESTADOS[r.estado],
                  r.estado === 'ABIERTO' && r.fechaComprometida !== null && r.fechaComprometida < hoy ? 'Sí' : 'No',
                  r.comentarioCierre ?? '',
                  r.motivoAnulacion ?? '',
                  r.actualizador.nombre,
                  marcaEnSantiago(r.creadoEn),
                ])
                .commit();
            }
            await this.despuesDeCadaLote?.(desde / this.tamanoLote + 1);
          }
          hoja.commit();
        },
        // Un archivo de 20.000 filas se lee en segundos; el margen cubre una base cargada.
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000, maxWait: 10_000 },
      );
      // Cerrar el zip puede esperar a un cliente lento: se hace fuera de la transacción para no tenerla abierta por él.
      await libro?.commit();
    } catch (error) {
      // Antes de la primera cabecera (p. ej. el 400 por exceso de filas) el error sigue su curso normal.
      if (!iniciado) throw error;
      // Con las cabeceras ya enviadas no se puede responder un error: se corta la conexión, sin detalle en el log (puede traer datos).
      this.registro.error('La exportación de registros se interrumpió');
      respuesta.destroy();
    }
  }
}
