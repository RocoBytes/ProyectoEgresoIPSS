import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CuentaAdministrada, OpcionesUsuarios, RespuestaCuentaCreada, Rol } from '@ipss/shared';
import { CLAVE_SESION } from '../acceso/sesion';
import { ErrorApi } from '../api/cliente';
import { Aviso } from '../comun/Aviso';
import { traducirErrorApi } from '../comun/errores-api';
import { useToast } from '../comun/Toasts';
import { Boton } from '../comun/ui/Boton';
import { Campo, Entrada, Selector } from '../comun/ui/Campo';
import { Dialogo } from '../comun/ui/Dialogo';
import { cambiarCuenta, CLAVE_CUENTAS, crearCuenta } from './api';
import { ETIQUETAS_ROL, esquemaCuenta, SIN_ROL, type ValoresCuenta } from './esquema';

interface Props {
  /** Sin cuenta, el diálogo crea una nueva. */
  cuenta?: CuentaAdministrada;
  /** Id de quien administra: si edita su propia cuenta, su sesión también cambia. */
  idPropio: string;
  opciones: OpcionesUsuarios;
  alCerrar: () => void;
  alCrear: (creada: RespuestaCuentaCreada) => void;
}

const CASILLA = 'size-4 accent-azul';

/** Errores de la API por campo: los 400 de validación y el 409 del correo repetido traen `errores`. */
function erroresDeCampo(error: unknown): { campos: Record<string, string>; general: string | null } {
  if (error instanceof ErrorApi && error.estado === 409) {
    const cuerpo = error.cuerpo as { errores?: Array<{ campo: string; mensaje: string }> } | undefined;
    if (Array.isArray(cuerpo?.errores)) return { campos: Object.fromEntries(cuerpo.errores.map((e) => [e.campo, e.mensaje])), general: null };
  }
  return traducirErrorApi(error);
}

function Casilla({ id, etiqueta, marcada, alCambiar }: { id: string; etiqueta: string; marcada: boolean; alCambiar: () => void }) {
  return (
    <label htmlFor={id} className="flex min-h-8 cursor-pointer items-center gap-2 text-[13.5px]">
      <input id={id} type="checkbox" className={CASILLA} checked={marcada} onChange={alCambiar} />
      {etiqueta}
    </label>
  );
}

