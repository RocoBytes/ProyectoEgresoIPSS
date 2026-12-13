import type { TipoVinculo } from './reuniones.js';

/** Registros por estado. «abiertos» incluye los vencidos. */
export interface ConteoPorEstado {
  cerrados: number;
  abiertos: number;
  anulados: number;
}

export interface IndicadoresPanel {
  /** Incluye los anulados. */
  total: number;
  /** Incluye los vencidos. */
  abiertos: number;
  /** Abiertos con fecha comprometida anterior a hoy. */
  vencidos: number;
  cerrados: number;
  anulados: number;
  /** total - anulados. */
  vigentes: number;
  /** Cerrados con fecha efectiva menor o igual a la comprometida. */
  enPlazo: number;
  carrerasConAjustes: number;
  /** Carreras del catálogo dentro del filtro de sector y carrera. */
  carrerasEnAlcance: number;
  /** null si el año anterior no tiene ajustes en todo el sistema («Primer año con ajustes»); si los tiene, el total filtrado (puede ser 0). */
  totalAnioAnterior: number | null;
}

export interface PanelMes extends ConteoPorEstado {
  /** 1 a 12, según la fecha de la sesión. */
  mes: number;
  total: number;
}

export interface PanelAnio {
  anio: number;
  total: number;
  /** 12 totales mensuales (enero a diciembre), con anulados. */
  meses: number[];
}

export interface PanelProcedencia {
  id: string;
  nombre: string;
  total: number;
}

export interface PanelTipoModificacion {
  id: string;
  nombre: string;
  total: number;
}

export interface PanelGrupo extends ConteoPorEstado {
  tipo: 'SECTOR' | 'CARRERA';
  id: string;
  nombre: string;
  total: number;
}

/** Participantes de las reuniones de origen de los ajustes filtrados, contados una vez por reunión. */
export interface PanelVinculo {
  tipoVinculo: TipoVinculo;
  total: number;
}

export interface PanelAjuste {
  id: string;
  correlativo: string;
  /** Fecha de solicitud, AAAA-MM-DD. */
  fecha: string;
  carrera: string;
  asignatura: string | null;
  procedencia: string | null;
  estado: 'ABIERTO' | 'CERRADO' | 'ANULADO';
}

/** Respuesta de GET /api/reportes/panel. */
export interface RespuestaPanel {
  anio: number;
  /** AAAA-MM-DD en Santiago. */
  hoy: string;
  /** Años de las fechas de solicitud con registros, sin filtros, de más reciente a más antiguo. */
  aniosDisponibles: number[];
  indicadores: IndicadoresPanel;
  porMes: PanelMes[];
  porAnio: PanelAnio[];
  porProcedencia: PanelProcedencia[];
  porTipoModificacion: PanelTipoModificacion[];
  porGrupo: PanelGrupo[];
  /** De mayor a menor; los empates siguen el orden del tipo `tipo_vinculo`. */
  porVinculo: PanelVinculo[];
  /** Reuniones de origen sin participantes estructurados: las del histórico, con texto libre. */
  reunionesSinClasificar: number;
  ultimosAjustes: PanelAjuste[];
}
