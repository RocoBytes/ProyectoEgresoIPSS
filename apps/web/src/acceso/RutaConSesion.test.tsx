import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { montar, respuestaJson, simularApi, usuarios } from '../pruebas/ayudas';
import { RutaConSesion } from './RutaConSesion';

const rutas = [{ element: <RutaConSesion />, children: [{ path: '/cambiar-clave', element: <p>Pantalla con sesión</p> }] }];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RutaConSesion', () => {
  it('si la sesión no se puede verificar por otro motivo que un 401, lo dice y «Reintentar» vuelve a consultar', async () => {
    let consultas = 0;
    const api = simularApi({
      'GET /api/acceso/yo': () => {
        consultas += 1;
        return consultas === 1 ? respuestaJson(500, { statusCode: 500, message: 'Error interno' }) : respuestaJson(200, usuarios.DIRECTOR_CARRERA);
      },
    });
    const { enrutador } = montar(rutas, '/cambiar-clave');

    expect(await screen.findByRole('heading', { name: 'No pudimos verificar tu sesión' })).toBeDefined();
    expect(screen.getByText('Revisa tu conexión e intenta de nuevo.')).toBeDefined();
    expect(screen.queryByText('Pantalla con sesión')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Pantalla con sesión')).toBeDefined();
    expect(api.llamadas).toEqual(['GET /api/acceso/yo', 'GET /api/acceso/yo']);
    expect(enrutador.state.location.pathname).toBe('/cambiar-clave');
  });
});
