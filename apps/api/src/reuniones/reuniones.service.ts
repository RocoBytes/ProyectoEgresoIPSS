import { rm } from 'node:fs/promises';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { DetalleReunion, ErrorValidacion, ReunionResumen, RespuestaListadoReuniones, RespuestaReunionCreada } from '@ipss/shared';
import { AlcanceService } from '../acceso/alcance.service';
import type { UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { aplanarErrores, MENSAJE_DATOS_INVALIDOS } from '../comun/errores-validacion';
import { aFechaBd, deFechaBd, hoyEnSantiago } from '../comun/fecha-texto';
import { RELOJ, type Reloj } from '../comun/reloj';
import { ALMACENAMIENTO_EVIDENCIAS, type AlmacenamientoEvidencias } from '../evidencias/almacenamiento';
import { type ArchivoValidado, ValidadorArchivos } from '../evidencias/validador-archivos';
import { PrismaService } from '../prisma/prisma.service';
import { DatosReunionDto } from './dto/datos-reunion.dto';

export const POR_PAGINA = 10;
const MENSAJE_ACTA = 'Adjunta el acta en PDF: es la evidencia de origen de la reunión.';
const MENSAJE_CANAL = 'Selecciona el tipo de instancia.';
const MENSAJE_NO_ENCONTRADA = 'No encontramos esa reunión';
const MENSAJE_SIN_SECTOR = 'Esta reunión es histórica y no tiene sector: no admite ajustes vinculados.';
const SIN_AJUSTES = 'Uno de los ajustes ya no existe. Actualiza la lista y vuelve a intentarlo.';

/** Los correlativos separados por coma, para nombrar en el mensaje exactamente qué ajustes fallaron. */
const correlativos = (filas: ReadonlyArray<{ correlativo: string }>): string => filas.map((f) => f.correlativo).join(', ');

export interface ArchivosSubidos {
  acta?: Express.Multer.File[];
  fotos?: Express.Multer.File[];
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

const recortar = (valor: unknown): unknown => (typeof valor === 'string' ? valor.trim() : valor);

/** Recorta los textos y convierte en ausentes los que quedan vacíos: «   » no es una profesión ni un cargo. */
function normalizar(crudo: unknown): unknown {
  if (!esObjeto(crudo)) return crudo;
  const participantes = Array.isArray(crudo['participantes'])
    ? crudo['participantes'].map((p: unknown) => {
        if (!esObjeto(p)) return p;
        const limpio = Object.fromEntries(Object.entries(p).map(([clave, valor]) => [clave, recortar(valor)]));
        for (const clave of ['profesion', 'cargo', 'organizacion']) {
          if (limpio[clave] === '') delete limpio[clave];
        }
        return limpio;
      })
    : crudo['participantes'];
  return { ...crudo, instancia: recortar(crudo['instancia']), participantes };
}

const resumenEvidencia = (e: { id: string; nombreOriginal: string; mime: string; tamano: number; sha256: string }) => ({
  id: e.id,
  nombreOriginal: e.nombreOriginal,
  mime: e.mime,
  tamano: e.tamano,
  sha256: e.sha256,
});

const seleccionDeListado = {
  id: true,
  fecha: true,
  instancia: true,
  participantes: true,
  sector: { select: { id: true, nombre: true } },
  canal: { select: { nombre: true } },
  creador: { select: { nombre: true } },
  _count: { select: { participantesEstructurados: true, registros: true } },
} as const;

type FilaDeListado = {
  id: string;
  fecha: Date;
  instancia: string;
  participantes: string[];
  sector: { id: string; nombre: string } | null;
  canal: { nombre: string };
  creador: { nombre: string };
  _count: { participantesEstructurados: number; registros: number };
};

const aResumen = (r: FilaDeListado): ReunionResumen => ({
  id: r.id,
  fecha: deFechaBd(r.fecha),
  sector: r.sector,
  instancia: r.instancia,
  canal: r.canal.nombre,
  // El histórico guarda los participantes como textos; las reuniones nuevas, como filas.
  participantes: r._count.participantesEstructurados > 0 ? r._count.participantesEstructurados : r.participantes.length,
  ajustes: r._count.registros,
  creadoPor: r.creador.nombre,
});

@Injectable()
export class ReunionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alcance: AlcanceService,
    private readonly validador: ValidadorArchivos,
    @Inject(ALMACENAMIENTO_EVIDENCIAS) private readonly almacenamiento: AlmacenamientoEvidencias,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async crear(usuario: UsuarioAutenticado, datosJson: string | undefined, archivos: ArchivosSubidos): Promise<RespuestaReunionCreada> {
    const temporales = [...(archivos.acta ?? []), ...(archivos.fotos ?? [])].map((a) => a.path);
    const incorporadas: string[] = [];
    try {
      const datos = await this.validarDatos(datosJson, archivos);
      await this.verificarCanal(datos.canalId);
      await this.verificarSector(usuario, datos.sectorId);

      const archivoActa = archivos.acta?.[0];
      if (archivoActa === undefined) throw this.error400([{ campo: 'acta', mensaje: MENSAJE_ACTA }]);
      const acta = await this.validador.validarActa(archivoActa);
      const errores: ErrorValidacion[] = [];
      const fotos: Array<{ archivo: Express.Multer.File; validado: ArchivoValidado }> = [];
      for (const [i, foto] of (archivos.fotos ?? []).entries()) {
        const resultado = await this.validador.validarFoto(foto);
        if (typeof resultado === 'string') errores.push({ campo: `fotos.${i}`, mensaje: resultado });
        else fotos.push({ archivo: foto, validado: resultado });
      }
      if (typeof acta === 'string') errores.unshift({ campo: 'acta', mensaje: acta });
      if (errores.length > 0) throw this.error400(errores);
      if (typeof acta === 'string') throw new Error('Acta sin validar');

      const rutaActa = await this.almacenamiento.incorporar(archivoActa.path);
      incorporadas.push(rutaActa);
      const evidenciasFotos: Array<ArchivoValidado & { ruta: string }> = [];
      for (const { archivo, validado } of fotos) {
        const ruta = await this.almacenamiento.incorporar(archivo.path);
        incorporadas.push(ruta);
        evidenciasFotos.push({ ...validado, ruta });
      }

      const reunion = await this.prisma.reunion.create({
        data: {
          sectorId: datos.sectorId,
          canalId: datos.canalId,
          fecha: aFechaBd(datos.fecha),
          instancia: datos.instancia,
          participantes: [],
          creadoPor: usuario.id,
          participantesEstructurados: {
            create: datos.participantes.map((p, orden) => ({
              nombre: p.nombre,
              profesion: p.profesion ?? null,
              cargo: p.cargo ?? null,
              organizacion: p.organizacion ?? null,
              tipoVinculo: p.tipoVinculo,
              orden,
            })),
          },
          evidencias: {
            create: [{ ...acta, ruta: rutaActa, subidoPor: usuario.id }, ...evidenciasFotos.map((f) => ({ ...f, subidoPor: usuario.id }))],
          },
        },
        select: seleccionDeListado,
      });
      return { reunion: aResumen(reunion) };
    } catch (error) {
      // Si algo falló después de mover archivos a su lugar definitivo, no pueden quedar huérfanos.
      await Promise.all(incorporadas.map((ruta) => this.almacenamiento.borrar(ruta).catch(() => undefined)));
      throw error;
    } finally {
      // Lo que no se incorporó (error de validación) sigue en `.entrantes` y se borra; lo incorporado ya no existe ahí.
      await Promise.all(temporales.map((ruta) => rm(ruta, { force: true })));
    }
  }

  async listar(paginaPedida: number | undefined): Promise<RespuestaListadoReuniones> {
    const pagina = paginaPedida ?? 1;
    const [filas, total] = await Promise.all([
      this.prisma.reunion.findMany({
        select: seleccionDeListado,
        orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }],
        skip: (pagina - 1) * POR_PAGINA,
        take: POR_PAGINA,
      }),
      this.prisma.reunion.count(),
    ]);
    return { filas: filas.map(aResumen), total, pagina, porPagina: POR_PAGINA };
  }

  async detalle(usuario: UsuarioAutenticado, id: string): Promise<DetalleReunion> {
    const r = await this.prisma.reunion.findUnique({
      where: { id },
      include: {
        sector: { select: { id: true, nombre: true } },
        canal: { select: { nombre: true } },
        creador: { select: { nombre: true } },
        evidencias: { orderBy: { creadoEn: 'asc' } },
        participantesEstructurados: { orderBy: { orden: 'asc' } },
        registros: {
          select: { id: true, correlativo: true, fechaSolicitud: true, estado: true, carrera: { select: { nombre: true } }, asignatura: { select: { nombre: true } } },
          orderBy: [{ fechaSolicitud: 'desc' }, { correlativo: 'desc' }],
        },
      },
    });
    if (r === null) throw new NotFoundException(MENSAJE_NO_ENCONTRADA);
    const acta = r.evidencias.find((e) => e.mime === 'application/pdf');
    const puedeVincular = r.sectorId !== null && (await this.alcance.puedeCrearEnSector(usuario, r.sectorId));
    return {
      id: r.id,
      fecha: deFechaBd(r.fecha),
      sector: r.sector,
      instancia: r.instancia,
      canal: r.canal.nombre,
      participantes: r.participantesEstructurados.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        profesion: p.profesion,
        cargo: p.cargo,
        organizacion: p.organizacion,
        tipoVinculo: p.tipoVinculo,
        orden: p.orden,
      })),
      participantesTexto: r.participantes,
      evidencias: { acta: acta === undefined ? null : resumenEvidencia(acta), fotos: r.evidencias.filter((e) => e.mime.startsWith('image/')).map(resumenEvidencia) },
      ajustes: r.registros.map((a) => ({
        id: a.id,
        correlativo: a.correlativo,
        carrera: a.carrera.nombre,
        asignatura: a.asignatura?.nombre ?? null,
        fechaSolicitud: deFechaBd(a.fechaSolicitud),
        estado: a.estado,
      })),
      creadoPor: r.creador.nombre,
      creadoEn: r.creadoEn.toISOString(),
      permisos: puedeVincular
        ? { puedeVincular: true }
        : { puedeVincular: false, motivoConsulta: await this.alcance.motivoDeConsulta(usuario, r.sector?.nombre ?? 'este sector', 'esta reunión') },
    };
  }

  /**
   * Reemplaza el conjunto de ajustes vinculados. Solo entran ajustes ABIERTOS de una carrera del sector de la
   * reunión, sobre carreras que el usuario puede modificar, y que no estén ya en otra reunión. Quitar exige el
   * mismo alcance y deja el vínculo en nulo: no se borra nada. La base sigue siendo la autoridad final ante una carrera.
   */
  async reemplazarVinculos(usuario: UsuarioAutenticado, id: string, registroIds: string[]): Promise<DetalleReunion> {
    const reunion = await this.prisma.reunion.findUnique({ where: { id }, select: { sectorId: true, sector: { select: { nombre: true } } } });
    if (reunion === null) throw new NotFoundException(MENSAJE_NO_ENCONTRADA);
    if (reunion.sectorId === null) throw new ConflictException(MENSAJE_SIN_SECTOR);
    if (!(await this.alcance.puedeCrearEnSector(usuario, reunion.sectorId))) {
      throw new ForbiddenException(await this.alcance.motivoDeConsulta(usuario, reunion.sector?.nombre ?? 'este sector', 'esta reunión'));
    }

    const ids = [...new Set(registroIds)];
    const [elegidos, actuales] = await Promise.all([
      ids.length === 0
        ? []
        : this.prisma.registro.findMany({
            where: { id: { in: ids } },
            select: { id: true, correlativo: true, estado: true, reunionId: true, carreraId: true, carrera: { select: { nombre: true, sectorId: true } } },
          }),
      this.prisma.registro.findMany({
        where: { reunionId: id },
        select: { id: true, correlativo: true, estado: true, carreraId: true, carrera: { select: { nombre: true } } },
      }),
    ]);
    if (elegidos.length !== ids.length) throw this.error400([{ campo: 'registroIds', mensaje: SIN_AJUSTES }]);

    // Solo se validan los vínculos nuevos: un ajuste ya vinculado que después se cerró conserva su vínculo intacto.
    const nuevos = elegidos.filter((r) => r.reunionId !== id);
    const deOtroSector = nuevos.filter((r) => r.carrera.sectorId !== reunion.sectorId);
    if (deOtroSector.length > 0) {
      throw this.error400([{ campo: 'registroIds', mensaje: `Estos ajustes no pertenecen al sector de la reunión: ${correlativos(deOtroSector)}.` }]);
    }
    const noAbiertos = nuevos.filter((r) => r.estado !== 'ABIERTO');
    if (noAbiertos.length > 0) {
      throw this.error400([{ campo: 'registroIds', mensaje: `Estos ajustes están cerrados o anulados y no admiten cambios: ${correlativos(noAbiertos)}.` }]);
    }
    const yaVinculados = nuevos.filter((r) => r.reunionId !== null);
    if (yaVinculados.length > 0) {
      throw this.error400([{ campo: 'registroIds', mensaje: `Estos ajustes ya están vinculados a otra reunión: ${correlativos(yaVinculados)}.` }]);
    }
    for (const r of nuevos) {
      if (!(await this.alcance.puedeModificarCarrera(usuario, r.carreraId))) {
        throw new ForbiddenException(await this.alcance.motivoDeConsulta(usuario, r.carrera.nombre, 'este ajuste'));
      }
    }

    const quitados = actuales.filter((a) => !ids.includes(a.id));
    // Quitar cambia el ajuste igual que agregarlo: que la reunión sea del sector no basta. El alcance va antes
    // que el estado, para que a quien no puede modificar el ajuste no se le responda nada sobre él.
    for (const r of quitados) {
      if (!(await this.alcance.puedeModificarCarrera(usuario, r.carreraId))) {
        throw new ForbiddenException(await this.alcance.motivoDeConsulta(usuario, r.carrera.nombre, 'este ajuste'));
      }
    }
    const quitadosNoAbiertos = quitados.filter((a) => a.estado !== 'ABIERTO');
    if (quitadosNoAbiertos.length > 0) {
      throw new ConflictException(`Estos ajustes están cerrados o anulados y no se pueden desvincular: ${correlativos(quitadosNoAbiertos)}.`);
    }

    // Solo se tocan las filas que cambian: actualizar un registro cerrado, aunque sea para dejarlo igual,
    // dispara `proteger_registro()` y devolvería un 409 por un vínculo que nadie pidió mover.
    const operaciones = [];
    if (quitados.length > 0) {
      operaciones.push(this.prisma.registro.updateMany({ where: { id: { in: quitados.map((a) => a.id) } }, data: { reunionId: null } }));
    }
    if (nuevos.length > 0) {
      // `reunionId: null` en el filtro: si otra petición lo vinculó mientras tanto, no se le quita.
      operaciones.push(this.prisma.registro.updateMany({ where: { id: { in: nuevos.map((r) => r.id) }, reunionId: null }, data: { reunionId: id } }));
    }
    if (operaciones.length > 0) await this.prisma.$transaction(operaciones);
    return this.detalle(usuario, id);
  }

  private error400(errores: ErrorValidacion[]): BadRequestException {
    const vistos = new Set<string>();
    const unicos = errores.filter((e) => !vistos.has(e.campo) && vistos.add(e.campo));
    return new BadRequestException({ statusCode: 400, message: MENSAJE_DATOS_INVALIDOS, errores: unicos });
  }

  private async validarDatos(datosJson: string | undefined, archivos: ArchivosSubidos): Promise<DatosReunionDto> {
    const errores: ErrorValidacion[] = [];
    if ((archivos.acta?.length ?? 0) === 0) errores.push({ campo: 'acta', mensaje: MENSAJE_ACTA });
    let crudo: unknown;
    try {
      crudo = JSON.parse(datosJson ?? '');
    } catch {
      throw this.error400([...errores, { campo: 'datos', mensaje: 'Los datos de la reunión no se pudieron leer.' }]);
    }
    const datos = plainToInstance(DatosReunionDto, normalizar(crudo));
    errores.push(...aplanarErrores(await validate(datos, { whitelist: true, forbidNonWhitelisted: true })));
    const malos = new Set(errores.map((e) => e.campo));
    if (!malos.has('fecha') && typeof datos.fecha === 'string' && datos.fecha > hoyEnSantiago(this.reloj)) {
      errores.push({ campo: 'fecha', mensaje: 'La fecha de la reunión no puede ser posterior a hoy.' });
    }
    if (errores.length > 0) throw this.error400(errores);
    return datos;
  }

  private async verificarCanal(canalId: string): Promise<void> {
    const canal = await this.prisma.canal.findUnique({ where: { id: canalId }, select: { activo: true } });
    if (canal?.activo !== true) throw this.error400([{ campo: 'canalId', mensaje: MENSAJE_CANAL }]);
  }

  private async verificarSector(usuario: UsuarioAutenticado, sectorId: string): Promise<void> {
    const sector = await this.prisma.sector.findUnique({ where: { id: sectorId }, select: { nombre: true } });
    if (sector === null) throw this.error400([{ campo: 'sectorId', mensaje: 'Selecciona el sector.' }]);
    if (!(await this.alcance.puedeCrearEnSector(usuario, sectorId))) {
      throw new ForbiddenException(`No puedes crear reuniones para ${sector.nombre}: está fuera de tu alcance.`);
    }
  }
}
