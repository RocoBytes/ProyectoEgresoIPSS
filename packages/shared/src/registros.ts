import type { ReferenciaNombrada } from './acceso.js';
import type { EstadoRegistro } from './index.js';
import type { NivelImpacto } from './ajustes.js';
import type { EvidenciaResumen } from './evidencias.js';
import type { ParticipanteRegistrado } from './reuniones.js';

/** Filtro `estado` del listado: VENCIDO es un ABIERTO con fecha comprometida anterior a hoy. */
export type FiltroEstado = EstadoRegistro | 'VENCIDO';

export interface FilaRegistro {
  id: string;
  correlativo: string;
  /** AAAA-MM-DD. Es la fecha con la que se agrupa por año. */
  fechaSolicitud: string;
  carrera: ReferenciaNombrada;
  asignatura: string | null;
  /** null en los registros históricos, que solo tienen canal de reunión. */
  procedencia: string | null;
  /** null en los registros históricos, anteriores al catálogo. */
  tipoModificacion: string | null;
  nivelImpacto: NivelImpacto;
  objeto: string;
  fechaAplicacion: string | null;
  /** Legado: los ajustes nuevos no fijan una fecha comprometida. */
  fechaComprometida: string | null;
  estado: EstadoRegistro;
  vencido: boolean;
}

/** Respuesta de GET /api/registros. */
export interface RespuestaListadoRegistros {
  filas: FilaRegistro[];
  total: number;
  pagina: number;
  porPagina: number;
}

/** Respuesta de GET /api/registros/anios: años de la fecha de solicitud, de más reciente a más antiguo. */
export type RespuestaAnios = number[];

export interface EntradaHistorial {
  tipo: 'CREACION' | 'CIERRE' | 'ANULACION' | 'EDICION';
  /** ISO 8601. */
  fecha: string;
  usuario: string;
  /** Solo en EDICION: campo en camelCase y valores antes/después (las fechas, como texto). */
  cambios?: Record<string, { antes: unknown; despues: unknown }>;
}

export interface OtroRegistroDeReunion {
  id: string;
  correlativo: string;
  carrera: string;
  nivelImpacto: NivelImpacto;
  objeto: string;
}

/** Reunión a la que pertenece el ajuste. Los ajustes nuevos nacen sin reunión y se vinculan después. */
export interface ReunionDelRegistro {
  id: string;
  /** Canal con el que se registró la reunión; en el histórico es la procedencia anterior. */
  canal: string;
  fecha: string;
  instancia: string;
  /** Participantes del histórico, tal como se escribieron. */
  participantes: string[];
  /** Participantes estructurados de las reuniones nuevas; vacío en el histórico. */
  participantesEstructurados: ParticipanteRegistrado[];
  creadoPor: string;
  evidencias: { acta: EvidenciaResumen | null; fotos: EvidenciaResumen[] };
}

/** Respuesta de GET /api/registros/:id. */
export interface DetalleRegistro {
  id: string;
  correlativo: string;
  estado: EstadoRegistro;
  vencido: boolean;
  sector: ReferenciaNombrada;
  carrera: ReferenciaNombrada;
  nivelImpacto: NivelImpacto;
  objeto: string;
  recurso: string | null;
  procedencia: string | null;
  tipoModificacion: string | null;
  retroalimentacion: string;
  resumenAjuste: string | null;
  incorporacion: boolean | null;
  fechaSolicitud: string;
  fechaAplicacion: string | null;
  /** Legado: solo los registros anteriores a «Nuevo Ajuste» la tienen. */
  fechaComprometida: string | null;
  comentarioCierre: string | null;
  motivoAnulacion: string | null;
  evidenciaCierre: EvidenciaResumen | null;
  creadoEn: string;
  reunion: ReunionDelRegistro | null;
  historial: EntradaHistorial[];
  otrosRegistros: OtroRegistroDeReunion[];
  permisos: { puedeModificar: boolean; motivoConsulta?: string };
}

/** Cuerpo de PATCH /api/registros/:id. */
export interface EdicionRegistro {
  retroalimentacion?: string;
  resumenAjuste?: string;
  incorporacion?: boolean;
}

export interface RespuestaEdicion {
  sinCambios: boolean;
}

/** Respuesta de POST /api/registros/:id/cierre y /anulacion. */
export interface RespuestaCambioEstado {
  id: string;
  correlativo: string;
  estado: EstadoRegistro;
}
