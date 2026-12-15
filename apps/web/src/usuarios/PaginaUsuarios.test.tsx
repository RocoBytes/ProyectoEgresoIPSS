import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CuentaAdministrada, OpcionesUsuarios, UsuarioActual } from '@ipss/shared';
import { administradora, montar, respuestaJson, simularApi, usuarios } from '../pruebas/ayudas';
import { PaginaUsuarios } from './PaginaUsuarios';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const directora: CuentaAdministrada = {
  id: 'c1',
  correo: 'daniela.directora@instituto.example',
  nombre: 'Daniela Directora',
  rol: 'DIRECTOR_SECTORIAL',
  etiquetaRol: 'Dirección Sectorial',
  esAdministrador: false,
  activo: true,
  clave: 'propia',
  sectores: [{ id: 's1', nombre: 'Tecnologías' }],
  carreras: [],
};
const admin: CuentaAdministrada = {
  id: 'c2',
  correo: 'ana.admin@instituto.example',
  nombre: 'Ana Admin',
  rol: null,
  etiquetaRol: null,
  esAdministrador: true,
  activo: true,
  clave: 'temporal',
  sectores: [],
  carreras: [],
};
const opciones: OpcionesUsuarios = {
  sectores: [
    { id: 's2', nombre: 'Salud' },
    { id: 's1', nombre: 'Tecnologías' },
  ],
  carreras: [
    { id: 'k2', nombre: 'Enfermería', sectorId: 's2' },
    { id: 'k1', nombre: 'Informática', sectorId: 's1' },
  ],
};

function preparar(usuario: UsuarioActual = administradora, extra: Parameters<typeof simularApi>[0] = {}) {
  const api = simularApi({
    'GET /api/acceso/yo': () => respuestaJson(200, usuario),
    'GET /api/usuarios': () => respuestaJson(200, [admin, directora]),
    'GET /api/usuarios/opciones': () => respuestaJson(200, opciones),
    ...extra,
  });
  montar([{ path: '/usuarios', element: <PaginaUsuarios /> }], '/usuarios');
  return api;
}

const filaDe = async (nombre: string) => (await screen.findByText(nombre)).closest('tr') as HTMLElement;

