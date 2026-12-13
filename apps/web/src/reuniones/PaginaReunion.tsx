import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { DetalleReunion } from '@ipss/shared';
import { ErrorApi } from '../api/cliente';
import { Aviso } from '../comun/Aviso';
import { EnConstruccion } from '../comun/EnConstruccion';
import { FilaDescarga } from '../comun/FilaDescarga';
import { fechaTexto, marcaTexto } from '../comun/fecha-texto';
import { Icono } from '../comun/Icono';
import { Boton, clasesBoton } from '../comun/ui/Boton';
import { Folio, Pill, Tarjeta } from '../comun/ui/Marcas';
import { PillEstado } from '../registros/PaginaRegistros';
import { obtenerReunion } from './api';
import { DialogoVinculos } from './DialogoVinculos';
import { ETIQUETAS_VINCULO } from './vinculos';

function Dato({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-xs font-semibold text-texto-2">{t}</dt>
      <dd className="mb-3 [overflow-wrap:anywhere]">{children}</dd>
    </>
  );
}

const SIN_SECTOR = 'Esta reunión es histórica y no tiene sector: no admite ajustes vinculados.';

function Participantes({ reunion }: { reunion: DetalleReunion }) {
  // Una reunión tiene participantes estructurados o los textos del histórico, nunca los dos.
  if (reunion.participantes.length === 0 && reunion.participantesTexto.length === 0) {
    return <p className="text-[13px] text-texto-2">Sin participantes registrados.</p>;
  }
  return (
    <div className="grid gap-4">
      {reunion.participantes.length > 0 && (
        <div className="overflow-x-auto rounded-s border border-borde">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="bg-superficie-2 text-xs text-texto-2">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Nombre
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Vínculo
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Profesión
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Cargo
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Organización
                </th>
              </tr>
            </thead>
            <tbody>
              {reunion.participantes.map((p) => (
                <tr key={p.id} className="border-t border-borde align-top">
                  <td className="px-3 py-2 font-semibold text-navy">{p.nombre}</td>
                  <td className="px-3 py-2">{ETIQUETAS_VINCULO[p.tipoVinculo]}</td>
                  <td className="px-3 py-2">{p.profesion ?? '—'}</td>
                  <td className="px-3 py-2">{p.cargo ?? '—'}</td>
                  <td className="px-3 py-2">{p.organizacion ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reunion.participantesTexto.length > 0 && (
        <div className="grid gap-1.5">
          <span className="text-xs font-semibold text-texto-2">Participantes del registro histórico, tal como se anotaron</span>
          <ul className="grid gap-1 text-[13px]">
            {reunion.participantesTexto.map((p, i) => (
              <li key={`${p}-${String(i)}`} className="[overflow-wrap:anywhere]">
                {p}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Evidencia({ reunion }: { reunion: DetalleReunion }) {
  const { acta, fotos } = reunion.evidencias;
  if (acta === null && fotos.length === 0) {
    return <p className="text-[13px] text-texto-2">Esta reunión no tiene archivos de evidencia registrados.</p>;
  }
  return (
    <div className="grid gap-2">
      <ul className="grid gap-1.5">
        {acta !== null && <FilaDescarga e={acta} />}
        {fotos.map((f) => (
          <FilaDescarga key={f.id} e={f} />
        ))}
      </ul>
      {acta !== null && <span className="font-mono text-xs text-texto-2">SHA-256 del acta {acta.sha256.slice(0, 24)}…</span>}
    </div>
  );
}

function AjustesVinculados({ reunion }: { reunion: DetalleReunion }) {
  const [vinculando, setVinculando] = useState(false);
  return (
    <Tarjeta className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-navy">Ajustes vinculados</h2>
        {reunion.permisos.puedeVincular && (
          <Boton variante="secundario" onClick={() => setVinculando(true)}>
            <Icono nombre="mas" />
            Vincular ajustes
          </Boton>
        )}
      </div>
      {!reunion.permisos.puedeVincular && (
        <Aviso tipo="neutro" titulo="Solo consulta">
          {reunion.permisos.motivoConsulta ?? SIN_SECTOR}
        </Aviso>
      )}
      {reunion.ajustes.length === 0 ? (
        <p className="text-[13px] text-texto-2">
          Aún no hay ajustes vinculados. {reunion.permisos.puedeVincular ? 'Vincula los ajustes que nacieron de esta reunión.' : ''}
        </p>
      ) : (
        <ul className="grid gap-2">
          {reunion.ajustes.map((a) => (
            <li key={a.id}>
              <Link
                to={`/registros/${a.id}`}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-s border border-borde px-3 py-2 text-[13px] hover:bg-superficie-2"
              >
                <Folio>{a.correlativo}</Folio>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {a.carrera}
                  {a.asignatura !== null && <span className="text-texto-2"> · {a.asignatura}</span>}
                  <span className="block text-xs text-texto-2">Solicitud del {fechaTexto(a.fechaSolicitud)}</span>
                </span>
                <PillEstado estado={a.estado} vencido={false} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {reunion.permisos.puedeVincular && (
        <DialogoVinculos reunion={reunion} abierto={vinculando} alCerrar={() => setVinculando(false)} />
      )}
    </Tarjeta>
  );
}

function Detalle({ reunion }: { reunion: DetalleReunion }) {
  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <nav aria-label="Ruta de navegación" className="text-[13px] text-texto-2">
        <Link to="/reuniones" className="text-azul-osc underline-offset-2 hover:underline">
          Reuniones
        </Link>
        <span aria-hidden="true"> / </span>
        <span>{reunion.instancia}</span>
      </nav>

      <div className="grid gap-2">
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          {reunion.instancia}
        </h1>
        <div className="flex flex-wrap gap-1.5">
          <Pill tono="azul">{fechaTexto(reunion.fecha)}</Pill>
          <Pill tono="neutro">{reunion.sector?.nombre ?? 'Sin sector (histórica)'}</Pill>
          <Pill tono="neutro">{reunion.canal}</Pill>
        </div>
      </div>

      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid gap-4">
          <Tarjeta>
            <h2 className="mb-3 text-base font-bold text-navy">Datos de la reunión</h2>
            <dl>
              <Dato t="Sector">{reunion.sector?.nombre ?? 'Sin sector: reunión histórica'}</Dato>
              <Dato t="Tipo de instancia">{reunion.canal}</Dato>
              <Dato t="Fecha">{fechaTexto(reunion.fecha)}</Dato>
              <Dato t="Registrada por">
                {reunion.creadoPor} · {marcaTexto(reunion.creadoEn)}
              </Dato>
            </dl>
          </Tarjeta>

          <Tarjeta>
            <h2 className="mb-3 text-base font-bold text-navy">Participantes</h2>
            <Participantes reunion={reunion} />
          </Tarjeta>

          <Tarjeta>
            <h2 className="mb-3 text-base font-bold text-navy">Evidencia de origen</h2>
            <Evidencia reunion={reunion} />
          </Tarjeta>
        </div>

        <AjustesVinculados reunion={reunion} />
      </div>
    </section>
  );
}

export function PaginaReunion() {
  const { id } = useParams<{ id: string }>();
  const consulta = useQuery({ queryKey: ['reuniones', 'detalle', id], queryFn: () => obtenerReunion(id ?? ''), enabled: id !== undefined });

  if (consulta.isError) {
    const noExiste = consulta.error instanceof ErrorApi && consulta.error.estado === 404;
    return (
      <EnConstruccion titulo="Reunión">
        <Aviso tipo="error" rol="alert">
          {noExiste ? 'No encontramos esa reunión.' : 'No se pudo cargar la reunión. Inténtalo de nuevo.'}
        </Aviso>
        <Link to="/reuniones" className={clasesBoton({ variante: 'secundario' })}>
          Volver al listado
        </Link>
      </EnConstruccion>
    );
  }

  if (consulta.data === undefined) {
    return (
      <EnConstruccion titulo="Reunión">
        <p className="text-texto-2" role="status">
          Cargando
        </p>
      </EnConstruccion>
    );
  }

  return <Detalle reunion={consulta.data} />;
}
