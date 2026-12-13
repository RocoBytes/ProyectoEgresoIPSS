import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useSesion } from '../acceso/sesion';
import { Aviso } from '../comun/Aviso';
import { fechaTexto } from '../comun/fecha-texto';
import { Icono } from '../comun/Icono';
import { plural } from '../comun/plural';
import { Boton, clasesBoton } from '../comun/ui/Boton';
import { Tarjeta } from '../comun/ui/Marcas';
import { listarReuniones } from './api';

export function PaginaReuniones() {
  const [parametros, setParametros] = useSearchParams();
  const navegar = useNavigate();
  const pedida = Number(parametros.get('pagina') ?? '1');
  const pagina = Number.isInteger(pedida) && pedida > 0 ? pedida : 1;
  const lista = useQuery({ queryKey: ['reuniones', 'lista', pagina], queryFn: () => listarReuniones(pagina) });
  // Igual que el menú lateral: Aseguramiento de la Calidad solo consulta y no ve el atajo para crear.
  const puedeCrear = useSesion().data?.puedeCrear === true;

  const irAPagina = (nueva: number) => {
    const siguientes = new URLSearchParams(parametros);
    if (nueva <= 1) siguientes.delete('pagina');
    else siguientes.set('pagina', String(nueva));
    setParametros(siguientes);
  };

  const total = lista.data?.total ?? 0;
  const porPagina = lista.data?.porPagina ?? 10;
  const paginas = Math.max(1, Math.ceil(total / porPagina));

  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Reuniones
        </h1>
        {puedeCrear && (
          <Link to="/reuniones/nueva" className={clasesBoton({ variante: 'primario' })}>
            <Icono nombre="mas" />
            Nueva reunión
          </Link>
        )}
      </div>

      {lista.isError && (
        <Aviso tipo="error" rol="alert">
          No se pudo cargar el listado. Inténtalo de nuevo.
        </Aviso>
      )}

      {lista.data !== undefined && (
        <h2 className="text-base font-bold text-navy" aria-live="polite">
          {plural(total, 'reunión', 'reuniones')} en total
        </h2>
      )}

      {lista.data !== undefined && total === 0 && (
        <Tarjeta className="grid justify-items-center gap-2 py-10 text-center">
          <b className="text-navy">Aún no hay reuniones registradas</b>
          <span className="text-texto-2">El acta de la reunión queda como evidencia de origen de sus ajustes.</span>
          {puedeCrear && (
            <Link to="/reuniones/nueva" className={clasesBoton({ variante: 'secundario' })}>
              Registrar la primera reunión
            </Link>
          )}
        </Tarjeta>
      )}

      {lista.data !== undefined && total > 0 && (
        <div className="overflow-x-auto rounded-r border border-borde bg-superficie">
          <table className="w-full min-w-[980px] text-left text-[13px]">
            <thead className="bg-superficie-2 text-xs text-texto-2">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Fecha
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Sector
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Reunión
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Tipo de instancia
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Participantes
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Ajustes
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Creada por
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.data.filas.map((fila) => (
                <tr
                  key={fila.id}
                  className="cursor-pointer border-t border-borde hover:bg-superficie-2"
                  onClick={() => {
                    void navegar(`/reuniones/${fila.id}`);
                  }}
                >
                  <td className="px-3 py-2.5 whitespace-nowrap">{fechaTexto(fila.fecha)}</td>
                  <td className="px-3 py-2.5">{fila.sector?.nombre ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <Link
                      to={`/reuniones/${fila.id}`}
                      className="font-semibold text-navy underline-offset-2 hover:underline"
                      onClick={(evento) => {
                        evento.stopPropagation();
                      }}
                    >
                      {fila.instancia}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">{fila.canal}</td>
                  <td className="px-3 py-2.5">{fila.participantes}</td>
                  <td className="px-3 py-2.5">{fila.ajustes}</td>
                  <td className="px-3 py-2.5">{fila.creadoPor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <span>
            Mostrando {(pagina - 1) * porPagina + 1} a {Math.min(pagina * porPagina, total)} de {total}
          </span>
          <div className="flex items-center gap-1.5">
            <Boton variante="icono" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => irAPagina(pagina - 1)}>
              <Icono nombre="abajo" className="rotate-90" />
            </Boton>
            <span className="px-2">
              Página {pagina} de {paginas}
            </span>
            <Boton variante="icono" aria-label="Página siguiente" disabled={pagina >= paginas} onClick={() => irAPagina(pagina + 1)}>
              <Icono nombre="abajo" className="-rotate-90" />
            </Boton>
          </div>
        </nav>
      )}
    </section>
  );
}