async function abrirNuevaCuenta() {
  const boton = await screen.findByRole('button', { name: 'Nueva cuenta' });
  // Se habilita cuando llegan los sectores y las carreras que el formulario ofrece.
  await waitFor(() => expect((boton as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(boton);
  return screen.findByRole('dialog', { name: 'Nueva cuenta' });
}

describe('PaginaUsuarios', () => {
  it('lista las cuentas con su rol, alcance, estado y la marca de administradora', async () => {
    preparar();
    const fila = await filaDe('Daniela Directora');
    expect(within(fila).getByText('Dirección Sectorial')).toBeDefined();
    expect(within(fila).getByText('Tecnologías')).toBeDefined();
    expect(within(fila).getByText('Activa')).toBeDefined();
    const filaAdmin = await filaDe('Ana Admin');
    expect(within(filaAdmin).getByText('Sin rol')).toBeDefined();
    expect(within(filaAdmin).getByText('Administradora')).toBeDefined();
    expect(within(filaAdmin).getByText('Temporal')).toBeDefined();
  });

  it('el rol decide si se eligen sectores o carreras, y las carreras van agrupadas por sector', async () => {
    preparar();
    const dialogo = await abrirNuevaCuenta();
    fireEvent.change(within(dialogo).getByLabelText('Rol'), { target: { value: 'DIRECTOR_SECTORIAL' } });
    expect(within(dialogo).getByRole('checkbox', { name: 'Tecnologías' })).toBeDefined();
    expect(within(dialogo).getByRole('checkbox', { name: 'Salud' })).toBeDefined();
    expect(within(dialogo).queryByRole('checkbox', { name: 'Informática' })).toBeNull();
    fireEvent.change(within(dialogo).getByLabelText('Rol'), { target: { value: 'DIRECTOR_CARRERA' } });
    const grupo = within(dialogo).getByRole('group', { name: 'Tecnologías' });
    expect(within(grupo).getByRole('checkbox', { name: 'Informática' })).toBeDefined();
    expect(within(dialogo).queryByRole('checkbox', { name: 'Salud' })).toBeNull();
  });

  it('muestra junto al campo el error que devuelve la API', async () => {
    preparar(administradora, {
      'POST /api/usuarios': () => respuestaJson(409, { statusCode: 409, message: 'Ya existe una cuenta con ese correo.', errores: [{ campo: 'correo', mensaje: 'Ya existe una cuenta con ese correo.' }] }),
    });
    const dialogo = await abrirNuevaCuenta();
    fireEvent.change(within(dialogo).getByLabelText('Correo'), { target: { value: 'daniela.directora@instituto.example' } });
    fireEvent.change(within(dialogo).getByLabelText('Nombre'), { target: { value: 'Otra Daniela' } });
    fireEvent.change(within(dialogo).getByLabelText('Rol'), { target: { value: 'ASEGURAMIENTO_CALIDAD' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear cuenta' }));
    expect(await within(dialogo).findByText('Ya existe una cuenta con ese correo.')).toBeDefined();
    expect(within(dialogo).getByLabelText('Correo').getAttribute('aria-invalid')).toBe('true');
  });

  it('al crear muestra la clave temporal una sola vez y envía el alcance elegido', async () => {
    const api = preparar(administradora, {
      'POST /api/usuarios': () => respuestaJson(201, { cuenta: { ...directora, id: 'c9', correo: 'nueva@instituto.example', nombre: 'Nueva Directora', clave: 'temporal' }, claveTemporal: 'ClaveTemporalDePrueba123' }),
    });
    const dialogo = await abrirNuevaCuenta();
    fireEvent.change(within(dialogo).getByLabelText('Correo'), { target: { value: 'nueva@instituto.example' } });
    fireEvent.change(within(dialogo).getByLabelText('Nombre'), { target: { value: 'Nueva Directora' } });
    fireEvent.change(within(dialogo).getByLabelText('Rol'), { target: { value: 'DIRECTOR_SECTORIAL' } });
    fireEvent.click(within(dialogo).getByRole('checkbox', { name: 'Tecnologías' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear cuenta' }));
    const clave = await screen.findByRole('dialog', { name: 'Clave temporal' });
    expect(within(clave).getByText('ClaveTemporalDePrueba123')).toBeDefined();
    expect(within(clave).getByText('Esta clave no se volverá a mostrar.')).toBeDefined();
    const indice = api.llamadas.indexOf('POST /api/usuarios');
    expect(api.cuerpos[indice]).toEqual({ correo: 'nueva@instituto.example', nombre: 'Nueva Directora', rol: 'DIRECTOR_SECTORIAL', sectorIds: ['s1'], carreraIds: [] });
  });

  it('anuncia el error de alcance que devuelve la API', async () => {
    preparar(administradora, {
      'POST /api/usuarios': () =>
        respuestaJson(400, { statusCode: 400, message: 'La solicitud tiene datos inválidos', errores: [{ campo: 'sectorIds', mensaje: 'Un director sectorial necesita al menos un sector.' }] }),
    });
    const dialogo = await abrirNuevaCuenta();
    fireEvent.change(within(dialogo).getByLabelText('Correo'), { target: { value: 'sin.sector@instituto.example' } });
    fireEvent.change(within(dialogo).getByLabelText('Nombre'), { target: { value: 'Sin Sector' } });
    fireEvent.change(within(dialogo).getByLabelText('Rol'), { target: { value: 'DIRECTOR_SECTORIAL' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear cuenta' }));
    expect((await within(dialogo).findByRole('alert')).textContent).toBe('Un director sectorial necesita al menos un sector.');
  });

  it('editar precarga el rol y el alcance, y envía las listas completas', async () => {
    const api = preparar(administradora, { 'PATCH /api/usuarios/c1': () => respuestaJson(200, { ...directora, nombre: 'Daniela D.' }) });
    const fila = await filaDe('Daniela Directora');
    await waitFor(() => expect(within(fila).getByRole<HTMLButtonElement>('button', { name: 'Editar la cuenta de Daniela Directora' }).disabled).toBe(false));
    fireEvent.click(within(fila).getByRole('button', { name: 'Editar la cuenta de Daniela Directora' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Editar a Daniela Directora' });
    expect(within(dialogo).getByLabelText<HTMLSelectElement>('Rol').value).toBe('DIRECTOR_SECTORIAL');
    expect(within(dialogo).getByRole<HTMLInputElement>('checkbox', { name: 'Tecnologías' }).checked).toBe(true);
    expect(within(dialogo).queryByLabelText('Correo')).toBeNull();
    fireEvent.change(within(dialogo).getByLabelText('Nombre'), { target: { value: 'Daniela D.' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.llamadas).toContain('PATCH /api/usuarios/c1'));
    expect(api.cuerpos[api.llamadas.indexOf('PATCH /api/usuarios/c1')]).toEqual({ nombre: 'Daniela D.', rol: 'DIRECTOR_SECTORIAL', sectorIds: ['s1'], carreraIds: [] });
  });

  it('no ofrece desactivar ni restablecer la clave de una cuenta administradora', async () => {
    preparar();
    const filaAdmin = await filaDe('Ana Admin');
    expect(within(filaAdmin).queryByRole('button', { name: /Desactivar/ })).toBeNull();
    expect(within(filaAdmin).queryByRole('button', { name: /Restablecer clave/ })).toBeNull();
    const fila = await filaDe('Daniela Directora');
    expect(within(fila).getByRole('button', { name: /Desactivar/ })).toBeDefined();
    expect(within(fila).getByRole('button', { name: /Restablecer clave/ })).toBeDefined();
  });

  it('quien no es administradora no ve la administración de cuentas', async () => {
    const api = preparar(usuarios.DIRECTOR_SECTORIAL);
    expect(await screen.findByText('No tienes permiso para administrar cuentas.')).toBeDefined();
    await waitFor(() => expect(api.llamadas).toContain('GET /api/acceso/yo'));
    expect(api.llamadas).not.toContain('GET /api/usuarios');
  });
});
