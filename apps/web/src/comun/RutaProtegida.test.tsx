import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Rol } from '@ipss/shared';
import { administradora, montar, respuestaJson, simularApi, sinContenido, usuarios } from '../pruebas/ayudas';
import { rutasApp } from '../rutas';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function conSesion(rol: Rol, extra: Parameters<typeof simularApi>[0] = {}) {
  return simularApi({
    ...extra,
    'GET /api/acceso/yo': () => respuestaJson(200, usuarios[rol]),
    'POST /api/acceso/salir': () => sinContenido(),
    'POST /api/acceso/renovar': () => sinContenido(),
  });
}

describe('RutaProtegida', () => {
  it('sin sesión lleva a /ingresar recordando la ruta pedida', async () => {
    simularApi({
      'GET /api/acceso/yo': () => respuestaJson(401, { message: 'Sesión no válida' }),
      'POST /api/acceso/renovar': () => respuestaJson(401, { message: 'Sesión no válida' }),
    });
    const { enrutador } = montar(rutasApp, '/registros?estado=abierto');
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    expect(enrutador.state.location.pathname).toBe('/ingresar');
    expect(new URLSearchParams(enrutador.state.location.search).get('volver')).toBe('/registros?estado=abierto');
  });

  it('mientras comprueba la sesión muestra un indicador accesible', () => {
    simularApi({ 'GET /api/acceso/yo': () => new Promise<Response>(() => undefined) });
    montar(rutasApp, '/');
    expect(screen.getByRole('status').textContent).toContain('Verificando tu sesión');
  });

  it('con sesión muestra la estructura y el contenido de la ruta', async () => {
    // Todas las pantallas ya existen y tienen sus propias pruebas: aquí solo importa la estructura que las rodea.
    conSesion('DIRECTOR_SECTORIAL', {
      'GET /api/catalogos': () =>
        respuestaJson(200, {
          sectores: [{ id: 's1', nombre: 'Tecnologías' }],
          carreras: [{ id: 'c1', nombre: 'Informática', sectorId: 's1' }],
          canales: [],
          procedencias: [],
          tiposModificacion: [],
        }),
      'GET /api/mallas?carreraId=c1': () => respuestaJson(200, { versiones: [], permisos: { puedeSubir: true } }),
    });
    montar(rutasApp, '/mallas');
    expect(await screen.findByRole('heading', { name: 'Mallas' })).toBeDefined();
    expect(await screen.findByText('Informática aún no tiene versiones de malla')).toBeDefined();
    const nav = screen.getByRole('navigation', { name: 'Secciones' });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Mallas');
  });

  it('con una clave temporal lleva a /cambiar-clave, en modo obligatorio, desde cualquier pantalla protegida', async () => {
    const api = simularApi({ 'GET /api/acceso/yo': () => respuestaJson(200, { ...usuarios.DIRECTOR_CARRERA, debeCambiarClave: true }) });
    const { enrutador } = montar(rutasApp, '/registros?estado=abierto');
    await screen.findByRole('heading', { name: 'Cambia tu contraseña' });
    expect(enrutador.state.location.pathname).toBe('/cambiar-clave');
    expect(screen.getByText('Tu cuenta tiene una contraseña temporal. Elige una propia para continuar.')).toBeDefined();
    // La pantalla pedida no llega a montarse: no pide nada que la API rechazaría.
    expect(api.llamadas).toEqual(['GET /api/acceso/yo']);
  });

  it('si una petición responde 403 CAMBIO_DE_CLAVE_PENDIENTE (una pestaña abierta de antes), lleva a /cambiar-clave', async () => {
    let marcada = false;
    const pendiente = { statusCode: 403, message: 'Debes cambiar tu contraseña temporal antes de continuar.', codigo: 'CAMBIO_DE_CLAVE_PENDIENTE' };
    simularApi({
      'GET /api/acceso/yo': () => respuestaJson(200, { ...usuarios.DIRECTOR_SECTORIAL, debeCambiarClave: marcada }),
      'GET /api/catalogos': () => {
        // Entre la carga de /yo y esta petición, un operador restableció la clave de la cuenta.
        marcada = true;
        return respuestaJson(403, pendiente);
      },
    });
    const { enrutador } = montar(rutasApp, '/mallas');
    await screen.findByRole('heading', { name: 'Cambia tu contraseña' });
    expect(enrutador.state.location.pathname).toBe('/cambiar-clave');
    expect(screen.getByText('Tu cuenta tiene una contraseña temporal. Elige una propia para continuar.')).toBeDefined();
  });

  it('la ruta /estado sigue siendo pública', async () => {
    simularApi({
      'GET /api/salud': () => respuestaJson(200, { estado: 'ok', baseDeDatos: 'ok', verificadoEn: '2026-11-26T15:30:45.000Z' }),
    });
    montar(rutasApp, '/estado');
    expect(await screen.findByText('En línea')).toBeDefined();
  });
});

