import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from 'recharts';
import type { PanelAnio } from '@ipss/shared';
import { COLORES, ejeY, textoAjustes } from './calculos';

interface Props {
  porAnio: PanelAnio[];
  /** Año elegido: su barra va resaltada. */
  anio: number;
  donde: string;
}

const BARRA_ACTIVA = COLORES.abiertos;
const BARRA_INACTIVA = '#b9c6d2';

function TooltipAnio({ activo, fila, donde }: { activo: boolean; fila: PanelAnio | undefined; donde: string }) {
  if (!activo || fila === undefined) return null;
  return (
    <div className="rounded-s bg-navy px-3 py-2 text-xs font-medium text-white shadow-sombra-2">
      {`${String(fila.anio)}: ${textoAjustes(fila.total)} para ${donde}.`}
    </div>
  );
}

/**
 * Columnas por año. El dibujo es solo para quien ve la pantalla: la misma información está en la
 * tabla oculta de debajo, que sí leen los lectores de pantalla.
 */
export function GraficoAnios({ porAnio, anio, donde }: Props) {
  const datos = [...porAnio].sort((a, b) => a.anio - b.anio);
  const { ticks, tope } = ejeY(Math.max(1, ...datos.map((d) => d.total)));
  return (
    <div>
      <div aria-hidden="true">
        <BarChart
          responsive
          accessibilityLayer={false}
          data={datos}
          style={{ width: '100%', height: 256 }}
          margin={{ top: 24, right: 4, bottom: 0, left: -16 }}
        >
          <CartesianGrid vertical={false} stroke="#e4dfd8" />
          <XAxis dataKey="anio" tickLine={false} axisLine={{ stroke: '#c9c2b8' }} tick={{ fontSize: 11, fill: '#5c6773' }} />
          <YAxis ticks={ticks} domain={[0, tope]} allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#5c6773' }} width={36} />
          <Tooltip cursor={{ fill: '#faf9f7' }} content={({ active, payload }) => <TooltipAnio activo={active === true} fila={payload?.[0]?.payload as PanelAnio | undefined} donde={donde} />} />
          <Bar dataKey="total" maxBarSize={56} isAnimationActive={false} radius={[4, 4, 0, 0]}>
            {datos.map((d) => (
              <Cell key={d.anio} fill={d.anio === anio ? BARRA_ACTIVA : BARRA_INACTIVA} />
            ))}
          </Bar>
        </BarChart>
      </div>
      <table className="sr-only">
        <caption>{`Ajustes por año para ${donde}`}</caption>
        <thead>
          <tr>
            <th scope="col">Año</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {datos.map((d) => (
            <tr key={d.anio}>
              <th scope="row">{d.anio}</th>
              <td>{d.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
