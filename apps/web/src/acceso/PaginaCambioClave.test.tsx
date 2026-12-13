import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { RutaProtegida } from '../comun/RutaProtegida';
import { montar, respuestaJson, simularApi, sinContenido, usuarios } from '../pruebas/ayudas';
import { rutasApp } from '../rutas';
import { CLAVE_SESION } from './sesion';
import { PaginaCambioClave } from './PaginaCambioClave';
import { RutaConSesion } from './RutaConSesion';

const rutas = [
  { element: <RutaConSesion />, children: [{ path: '/cambiar-clave', element: <PaginaCambioClave /> }] },
  { path: '/', element: <p>Panel de prueba</p> },
];

const NUEVA = 'una frase larga de prueba';
const AVISO_TEMPORAL = 'Tu cuenta tiene una contraseña temporal. Elige una propia para continuar.';

// La aplicación detrás de RutaProtegida, como en producción: con la marca puesta devolvería a /cambiar-clave.
const rutasConApp = [
  { element: <RutaConSesion />, children: [{ path: '/cambiar-clave', element: <PaginaCambioClave /> }] },
  { element: <RutaProtegida />, children: [{ path: '/', element: <p>Panel de prueba</p> }] },
  { path: '/ingresar', element: <h1>Inicia sesión</h1> },
];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function conSesion(extra: Parameters<typeof simularApi>[0] = {}) {
  return simularApi({ 'GET /api/acceso/yo': () => respuestaJson(200, usuarios.DIRECTOR_CARRERA), ...extra });
}

async function abrir() {
  const montaje = montar(rutas, '/cambiar-clave');
  await screen.findByRole('heading', { name: 'Cambia tu contraseña' });
  return montaje;
}

function escribir(actual: string, nueva: string, repetida = nueva) {
  fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: actual } });
  fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: nueva } });
  fireEvent.change(screen.getByLabelText('Repite la contraseña nueva'), { target: { value: repetida } });
}

function guardar() {
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
}

/** Llamadas a la API sin contar la comprobación de sesión. */
function cambios(api: { llamadas: string[] }): string[] {
  return api.llamadas.filter((llamada) => llamada !== 'GET /api/acceso/yo');
}

describe('PaginaCambioClave: acceso a la pantalla', () => {
  it('sin sesión lleva a /ingresar recordando la pantalla pedida', async () => {
    simularApi({
      'GET /api/acceso/yo': () => respuestaJson(401, { message: 'Sesión no válida' }),
      'POST /api/acceso/renovar': () => respuestaJson(401, { message: 'Sesión no válida' }),
    });
    const { enrutador } = montar(rutasApp, '/cambiar-clave');
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    expect(enrutador.state.location.pathname).toBe('/ingresar');
    expect(new URLSearchParams(enrutador.state.location.search).get('volver')).toBe('/cambiar-clave');
  });

  it('con sesión se muestra fuera del menú lateral, con sus tres campos y la ayuda de la contraseña nueva', async () => {
    conSesion();
    montar(rutasApp, '/cambiar-clave');
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Secciones' })).toBeNull();
    expect(screen.getByLabelText('Contraseña actual').getAttribute('autocomplete')).toBe('current-password');
    const nueva = screen.getByLabelText('Contraseña nueva');
    expect(nueva.getAttribute('autocomplete')).toBe('new-password');
    expect(screen.getByLabelText('Repite la contraseña nueva').getAttribute('autocomplete')).toBe('new-password');
    const ayuda = screen.getByText('Al menos 15 caracteres. Una frase de varias palabras es fácil de recordar.');
    expect(nueva.getAttribute('aria-describedby')).toBe(ayuda.id);
  });
});

