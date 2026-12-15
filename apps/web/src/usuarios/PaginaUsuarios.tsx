import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CuentaAdministrada, RespuestaCuentaCreada } from '@ipss/shared';
import { useSesion } from '../acceso/sesion';
import { Aviso } from '../comun/Aviso';
import { traducirErrorApi } from '../comun/errores-api';
import { Icono } from '../comun/Icono';
import { useToast } from '../comun/Toasts';
import { Boton } from '../comun/ui/Boton';
import { Dialogo } from '../comun/ui/Dialogo';
import { Pill } from '../comun/ui/Marcas';
import { activarCuenta, CLAVE_CUENTAS, desactivarCuenta, obtenerCuentas, obtenerOpcionesUsuarios, restablecerClave } from './api';
import { DialogoClaveTemporal } from './DialogoClaveTemporal';
import { DialogoCuenta } from './DialogoCuenta';

type Edicion = { tipo: 'nueva' } | { tipo: 'editar'; cuenta: CuentaAdministrada };
type Confirmacion = { tipo: 'desactivar' | 'restablecer'; cuenta: CuentaAdministrada };

const TH = 'px-3 py-2.5 font-semibold';
const TD = 'px-3 py-2.5 align-top';
const ACCION = 'cursor-pointer rounded-s px-1.5 py-1 font-semibold text-azul hover:underline focus-visible:outline-2 focus-visible:outline-azul';

function alcanceDe(cuenta: CuentaAdministrada): string {
  const nombres = [...cuenta.sectores, ...cuenta.carreras].map((x) => x.nombre);
  return nombres.length === 0 ? '—' : nombres.join(', ');
}

function ConfirmarAccion({ confirmacion, alCerrar, alMostrarClave }: { confirmacion: Confirmacion; alCerrar: () => void; alMostrarClave: (correo: string, clave: string) => void }) {
  const cliente = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const { tipo, cuenta } = confirmacion;
  const accion = useMutation({
    mutationFn: async () => (tipo === 'desactivar' ? (await desactivarCuenta(cuenta.id), null) : restablecerClave(cuenta.id)),
    onSuccess: async (resultado) => {
      await cliente.invalidateQueries({ queryKey: CLAVE_CUENTAS });
      alCerrar();
      if (resultado === null) toast(`La cuenta de ${cuenta.nombre} quedó desactivada.`);
      else alMostrarClave(cuenta.correo, resultado.claveTemporal);
    },
    onError: (e) => {
      setError(traducirErrorApi(e).general ?? 'No se pudo completar la acción.');
    },
  });
  const texto =
    tipo === 'desactivar'
      ? `${cuenta.nombre} no podrá ingresar y sus sesiones abiertas se cerrarán. Podrás activarla de nuevo cuando quieras.`
      : `Se generará una clave temporal nueva para ${cuenta.nombre}; la actual dejará de servir y sus sesiones se cerrarán.`;
  return (
    <Dialogo abierto titulo={tipo === 'desactivar' ? 'Desactivar cuenta' : 'Restablecer clave'} alCerrar={alCerrar}>
      <div className="grid gap-4">
        <p className="text-texto-2">{texto}</p>
        {error !== null && (
          <Aviso tipo="error" rol="alert">
            {error}
          </Aviso>
        )}
        <div className="flex justify-end gap-3">
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton
            variante={tipo === 'desactivar' ? 'peligro' : 'primario'}
            disabled={accion.isPending}
            onClick={() => {
              accion.mutate();
            }}
          >
            {tipo === 'desactivar' ? 'Desactivar' : 'Restablecer clave'}
          </Boton>
        </div>
      </div>
    </Dialogo>
  );
}

