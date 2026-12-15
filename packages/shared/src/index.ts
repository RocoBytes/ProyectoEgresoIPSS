// Este paquete solo exporta tipos: no tiene paso de build y desaparece en la
// compilación tanto de la API como de la web, así ninguna de las dos depende de
// código ejecutable compartido. El lint (`no-restricted-imports`) obliga a
// importarlo con `import type`.
export type EstadoRegistro = 'ABIERTO' | 'CERRADO' | 'ANULADO';
// La extensión .js es obligatoria: este paquete es ESM y la API lo lee bajo `nodenext`.
export type { RespuestaSalud } from './salud.js';
export type {
  Alcance,
  CambioClave,
  ErrorValidacion,
  PoliticaClave,
  ReferenciaNombrada,
  RespuestaCambioClavePendiente,
  RespuestaErrorValidacion,
  RespuestaCredencialesIncorrectas,
  RespuestaCuentaBloqueada,
  Rol,
  UsuarioActual,
} from './acceso.js';
export type { RespuestaCatalogos, RespuestaObjetosCarrera } from './catalogos.js';
export type { CambiosCuenta, CuentaAdministrada, DatosCuentaNueva, OpcionesUsuarios, RespuestaClaveTemporal, RespuestaCuentaCreada } from './usuarios.js';
export type { AjusteCreado, NivelImpacto, NuevoAjuste, RespuestaAjusteCreado } from './ajustes.js';
export type { EvidenciaResumen } from './evidencias.js';
export type {
  DetalleRegistro,
  EdicionRegistro,
  EntradaHistorial,
  FilaRegistro,
  FiltroEstado,
  OtroRegistroDeReunion,
  RespuestaAnios,
  RespuestaCambioEstado,
  RespuestaEdicion,
  RespuestaListadoRegistros,
  ReunionDelRegistro,
} from './registros.js';
export type {
  AjusteVinculado,
  DetalleReunion,
  NuevaReunion,
  ParticipanteDatos,
  ParticipanteRegistrado,
  RespuestaListadoReuniones,
  RespuestaReunionCreada,
  ReunionResumen,
  TipoVinculo,
  VinculosReunion,
} from './reuniones.js';
export type { ConteoPorEstado, IndicadoresPanel, PanelAjuste, PanelAnio, PanelGrupo, PanelMes, PanelProcedencia, PanelTipoModificacion, PanelVinculo, RespuestaPanel } from './reportes.js';
export type { DatosMallaNueva, RespuestaMallas, VersionMallaListada } from './mallas.js';