describe('Estructura de la aplicación', () => {
  it.each([
    ['DIRECTOR_SECTORIAL', true],
    ['DIRECTOR_CARRERA', true],
    ['ASEGURAMIENTO_CALIDAD', false],
  ] as const)('%s: "Nuevo ajuste" visible = %s', async (rol, visible) => {
    conSesion(rol);
    montar(rutasApp, '/');
    await screen.findByRole('heading', { name: 'Panel' });
    expect(screen.queryByRole('link', { name: 'Nuevo ajuste' }) !== null).toBe(visible);
    expect(screen.getByRole('link', { name: 'Registros' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Mallas' })).toBeDefined();
  });

  it('Aseguramiento de la Calidad ve el mensaje de consulta en /ajustes/nuevo', async () => {
    conSesion('ASEGURAMIENTO_CALIDAD');
    montar(rutasApp, '/ajustes/nuevo');
    expect(
      await screen.findByText('Tu perfil es de consulta: puedes revisar y descargar los ajustes, pero no registrar nuevos.'),
    ).toBeDefined();
  });

  it('el menú de usuario muestra cuenta, perfil y alcance, y se cierra con Escape devolviendo el foco', async () => {
    conSesion('DIRECTOR_CARRERA');
    montar(rutasApp, '/');
    const boton = await screen.findByRole('button', { name: 'Cuenta de Diego Muñoz' });
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(boton);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('group', { name: 'Datos de la cuenta' });
    expect(menu.textContent).toContain('diego.munoz@instituto.example');
    expect(menu.textContent).toContain('Dirección de Carrera');
    expect(menu.textContent).toContain('Ingeniería en Informática');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar sesión' }));

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Datos de la cuenta' })).toBeNull();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(boton);
  });

  it('"Cerrar sesión" llama a salir y lleva a /ingresar?motivo=salida', async () => {
    const api = conSesion('DIRECTOR_SECTORIAL');
    const { enrutador } = montar(rutasApp, '/mallas');
    fireEvent.click(await screen.findByRole('button', { name: 'Cuenta de Paula Rojas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    expect(api.llamadas).toContain('POST /api/acceso/salir');
    expect(enrutador.state.location.pathname + enrutador.state.location.search).toBe('/ingresar?motivo=salida');
    expect(screen.getByRole('status').textContent).toContain('Cerraste sesión');
  });

  it('tras 15 minutos sin interacción cierra la sesión y lleva a /ingresar con motivo=expirada', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = conSesion('DIRECTOR_SECTORIAL');
    const { enrutador } = montar(rutasApp, '/registros');
    await screen.findByRole('heading', { name: 'Registros' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60_000 + 60_000);
    });
    await waitFor(() => {
      expect(enrutador.state.location.pathname).toBe('/ingresar');
    });
    const parametros = new URLSearchParams(enrutador.state.location.search);
    expect(parametros.get('motivo')).toBe('expirada');
    expect(parametros.get('volver')).toBe('/registros');
    expect(api.llamadas).toContain('POST /api/acceso/salir');
    expect((await screen.findByRole('status')).textContent).toContain('Tu sesión expiró por inactividad');
  });

  it('si la sesión no se puede recuperar en una petición, vuelve al ingreso con motivo=expirada', async () => {
    conSesion('DIRECTOR_SECTORIAL');
    const { enrutador } = montar(rutasApp, '/mallas');
    await screen.findByRole('heading', { name: 'Mallas' });
    const { solicitarJson } = await import('../api/cliente');
    simularApi({
      'GET /api/mallas': () => respuestaJson(401, {}),
      'POST /api/acceso/renovar': () => respuestaJson(401, {}),
    });
    await solicitarJson('/api/mallas').catch(() => undefined);
    await waitFor(() => {
      expect(enrutador.state.location.pathname).toBe('/ingresar');
    });
    expect(enrutador.state.location.search).toContain('motivo=expirada');
    expect(enrutador.state.location.search).toContain('volver=%2Fmallas');
  });
});

describe('RutaProtegida: cuenta sin rol (ADR 0028)', () => {
  it('una administradora sin rol que entra a / va a /usuarios', async () => {
    simularApi({
      'GET /api/acceso/yo': () => respuestaJson(200, administradora),
      'GET /api/usuarios': () => respuestaJson(200, []),
      'GET /api/usuarios/opciones': () => respuestaJson(200, { sectores: [], carreras: [] }),
    });
    const { enrutador } = montar(rutasApp, '/');
    await screen.findByRole('heading', { name: 'Usuarios' });
    expect(enrutador.state.location.pathname).toBe('/usuarios');
  });
});
