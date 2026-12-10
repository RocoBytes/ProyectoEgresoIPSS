import { describe, expect, it } from 'vitest';
import type { DetalleRegistro } from '@ipss/shared';
import { pasosTrazabilidad, textoHistorial } from './trazabilidad';

export function detalleBase(cambios: Partial<DetalleRegistro> = {}): DetalleRegistro {
  return {
    id: 'r1',
    correlativo: 'R-2026-001',
    estado: 'ABIERTO',
    vencido: false,
    sector: { id: 's1', nombre: 'Tecnologías' },
    carrera: { id: 'c1', nombre: 'Informática' },
    nivelImpacto: 'ASIGNATURA',
    objeto: 'Programación',
    recurso: null,
    procedencia: 'Consejo de Carrera',
    tipoModificacion: 'Actualización de contenidos',
    retroalimentacion: 'Actualizar los contenidos de programación del segundo semestre.',
    resumenAjuste: null,
    incorporacion: null,
    fechaSolicitud: '2026-05-02',
    fechaAplicacion: null,
    fechaComprometida: '2026-06-10',
    comentarioCierre: null,
    motivoAnulacion: null,
    evidenciaCierre: null,
    creadoEn: '2026-05-02T15:00:00Z',
    reunion: null,
    historial: [{ tipo: 'CREACION', fecha: '2026-05-02T15:00:00Z', usuario: 'Paula Rojas' }],
    otrosRegistros: [],
    permisos: { puedeModificar: true },
    ...cambios,
  };
}

const aplicacion = (r: DetalleRegistro, hoy: string) => pasosTrazabilidad(r, hoy)[2];

describe('trazabilidad', () => {
  it('abierto sin fecha de aplicación: queda pendiente', () => {
    const paso = aplicacion(detalleBase(), '2026-06-13');
    expect(paso).toMatchObject({ nombre: 'Aplicación', valor: 'Pendiente', clase: '', detalle: 'pendiente de aplicación' });
    expect(pasosTrazabilidad(detalleBase(), '2026-06-13')[3]).toMatchObject({
      nombre: 'Cierre',
      valor: 'Pendiente',
      detalle: 'requiere fecha de aplicación y evidencia',
    });
  });

  it('abierto vencido: lo dice con los días de atraso', () => {
    const paso = aplicacion(detalleBase({ vencido: true }), '2026-06-13');
    expect(paso).toMatchObject({ clase: 'alerta', detalle: 'vencido hace 3 días' });
  });

  it('abierto con fecha de aplicación: registrada y pendiente de cierre', () => {
    const paso = aplicacion(detalleBase({ fechaAplicacion: '2026-06-09' }), '2026-06-13');
    expect(paso).toMatchObject({ clase: 'hecho', valor: '09-06-2026', detalle: 'registrada, pendiente de cierre' });
  });

  it('cerrado: la aplicación y el cierre muestran la fecha de aplicación', () => {
    const r = detalleBase({ estado: 'CERRADO', fechaAplicacion: '2026-06-10' });
    expect(aplicacion(r, '2026-07-01')).toMatchObject({ clase: 'hecho', detalle: 'con evidencia' });
    expect(pasosTrazabilidad(r, '2026-07-01')[3]).toMatchObject({ clase: 'ok', nombre: 'Cierre', valor: '10-06-2026' });
  });

  it('anulado: la aplicación queda sin efecto y el último paso es la anulación', () => {
    const r = detalleBase({ estado: 'ANULADO', historial: [{ tipo: 'ANULACION', fecha: '2026-06-01T15:00:00Z', usuario: 'X' }] });
    expect(aplicacion(r, '2026-07-01')).toMatchObject({ clase: '', detalle: 'sin efecto por la anulación' });
    expect(pasosTrazabilidad(r, '2026-07-01')[3]).toMatchObject({ clase: 'neutro', nombre: 'Anulación', valor: '01-06-2026' });
  });

  it('solicitud usa la procedencia y registro usa el tipo de modificación', () => {
    const pasos = pasosTrazabilidad(detalleBase(), '2026-06-13');
    expect(pasos[0]).toMatchObject({ nombre: 'Solicitud', valor: '02-05-2026', detalle: 'Consejo de Carrera' });
    expect(pasos[1]).toMatchObject({ nombre: 'Registro', detalle: 'Actualización de contenidos' });
  });

  it('sin procedencia ni tipo usa los textos por defecto', () => {
    const pasos = pasosTrazabilidad(detalleBase({ procedencia: null, tipoModificacion: null }), '2026-06-13');
    expect(pasos[0]?.detalle).toBe('Sin procedencia');
    expect(pasos[1]?.detalle).toBe('Sin tipo de modificación');
  });

  it('textos del historial', () => {
    const r = detalleBase({ motivoAnulacion: 'Duplicado', fechaAplicacion: '2026-06-10', evidenciaCierre: { id: 'e1', nombreOriginal: 'malla.pdf', mime: 'application/pdf', tamano: 100, sha256: 'abc' } });
    expect(textoHistorial({ tipo: 'CREACION', fecha: '', usuario: '' }, r)).toBe('Registro creado en estado abierto.');
    expect(
      textoHistorial(
        {
          tipo: 'EDICION',
          fecha: '',
          usuario: '',
          cambios: {
            retroalimentacion: { antes: 'Texto anterior', despues: 'Nuevo' },
            resumenAjuste: { antes: null, despues: 'Resumen' },
          },
        },
        r,
      ),
    ).toBe('Cambió la retroalimentación, el resumen del ajuste.');
    expect(textoHistorial({ tipo: 'EDICION', fecha: '', usuario: '', cambios: {} }, r)).toBe('Se editó el registro.');
    expect(textoHistorial({ tipo: 'CIERRE', fecha: '', usuario: '' }, r)).toBe(
      'Cerrado con fecha de aplicación 10-06-2026 y evidencia “malla.pdf”.',
    );
    expect(textoHistorial({ tipo: 'ANULACION', fecha: '', usuario: '' }, r)).toBe('Anulado. Motivo: Duplicado');
  });
});
