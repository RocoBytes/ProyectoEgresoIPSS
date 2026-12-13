import type { ReferenciaNombrada } from './acceso.js';
import type { EstadoRegistro } from './index.js';
import type { EvidenciaResumen } from './evidencias.js';

/** Vínculo del participante con el instituto. Conjunto cerrado, igual que el enum de la base. */
export type TipoVinculo = 'ACADEMICO' | 'EMPLEADOR' | 'EGRESADO' | 'COLEGIO_PROFESIONAL' | 'OTRO';

/** Participante tal como se captura en el alta de la reunión. */
export interface ParticipanteDatos {
  nombre: string;
  /** Opcional: no todo participante declara su profesión. */
  profesion?: string;
  /** Obligatorio cuando el vínculo es EMPLEADOR o COLEGIO_PROFESIONAL. */
  cargo?: string;
  /** Empresa u organización; obligatoria cuando el vínculo es EMPLEADOR o COLEGIO_PROFESIONAL. */
  organizacion?: string;
  tipoVinculo: TipoVinculo;
}

/** Participante guardado: la foto que quedó en esa reunión, con su orden de captura. */
export interface ParticipanteRegistrado {
  id: string;
  nombre: string;
  profesion: string | null;
  cargo: string | null;
  organizacion: string | null;
  tipoVinculo: TipoVinculo;
  orden: number;
}

/** Campos del JSON que viaja en el multipart de POST /api/reuniones. Las fechas son AAAA-MM-DD. */
export interface NuevaReunion {
  sectorId: string;
  /** Catálogo `canal`: el «tipo de instancia» de la reunión. */
  canalId: string;
  fecha: string;
  instancia: string;
  participantes: ParticipanteDatos[];
}

/** Fila del listado de reuniones. */
export interface ReunionResumen {
  id: string;
  fecha: string;
  /** Nulo en las reuniones históricas: el sector no se rellena hacia atrás. */
  sector: ReferenciaNombrada | null;
  instancia: string;
  /** Nombre del catálogo `canal`. En pantalla se etiqueta «Tipo de instancia». */
  canal: string;
  participantes: number;
  ajustes: number;
  creadoPor: string;
}

export interface RespuestaListadoReuniones {
  filas: ReunionResumen[];
  total: number;
  pagina: number;
  porPagina: number;
}

/** Ajuste vinculado a la reunión (o candidato a vincularse). */
export interface AjusteVinculado {
  id: string;
  correlativo: string;
  carrera: string;
  asignatura: string | null;
  fechaSolicitud: string;
  estado: EstadoRegistro;
}

export interface RespuestaReunionCreada {
  reunion: ReunionResumen;
}

export interface DetalleReunion {
  id: string;
  fecha: string;
  sector: ReferenciaNombrada | null;
  instancia: string;
  canal: string;
  /** Participantes estructurados; el histórico de antes de esta feature no tiene ninguno. */
  participantes: ParticipanteRegistrado[];
  /** Participantes del histórico, tal como se escribieron; no se reescriben. */
  participantesTexto: string[];
  evidencias: { acta: EvidenciaResumen | null; fotos: EvidenciaResumen[] };
  ajustes: AjusteVinculado[];
  creadoPor: string;
  creadoEn: string;
  permisos: { puedeVincular: boolean; motivoConsulta?: string };
}

/** Cuerpo de PATCH /api/reuniones/:id/vinculos: el conjunto completo, no un incremento. */
export interface VinculosReunion {
  registroIds: string[];
}
