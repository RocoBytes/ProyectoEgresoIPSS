import type { DetalleRegistro, EntradaHistorial } from '@ipss/shared';
import { diferenciaDias, fechaDeMarca, fechaTexto } from '../comun/fecha-texto';
import { plural } from '../comun/plural';

export interface Paso {
  clase: string;
  nombre: string;
  valor: string;
  detalle: string;
}

/** Los cuatro pasos de la línea de trazabilidad. `hoy` es AAAA-MM-DD y se inyecta para poder probarlo. */
export function pasosTrazabilidad(r: DetalleRegistro, hoy: string): Paso[] {
  const anulacion = r.historial.find((h) => h.tipo === 'ANULACION');

  let aplicacion: Pick<Paso, 'clase' | 'detalle'>;
  if (r.estado === 'CERRADO') aplicacion = { clase: 'hecho', detalle: 'con evidencia' };
  else if (r.estado === 'ANULADO') aplicacion = { clase: '', detalle: 'sin efecto por la anulación' };
  else if (r.vencido && r.fechaComprometida !== null) {
    const d = diferenciaDias(hoy, r.fechaComprometida);
    aplicacion = { clase: 'alerta', detalle: `vencido hace ${plural(-d, 'día', 'días')}` };
  } else if (r.fechaAplicacion !== null) aplicacion = { clase: 'hecho', detalle: 'registrada, pendiente de cierre' };
  else aplicacion = { clase: '', detalle: 'pendiente de aplicación' };

  let final: Paso;
  if (r.estado === 'CERRADO') {
    final = { clase: 'ok', nombre: 'Cierre', valor: r.fechaAplicacion !== null ? fechaTexto(r.fechaAplicacion) : '—', detalle: 'con evidencia' };
  } else if (r.estado === 'ANULADO') {
    final = {
      clase: 'neutro',
      nombre: 'Anulación',
      valor: anulacion !== undefined ? fechaTexto(fechaDeMarca(anulacion.fecha)) : '—',
      detalle: 'con motivo registrado',
    };
  } else {
    final = { clase: '', nombre: 'Cierre', valor: 'Pendiente', detalle: 'requiere fecha de aplicación y evidencia' };
  }

  return [
    { clase: 'hecho', nombre: 'Solicitud', valor: fechaTexto(r.fechaSolicitud), detalle: r.procedencia ?? 'Sin procedencia' },
    {
      clase: 'hecho',
      nombre: 'Registro',
      valor: fechaTexto(fechaDeMarca(r.creadoEn)),
      detalle: r.tipoModificacion ?? 'Sin tipo de modificación',
    },
    { nombre: 'Aplicación', valor: r.fechaAplicacion !== null ? fechaTexto(r.fechaAplicacion) : 'Pendiente', ...aplicacion },
    final,
  ];
}

export const TITULO_HISTORIAL: Record<EntradaHistorial['tipo'], string> = {
  CREACION: 'Creación',
  EDICION: 'Edición',
  CIERRE: 'Cierre',
  ANULACION: 'Anulación',
};

/** Texto de cada entrada del historial, con las frases del prototipo. */
export function textoHistorial(h: EntradaHistorial, r: DetalleRegistro): string {
  switch (h.tipo) {
    case 'CREACION':
      return 'Registro creado en estado abierto.';
    case 'EDICION': {
      const partes: string[] = [];
      if (h.cambios?.retroalimentacion !== undefined) partes.push('la retroalimentación');
      if (h.cambios?.resumenAjuste !== undefined) partes.push('el resumen del ajuste');
      if (h.cambios?.incorporacion !== undefined) partes.push('la incorporación');
      return partes.length > 0 ? `Cambió ${partes.join(', ')}.` : 'Se editó el registro.';
    }
    case 'CIERRE':
      return r.fechaAplicacion !== null && r.evidenciaCierre !== null
        ? `Cerrado con fecha de aplicación ${fechaTexto(r.fechaAplicacion)} y evidencia “${r.evidenciaCierre.nombreOriginal}”.`
        : 'Registro cerrado.';
    case 'ANULACION':
      return `Anulado. Motivo: ${r.motivoAnulacion ?? ''}`;
  }
}