function Contenido({ cuenta, idPropio, opciones, alCerrar, alCrear }: Props) {
  const cliente = useQueryClient();
  const toast = useToast();
  const editando = cuenta !== undefined;
  const [sectorIds, setSectorIds] = useState<string[]>(cuenta?.sectores.map((s) => s.id) ?? []);
  const [carreraIds, setCarreraIds] = useState<string[]>(cuenta?.carreras.map((c) => c.id) ?? []);
  const [errorAlcance, setErrorAlcance] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const { register, handleSubmit, setError, control, formState } = useForm<ValoresCuenta>({
    resolver: zodResolver(esquemaCuenta),
    defaultValues: { correo: cuenta?.correo ?? '', nombre: cuenta?.nombre ?? '', rol: cuenta === undefined ? undefined : (cuenta.rol ?? SIN_ROL) },
  });
  const rol = useWatch({ control, name: 'rol' });

  const alternar = (lista: string[], fijar: (ids: string[]) => void, id: string) => {
    fijar(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  };

  const guardar = useMutation({
    mutationFn: (v: ValoresCuenta) => {
      const rolElegido: Rol | null = v.rol === SIN_ROL || v.rol === undefined ? null : v.rol;
      // Solo viaja la lista que el rol admite; la otra va vacía para que la API la limpie.
      const alcance = { sectorIds: rolElegido === 'DIRECTOR_SECTORIAL' ? sectorIds : [], carreraIds: rolElegido === 'DIRECTOR_CARRERA' ? carreraIds : [] };
      if (editando) return cambiarCuenta(cuenta.id, { nombre: v.nombre.trim(), rol: rolElegido, ...alcance }).then(() => null);
      if (rolElegido === null) throw new Error('Una cuenta nueva necesita rol');
      return crearCuenta({ correo: v.correo.trim(), nombre: v.nombre.trim(), rol: rolElegido, ...alcance });
    },
    onSuccess: async (creada) => {
      await cliente.invalidateQueries({ queryKey: CLAVE_CUENTAS });
      if (editando && cuenta.id === idPropio) await cliente.invalidateQueries({ queryKey: CLAVE_SESION });
      if (creada === null) toast('La cuenta quedó actualizada.');
      else alCrear(creada);
      alCerrar();
    },
    onError: (error) => {
      const { campos, general } = erroresDeCampo(error);
      const sobrantes: string[] = [];
      for (const [campo, mensaje] of Object.entries(campos)) {
        if (campo === 'correo' || campo === 'nombre' || campo === 'rol') setError(campo, { message: mensaje });
        else if (campo === 'sectorIds' || campo === 'carreraIds') setErrorAlcance(mensaje);
        else sobrantes.push(mensaje);
      }
      setErrorGeneral(general ?? (sobrantes.length > 0 ? sobrantes.join(' ') : null));
    },
  });

  const errores = formState.errors;
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        setErrorGeneral(null);
        setErrorAlcance(null);
        void handleSubmit((v) => {
          guardar.mutate(v);
        })(e);
      }}
    >
      {!editando && (
        <Campo id="u-correo" etiqueta="Correo" error={errores.correo?.message}>
          <Entrada id="u-correo" type="email" autoComplete="off" error={errores.correo?.message} {...register('correo')} />
        </Campo>
      )}
      <Campo id="u-nombre" etiqueta="Nombre" error={errores.nombre?.message}>
        <Entrada id="u-nombre" type="text" autoComplete="off" error={errores.nombre?.message} {...register('nombre')} />
      </Campo>
      <Campo id="u-rol" etiqueta="Rol" error={errores.rol?.message}>
        <Selector id="u-rol" error={errores.rol?.message} defaultValue="" {...register('rol')}>
          <option value="" disabled>
            Elige un rol
          </option>
          {(Object.keys(ETIQUETAS_ROL) as Rol[]).map((r) => (
            <option key={r} value={r}>
              {ETIQUETAS_ROL[r]}
            </option>
          ))}
          {/* Sin rol solo queda una administradora, y ese permiso se da por línea de comandos. */}
          {cuenta?.esAdministrador === true && <option value={SIN_ROL}>Sin rol (solo administra cuentas)</option>}
        </Selector>
      </Campo>

      {rol === 'DIRECTOR_SECTORIAL' && (
        <fieldset className="grid gap-1 rounded-r border border-borde p-3">
          <legend className="px-1 text-[13px] font-semibold text-navy">Sectores</legend>
          {opciones.sectores.map((s) => (
            <Casilla key={s.id} id={`u-sector-${s.id}`} etiqueta={s.nombre} marcada={sectorIds.includes(s.id)} alCambiar={() => alternar(sectorIds, setSectorIds, s.id)} />
          ))}
        </fieldset>
      )}
      {rol === 'DIRECTOR_CARRERA' && (
        <fieldset className="grid max-h-72 gap-3 overflow-y-auto rounded-r border border-borde p-3">
          <legend className="px-1 text-[13px] font-semibold text-navy">Carreras</legend>
          {opciones.sectores.map((s) => {
            const delSector = opciones.carreras.filter((c) => c.sectorId === s.id);
            if (delSector.length === 0) return null;
            return (
              <fieldset key={s.id} className="grid gap-1">
                <legend className="text-xs font-semibold text-texto-2">{s.nombre}</legend>
                {delSector.map((c) => (
                  <Casilla key={c.id} id={`u-carrera-${c.id}`} etiqueta={c.nombre} marcada={carreraIds.includes(c.id)} alCambiar={() => alternar(carreraIds, setCarreraIds, c.id)} />
                ))}
              </fieldset>
            );
          })}
        </fieldset>
      )}
      {/* Se anuncia: es el error más probable del servidor y no tiene un control propio junto al que mostrarse. */}
      {errorAlcance !== null && (
        <p role="alert" className="text-[12.5px] font-medium text-error">
          {errorAlcance}
        </p>
      )}
      {errorGeneral !== null && (
        <Aviso tipo="error" rol="alert">
          {errorGeneral}
        </Aviso>
      )}
      <div className="flex justify-end gap-3">
        <Boton variante="secundario" onClick={alCerrar}>
          Cancelar
        </Boton>
        <Boton type="submit" disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando' : editando ? 'Guardar cambios' : 'Crear cuenta'}
        </Boton>
      </div>
    </form>
  );
}

export function DialogoCuenta(props: Props) {
  return (
    <Dialogo abierto titulo={props.cuenta === undefined ? 'Nueva cuenta' : `Editar a ${props.cuenta.nombre}`} alCerrar={props.alCerrar}>
      <Contenido {...props} />
    </Dialogo>
  );
}
