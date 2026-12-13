import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReunionResumen, RespuestaCatalogos, UsuarioActual } from '@ipss/shared';
import { montar, respuestaJson, simularApi, usuarios } from '../pruebas/ayudas';
import { PaginaNuevaReunion } from './PaginaNuevaReunion';

const rutas = [
  { path: '/reuniones/nueva', element: <PaginaNuevaReunion /> },
  { path: '/reuniones', element: <p>Listado de reuniones</p> },
  { path: '/reuniones/:id', element: <p>Detalle de la reunión</p> },
];

// Dirección Sectorial: solo el sector «Tecnologías» está en su alcance, así que «Salud» no se ofrece.
const usuario: UsuarioActual = {
  ...usuarios.DIRECTOR_SECTORIAL,
  alcance: {
    descripcion: 'Tecnologías',
    sectores: [{ id: 's1', nombre: 'Tecnologías' }],
    carreras: [{ id: 'c1', nombre: 'Informática' }],
  },
};

const catalogos: RespuestaCatalogos = {
  sectores: [
    { id: 's1', nombre: 'Tecnologías' },
    { id: 's2', nombre: 'Salud' },
  ],
  carreras: [
    { id: 'c1', nombre: 'Informática', sectorId: 's1' },
    { id: 'c3', nombre: 'Enfermería', sectorId: 's2' },
  ],
  canales: [{ id: 'k1', nombre: 'Comité sectorial' }],
  procedencias: [],
  tiposModificacion: [],
};

const reunionCreada: ReunionResumen = {
  id: 'r1',
  fecha: '2026-06-10',
  sector: { id: 's1', nombre: 'Tecnologías' },
  instancia: 'Comité sectorial de ingeniería',
  canal: 'Comité sectorial',
  participantes: 1,
  ajustes: 0,
  creadoPor: 'Paula Rojas',
};