describe('PaginaCambioClave: validación del formulario', () => {
  it('pide la contraseña actual y una nueva de al menos 15 caracteres, sin llamar a la API', async () => {
    const api = conSesion();
    await abrir();
    guardar();
    expect(await screen.findByText('Escribe tu contraseña actual.')).toBeDefined();
    expect(screen.getByText('Usa al menos 15 caracteres.')).toBeDefined();
    expect(screen.getByLabelText('Contraseña actual').getAttribute('aria-invalid')).toBe('true');
    expect(cambios(api)).toEqual([]);
  });

  it('rechaza una contraseña nueva de 14 caracteres y acepta enviar una de 15', async () => {
    const api = conSesion({ 'POST /api/acceso/cambiar-clave': () => sinContenido() });
    await abrir();
    escribir('Demo-2026', 'c'.repeat(14));
    guardar();
    expect(await screen.findByText('Usa al menos 15 caracteres.')).toBeDefined();
    expect(cambios(api)).toEqual([]);

    escribir('Demo-2026', 'c'.repeat(15));
    guardar();
    await waitFor(() => {
      expect(cambios(api)).toEqual(['POST /api/acceso/cambiar-clave']);
    });
  });

  it('cuenta los caracteres como la API: 13 letras y un emoji son 14 y no alcanzan', async () => {
    const api = conSesion();
    await abrir();
    const casi = `${'a'.repeat(13)}😀`;
    // 15 unidades UTF-16, pero 14 caracteres para la API (class-validator cuenta el par sustituto como uno).
    expect(casi.length).toBe(15);
    escribir('Demo-2026', casi);
    guardar();
    expect(await screen.findByText('Usa al menos 15 caracteres.')).toBeDefined();
    expect(cambios(api)).toEqual([]);
  });

  it('cuenta los caracteres como la API: un selector de variante no suma, así 13 letras y ☺️ no alcanzan', async () => {
    const api = conSesion();
    await abrir();
    const casi = `${'a'.repeat(13)}☺️`;
    // 15 puntos de código, pero la API descuenta el selector de variante U+FE0F: son 14.
    expect(Array.from(casi)).toHaveLength(15);
    escribir('Demo-2026', casi);
    guardar();
    expect(await screen.findByText('Usa al menos 15 caracteres.')).toBeDefined();
    expect(cambios(api)).toEqual([]);
  });

  it('rechaza una contraseña nueva de más de 256 caracteres', async () => {
    const api = conSesion();
    await abrir();
    escribir('Demo-2026', 'l'.repeat(257));
    guardar();
    expect(await screen.findByText('Usa como máximo 256 caracteres.')).toBeDefined();
    expect(cambios(api)).toEqual([]);
  });

  it('avisa cuando la repetición no coincide con la contraseña nueva', async () => {
    const api = conSesion();
    await abrir();
    escribir('Demo-2026', NUEVA, `${NUEVA}.`);
    guardar();
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeDefined();
    expect(screen.getByLabelText('Repite la contraseña nueva').getAttribute('aria-invalid')).toBe('true');
    expect(cambios(api)).toEqual([]);
  });

  it('avisa cuando la contraseña nueva es igual a la actual', async () => {
    const api = conSesion();
    await abrir();
    escribir(NUEVA, NUEVA);
    guardar();
    expect(await screen.findByText('La contraseña nueva debe ser distinta de la actual.')).toBeDefined();
    expect(cambios(api)).toEqual([]);
  });
});

describe('PaginaCambioClave: respuestas de la API', () => {
  it('muestra bajo cada campo los errores 400 de la API y lleva el foco al primero', async () => {
    conSesion({
      'POST /api/acceso/cambiar-clave': () =>
        respuestaJson(400, {
          statusCode: 400,
          message: 'La solicitud tiene datos inválidos',
          errores: [{ campo: 'claveActual', mensaje: 'La contraseña actual no es correcta.' }],
          idPeticion: 'abc',
        }),
    });
    await abrir();
    escribir('equivocada', NUEVA);
    guardar();
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeDefined();
    const actual = screen.getByLabelText('Contraseña actual');
    expect(actual.getAttribute('aria-invalid')).toBe('true');
    expect(actual.getAttribute('aria-describedby')).toBe('cambio-actual-error');
    await waitFor(() => {
      expect(document.activeElement).toBe(actual);
    });
  });

  it('el error de la API en la contraseña nueva conserva la ayuda en su descripción', async () => {
    conSesion({
      'POST /api/acceso/cambiar-clave': () =>
        respuestaJson(400, {
          statusCode: 400,
          message: 'La solicitud tiene datos inválidos',
          errores: [{ campo: 'claveNueva', mensaje: 'La contraseña nueva debe ser distinta de la actual.' }],
        }),
    });
    await abrir();
    escribir('Demo-2026', NUEVA);
    guardar();
    expect(await screen.findByText('La contraseña nueva debe ser distinta de la actual.')).toBeDefined();
    expect(screen.getByLabelText('Contraseña nueva').getAttribute('aria-describedby')).toBe('cambio-nueva-ayuda cambio-nueva-error');
  });

  it('con la cuenta bloqueada muestra hasta qué hora', async () => {
    conSesion({
      'POST /api/acceso/cambiar-clave': () =>
        respuestaJson(429, { statusCode: 429, message: 'Cuenta bloqueada por intentos fallidos', bloqueadoHasta: '2026-11-26T15:15:00.000Z' }),
    });
    await abrir();
    escribir('equivocada', NUEVA);
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Cuenta bloqueada por intentos fallidos');
    // 15:15 UTC son las 12:15 en Santiago (UTC-3 en verano).
    expect(aviso.textContent).toContain('Podrás intentar de nuevo a las 12:15.');
  });

  it('con el límite por IP muestra el mensaje de la API', async () => {
    conSesion({
      'POST /api/acceso/cambiar-clave': () =>
        respuestaJson(429, { statusCode: 429, message: 'Demasiados intentos desde esta conexión. Espera unos minutos.' }),
    });
    await abrir();
    escribir('Demo-2026', NUEVA);
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Demasiados intentos desde esta conexión. Espera unos minutos.');
    expect(aviso.textContent).not.toContain('Podrás intentar de nuevo');
  });

  it('al guardar envía solo la actual y la nueva, avisa y vuelve a la aplicación', async () => {
    const api = conSesion({ 'POST /api/acceso/cambiar-clave': () => sinContenido() });
    const { enrutador } = await abrir();
    escribir('Demo-2026', NUEVA);
    guardar();
    expect(await screen.findByText('Panel de prueba')).toBeDefined();
    expect(enrutador.state.location.pathname).toBe('/');
    expect(api.cuerpos[api.llamadas.indexOf('POST /api/acceso/cambiar-clave')]).toEqual({ claveActual: 'Demo-2026', claveNueva: NUEVA });
    expect(screen.getByText('Tu contraseña quedó cambiada.')).toBeDefined();
  });
});

