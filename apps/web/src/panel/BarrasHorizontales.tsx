import type { ReactNode } from 'react';
import { cn } from '../comun/ui/cn';

export interface FilaBarra {
  clave: string;
  nombre: string;
  total: number;
  /** Texto del tooltip nativo (`title`). */
  detalle: string;
  /** Segmentos apilados por estado; si falta, la barra es de un solo tono. */
  segmentos?: Array<{ color: string; valor: number }>;
  /** Porcentaje a la vista junto al total; si falta, solo se muestra el total. */
  porcentaje?: number;
}

interface Props {
  filas: FilaBarra[];
  /** Sin él las filas solo informan: no se dibujan como botones que no llevan a ninguna parte. */
  alElegir?: (clave: string) => void;
  vacio: ReactNode;
}

// Cada fila es su propia cuadrícula: la columna de la cifra tiene ancho fijo para que las barras sigan alineadas.
// Con porcentaje solo cambia ese ancho, por la variable; la plantilla es una sola.
const FILA = 'grid w-full grid-cols-[minmax(0,10rem)_minmax(0,1fr)_var(--ancho-cifra,1.8rem)] items-center gap-3 rounded-xs p-2 text-left';
const FILA_CON_PORCENTAJE = cn(FILA, '[--ancho-cifra:5.5rem]');

/**
 * Barras horizontales en HTML: el ancho es proporcional al mayor valor. Con `alElegir` cada barra es un botón
 * y el clic filtra el listado; se evita Recharts porque así el teclado y los lectores de pantalla las tratan como botones.
 */
export function BarrasHorizontales({ filas, alElegir, vacio }: Props) {
  if (filas.length === 0) return <p className="text-texto-2">{vacio}</p>;
  const maximo = Math.max(1, ...filas.map((f) => f.total));
  const claseFila = filas.some((f) => f.porcentaje !== undefined) ? FILA_CON_PORCENTAJE : FILA;
  return (
    <ul className="grid gap-0.5">
      {filas.map((f) => (
        <li key={f.clave}>
          {alElegir === undefined ? (
            <div title={f.detalle} className={claseFila}>
              <Contenido fila={f} maximo={maximo} />
            </div>
          ) : (
            <button
              type="button"
              title={f.detalle}
              onClick={() => {
                alElegir(f.clave);
              }}
              className={cn(claseFila, 'cursor-pointer hover:bg-superficie-2')}
            >
              <Contenido fila={f} maximo={maximo} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Contenido({ fila: f, maximo }: { fila: FilaBarra; maximo: number }) {
  return (
    <>
      <span className="text-[13px] [overflow-wrap:anywhere]">{f.nombre}</span>
      <span aria-hidden="true" className={cn('block h-2.5 rounded-r-[5px]', f.segmentos === undefined && 'bg-neutro-fondo')}>
        {f.segmentos === undefined ? (
          <span className="block h-2.5 min-w-1 rounded-r-[5px] bg-azul" style={{ width: `${String((f.total / maximo) * 100)}%` }} />
        ) : (
          <span className="flex h-2.5 gap-0.5" style={{ width: `${String((f.total / maximo) * 100)}%` }}>
            {f.segmentos
              .filter((s) => s.valor > 0)
              .map((s) => (
                <span key={s.color} className="block min-w-1 first:rounded-l-[5px] last:rounded-r-[5px]" style={{ flex: s.valor, background: s.color }} />
              ))}
          </span>
        )}
      </span>
      {f.porcentaje === undefined ? (
        <b className="text-right text-navy tabular-nums">{f.total}</b>
      ) : (
        <span className="text-right whitespace-nowrap tabular-nums">
          <b className="text-navy">{f.total}</b> <span className="text-[13px] text-texto-2">· {f.porcentaje} %</span>
        </span>
      )}
    </>
  );
}
