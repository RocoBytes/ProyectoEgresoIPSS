import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { UsuarioActual } from '@ipss/shared';
import { administradora, administradoraConRol, montar, usuarios } from '../pruebas/ayudas';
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

describe('EstructuraApp: menú según el rol y el permiso de administración (ADR 0028)', () => {
  const secciones = (usuario: UsuarioActual): string[] => {
    montar([{ path: '/', element: <EstructuraApp usuario={usuario}><p>Contenido</p></EstructuraApp> }], '/');
    return within(screen.getByRole('navigation', { name: 'Secciones' }))
      .getAllByRole('link')
      .map((enlace) => enlace.textContent?.trim() ?? '');
  };

  it('una administradora sin rol ve solo «Usuarios»', () => {
    expect(secciones(administradora)).toEqual(['Usuarios']);
  });

  it('una administradora con rol ve el menú de su rol y además «Usuarios»', () => {
    expect(secciones(administradoraConRol)).toEqual(['Panel', 'Nuevo ajuste', 'Registros', 'Reuniones', 'Mallas', 'Usuarios']);
  });

  it('una cuenta que no administra no ve «Usuarios»', () => {
    expect(secciones(usuarios.DIRECTOR_CARRERA)).not.toContain('Usuarios');
  });

  it('una administradora sin rol aparece como «Administradora» en sus datos', () => {
    montar([{ path: '/', element: <EstructuraApp usuario={administradora}><p>Contenido</p></EstructuraApp> }], '/');
    fireEvent.click(screen.getByRole('button', { name: 'Cuenta de Ana Admin' }));
    expect(within(screen.getByRole('group', { name: 'Datos de la cuenta' })).getByText('Administradora')).toBeDefined();
  });
});