describe('PaginaCambioClave: cambio obligatorio', () => {
  /** /yo informa la marca hasta que la API acepta el cambio, como la API real. */
  function conClaveTemporal(extra: Parameters<typeof simularApi>[0] = {}) {
    let marcada = true;
    const api = simularApi({
      'GET /api/acceso/yo': () => respuestaJson(200, { ...usuarios.DIRECTOR_CARRERA, debeCambiarClave: marcada }),
      'POST /api/acceso/cambiar-clave': () => {
        marcada = false;
        return sinContenido();
      },
      'POST /api/acceso/salir': () => sinContenido(),
      ...extra,
    });
    return api;
  }

  it('avisa bajo el título que la contraseña es temporal y ofrece «Cerrar sesión» en vez de «Volver»', async () => {
    conClaveTemporal();
    montar(rutasConApp, '/cambiar-clave');
    await screen.findByRole('heading', { name: 'Cambia tu contraseña' });
    expect(screen.getByText(AVISO_TEMPORAL)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Volver' })).toBeNull();
  });

  it('«Cerrar sesión» llama a salir y lleva a /ingresar?motivo=salida', async () => {
    const api = conClaveTemporal();
    const { enrutador } = montar(rutasConApp, '/cambiar-clave');
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    expect(api.llamadas).toContain('POST /api/acceso/salir');
    expect(enrutador.state.location.pathname + enrutador.state.location.search).toBe('/ingresar?motivo=salida');
  });

  it('al guardar quita la marca de la sesión en memoria y entra a la aplicación sin volver al cambio', async () => {
    const api = conClaveTemporal();
    const { enrutador, cliente } = montar(rutasConApp, '/cambiar-clave');
    await screen.findByText(AVISO_TEMPORAL);
    escribir('Clave-temporal-24-caracteres', NUEVA);
    guardar();
    expect(await screen.findByText('Panel de prueba')).toBeDefined();
    expect(enrutador.state.location.pathname).toBe('/');
    expect(screen.getByText('Tu contraseña quedó cambiada.')).toBeDefined();
    expect(cliente.getQueryData(CLAVE_SESION)).toMatchObject({ debeCambiarClave: false });
    expect(api.llamadas).toContain('POST /api/acceso/cambiar-clave');
  });

  it('sin marca no muestra el aviso de contraseña temporal y conserva «Volver»', async () => {
    simularApi({ 'GET /api/acceso/yo': () => respuestaJson(200, { ...usuarios.DIRECTOR_CARRERA, debeCambiarClave: false }) });
    montar(rutasConApp, '/cambiar-clave');
    await screen.findByRole('heading', { name: 'Cambia tu contraseña' });
    expect(screen.queryByText(AVISO_TEMPORAL)).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
  });
});

describe('PaginaCambioClave: controles', () => {
  it('«Volver» lleva de vuelta a la aplicación sin llamar a la API', async () => {
    const api = conSesion();
    const { enrutador } = await abrir();
    fireEvent.click(screen.getByRole('link', { name: 'Volver' }));
    expect(await screen.findByText('Panel de prueba')).toBeDefined();
    expect(enrutador.state.location.pathname).toBe('/');
    expect(cambios(api)).toEqual([]);
  });

  it.each([
    ['Contraseña actual', 'contraseña actual'],
    ['Contraseña nueva', 'contraseña nueva'],
    ['Repite la contraseña nueva', 'contraseña repetida'],
  ])('«%s» se puede mostrar y volver a ocultar', async (etiqueta, nombre) => {
    conSesion();
    await abrir();
    const campo = screen.getByLabelText(etiqueta);
    expect(campo.getAttribute('type')).toBe('password');
    const mostrar = screen.getByRole('button', { name: `Mostrar ${nombre}` });
    expect(mostrar.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mostrar);
    expect(campo.getAttribute('type')).toBe('text');
    const ocultar = screen.getByRole('button', { name: `Ocultar ${nombre}` });
    expect(ocultar.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(ocultar);
    expect(campo.getAttribute('type')).toBe('password');
  });
});