/** Administración de cuentas: solo para cuentas con el permiso de administración (ADR 0028). */
export function PaginaUsuarios() {
  const { data: usuario } = useSesion();
  const cliente = useQueryClient();
  const toast = useToast();
  const administra = usuario?.esAdministrador === true;
  const cuentas = useQuery({ queryKey: CLAVE_CUENTAS, queryFn: obtenerCuentas, enabled: administra });
  const opciones = useQuery({ queryKey: [...CLAVE_CUENTAS, 'opciones'], queryFn: obtenerOpcionesUsuarios, enabled: administra });
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [claveNueva, setClaveNueva] = useState<{ correo: string; clave: string } | null>(null);

  const activar = useMutation({
    mutationFn: (c: CuentaAdministrada) => activarCuenta(c.id),
    onSuccess: async (_r, c) => {
      await cliente.invalidateQueries({ queryKey: CLAVE_CUENTAS });
      toast(`La cuenta de ${c.nombre} quedó activa.`);
    },
    onError: (e) => {
      toast(traducirErrorApi(e).general ?? 'No se pudo activar la cuenta.');
    },
  });

  if (usuario !== undefined && !administra) {
    return (
      <section aria-labelledby="titulo-pagina" className="grid gap-4">
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Usuarios
        </h1>
        <Aviso tipo="neutro">No tienes permiso para administrar cuentas.</Aviso>
      </section>
    );
  }

  const lista = cuentas.data ?? [];
  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
            Usuarios
          </h1>
          <p className="text-texto-2">Crea cuentas y asigna a cada una su rol y su alcance. La persona elige su propia clave al ingresar.</p>
        </div>
        <Boton
          disabled={opciones.data === undefined}
          onClick={() => {
            setEdicion({ tipo: 'nueva' });
          }}
        >
          <Icono nombre="mas" />
          Nueva cuenta
        </Boton>
      </div>

      {(cuentas.isError || opciones.isError) && (
        <div className="grid justify-items-start gap-2">
          <Aviso tipo="error" rol="alert">
            No se pudieron cargar las cuentas. Inténtalo de nuevo.
          </Aviso>
          <Boton
            variante="secundario"
            onClick={() => {
              void cuentas.refetch();
              void opciones.refetch();
            }}
          >
            Reintentar
          </Boton>
        </div>
      )}
      {cuentas.isPending && (
        <p role="status" className="text-texto-2">
          Cargando
        </p>
      )}

      {lista.length > 0 && (
        <div className="overflow-x-auto rounded-r border border-borde bg-superficie">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="bg-superficie-2 text-xs text-texto-2">
              <tr>
                <th scope="col" className={TH}>
                  Nombre
                </th>
                <th scope="col" className={TH}>
                  Rol
                </th>
                <th scope="col" className={TH}>
                  Alcance
                </th>
                <th scope="col" className={TH}>
                  Estado
                </th>
                <th scope="col" className={TH}>
                  Clave
                </th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className="border-t border-borde">
                  <td className={TD}>
                    <span className="grid">
                      <b className="text-navy">{c.nombre}</b>
                      <span className="text-xs text-texto-2 [overflow-wrap:anywhere]">{c.correo}</span>
                    </span>
                  </td>
                  <td className={TD}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span>{c.etiquetaRol ?? 'Sin rol'}</span>
                      {c.esAdministrador && <Pill tono="azul">Administradora</Pill>}
                    </span>
                  </td>
                  <td className={`${TD} max-w-[260px]`}>{alcanceDe(c)}</td>
                  <td className={TD}>{c.activo ? <Pill tono="ok">Activa</Pill> : <Pill tono="neutro">Inactiva</Pill>}</td>
                  <td className={TD}>{c.clave === 'temporal' ? <Pill tono="alerta">Temporal</Pill> : 'Propia'}</td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    <button
                      type="button"
                      className={ACCION}
                      aria-label={`Editar la cuenta de ${c.nombre}`}
                      onClick={() => {
                        setEdicion({ tipo: 'editar', cuenta: c });
                      }}
                    >
                      Editar
                    </button>
                    {/* Sobre una administradora estas acciones van solo por línea de comandos (ADR 0028). */}
                    {!c.esAdministrador && (
                      <>
                        {c.activo ? (
                          <button
                            type="button"
                            className={ACCION}
                            aria-label={`Desactivar la cuenta de ${c.nombre}`}
                            onClick={() => {
                              setConfirmacion({ tipo: 'desactivar', cuenta: c });
                            }}
                          >
                            Desactivar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={ACCION}
                            aria-label={`Activar la cuenta de ${c.nombre}`}
                            disabled={activar.isPending}
                            onClick={() => {
                              activar.mutate(c);
                            }}
                          >
                            Activar
                          </button>
                        )}
                        <button
                          type="button"
                          className={ACCION}
                          aria-label={`Restablecer clave de ${c.nombre}`}
                          onClick={() => {
                            setConfirmacion({ tipo: 'restablecer', cuenta: c });
                          }}
                        >
                          Restablecer clave
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Un diálogo a la vez: todos comparten el id del título. */}
      {edicion !== null && opciones.data !== undefined && usuario !== undefined && (
        <DialogoCuenta
          {...(edicion.tipo === 'editar' ? { cuenta: edicion.cuenta } : {})}
          idPropio={usuario.id}
          opciones={opciones.data}
          alCerrar={() => {
            setEdicion(null);
          }}
          alCrear={(creada: RespuestaCuentaCreada) => {
            setClaveNueva({ correo: creada.cuenta.correo, clave: creada.claveTemporal });
          }}
        />
      )}
      {edicion === null && confirmacion !== null && (
        <ConfirmarAccion
          confirmacion={confirmacion}
          alCerrar={() => {
            setConfirmacion(null);
          }}
          alMostrarClave={(correo, clave) => {
            setClaveNueva({ correo, clave });
          }}
        />
      )}
      {edicion === null && confirmacion === null && claveNueva !== null && (
        <DialogoClaveTemporal
          correo={claveNueva.correo}
          clave={claveNueva.clave}
          alCerrar={() => {
            setClaveNueva(null);
          }}
        />
      )}
    </section>
  );
}
