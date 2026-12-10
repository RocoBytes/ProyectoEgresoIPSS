import type { ReferenciaNombrada } from './acceso.js';
import type { EstadoRegistro } from './index.js';

export type NivelImpacto = 'RECURSO' | 'ASIGNATURA' | 'MODULO' | 'MALLA' | 'PERFIL_INGRESO' | 'PERFIL_EGRESO';

/** Cuerpo de POST /api/ajustes. Las fechas son AAAA-MM-DD. */
export interface NuevoAjuste {
  carreraId: string;
  asignaturaId: string;
  procedenciaId: string;
  tipoModificacionId: string;
  retroalimentacion: string;
  incorporacion: boolean;
  /** Opcional: máximo 300 caracteres. */
  resumenAjuste?: string;
  fechaSolicitud: string;
  /** Opcional; si viene, no puede ser anterior a la fecha de solicitud. */
  fechaAplicacion?: string;
}

export interface AjusteCreado {
  id: string;
  correlativo: string;
  carrera: ReferenciaNombrada;
  asignatura: string;
  procedencia: string;
  tipoModificacion: string;
  estado: EstadoRegistro;
  fechaSolicitud: string;
  fechaAplicacion: string | null;
}

/** Respuesta 201 de POST /api/ajustes. */
export interface RespuestaAjusteCreado {
  ajuste: AjusteCreado;
}

export interface EvidenciaResumen {
  id: string;
  nombreOriginal: string;
  mime: string;
  tamano: number;
  sha256: string;
}
