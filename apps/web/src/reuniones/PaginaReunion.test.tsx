import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AjusteVinculado, DetalleReunion, FilaRegistro } from '@ipss/shared';
import { montar, respuestaJson, simularApi } from '../pruebas/ayudas';
import { PaginaReunion } from './PaginaReunion';

const rutas = [
  { path: '/reuniones', element: <p>Listado de reuniones</p> },
  { path: '/reuniones/:id', element: <PaginaReunion /> },
  { path: '/registros/:id', element: <p>Detalle del registro</p> },
];

const ajusteA1: AjusteVinculado = {
  id: 'a1',
  correlativo: 'IPSS-2026-0007',
  carrera: 'Informática',
  asignatura: 'Programación',
  fechaSolicitud: '2026-05-02',
  estado: 'ABIERTO',
};

const ajusteA2: AjusteVinculado = {
  id: 'a2',
  correlativo: 'IPSS-2026-0008',
  carrera: 'Redes',
  asignatura: null,
  fechaSolicitud: '2026-05-20',
  estado: 'ABIERTO',
};

const detalleCon = (ajustes: AjusteVinculado[], extra: Partial<DetalleReunion> = {}): DetalleReunion => ({
  id: 'r1',
  fecha: '2026-06-10',
  sector: { id: 's1', nombre: 'Tecnologías' },
  instancia: 'Comité sectorial de ingeniería',
  canal: 'Comité sectorial',
  participantes: [
    {
      id: 'p1',
      nombre: 'Marta Ruiz',
      profesion: 'Ingeniera civil industrial',
      cargo: 'Gerente de operaciones',
      organizacion: 'Empresa X',
      tipoVinculo: 'EMPLEADOR',
      orden: 0,
    },
    { id: 'p2', nombre: 'Luis Paz', profesion: null, cargo: null, organizacion: null, tipoVinculo: 'ACADEMICO', orden: 1 },
  ],
  participantesTexto: [],
  evidencias: {
    acta: { id: 'e1', nombreOriginal: 'acta-comite.pdf', mime: 'application/pdf', tamano: 2048, sha256: 'a'.repeat(64) },
    fotos: [],
  },
  ajustes,
  creadoPor: 'Paula Rojas',
  creadoEn: '2026-06-10T15:00:00.000Z',
  permisos: { puedeVincular: true },
  ...extra,
});

