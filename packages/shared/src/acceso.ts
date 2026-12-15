// Contratos de /api/acceso. La API y la web los comparten para que un cambio de forma
// rompa la compilación en ambos lados y no en producción.
export type Rol = 'DIRECTOR_SECTORIAL' | 'DIRECTOR_CARRERA' | 'ASEGURAMIENTO_CALIDAD';

export interface ReferenciaNombrada {
  id: string;
  nombre: string;
}

/**
 * Lo que el usuario puede modificar.
 * - Dirección Sectorial: sus sectores y las carreras de esos sectores.
 * - Dirección de Carrera: solo sus carreras.
 * - Aseguramiento de la Calidad: ambas listas vacías; consulta todo y no modifica nada.
 */
export interface Alcance {
  /** Texto para mostrar, como en el prototipo ("Tecnologías e Ingeniería"). */
  descripcion: string;
  sectores: ReferenciaNombrada[];
  carreras: ReferenciaNombrada[];
}

/** Respuesta de POST /api/acceso/ingresar y de GET /api/acceso/yo. */
export interface UsuarioActual {
  id: string;
  nombre: string;
  correo: string;
  /** Rol de trabajo; null en una cuenta que solo administra cuentas (ADR 0028). */
  rol: Rol | null;
  etiquetaRol: string | null;
  alcance: Alcance;
  /** Falso para Aseguramiento de la Calidad y para una cuenta sin rol: el botón «Nueva sesión» no se muestra. */
  puedeCrear: boolean;
  /** Ve la pantalla Usuarios y administra cuentas. Es un permiso aparte del rol (ADR 0028). */
  esAdministrador: boolean;
  /**
   * La contraseña la entregó un operador (cuenta nueva o clave restablecida): hasta cambiarla, la API
   * responde 403 `CAMBIO_DE_CLAVE_PENDIENTE` a todo salvo /yo y /cambiar-clave (ADR 0025).
   */
  debeCambiarClave: boolean;
}

/**
 * 403 de cualquier ruta con sesión mientras la cuenta tiene una clave temporal (ADR 0025). El
 * `codigo` distingue este 403 del de falta de permisos, para que la web lleve al cambio de clave.
 */
export interface RespuestaCambioClavePendiente {
  statusCode: 403;
  message: 'Debes cambiar tu contraseña temporal antes de continuar.';
  codigo: 'CAMBIO_DE_CLAVE_PENDIENTE';
  idPeticion?: string;
}

/** 401 de POST /ingresar: idéntico exista o no el correo. */
export interface RespuestaCredencialesIncorrectas {
  statusCode: 401;
  message: string;
  /** Intentos que quedan antes de que la cuenta se bloquee. */
  intentosRestantes: number;
  idPeticion?: string;
}

/** 429 de POST /ingresar cuando la cuenta está bloqueada. */
export interface RespuestaCuentaBloqueada {
  statusCode: 429;
  message: string;
  /** Marca de tiempo ISO 8601 (UTC) en que se podrá intentar de nuevo. */
  bloqueadoHasta: string;
  idPeticion?: string;
}

/**
 * Cuerpo de POST /api/acceso/cambiar-clave. Responde 204 sin cuerpo; los errores van por campo
 * (400) y, con la cuenta bloqueada, igual que /ingresar (429).
 */
export interface CambioClave {
  claveActual: string;
  claveNueva: string;
}

/**
 * Política de contraseñas del cambio de clave (ADR 0025): largos y mensajes de error por campo.
 * Va como tipos literales porque este paquete no exporta valores (ADR 0001). La API y la web
 * declaran su constante con este tipo, así que un largo o un texto distinto no compila en ninguna.
 * El largo se cuenta como class-validator: por punto de código, sin contar los selectores de variante.
 */
export interface PoliticaClave {
  largoMinimo: 15;
  largoMaximo: 256;
  mensajes: {
    actualVacia: 'Escribe tu contraseña actual.';
    /** Ninguna contraseña guardada supera el máximo; es el mismo texto del ingreso. */
    actualLarga: 'La contraseña es demasiado larga.';
    actualIncorrecta: 'La contraseña actual no es correcta.';
    nuevaCorta: 'Usa al menos 15 caracteres.';
    nuevaLarga: 'Usa como máximo 256 caracteres.';
    nuevaIgual: 'La contraseña nueva debe ser distinta de la actual.';
  };
}

/** Un campo de un cuerpo rechazado con 400; `campo` usa rutas con puntos para datos anidados. */
export interface ErrorValidacion {
  campo: string;
  mensaje: string;
}

/** 400 por datos inválidos, en cualquier ruta. */
export interface RespuestaErrorValidacion {
  statusCode: 400;
  message: string;
  errores: ErrorValidacion[];
  idPeticion?: string;
}
