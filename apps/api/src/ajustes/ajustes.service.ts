import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { ErrorValidacion, RespuestaAjusteCreado } from '@ipss/shared';
import { AlcanceService } from '../acceso/alcance.service';
import type { UsuarioAutenticado } from '../acceso/usuario-autenticado';
import { MENSAJE_DATOS_INVALIDOS } from '../comun/errores-validacion';
import { aFechaBd, deFechaBd, hoyEnSantiago } from '../comun/fecha-texto';
import { RELOJ, type Reloj } from '../comun/reloj';
import { PrismaService } from '../prisma/prisma.service';
import type { NuevoAjusteDto } from './dto/nuevo-ajuste.dto';

/**
 * Alta de un ajuste curricular: el ajuste es la unidad que se registra, no una sesión con varios
 * registros. Todo ajuste nuevo es sobre una asignatura de una carrera y nace ABIERTO.
 */
@Injectable()
export class AjustesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alcance: AlcanceService,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {}

  async crear(usuario: UsuarioAutenticado, datos: NuevoAjusteDto): Promise<RespuestaAjusteCreado> {
    const errores: ErrorValidacion[] = [];
    this.reglasDeFechas(datos, errores);
    if (errores.length > 0) throw this.error400(errores);

    const carrera = await this.prisma.carrera.findUnique({ where: { id: datos.carreraId }, select: { id: true, nombre: true } });
    if (carrera === null) throw this.error400([{ campo: 'carreraId', mensaje: 'Selecciona la carrera.' }]);
    if (!(await this.alcance.puedeModificarCarrera(usuario, carrera.id))) {
      throw new ForbiddenException(`No puedes crear ajustes para ${carrera.nombre}: está fuera de tu alcance.`);
    }

    const [asignatura, procedencia, tipoModificacion] = await Promise.all([
      this.prisma.asignatura.findUnique({ where: { id: datos.asignaturaId }, select: { id: true, nombre: true, carreraId: true, tipo: true } }),
      this.prisma.procedenciaInformacion.findUnique({ where: { id: datos.procedenciaId }, select: { id: true, nombre: true, activo: true } }),
      this.prisma.tipoModificacion.findUnique({ where: { id: datos.tipoModificacionId }, select: { id: true, nombre: true, activo: true } }),
    ]);
    // El trigger de la base también lo exige; aquí se valida antes para responder con el campo exacto.
    if (asignatura === null || asignatura.carreraId !== carrera.id || asignatura.tipo !== 'ASIGNATURA') {
      errores.push({ campo: 'asignaturaId', mensaje: 'Selecciona la asignatura.' });
    }
    if (procedencia?.activo !== true) errores.push({ campo: 'procedenciaId', mensaje: 'Selecciona la procedencia de la información.' });
    if (tipoModificacion?.activo !== true) errores.push({ campo: 'tipoModificacionId', mensaje: 'Selecciona el tipo de modificación.' });
    if (errores.length > 0 || asignatura === null || procedencia === null || tipoModificacion === null) throw this.error400(errores);

    const resumen = datos.resumenAjuste === undefined || datos.resumenAjuste === '' ? null : datos.resumenAjuste;
    const fila = await this.prisma.registro.create({
      data: {
        carreraId: carrera.id,
        asignaturaId: asignatura.id,
        procedenciaId: procedencia.id,
        tipoModificacionId: tipoModificacion.id,
        nivelImpacto: 'ASIGNATURA',
        retroalimentacion: datos.retroalimentacion,
        resumenAjuste: resumen,
        incorporacion: datos.incorporacion,
        fechaSolicitud: aFechaBd(datos.fechaSolicitud),
        fechaAplicacion: datos.fechaAplicacion === undefined ? null : aFechaBd(datos.fechaAplicacion),
        actualizadoPor: usuario.id,
      },
      select: { id: true, correlativo: true, estado: true, fechaSolicitud: true, fechaAplicacion: true },
    });

    return {
      ajuste: {
        id: fila.id,
        correlativo: fila.correlativo,
        carrera: { id: carrera.id, nombre: carrera.nombre },
        asignatura: asignatura.nombre,
        procedencia: procedencia.nombre,
        tipoModificacion: tipoModificacion.nombre,
        estado: fila.estado,
        fechaSolicitud: deFechaBd(fila.fechaSolicitud),
        fechaAplicacion: fila.fechaAplicacion === null ? null : deFechaBd(fila.fechaAplicacion),
      },
    };
  }

  /** Reglas que comparan campos entre sí; solo se evalúan cuando los campos que comparan son válidos. */
  private reglasDeFechas(datos: NuevoAjusteDto, errores: ErrorValidacion[]): void {
    const hoy = hoyEnSantiago(this.reloj);
    if (datos.fechaSolicitud > hoy) {
      errores.push({ campo: 'fechaSolicitud', mensaje: 'La fecha de solicitud no puede ser posterior a hoy.' });
    }
    if (datos.fechaAplicacion === undefined) return;
    if (datos.fechaAplicacion > hoy) {
      errores.push({ campo: 'fechaAplicacion', mensaje: 'La fecha de aplicación no puede ser posterior a hoy.' });
    } else if (datos.fechaAplicacion < datos.fechaSolicitud) {
      errores.push({ campo: 'fechaAplicacion', mensaje: 'La fecha de aplicación no puede ser anterior a la de solicitud.' });
    }
  }

  private error400(errores: ErrorValidacion[]): BadRequestException {
    return new BadRequestException({ statusCode: 400, message: MENSAJE_DATOS_INVALIDOS, errores });
  }
}