const filaAjuste = (extra: Partial<FilaRegistro> & Pick<FilaRegistro, 'id' | 'correlativo'>): FilaRegistro => ({
  fechaSolicitud: '2026-05-02',
  carrera: { id: 'c1', nombre: 'Informática' },
  asignatura: 'Programación',
  procedencia: 'Consejo de carrera',
  tipoModificacion: 'Actualización de contenidos',
  nivelImpacto: 'ASIGNATURA',
  objeto: 'Programación',
  fechaAplicacion: null,
  fechaComprometida: null,
  estado: 'ABIERTO',
  vencido: false,
  ...extra,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PaginaReunion', () => {
  it('muestra el detalle, los participantes y los ajustes vinculados', async () => {
    simularApi({ 'GET /api/reuniones/r1': () => respuestaJson(200, detalleCon([ajusteA1])) });
    montar(rutas, '/reuniones/r1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Comité sectorial de ingeniería' })).toBeTruthy();
    // La píldora y el dato repiten sector, instancia y fecha: basta con que aparezcan.
    expect(screen.getAllByText('Tecnologías').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Comité sectorial').length).toBeGreaterThan(0);
    expect(screen.getAllByText('10-06-2026').length).toBeGreaterThan(0);
    expect(screen.getByText(/Paula Rojas · 10-06-2026 11:00/)).toBeTruthy();

    // Participantes estructurados: la foto que quedó guardada en esta reunión.
    expect(screen.getByText('Marta Ruiz')).toBeTruthy();
    expect(screen.getByText('Empleador')).toBeTruthy();
    expect(screen.getByText('Ingeniera civil industrial')).toBeTruthy();
    expect(screen.getByText('Gerente de operaciones')).toBeTruthy();
    expect(screen.getByText('Empresa X')).toBeTruthy();
    expect(screen.getByText('Luis Paz')).toBeTruthy();
    expect(screen.getByText('Académico')).toBeTruthy();

    expect(screen.getByRole('link', { name: 'Descargar acta-comite.pdf' }).getAttribute('href')).toBe('/api/evidencias/e1/descarga');
    expect(screen.getByRole('link', { name: /IPSS-2026-0007/ }).getAttribute('href')).toBe('/registros/a1');
    expect(screen.getByRole('button', { name: 'Vincular ajustes' })).toBeTruthy();
  });

  it('una reunión histórica muestra los textos de participantes y solo consulta', async () => {
    simularApi({
      'GET /api/reuniones/r1': () =>
        respuestaJson(
          200,
          detalleCon([], {
            sector: null,
            instancia: 'Consejo de egresados',
            participantes: [],
            participantesTexto: ['Rectoría', 'Dirección Académica'],
            evidencias: { acta: null, fotos: [] },
            permisos: { puedeVincular: false, motivoConsulta: 'Esta reunión es histórica y no tiene sector: no admite ajustes vinculados.' },
          }),
        ),
    });
    montar(rutas, '/reuniones/r1');

    expect(await screen.findByText('Rectoría')).toBeTruthy();
    expect(screen.getByText('Dirección Académica')).toBeTruthy();
    expect(screen.getByText('Participantes del registro histórico, tal como se anotaron')).toBeTruthy();
    expect(screen.getByText('Esta reunión es histórica y no tiene sector: no admite ajustes vinculados.')).toBeTruthy();
    expect(screen.getByText('Esta reunión no tiene archivos de evidencia registrados.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Vincular ajustes' })).toBeNull();
    expect(screen.queryByText('Sin participantes registrados.')).toBeNull();
  });

  it('un id inexistente se informa como reunión no encontrada', async () => {
    simularApi({ 'GET /api/reuniones/r9': () => respuestaJson(404, { statusCode: 404, message: 'No encontramos esa reunión' }) });
    montar(rutas, '/reuniones/r9');

    expect(await screen.findByText('No encontramos esa reunión.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver al listado' }).getAttribute('href')).toBe('/reuniones');
  });

  it('vincula ajustes desde el diálogo y guarda el conjunto completo', async () => {
    let vinculados: AjusteVinculado[] = [ajusteA1];
    const api = simularApi({
      'GET /api/reuniones/r1': () => respuestaJson(200, detalleCon(vinculados)),
      'GET /api/registros?sectorId=s1&estado=ABIERTO': () =>
        respuestaJson(200, {
          filas: [filaAjuste({ id: 'a1', correlativo: 'IPSS-2026-0007' }), filaAjuste({ id: 'a2', correlativo: 'IPSS-2026-0008', carrera: { id: 'c2', nombre: 'Redes' }, asignatura: null, objeto: 'Malla 2026' })],
          total: 2,
          pagina: 1,
          porPagina: 10,
        }),
      'PATCH /api/reuniones/r1/vinculos': (cuerpo) => {
        const { registroIds } = cuerpo as { registroIds: string[] };
        vinculados = registroIds.map((id) => (id === 'a1' ? ajusteA1 : ajusteA2));
        return respuestaJson(200, detalleCon(vinculados));
      },
    });
    montar(rutas, '/reuniones/r1');

    fireEvent.click(await screen.findByRole('button', { name: 'Vincular ajustes' }));
    expect(await screen.findByRole('heading', { name: 'Vincular ajustes' })).toBeTruthy();
    // El diálogo de vínculo es más ancho que un formulario corto: así la tabla de candidatos entra completa.
    expect(screen.getByRole('dialog').className).toContain('760px');

    // Lo ya vinculado llega marcado; se agrega un segundo ajuste.
    expect((await screen.findByLabelText<HTMLInputElement>('Vincular el ajuste IPSS-2026-0007')).checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Vincular el ajuste IPSS-2026-0008').checked).toBe(false);
    expect(screen.getByText('2 ajustes disponibles')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Vincular el ajuste IPSS-2026-0008'));
    expect(screen.getByText('2 ajustes seleccionados.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar vínculos' }));

    expect(await screen.findByText('Los ajustes vinculados quedaron guardados.')).toBeTruthy();
    expect(api.llamadas).toContain('PATCH /api/reuniones/r1/vinculos');
    expect(api.cuerpos[api.llamadas.indexOf('PATCH /api/reuniones/r1/vinculos')]).toEqual({ registroIds: ['a1', 'a2'] });
    // El detalle se refresca con el ajuste recién vinculado y el diálogo se cierra.
    expect(await screen.findByRole('link', { name: /IPSS-2026-0008/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Vincular ajustes' })).toBeNull();
  });

  it('muestra el rechazo de la API y deja el diálogo abierto', async () => {
    simularApi({
      'GET /api/reuniones/r1': () => respuestaJson(200, detalleCon([ajusteA1])),
      'GET /api/registros?sectorId=s1&estado=ABIERTO': () =>
        respuestaJson(200, {
          filas: [filaAjuste({ id: 'a1', correlativo: 'IPSS-2026-0007' }), filaAjuste({ id: 'a2', correlativo: 'IPSS-2026-0008', asignatura: null, objeto: 'Malla 2026' })],
          total: 2,
          pagina: 1,
          porPagina: 10,
        }),
      'PATCH /api/reuniones/r1/vinculos': () =>
        respuestaJson(400, {
          statusCode: 400,
          message: 'La solicitud tiene datos inválidos',
          errores: [{ campo: 'registroIds', mensaje: 'Estos ajustes ya están vinculados a otra reunión: IPSS-2026-0008.' }],
        }),
    });
    montar(rutas, '/reuniones/r1');

    fireEvent.click(await screen.findByRole('button', { name: 'Vincular ajustes' }));
    fireEvent.click(await screen.findByLabelText('Vincular el ajuste IPSS-2026-0008'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vínculos' }));

    expect(await screen.findByText('Estos ajustes ya están vinculados a otra reunión: IPSS-2026-0008.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar vínculos' })).toBeTruthy();
  });

  it('busca candidatos por texto y página', async () => {
    const api = simularApi({
      'GET /api/reuniones/r1': () => respuestaJson(200, detalleCon([ajusteA1])),
      'GET /api/registros?sectorId=s1&estado=ABIERTO': () =>
        respuestaJson(200, { filas: [filaAjuste({ id: 'a1', correlativo: 'IPSS-2026-0007' })], total: 12, pagina: 1, porPagina: 10 }),
      'GET /api/registros?sectorId=s1&estado=ABIERTO&q=malla': () =>
        respuestaJson(200, { filas: [filaAjuste({ id: 'a9', correlativo: 'IPSS-2026-0009', asignatura: null, objeto: 'Malla 2026' })], total: 1, pagina: 1, porPagina: 10 }),
    });
    montar(rutas, '/reuniones/r1');

    fireEvent.click(await screen.findByRole('button', { name: 'Vincular ajustes' }));
    await screen.findByText('Página 1 de 2');

    fireEvent.change(screen.getByLabelText('Buscar ajustes del sector'), { target: { value: '  malla  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByLabelText('Vincular el ajuste IPSS-2026-0009')).toBeTruthy();
    expect(api.llamadas).toContain('GET /api/registros?sectorId=s1&estado=ABIERTO&q=malla');
  });
});
