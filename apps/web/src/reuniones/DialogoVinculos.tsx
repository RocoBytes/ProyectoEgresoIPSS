import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DetalleReunion } from '@ipss/shared';
import { ErrorApi } from '../api/cliente';
import { Aviso } from '../comun/Aviso';
import { fechaTexto } from '../comun/fecha-texto';
import { plural } from '../comun/plural';
import { Boton } from '../comun/ui/Boton';
import { Dialogo } from '../comun/ui/Dialogo';
import { Folio } from '../comun/ui/Marcas';
import { useToast } from '../comun/Toasts';
import { listarRegistros } from '../registros/api';
import { PillEstado } from '../registros/PaginaRegistros';
import { reemplazarVinculos } from './api';

const SIN_CONEXION = 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';

interface Props {
  reunion: DetalleReunion;
  abierto: boolean;
  alCerrar: () => void;
}

/** Los candidatos del sector de la reunión: ajustes ABIERTOS, con la misma búsqueda del listado. */
function parametrosDe(sectorId: string, busqueda: string, pagina: number): URLSearchParams {
  const parametros = new URLSearchParams({ sector: sectorId, estado: 'ABIERTO' });
  if (busqueda !== '') parametros.set('q', busqueda);
  if (pagina > 1) parametros.set('pagina', String(pagina));
  return parametros;
}

function Contenido({ reunion, alCerrar }: Omit<Props, 'abierto'>) {
  const clienteConsultas = useQueryClient();
  const toast = useToast();
  const sectorId = reunion.sector?.id ?? null;

  // Se parte de lo ya vinculado: el PATCH reemplaza el conjunto y quitar es desmarcar.
  const [seleccionados, setSeleccionados] = useState<string[]>(() => reunion.ajustes.map((a) => a.id));
  const [texto, setTexto] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState<string | null>(null);

  const candidatos = useQuery({
    queryKey: ['reuniones', 'candidatos', reunion.id, sectorId, busqueda, pagina],
    queryFn: () => listarRegistros(parametrosDe(sectorId ?? '', busqueda, pagina)),
    enabled: sectorId !== null,
  });

  const guardar = useMutation({
    mutationFn: () => reemplazarVinculos(reunion.id, seleccionados),
    onSuccess: (detalle) => {
      clienteConsultas.setQueryData(['reuniones', 'detalle', reunion.id], detalle);
      void clienteConsultas.invalidateQueries({ queryKey: ['reuniones'] });
      toast('Los ajustes vinculados quedaron guardados.');
      alCerrar();
    },
    onError: (error) => {
      if (!(error instanceof ErrorApi)) {
        setAviso(SIN_CONEXION);
        return;
      }
      const cuerpo = error.cuerpo as { errores?: Array<{ mensaje: string }> } | undefined;
      setAviso(cuerpo?.errores?.[0]?.mensaje ?? error.message);
    },
  });

  const alternar = (id: string) => {
    setAviso(null);
    setSeleccionados((actuales) => (actuales.includes(id) ? actuales.filter((a) => a !== id) : [...actuales, id]));
  };

  const total = candidatos.data?.total ?? 0;
  const porPagina = candidatos.data?.porPagina ?? 10;
  const paginas = Math.max(1, Math.ceil(total / porPagina));

  return (
    <div className="grid gap-4">
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(evento) => {
          evento.preventDefault();
          setBusqueda(texto.trim());
          setPagina(1);
        }}
      >
        <div className="grid flex-1 gap-1.5">
          <label htmlFor="buscar-ajustes" className="text-[13px] font-semibold text-navy">
            Buscar ajustes del sector
          </label>
          <input
            id="buscar-ajustes"
            type="search"
            value={texto}
            onChange={(evento) => {
              setTexto(evento.target.value);
            }}
            placeholder="N° de registro o asignatura"
            className="min-h-10 w-full rounded-s border border-borde-fuerte bg-superficie px-3 text-[13px] text-texto"
          />
        </div>
        <Boton type="submit" variante="secundario">
          Buscar
        </Boton>
      </form>

      <p className="text-xs text-texto-2">
        Solo se ofrecen ajustes abiertos de las carreras del sector. Los que ya están vinculados a otra reunión se rechazan al guardar.
      </p>

      {aviso !== null && (
        <Aviso tipo="error" rol="alert">
          {aviso}
        </Aviso>
      )}
      {candidatos.isError && (
        <Aviso tipo="error" rol="alert">
          No se pudieron cargar los ajustes del sector. Inténtalo de nuevo.
        </Aviso>
      )}

      {candidatos.data !== undefined && total === 0 && (
        <p className="text-[13px] text-texto-2">No hay ajustes abiertos que coincidan con la búsqueda.</p>
      )}

      {candidatos.data !== undefined && total > 0 && (
        <div className="max-h-[340px] overflow-auto rounded-s border border-borde">
          <table className="w-full min-w-[620px] text-left text-[13px]">
            <thead className="sticky top-0 bg-superficie-2 text-xs text-texto-2">
              <tr>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Vincular</span>
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  N°
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Carrera
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Asignatura
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody>
              {candidatos.data.filas.map((fila) => (
                <tr key={fila.id} className="border-t border-borde align-top">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-azul"
                      aria-label={`Vincular el ajuste ${fila.correlativo}`}
                      checked={seleccionados.includes(fila.id)}
                      onChange={() => {
                        alternar(fila.id);
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Folio>{fila.correlativo}</Folio>
                  </td>
                  <td className="px-3 py-2">{fila.carrera.nombre}</td>
                  <td className="px-3 py-2 [overflow-wrap:anywhere]">
                    {fila.asignatura ?? fila.objeto}
                    <span className="block text-xs text-texto-2">Solicitud del {fechaTexto(fila.fechaSolicitud)}</span>
                  </td>
                  <td className="px-3 py-2">
                    <PillEstado estado={fila.estado} vencido={fila.vencido} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <nav aria-label="Paginación de ajustes" className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <span>{plural(total, 'ajuste disponible', 'ajustes disponibles')}</span>
          <div className="flex items-center gap-1.5">
            <Boton variante="icono" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
              ‹
            </Boton>
            <span className="px-1">
              Página {pagina} de {paginas}
            </span>
            <Boton variante="icono" aria-label="Página siguiente" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
              ›
            </Boton>
          </div>
        </nav>
      )}

      <p className="text-[13px] text-texto-2" aria-live="polite">
        {plural(seleccionados.length, 'ajuste seleccionado', 'ajustes seleccionados')}.
      </p>

      <div className="flex flex-wrap justify-end gap-2">
        <Boton variante="secundario" onClick={alCerrar} disabled={guardar.isPending}>
          Cancelar
        </Boton>
        <Boton onClick={() => guardar.mutate()} disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando' : 'Guardar vínculos'}
        </Boton>
      </div>
    </div>
  );
}

/** Diálogo para reemplazar el conjunto de ajustes vinculados a la reunión. */
export function DialogoVinculos({ reunion, abierto, alCerrar }: Props) {
  return (
    <Dialogo abierto={abierto} titulo="Vincular ajustes" alCerrar={alCerrar} ancho="amplio">
      <Contenido reunion={reunion} alCerrar={alCerrar} />
    </Dialogo>
  );
}
