import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetalleRegistro } from '@ipss/shared';
import { montar, respuestaJson, simularApi } from '../pruebas/ayudas';
import { PaginaDetalle } from './PaginaDetalle';
import { detalleBase } from './trazabilidad.test';

const rutas = [{ path: '/registros/:id', element: <PaginaDetalle /> }];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.UTC(2026, 5, 13, 15)));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cargar = (d: DetalleRegistro, extra: Record<string, () => Response> = {}) =>
  simularApi({ 'GET /api/registros/r1': () => respuestaJson(200, d), ...extra });

describe('PaginaDetalle', () => {
  it('muestra los datos del ajuste, la trazabilidad de un registro vencido y el historial', async () => {
    cargar(
      detalleBase({
        vencido: true,
        historial: [
          { tipo: 'CREACION', fecha: '2026-05-02T15:00:00Z', usuario: 'Paula Rojas' },
          { tipo: 'EDICION', fecha: '2026-05-03T15:00:00Z', usuario: 'Paula Rojas', cambios: { retroalimentacion: { antes: 'Antes', despues: 'Ahora' } } },
        ],
      }),
    );
    montar(rutas, '/registros/r1');
    expect(await screen.findByRole('heading', { name: 'Informática' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Trazabilidad del registro' })).toBeTruthy();
    expect(screen.getByText('vencido hace 3 días')).toBeTruthy();
    expect(screen.getByText('Vencido')).toBeTruthy();
    expect(screen.getAllByText('Consejo de Carrera').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Actualización de contenidos').length).toBeGreaterThan(0);
    expect(screen.getByText('Registro creado en estado abierto.')).toBeTruthy();
    expect(screen.getByText('Cambió la retroalimentación.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Reunión de origen' })).toBeNull();
  });

  it('un registro cerrado muestra su sello con la fecha de aplicación', async () => {
    cargar(detalleBase({ estado: 'CERRADO', fechaAplicacion: '2026-06-10' }));
    montar(rutas, '/registros/r1');
    expect(await screen.findByText('Cerrado · 10-06-2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('Editar solo aparece con permiso; sin él se muestra Solo consulta', async () => {
    cargar(detalleBase({ permisos: { puedeModificar: false, motivoConsulta: 'Fuera de tu alcance.' } }));
    montar(rutas, '/registros/r1');
    expect(await screen.findByText('Solo consulta')).toBeTruthy();
    expect(screen.getByText('Fuera de tu alcance.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });

  it.each([
    [false, 'Cambios guardados. Quedaron en el historial.'],
    [true, 'No había cambios que guardar.'],
  ])('editar (sinCambios=%s) avisa con un toast', async (sinCambios, texto) => {
    const api = cargar(detalleBase(), { 'PATCH /api/registros/r1': () => respuestaJson(200, { sinCambios }) });
    montar(rutas, '/registros/r1');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(screen.getByRole('dialog', { name: 'Editar el registro R-2026-001' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Retroalimentación'), {
      target: { value: 'Una retroalimentación nueva y suficientemente larga.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(texto)).toBeTruthy();
    await waitFor(() => expect(api.llamadas).toContain('PATCH /api/registros/r1'));
  });

  it('valida la retroalimentación y el resumen antes de enviar', async () => {
    const api = cargar(detalleBase());
    montar(rutas, '/registros/r1');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Retroalimentación'), { target: { value: 'corta' } });
    fireEvent.change(screen.getByLabelText(/Resumen del ajuste/), { target: { value: 'a'.repeat(301) } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('La retroalimentación necesita al menos 20 caracteres.')).toBeTruthy();
    expect(screen.getByText('El resumen del ajuste admite hasta 300 caracteres.')).toBeTruthy();
    expect(api.llamadas).not.toContain('PATCH /api/registros/r1');
  });

  it('muestra los participantes estructurados de la reunión de origen', async () => {
    cargar(
      detalleBase({
        reunion: {
          id: 'r1',
          canal: 'Comité sectorial',
          fecha: '2026-06-10',
          instancia: 'Comité sectorial de ingeniería',
          participantes: [],
          participantesEstructurados: [
            {
              id: 'p1',
              nombre: 'Marta Ruiz',
              profesion: 'Ingeniera civil industrial',
              cargo: 'Gerente de operaciones',
              organizacion: 'Empresa X',
              tipoVinculo: 'EMPLEADOR',
              orden: 0,
            },
            { id: 'p2', nombre: 'Luis Paz', profesion: null, cargo: null, organizacion: null, tipoVinculo: 'EGRESADO', orden: 1 },
          ],
          creadoPor: 'Paula Rojas',
          evidencias: { acta: null, fotos: [] },
        },
      }),
    );
    montar(rutas, '/registros/r1');

    expect(await screen.findByRole('heading', { name: 'Reunión de origen' })).toBeTruthy();
    expect(screen.getByText('Comité sectorial de ingeniería')).toBeTruthy();
    expect(screen.getByText('Marta Ruiz')).toBeTruthy();
    expect(screen.getByText(/Empleador/)).toBeTruthy();
    expect(screen.getByText('Ingeniera civil industrial · Gerente de operaciones · Empresa X')).toBeTruthy();
    expect(screen.getByText('Luis Paz')).toBeTruthy();
    expect(screen.getByText(/Egresado/)).toBeTruthy();
    expect(screen.queryByText('Participantes del histórico')).toBeNull();
    expect(screen.queryByText('Sin participantes registrados.')).toBeNull();
  });

  it('una reunión histórica muestra los participantes tal como se escribieron', async () => {
    cargar(
      detalleBase({
        reunion: {
          id: 'r2',
          canal: 'Consejo asesor',
          fecha: '2023-04-12',
          instancia: 'Consejo de egresados',
          participantes: ['Rectoría', 'Dirección Académica'],
          participantesEstructurados: [],
          creadoPor: 'Paula Rojas',
          evidencias: { acta: null, fotos: [] },
        },
      }),
    );
    montar(rutas, '/registros/r1');

    expect(await screen.findByText('Participantes del histórico')).toBeTruthy();
    expect(screen.getByText('Rectoría')).toBeTruthy();
    expect(screen.getByText('Dirección Académica')).toBeTruthy();
    expect(screen.queryByText('Sin participantes registrados.')).toBeNull();
  });

  it('un registro inexistente ofrece volver al listado', async () => {
    simularApi({ 'GET /api/registros/r1': () => respuestaJson(404, { message: 'No existe' }) });
    montar(rutas, '/registros/r1');
    expect(await screen.findByText('No encontramos ese registro')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver al listado' })).toBeTruthy();
  });
});
