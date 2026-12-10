import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReunionResumen, RespuestaListadoReuniones, UsuarioActual } from '@ipss/shared';
import { montar, respuestaJson, simularApi, usuarios } from '../pruebas/ayudas';
import { PaginaReuniones } from './PaginaReuniones';

const rutas = [
  { path: '/reuniones', element: <PaginaReuniones /> },
  { path: '/reuniones/nueva', element: <p>Alta de reunión</p> },
  { path: '/reuniones/:id', element: <p>Detalle de la reunión</p> },
];

const fila = (extra: Partial<ReunionResumen> = {}): ReunionResumen => ({
  id: 'r1',
  fecha: '2026-06-10',
  sector: { id: 's1', nombre: 'Tecnologías' },
  instancia: 'Comité sectorial de ingeniería',
  canal: 'Comité sectorial',
  participantes: 4,
  ajustes: 2,
  creadoPor: 'Paula Rojas',
  ...extra,
});

const pagina = (filas: ReunionResumen[], total: number, numero = 1): RespuestaListadoReuniones => ({
  filas,
  total,
  pagina: numero,
  porPagina: 10,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function preparar(usuario: UsuarioActual, extra: Parameters<typeof simularApi>[0] = {}) {
  const api = simularApi({
    'GET /api/acceso/yo': () => respuestaJson(200, usuario),
    ...extra,
  });
  montar(rutas, '/reuniones');
  return api;
}

describe('PaginaReuniones', () => {
  it('lista las reuniones con su total y lleva al detalle', async () => {
    preparar(usuarios.DIRECTOR_SECTORIAL, {
      'GET /api/reuniones?pagina=1': () =>
        respuestaJson(200, pagina([fila(), fila({ id: 'r2', instancia: 'Consejo asesor', sector: null, participantes: 7, ajustes: 0 })], 12)),
    });

    expect(await screen.findByText('Comité sectorial de ingeniería')).toBeTruthy();
    expect(screen.getByText('12 reuniones en total')).toBeTruthy();
    expect(screen.getByText('Mostrando 1 a 10 de 12')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    // El atajo para crear solo existe cuando el perfil puede crear.
    expect(screen.getByRole('link', { name: 'Nueva reunión' }).getAttribute('href')).toBe('/reuniones/nueva');

    fireEvent.click(screen.getByRole('link', { name: 'Consejo asesor' }));
    expect(await screen.findByText('Detalle de la reunión')).toBeTruthy();
  });

  it('pide la página siguiente y avanza el paginador', async () => {
    const api = preparar(usuarios.DIRECTOR_SECTORIAL, {
      'GET /api/reuniones?pagina=1': () => respuestaJson(200, pagina([fila()], 12)),
      'GET /api/reuniones?pagina=2': () => respuestaJson(200, pagina([fila({ id: 'r11', instancia: 'Comité de egresados' })], 12, 2)),
    });

    await screen.findByText('Página 1 de 2');
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));

    expect(await screen.findByText('Comité de egresados')).toBeTruthy();
    expect(screen.getByText('Página 2 de 2')).toBeTruthy();
    expect(api.llamadas).toContain('GET /api/reuniones?pagina=2');
  });

  it('sin reuniones muestra el estado vacío y oculta el alta a quien solo consulta', async () => {
    preparar(usuarios.ASEGURAMIENTO_CALIDAD, {
      'GET /api/reuniones?pagina=1': () => respuestaJson(200, pagina([], 0)),
    });

    expect(await screen.findByText('Aún no hay reuniones registradas')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Nueva reunión' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Registrar la primera reunión' })).toBeNull();
  });

  it('sin reuniones ofrece registrar la primera a quien puede crear', async () => {
    preparar(usuarios.DIRECTOR_CARRERA, {
      'GET /api/reuniones?pagina=1': () => respuestaJson(200, pagina([], 0)),
    });

    expect(await screen.findByRole('link', { name: 'Registrar la primera reunión' })).toBeTruthy();
  });

  it('informa cuando el listado no se pudo cargar', async () => {
    preparar(usuarios.DIRECTOR_SECTORIAL, {
      'GET /api/reuniones?pagina=1': () => respuestaJson(500, { statusCode: 500, message: 'Error interno' }),
    });

    expect(await screen.findByText('No se pudo cargar el listado. Inténtalo de nuevo.')).toBeTruthy();
  });
});
