import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CambiosCuenta, CuentaAdministrada, DatosCuentaNueva, OpcionesUsuarios, ReferenciaNombrada, RespuestaClaveTemporal, RespuestaCuentaCreada, RespuestaErrorValidacion } from '@ipss/shared';
import { ETIQUETAS_ROL } from '../acceso/acceso.service';
import { ContrasenasService } from '../acceso/contrasenas.service';
import { generarClaveTemporal } from '../cli/administrar-usuarios';
import { MENSAJE_DATOS_INVALIDOS } from '../comun/errores-validacion';
import { RELOJ, type Reloj } from '../comun/reloj';
import { Prisma } from '../generated/prisma/client';
import type { Rol } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { listaDeAlcanceInvalida } from './reglas-alcance';

const NO_ENCONTRADA = 'No encontramos esa cuenta.';
const CORREO_REPETIDO = 'Ya existe una cuenta con ese correo.';
const SOLO_POR_LINEA_DE_COMANDOS = 'Una cuenta administradora se desactiva, se activa y restablece su clave solo por línea de comandos.';

// Textos de la regla de alcance por rol y lista (reglas-alcance.ts): faltan elementos o sobran.
const MENSAJES_ALCANCE: Record<Rol | 'SIN_ROL', Record<'sectores' | 'carreras', string>> = {
  DIRECTOR_SECTORIAL: { sectores: 'Un director sectorial necesita al menos un sector.', carreras: 'Un director sectorial no lleva carreras: su alcance son sus sectores.' },
  DIRECTOR_CARRERA: { sectores: 'Un director de carrera no lleva sectores: su alcance son sus carreras.', carreras: 'Un director de carrera necesita al menos una carrera.' },
  ASEGURAMIENTO_CALIDAD: { sectores: 'Aseguramiento de la Calidad consulta todo y no lleva alcance.', carreras: 'Aseguramiento de la Calidad consulta todo y no lleva alcance.' },
  SIN_ROL: { sectores: 'Una cuenta sin rol solo administra cuentas y no lleva alcance.', carreras: 'Una cuenta sin rol solo administra cuentas y no lleva alcance.' },
};

const SELECCION = {
  id: true,
  correo: true,
  nombre: true,
  rol: true,
  esAdministrador: true,
  activo: true,
  debeCambiarClave: true,
  sectores: { select: { sector: { select: { id: true, nombre: true } } } },
  carreras: { select: { carrera: { select: { id: true, nombre: true } } } },
} as const;

type FilaCuenta = Prisma.UsuarioGetPayload<{ select: typeof SELECCION }>;

const porNombre = (a: ReferenciaNombrada, b: ReferenciaNombrada): number => a.nombre.localeCompare(b.nombre, 'es');

function errorDeCampo(campo: string, mensaje: string): BadRequestException {
  const cuerpo: RespuestaErrorValidacion = { statusCode: 400, message: MENSAJE_DATOS_INVALIDOS, errores: [{ campo, mensaje }] };
  return new BadRequestException(cuerpo);
}

function correoRepetido(): ConflictException {
  return new ConflictException({ statusCode: 409, message: CORREO_REPETIDO, errores: [{ campo: 'correo', mensaje: CORREO_REPETIDO }] });
}

function aCuenta(fila: FilaCuenta): CuentaAdministrada {
  return {
    id: fila.id,
    correo: fila.correo,
    nombre: fila.nombre,
    rol: fila.rol,
    etiquetaRol: fila.rol === null ? null : ETIQUETAS_ROL[fila.rol],
    esAdministrador: fila.esAdministrador,
    activo: fila.activo,
    clave: fila.debeCambiarClave ? 'temporal' : 'propia',
    sectores: fila.sectores.map((s) => s.sector).sort(porNombre),
    carreras: fila.carreras.map((c) => c.carrera).sort(porNombre),
  };
}

