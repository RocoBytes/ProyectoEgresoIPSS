import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { montar, usuarios } from '../pruebas/ayudas';
import { EstructuraApp } from './EstructuraApp';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rutas = [
  {
    path: '/',
    element: (
      <EstructuraApp usuario={usuarios.DIRECTOR_SECTORIAL}>
        <p>Contenido de prueba</p>
      </EstructuraApp>
    ),
  },
  { path: '/cambiar-clave', element: <p>Pantalla de cambio de prueba</p> },
];

describe('EstructuraApp: menú de usuario', () => {
  it('ofrece «Cambiar contraseña», que lleva a /cambiar-clave', async () => {
    const { enrutador } = montar(rutas, '/');
    expect(screen.queryByRole('link', { name: 'Cambiar contraseña' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cuenta de Paula Rojas' }));
    const menu = screen.getByRole('group', { name: 'Datos de la cuenta' });
    const enlace = screen.getByRole('link', { name: 'Cambiar contraseña' });
    expect(menu.contains(enlace)).toBe(true);
    expect(enlace.getAttribute('href')).toBe('/cambiar-clave');

    fireEvent.click(enlace);
    expect(await screen.findByText('Pantalla de cambio de prueba')).toBeDefined();
    expect(enrutador.state.location.pathname).toBe('/cambiar-clave');
  });
});