const acta = () => new File([new Uint8Array(64)], 'Acta comité.pdf', { type: 'application/pdf' });
const adjuntarActa = () => {
  fireEvent.change(screen.getByLabelText('Acta de la reunión'), { target: { files: [acta()] } });
};
const cambiar = (etiqueta: string, valor: string) => {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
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

function preparar(quien: UsuarioActual = usuario, extra: Parameters<typeof simularApi>[0] = {}) {
  const api = simularApi({
    'GET /api/acceso/yo': () => respuestaJson(200, quien),
    'GET /api/catalogos': () => respuestaJson(200, catalogos),
    ...extra,
  });
  montar(rutas, '/reuniones/nueva');
  return api;
}

/** Lo mínimo para que la reunión sea válida, con un participante académico. */
async function completarReunion() {
  await screen.findByRole('option', { name: 'Comité sectorial' });
  cambiar('Tipo de instancia', 'k1');
  cambiar('Fecha de la reunión', '2026-06-10');
  cambiar('Nombre de la reunión', 'Comité sectorial de ingeniería');
  cambiar('Nombre del participante 1', 'Marta Ruiz');
  cambiar('Tipo de vínculo del participante 1', 'ACADEMICO');
}

const datosEnviados = (api: ReturnType<typeof simularApi>) => {
  const formulario = api.cuerpos[api.llamadas.indexOf('POST /api/reuniones')] as FormData;
  const crudo = formulario.get('datos');
  return { datos: JSON.parse(typeof crudo === 'string' ? crudo : '{}') as unknown, acta: formulario.get('acta') };
};

describe('PaginaNuevaReunion', () => {
  it('valida los campos obligatorios antes de enviar y no manda nada', async () => {
    const api = preparar();
    await screen.findByRole('option', { name: 'Comité sectorial' });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect((await screen.findAllByText('Selecciona el tipo de instancia.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Indica la fecha de la reunión.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Escribe el nombre de la reunión.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Escribe el nombre del participante.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Selecciona el tipo de vínculo.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Adjunta el acta en PDF: es la evidencia de origen de la reunión.').length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/reuniones');
  });

  it('solo ofrece los sectores del alcance: el de otro sector no aparece', async () => {
    preparar();
    await screen.findByRole('option', { name: 'Tecnologías' });
    expect(screen.queryByRole('option', { name: 'Salud' })).toBeNull();
    // Un único sector en el alcance: llega preseleccionado.
    expect(screen.getByLabelText<HTMLSelectElement>('Sector').value).toBe('s1');
  });

  it('exige cargo y organización a empleadores y colegios profesionales', async () => {
    const api = preparar({ ...usuario }, { 'POST /api/reuniones': () => respuestaJson(201, { reunion: reunionCreada }) });
    await completarReunion();
    adjuntarActa();
    cambiar('Tipo de vínculo del participante 1', 'EMPLEADOR');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect((await screen.findAllByText('Indica el cargo: es obligatorio para empleadores y colegios profesionales.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Indica la organización: es obligatoria para empleadores y colegios profesionales.').length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/reuniones');

    // «   » no es un cargo: se recorta antes de validar.
    cambiar('Cargo del participante 1', '   ');
    cambiar('Organización del participante 1', 'Empresa X');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));
    expect((await screen.findAllByText('Indica el cargo: es obligatorio para empleadores y colegios profesionales.')).length).toBeGreaterThan(0);

    cambiar('Profesión del participante 1 (opcional)', '  Ingeniera civil industrial  ');
    cambiar('Cargo del participante 1', '  Gerente de operaciones  ');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect(await screen.findByRole('heading', { name: 'Reunión registrada' })).toBeTruthy();
    expect(datosEnviados(api).datos).toEqual({
      sectorId: 's1',
      canalId: 'k1',
      fecha: '2026-06-10',
      instancia: 'Comité sectorial de ingeniería',
      participantes: [
        {
          nombre: 'Marta Ruiz',
          profesion: 'Ingeniera civil industrial',
          cargo: 'Gerente de operaciones',
          organizacion: 'Empresa X',
          tipoVinculo: 'EMPLEADOR',
        },
      ],
    });
  });

  it('envía el acta y omite los campos opcionales vacíos', async () => {
    const api = preparar({ ...usuario }, { 'POST /api/reuniones': () => respuestaJson(201, { reunion: reunionCreada }) });
    await completarReunion();
    adjuntarActa();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect(await screen.findByRole('heading', { name: 'Reunión registrada' })).toBeTruthy();
    expect(screen.getByText('El acta quedó guardada como evidencia de origen')).toBeTruthy();
    const enviado = datosEnviados(api);
    expect(enviado.datos).toEqual({
      sectorId: 's1',
      canalId: 'k1',
      fecha: '2026-06-10',
      instancia: 'Comité sectorial de ingeniería',
      participantes: [{ nombre: 'Marta Ruiz', tipoVinculo: 'ACADEMICO' }],
    });
    expect((enviado.acta as File).name).toBe('Acta comité.pdf');
  });

  it('no envía nada sin acta', async () => {
    const api = preparar({ ...usuario }, { 'POST /api/reuniones': () => respuestaJson(201, { reunion: reunionCreada }) });
    await completarReunion();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect((await screen.findAllByText('Adjunta el acta en PDF: es la evidencia de origen de la reunión.')).length).toBeGreaterThan(0);
    expect(api.llamadas).not.toContain('POST /api/reuniones');
  });

  it('muestra el error que devuelve la API en el campo del participante', async () => {
    preparar(
      { ...usuario },
      {
        'POST /api/reuniones': () =>
          respuestaJson(400, {
            statusCode: 400,
            message: 'La solicitud tiene datos inválidos',
            errores: [{ campo: 'participantes.0.cargo', mensaje: 'Indica el cargo: es obligatorio para empleadores y colegios profesionales.' }],
          }),
      },
    );
    await completarReunion();
    adjuntarActa();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reunión' }));

    expect((await screen.findAllByText('Indica el cargo: es obligatorio para empleadores y colegios profesionales.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Nueva reunión' })).toBeTruthy();
  });

  it('agrega y quita participantes', async () => {
    preparar();
    await screen.findByRole('option', { name: 'Comité sectorial' });
    expect(screen.queryByLabelText('Nombre del participante 2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar participante' }));
    expect(await screen.findByLabelText('Nombre del participante 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar al participante 2' }));
    expect(screen.queryByLabelText('Nombre del participante 2')).toBeNull();
    // Con una sola fila ya no se puede quitar: la reunión necesita al menos un participante.
    expect(await screen.findByRole('button', { name: 'Quitar al participante 1' })).toHaveProperty('disabled', true);
  });

  it('Calidad solo consulta: no muestra el formulario', async () => {
    const api = preparar(usuarios.ASEGURAMIENTO_CALIDAD);
    expect(await screen.findByText('Solo consulta')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar reunión' })).toBeNull();
    expect(api.llamadas).not.toContain('GET /api/catalogos');
  });
});
