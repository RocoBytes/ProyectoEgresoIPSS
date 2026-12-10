import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RespuestaCatalogos, RespuestaObjetosCarrera, UsuarioActual } from '@ipss/shared';
import { montar, respuestaJson, simularApi, usuarios } from '../pruebas/ayudas';
import { PaginaNuevoAjuste } from './PaginaNuevoAjuste';

const rutas = [
  { path: '/ajustes/nuevo', element: <PaginaNuevoAjuste /> },
  { path: '/registros', element: <p>Listado</p> },
  { path: '/registros/:id', element: <p>Detalle</p> },
];

const usuario: UsuarioActual = {
  ...usuarios.DIRECTOR_SECTORIAL,
  alcance: {
    descripcion: 'Dos carreras',
    sectores: [],
    carreras: [
      { id: 'c1', nombre: 'Informática' },
      { id: 'c2', nombre: 'Redes' },
    ],
  },
};

const catalogos: RespuestaCatalogos = {
  sectores: [{ id: 's1', nombre: 'Tecnologías' }],
  carreras: [
    { id: 'c1', nombre: 'Informática', sectorId: 's1' },
    { id: 'c2', nombre: 'Redes', sectorId: 's1' },
  ],
  canales: [],
  procedencias: [{ id: 'p1', nombre: 'Consejo de Carrera' }],
  tiposModificacion: [{ id: 't1', nombre: 'Actualización de contenidos' }],
};

const objetos: RespuestaObjetosCarrera = {
  asignaturas: [{ id: 'a1', nombre: 'Programación' }],
  modulos: [],
  versionesMalla: [],
};

const ajusteCreado = {
  id: 'r1',
  correlativo: 'R-2026-001',
  carrera: { id: 'c1', nombre: 'Informática' },
  asignatura: 'Programación',
  procedencia: 'Consejo de Carrera',
  tipoModificacion: 'Actualización de contenidos',
  estado: 'ABIERTO' as const,
  fechaSolicitud: '2026-05-02',
  fechaAplicacion: null,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.UTC(2026, 5, 13, 15)));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function preparar(extra: Parameters<typeof simularApi>[0] = {}) {
  return simularApi({
    'GET /api/acceso/yo': () => respuestaJson(200, usuario),
    'GET /api/catalogos': () => respuestaJson(200, catalogos),
    'GET /api/catalogos/carreras/c1/objetos': () => respuestaJson(200, objetos),
    ...extra,
  });
}

const cambiar = (etiqueta: string, valor: string) => {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
};

async function completarFormulario() {
  await screen.findByRole('option', { name: 'Informática' });
  cambiar('Carrera', 'c1');
  await screen.findByRole('option', { name: 'Programación' });
  cambiar('Nombre de la asignatura', 'a1');
  cambiar('Procedencia de la información', 'p1');
  cambiar('Tipo de modificación', 't1');
  cambiar('¿La modificación se incorpora?', 'SI');
  cambiar('Retroalimentación', 'Se actualizan los contenidos del curso de programación.');
  cambiar('Fecha de solicitud de la modificación', '2026-05-02');
}

describe('PaginaNuevoAjuste', () => {
  it('valida los campos obligatorios antes de enviar y no manda nada', async () => {
    const api = preparar();
    montar(rutas, '/ajustes/nuevo');
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar ajuste' }));
    expect((await screen.findAllByText('Selecciona la carrera.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Selecciona la asignatura.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Selecciona la procedencia de la información.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Selecciona el tipo de modificación.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('La retroalimentación necesita al menos 20 caracteres.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Indica si la modificación se incorpora o no.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Indica la fecha de solicitud de la modificación.').length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/ajustes');
  });

  it('envía un ajuste con todos los datos y muestra el correlativo al guardar', async () => {
    const api = preparar({ 'POST /api/ajustes': () => respuestaJson(201, { ajuste: ajusteCreado }) });
    montar(rutas, '/ajustes/nuevo');
    await completarFormulario();
    cambiar('Resumen del ajuste (opcional)', '  Se reemplazan dos unidades.  ');
    cambiar('Fecha de aplicación de la modificación (opcional)', '2026-06-01');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));

    expect(await screen.findByRole('heading', { name: 'Ajuste registrado' })).toBeTruthy();
    expect(await screen.findByText('R-2026-001')).toBeTruthy();
    expect(screen.getByText('El ajuste quedó guardado y abierto')).toBeTruthy();

    const cuerpo = api.cuerpos[api.llamadas.indexOf('POST /api/ajustes')];
    expect(cuerpo).toEqual({
      carreraId: 'c1',
      asignaturaId: 'a1',
      procedenciaId: 'p1',
      tipoModificacionId: 't1',
      retroalimentacion: 'Se actualizan los contenidos del curso de programación.',
      incorporacion: true,
      resumenAjuste: 'Se reemplazan dos unidades.',
      fechaSolicitud: '2026-05-02',
      fechaAplicacion: '2026-06-01',
    });
  });

  it('omite el resumen y la fecha de aplicación cuando se dejan vacíos', async () => {
    const api = preparar({ 'POST /api/ajustes': () => respuestaJson(201, { ajuste: ajusteCreado }) });
    montar(rutas, '/ajustes/nuevo');
    await completarFormulario();
    cambiar('¿La modificación se incorpora?', 'NO');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));

    await screen.findByRole('heading', { name: 'Ajuste registrado' });
    const cuerpo = api.cuerpos[api.llamadas.indexOf('POST /api/ajustes')];
    expect(cuerpo).toEqual({
      carreraId: 'c1',
      asignaturaId: 'a1',
      procedenciaId: 'p1',
      tipoModificacionId: 't1',
      retroalimentacion: 'Se actualizan los contenidos del curso de programación.',
      incorporacion: false,
      fechaSolicitud: '2026-05-02',
    });
  });

  it('valida que la fecha de aplicación no sea anterior a la solicitud', async () => {
    const api = preparar();
    montar(rutas, '/ajustes/nuevo');
    await completarFormulario();
    cambiar('Fecha de aplicación de la modificación (opcional)', '2026-04-01');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
    expect((await screen.findAllByText('La fecha de aplicación no puede ser anterior a la de solicitud.')).length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/ajustes');
  });

  it('la fecha de solicitud no puede ser posterior a hoy', async () => {
    const api = preparar();
    montar(rutas, '/ajustes/nuevo');
    await completarFormulario();
    cambiar('Fecha de solicitud de la modificación', '2026-07-01');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
    expect((await screen.findAllByText('La fecha de solicitud no puede ser posterior a hoy.')).length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/ajustes');
  });
});
