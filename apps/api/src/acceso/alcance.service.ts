import { Injectable } from '@nestjs/common';
import type { Alcance, ReferenciaNombrada } from '@ipss/shared';
import { PrismaService } from '../prisma/prisma.service';
import { unirConConjuncion } from './conjuncion';
import type { UsuarioAutenticado } from './usuario-autenticado';

const DESCRIPCION_CALIDAD = 'Consulta de todos los sectores';
const DESCRIPCION_SIN_ROL = 'Sin rol de trabajo';

/** Lo único que el alcance necesita de la cuenta. Sin rol no hay alcance: la cuenta solo administra (ADR 0028). */
type CuentaConAlcance = Pick<UsuarioAutenticado, 'id' | 'rol'>;

// Orden por nombre en JS y no en la base: el resultado no depende de la colación de PostgreSQL.
const porNombre = (a: ReferenciaNombrada, b: ReferenciaNombrada): number => a.nombre.localeCompare(b.nombre, 'es');

/**
 * Decide qué carreras puede modificar cada rol (ADR 0002). Lo usa /yo y lo usarán los módulos
 * de reuniones y registros; ver una carrera es otra cosa y no se limita aquí.
 */
@Injectable()
export class AlcanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Dirección Sectorial: las carreras de sus sectores. Dirección de Carrera: las suyas. Calidad: ninguna. */
  async carrerasModificables(usuario: CuentaConAlcance): Promise<ReferenciaNombrada[]> {
    const filas = await this.consultarCarreras(usuario);
    return filas.sort(porNombre);
  }

  async puedeModificarCarrera(usuario: CuentaConAlcance, carreraId: string): Promise<boolean> {
    switch (usuario.rol) {
      case 'DIRECTOR_SECTORIAL':
        return (await this.prisma.carrera.count({ where: { id: carreraId, sector: { usuarios: { some: { usuarioId: usuario.id } } } } })) > 0;
      case 'DIRECTOR_CARRERA':
        return (await this.prisma.usuarioCarrera.count({ where: { usuarioId: usuario.id, carreraId } })) > 0;
      case 'ASEGURAMIENTO_CALIDAD':
      case null:
        return false;
    }
  }

  /**
   * Dirección Sectorial: los sectores que tiene asignados. Dirección de Carrera: los sectores donde tiene
   * alguna carrera. Calidad: ninguno. Es la regla para crear una reunión y para vincularle ajustes.
   */
  async puedeCrearEnSector(usuario: CuentaConAlcance, sectorId: string): Promise<boolean> {
    switch (usuario.rol) {
      case 'DIRECTOR_SECTORIAL':
        return (await this.prisma.usuarioSector.count({ where: { usuarioId: usuario.id, sectorId } })) > 0;
      case 'DIRECTOR_CARRERA':
        return (await this.prisma.carrera.count({ where: { sectorId, usuarios: { some: { usuarioId: usuario.id } } } })) > 0;
      case 'ASEGURAMIENTO_CALIDAD':
      case null:
        return false;
    }
  }

  async alcanceDe(usuario: CuentaConAlcance): Promise<Alcance> {
    switch (usuario.rol) {
      case 'DIRECTOR_SECTORIAL': {
        const sectores = (
          await this.prisma.sector.findMany({
            where: { usuarios: { some: { usuarioId: usuario.id } } },
            select: { id: true, nombre: true },
          })
        ).sort(porNombre);
        const carreras = await this.carrerasModificables(usuario);
        return { descripcion: unirConConjuncion(sectores.map((s) => s.nombre)), sectores, carreras };
      }
      case 'DIRECTOR_CARRERA': {
        const carreras = await this.carrerasModificables(usuario);
        return { descripcion: unirConConjuncion(carreras.map((c) => c.nombre)), sectores: [], carreras };
      }
      case 'ASEGURAMIENTO_CALIDAD':
        return { descripcion: DESCRIPCION_CALIDAD, sectores: [], carreras: [] };
      case null:
        return { descripcion: DESCRIPCION_SIN_ROL, sectores: [], carreras: [] };
    }
  }

  /** Por qué el usuario solo consulta una carrera; `que` es lo que consulta («este registro», «sus mallas»). */
  async motivoDeConsulta(usuario: CuentaConAlcance, carrera: string, que = 'este registro'): Promise<string> {
    if (usuario.rol === 'ASEGURAMIENTO_CALIDAD') return `Tu perfil es de consulta: puedes revisar y descargar ${que}, pero no modificar.`;
    const { descripcion } = await this.alcanceDe(usuario);
    return `${carrera} está fuera de tu alcance (${descripcion}). Puedes consultar ${que}, pero no modificar.`;
  }

  private consultarCarreras(usuario: CuentaConAlcance): Promise<ReferenciaNombrada[]> {
    switch (usuario.rol) {
      case 'DIRECTOR_SECTORIAL':
        return this.prisma.carrera.findMany({
          where: { sector: { usuarios: { some: { usuarioId: usuario.id } } } },
          select: { id: true, nombre: true },
        });
      case 'DIRECTOR_CARRERA':
        return this.prisma.carrera.findMany({
          where: { usuarios: { some: { usuarioId: usuario.id } } },
          select: { id: true, nombre: true },
        });
      case 'ASEGURAMIENTO_CALIDAD':
      case null:
        return Promise.resolve([]);
    }
  }
}