/**
 * Administración de cuentas desde la aplicación (ADR 0028). Las reglas son las de la línea de comandos
 * (ADR 0018), con errores por campo para el formulario. El permiso de administración no se toca aquí.
 */
@Injectable()
export class CuentasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contrasenas: ContrasenasService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async listar(): Promise<CuentaAdministrada[]> {
    const filas = await this.prisma.usuario.findMany({ orderBy: [{ nombre: 'asc' }, { correo: 'asc' }], select: SELECCION });
    return filas.map(aCuenta);
  }

  async opciones(): Promise<OpcionesUsuarios> {
    const [sectores, carreras] = await Promise.all([
      this.prisma.sector.findMany({ select: { id: true, nombre: true } }),
      this.prisma.carrera.findMany({ select: { id: true, nombre: true, sectorId: true } }),
    ]);
    return { sectores: sectores.sort(porNombre), carreras: carreras.sort(porNombre) };
  }

  /** Crea la cuenta con su alcance y devuelve la clave temporal, la única vez que existe en claro (ADR 0025). */
  async crear(datos: DatosCuentaNueva): Promise<RespuestaCuentaCreada> {
    const sectorIds = [...new Set(datos.sectorIds)];
    const carreraIds = [...new Set(datos.carreraIds)];
    this.validarAlcance(datos.rol, sectorIds.length, carreraIds.length);
    await this.validarQueExisten(sectorIds, carreraIds);
    if ((await this.prisma.usuario.findUnique({ where: { correo: datos.correo }, select: { id: true } })) !== null) throw correoRepetido();

    const claveTemporal = generarClaveTemporal();
    const hashContrasena = await this.contrasenas.hashear(claveTemporal);
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const cuenta = await tx.usuario.create({ data: { correo: datos.correo, nombre: datos.nombre, rol: datos.rol, hashContrasena, debeCambiarClave: true }, select: { id: true } });
        await tx.usuarioSector.createMany({ data: sectorIds.map((sectorId) => ({ usuarioId: cuenta.id, sectorId })) });
        await tx.usuarioCarrera.createMany({ data: carreraIds.map((carreraId) => ({ usuarioId: cuenta.id, carreraId })) });
        return cuenta.id;
      });
      return { cuenta: await this.cuenta(id), claveTemporal };
    } catch (error) {
      // Dos altas simultáneas con el mismo correo: la segunda choca con el índice único.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw correoRepetido();
      throw error;
    }
  }

  /**
   * Cambia nombre, rol y alcance. Una lista que viene reemplaza la anterior completa (sirve para agregar y
   * para quitar); una que no viene se conserva, salvo que el rol nuevo no la admita: entonces se vacía.
   * El guard relee la cuenta en cada petición, así que el cambio rige en la siguiente.
   */
  async actualizar(id: string, cambios: CambiosCuenta): Promise<CuentaAdministrada> {
    const actual = await this.prisma.usuario.findUnique({ where: { id }, select: SELECCION });
    if (actual === null) throw new NotFoundException(NO_ENCONTRADA);
    const rol = cambios.rol === undefined ? actual.rol : cambios.rol;
    if (rol === null && !actual.esAdministrador) throw errorDeCampo('rol', 'Solo una cuenta administradora puede quedar sin rol.');

    const admiteSectores = rol === 'DIRECTOR_SECTORIAL';
    const admiteCarreras = rol === 'DIRECTOR_CARRERA';
    const sectorIds = [...new Set(cambios.sectorIds ?? (admiteSectores ? actual.sectores.map((s) => s.sector.id) : []))];
    const carreraIds = [...new Set(cambios.carreraIds ?? (admiteCarreras ? actual.carreras.map((c) => c.carrera.id) : []))];
    this.validarAlcance(rol, sectorIds.length, carreraIds.length);
    await this.validarQueExisten(sectorIds, carreraIds);

    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({ where: { id }, data: { ...(cambios.nombre === undefined ? {} : { nombre: cambios.nombre }), rol } });
      // Solo se tocan las filas que cambian: quitar las que salen y agregar las que entran.
      await tx.usuarioSector.deleteMany({ where: { usuarioId: id, sectorId: { notIn: sectorIds } } });
      await tx.usuarioSector.createMany({ data: sectorIds.map((sectorId) => ({ usuarioId: id, sectorId })), skipDuplicates: true });
      await tx.usuarioCarrera.deleteMany({ where: { usuarioId: id, carreraId: { notIn: carreraIds } } });
      await tx.usuarioCarrera.createMany({ data: carreraIds.map((carreraId) => ({ usuarioId: id, carreraId })), skipDuplicates: true });
    });
    return this.cuenta(id);
  }

  /** Desactiva y revoca todas sus sesiones: el guard consulta la base en cada petición, así que caen al instante. */
  async desactivar(id: string): Promise<void> {
    await this.cuentaQueNoAdministra(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({ where: { id }, data: { activo: false } });
      await tx.refreshToken.updateMany({ where: { usuarioId: id, revocadoEn: null }, data: { revocadoEn: this.reloj.ahora() } });
    });
  }

  async activar(id: string): Promise<void> {
    await this.cuentaQueNoAdministra(id);
    await this.prisma.usuario.update({ where: { id }, data: { activo: true } });
  }

  /** Clave temporal nueva: limpia intentos y bloqueo, cierra las sesiones y obliga a cambiarla (ADR 0025). */
  async restablecerClave(id: string): Promise<RespuestaClaveTemporal> {
    await this.cuentaQueNoAdministra(id);
    const claveTemporal = generarClaveTemporal();
    const hashContrasena = await this.contrasenas.hashear(claveTemporal);
    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({ where: { id }, data: { hashContrasena, intentosFallidos: 0, bloqueadoHasta: null, ultimoFalloEn: null, debeCambiarClave: true } });
      await tx.refreshToken.updateMany({ where: { usuarioId: id, revocadoEn: null }, data: { revocadoEn: this.reloj.ahora() } });
    });
    return { claveTemporal };
  }

  private async cuenta(id: string): Promise<CuentaAdministrada> {
    const fila = await this.prisma.usuario.findUnique({ where: { id }, select: SELECCION });
    if (fila === null) throw new NotFoundException(NO_ENCONTRADA);
    return aCuenta(fila);
  }

  /**
   * Una administradora no puede desactivar, activar ni restablecer la clave de otra, ni la suya: con eso
   * podría dejarla fuera o entrar como ella. Esas acciones sobre una administradora van por línea de comandos.
   */
  private async cuentaQueNoAdministra(id: string): Promise<void> {
    const cuenta = await this.prisma.usuario.findUnique({ where: { id }, select: { esAdministrador: true } });
    if (cuenta === null) throw new NotFoundException(NO_ENCONTRADA);
    if (cuenta.esAdministrador) throw new ForbiddenException(SOLO_POR_LINEA_DE_COMANDOS);
  }

  private validarAlcance(rol: Rol | null, sectores: number, carreras: number): void {
    const lista = listaDeAlcanceInvalida(rol, sectores, carreras);
    if (lista !== null) throw errorDeCampo(lista === 'sectores' ? 'sectorIds' : 'carreraIds', MENSAJES_ALCANCE[rol ?? 'SIN_ROL'][lista]);
  }

  private async validarQueExisten(sectorIds: string[], carreraIds: string[]): Promise<void> {
    if (sectorIds.length > 0 && (await this.prisma.sector.count({ where: { id: { in: sectorIds } } })) !== sectorIds.length) {
      throw errorDeCampo('sectorIds', 'Alguno de los sectores elegidos no existe.');
    }
    if (carreraIds.length > 0 && (await this.prisma.carrera.count({ where: { id: { in: carreraIds } } })) !== carreraIds.length) {
      throw errorDeCampo('carreraIds', 'Alguna de las carreras elegidas no existe.');
    }
  }
}
