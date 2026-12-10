import { useState } from 'react';
import { useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AjusteCreado, NuevoAjuste, RespuestaCatalogos, UsuarioActual } from '@ipss/shared';
import { useSesion } from '../acceso/sesion';
import { ErrorApi } from '../api/cliente';
import { obtenerCatalogos, obtenerObjetos } from '../catalogos/api';
import { Aviso } from '../comun/Aviso';
import { EnConstruccion } from '../comun/EnConstruccion';
import { fechaTexto, hoyEnSantiago } from '../comun/fecha-texto';
import { Icono } from '../comun/Icono';
import { Boton } from '../comun/ui/Boton';
import { AreaTexto, Campo, Entrada, Selector } from '../comun/ui/Campo';
import { Folio, Pill, Tarjeta } from '../comun/ui/Marcas';
import { crearAjuste } from './api';
import {
  crearEsquemaAjuste,
  MAXIMO_RESUMEN,
  MAXIMO_RETROALIMENTACION,
  MINIMO_RETROALIMENTACION,
  type AjusteForm,
} from './esquema';

/** Entradas del resumen de errores: ruta del campo y mensaje. */
function aplanar(errores: FieldErrors, ruta = ''): Array<[string, string]> {
  const salida: Array<[string, string]> = [];
  for (const [clave, valor] of Object.entries(errores)) {
    if (typeof valor !== 'object' || valor === null) continue;
    const camino = ruta === '' ? clave : `${ruta}.${clave}`;
    if ('message' in valor && typeof valor.message === 'string') salida.push([camino, valor.message]);
    else salida.push(...aplanar(valor as FieldErrors, camino));
  }
  return salida;
}

const mensajeDe = (e: { message?: string } | undefined) => e?.message;

function Resumen({
  control,
  catalogos,
  asignaturas,
  guardando,
}: {
  control: Control<AjusteForm>;
  catalogos: RespuestaCatalogos;
  asignaturas: Array<{ id: string; nombre: string }>;
  guardando: boolean;
}) {
  const v = useWatch({ control });
  const carrera = catalogos.carreras.find((c) => c.id === v.carreraId)?.nombre;
  const procedencia = catalogos.procedencias.find((p) => p.id === v.procedenciaId)?.nombre;
  const tipo = catalogos.tiposModificacion.find((t) => t.id === v.tipoModificacionId)?.nombre;
  const asignatura = asignaturas.find((a) => a.id === v.asignaturaId)?.nombre;

  const filas: Array<[string, string]> = [
    ['Carrera', carrera ?? 'Por elegir'],
    ['Asignatura', asignatura ?? 'Por elegir'],
    ['Procedencia', procedencia ?? 'Por elegir'],
    ['Tipo de modificación', tipo ?? 'Por elegir'],
    ['Solicitud', (v.fechaSolicitud ?? '') !== '' ? fechaTexto(v.fechaSolicitud ?? '') : 'Por elegir'],
    ['Aplicación', (v.fechaAplicacion ?? '') !== '' ? fechaTexto(v.fechaAplicacion ?? '') : 'Aún no aplicado'],
  ];

  return (
    <Tarjeta aria-label="Resumen del ajuste" className="sticky top-20 grid content-start gap-4 max-[900px]:static">
      <h2 className="text-base font-bold text-navy">Resumen</h2>
      <dl className="grid gap-2 text-[13px]">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="grid">
            <dt className="text-xs font-semibold text-texto-2">{etiqueta}</dt>
            <dd className="text-navy">{valor}</dd>
          </div>
        ))}
      </dl>
      <Boton type="submit" ancho="si" disabled={guardando}>
        {guardando ? 'Guardando' : 'Guardar ajuste'}
      </Boton>
    </Tarjeta>
  );
}

function AjusteRegistrado({ ajuste, alRegistrarOtro }: { ajuste: AjusteCreado; alRegistrarOtro: () => void }) {
  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div>
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Ajuste registrado
        </h1>
        <p className="text-texto-2">
          {ajuste.carrera.nombre} · {ajuste.asignatura}
        </p>
      </div>
      <Aviso tipo="ok" rol="status" titulo="El ajuste quedó guardado y abierto">
        Número <Folio>{ajuste.correlativo}</Folio>. Se cierra adjuntando la evidencia desde su detalle.
      </Aviso>
      <Tarjeta className="grid gap-3">
        <dl className="grid grid-cols-2 gap-3 text-[13px] max-[700px]:grid-cols-1">
          <div>
            <dt className="text-xs font-semibold text-texto-2">Carrera</dt>
            <dd>{ajuste.carrera.nombre}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Asignatura</dt>
            <dd>{ajuste.asignatura}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Procedencia de la información</dt>
            <dd>{ajuste.procedencia}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Tipo de modificación</dt>
            <dd>{ajuste.tipoModificacion}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Fecha de solicitud</dt>
            <dd>{fechaTexto(ajuste.fechaSolicitud)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Fecha de aplicación</dt>
            <dd>{ajuste.fechaAplicacion === null ? 'Aún no aplicado' : fechaTexto(ajuste.fechaAplicacion)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Estado</dt>
            <dd>
              <Pill tono="azul">Abierto</Pill>
            </dd>
          </div>
        </dl>
      </Tarjeta>
      <div className="flex flex-wrap gap-3">
        <Boton onClick={alRegistrarOtro}>
          <Icono nombre="nueva" />
          Registrar otro ajuste
        </Boton>
        <Link
          to={`/registros/${ajuste.id}`}
          className="inline-flex min-h-10 items-center rounded-s border border-borde-fuerte bg-superficie px-4 text-[13.5px] font-semibold text-navy hover:border-navy"
        >
          Ver el detalle
        </Link>
        <Link
          to="/registros"
          className="inline-flex min-h-10 items-center rounded-s border border-borde-fuerte bg-superficie px-4 text-[13.5px] font-semibold text-navy hover:border-navy"
        >
          Ir al listado
        </Link>
      </div>
    </section>
  );
}

function FormularioAjuste({ usuario, catalogos }: { usuario: UsuarioActual; catalogos: RespuestaCatalogos }) {
  const clienteConsultas = useQueryClient();
  const idsPermitidos = new Set(usuario.alcance.carreras.map((c) => c.id));
  const permitidas = catalogos.carreras.filter((c) => idsPermitidos.has(c.id));
  const hoy = hoyEnSantiago();
  const formulario = useForm<AjusteForm>({
    resolver: zodResolver(crearEsquemaAjuste(hoy)),
    defaultValues: {
      carreraId: permitidas.length === 1 ? (permitidas[0]?.id ?? '') : '',
      asignaturaId: '',
      procedenciaId: '',
      tipoModificacionId: '',
      retroalimentacion: '',
      incorporacion: '',
      resumenAjuste: '',
      fechaSolicitud: '',
      fechaAplicacion: '',
    },
  });
  const { register, control, handleSubmit, setError, reset, setValue, formState } = formulario;

  const carreraId = useWatch({ control, name: 'carreraId' });
  const retroalimentacion = useWatch({ control, name: 'retroalimentacion' });
  const resumenAjuste = useWatch({ control, name: 'resumenAjuste' });
  const fechaSolicitud = useWatch({ control, name: 'fechaSolicitud' });

  const objetos = useQuery({
    queryKey: ['objetos', carreraId],
    queryFn: () => obtenerObjetos(carreraId),
    enabled: carreraId !== '',
  });

  const [intentado, setIntentado] = useState(false);
  const [avisoServidor, setAvisoServidor] = useState<string | null>(null);
  const [creado, setCreado] = useState<AjusteCreado | null>(null);

  const guardar = useMutation({
    mutationFn: (datos: NuevoAjuste) => crearAjuste(datos),
    onSuccess: (respuesta) => {
      setCreado(respuesta.ajuste);
      void clienteConsultas.invalidateQueries({ queryKey: ['registros'] });
      void clienteConsultas.invalidateQueries({ queryKey: ['panel'] });
    },
    onError: (error) => {
      if (!(error instanceof ErrorApi)) {
        setAvisoServidor('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
        return;
      }
      const cuerpo = error.cuerpo as { errores?: Array<{ campo: string; mensaje: string }> } | undefined;
      if (error.estado === 400 && Array.isArray(cuerpo?.errores)) {
        for (const { campo, mensaje } of cuerpo.errores) {
          setError(campo as keyof AjusteForm, { type: 'servidor', message: mensaje });
        }
        setAvisoServidor(null);
      } else setAvisoServidor(error.message);
    },
  });

  if (creado !== null) {
    return (
      <AjusteRegistrado
        ajuste={creado}
        alRegistrarOtro={() => {
          setCreado(null);
          setIntentado(false);
          setAvisoServidor(null);
          reset();
        }}
      />
    );
  }

  const alEnviar = (evento: React.FormEvent<HTMLFormElement>) => {
    setIntentado(true);
    setAvisoServidor(null);
    void handleSubmit((v) => {
      const datos: NuevoAjuste = {
        carreraId: v.carreraId,
        asignaturaId: v.asignaturaId,
        procedenciaId: v.procedenciaId,
        tipoModificacionId: v.tipoModificacionId,
        retroalimentacion: v.retroalimentacion.trim(),
        incorporacion: v.incorporacion === 'SI',
        ...(v.resumenAjuste.trim() !== '' ? { resumenAjuste: v.resumenAjuste.trim() } : {}),
        fechaSolicitud: v.fechaSolicitud,
        ...(v.fechaAplicacion !== '' ? { fechaAplicacion: v.fechaAplicacion } : {}),
      };
      guardar.mutate(datos);
    })(evento);
  };

  const lista = aplanar(formState.errors);
  const asignaturas = objetos.data?.asignaturas ?? [];

  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div>
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Nuevo ajuste
        </h1>
        <p className="text-texto-2">
          Registra un ajuste curricular sobre una asignatura: de dónde salió la información, qué se modificó y sus fechas.
        </p>
      </div>

      {intentado && lista.length > 0 && (
        <div className="rounded-s border border-error-borde bg-error-fondo p-3.5 text-[13px] text-error" role="alert" tabIndex={-1}>
          <b>No se pudo guardar. Revisa los campos:</b>
          <ul className="mt-1 grid gap-1">
            {lista.map(([ruta, mensaje]) => (
              <li key={ruta}>
                <button type="button" className="cursor-pointer text-left underline" onClick={() => document.getElementById(ruta)?.focus()}>
                  {mensaje}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {avisoServidor !== null && (
        <Aviso tipo="error" rol="alert">
          {avisoServidor}
        </Aviso>
      )}

      <form noValidate onSubmit={alEnviar} className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-5 max-[900px]:grid-cols-1">
        <div className="grid gap-5">
          <Tarjeta className="grid gap-4">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">1</span>
              Datos del ajuste
            </h2>
            <div className="grid grid-cols-2 gap-3.5 max-[900px]:grid-cols-1">
              <Campo id="carreraId" etiqueta="Carrera" error={mensajeDe(formState.errors.carreraId)}>
                <Selector
                  id="carreraId"
                  error={mensajeDe(formState.errors.carreraId)}
                  {...register('carreraId', { onChange: () => setValue('asignaturaId', '') })}
                >
                  <option value="">Selecciona</option>
                  {permitidas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo id="asignaturaId" etiqueta="Nombre de la asignatura" error={mensajeDe(formState.errors.asignaturaId)}>
                <Selector
                  id="asignaturaId"
                  disabled={carreraId === ''}
                  error={mensajeDe(formState.errors.asignaturaId)}
                  {...register('asignaturaId')}
                >
                  <option value="">{carreraId === '' ? 'Elige primero la carrera' : 'Selecciona'}</option>
                  {asignaturas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo id="procedenciaId" etiqueta="Procedencia de la información" error={mensajeDe(formState.errors.procedenciaId)}>
                <Selector id="procedenciaId" error={mensajeDe(formState.errors.procedenciaId)} {...register('procedenciaId')}>
                  <option value="">Selecciona</option>
                  {catalogos.procedencias.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo id="tipoModificacionId" etiqueta="Tipo de modificación" error={mensajeDe(formState.errors.tipoModificacionId)}>
                <Selector
                  id="tipoModificacionId"
                  error={mensajeDe(formState.errors.tipoModificacionId)}
                  {...register('tipoModificacionId')}
                >
                  <option value="">Selecciona</option>
                  {catalogos.tiposModificacion.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo id="incorporacion" etiqueta="¿La modificación se incorpora?" error={mensajeDe(formState.errors.incorporacion)}>
                <Selector id="incorporacion" error={mensajeDe(formState.errors.incorporacion)} {...register('incorporacion')}>
                  <option value="">Selecciona</option>
                  <option value="SI">Sí</option>
                  <option value="NO">No</option>
                </Selector>
              </Campo>
            </div>
          </Tarjeta>

          <Tarjeta className="grid gap-4">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">2</span>
              Detalle del ajuste
            </h2>
            <Campo
              id="retroalimentacion"
              etiqueta="Retroalimentación"
              ayuda={`${String(retroalimentacion.trim().length)} de ${String(MAXIMO_RETROALIMENTACION)} caracteres. Mínimo ${String(MINIMO_RETROALIMENTACION)}.`}
              error={mensajeDe(formState.errors.retroalimentacion)}
            >
              <AreaTexto
                id="retroalimentacion"
                conAyuda
                placeholder="Qué se observó y por qué se propone el cambio"
                error={mensajeDe(formState.errors.retroalimentacion)}
                {...register('retroalimentacion')}
              />
            </Campo>
            <Campo
              id="resumenAjuste"
              etiqueta={
                <>
                  Resumen del ajuste <span className="font-normal text-texto-2">(opcional)</span>
                </>
              }
              ayuda={`${String(resumenAjuste.trim().length)} de ${String(MAXIMO_RESUMEN)} caracteres.`}
              error={mensajeDe(formState.errors.resumenAjuste)}
            >
              <AreaTexto
                id="resumenAjuste"
                conAyuda
                placeholder="En una o dos frases, qué cambia en la malla"
                error={mensajeDe(formState.errors.resumenAjuste)}
                className="min-h-20"
                {...register('resumenAjuste')}
              />
            </Campo>
          </Tarjeta>

          <Tarjeta className="grid gap-4">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">3</span>
              Fechas
            </h2>
            <div className="grid grid-cols-2 gap-3.5 max-[900px]:grid-cols-1">
              <Campo id="fechaSolicitud" etiqueta="Fecha de solicitud de la modificación" error={mensajeDe(formState.errors.fechaSolicitud)}>
                <Entrada
                  id="fechaSolicitud"
                  type="date"
                  max={hoy}
                  error={mensajeDe(formState.errors.fechaSolicitud)}
                  {...register('fechaSolicitud')}
                />
              </Campo>
              <Campo
                id="fechaAplicacion"
                etiqueta={
                  <>
                    Fecha de aplicación de la modificación <span className="font-normal text-texto-2">(opcional)</span>
                  </>
                }
                ayuda="Déjala vacía si aún no se ha aplicado."
                error={mensajeDe(formState.errors.fechaAplicacion)}
              >
                <Entrada
                  id="fechaAplicacion"
                  type="date"
                  max={hoy}
                  min={fechaSolicitud === '' ? undefined : fechaSolicitud}
                  error={mensajeDe(formState.errors.fechaAplicacion)}
                  {...register('fechaAplicacion')}
                />
              </Campo>
            </div>
          </Tarjeta>
        </div>
        <Resumen control={control} catalogos={catalogos} asignaturas={asignaturas} guardando={guardar.isPending} />
      </form>
    </section>
  );
}

export function PaginaNuevoAjuste() {
  const { data: usuario } = useSesion();
  const catalogos = useQuery({ queryKey: ['catalogos'], queryFn: obtenerCatalogos, enabled: usuario?.puedeCrear === true });
  // Se respeta el permiso aunque alguien escriba la URL a mano; la API es la que lo hace cumplir de verdad.
  if (usuario?.puedeCrear === false) {
    return (
      <EnConstruccion titulo="Nuevo ajuste">
        <Aviso tipo="neutro" titulo="Solo consulta">
          Tu perfil es de consulta: puedes revisar y descargar los ajustes, pero no registrar nuevos.
        </Aviso>
      </EnConstruccion>
    );
  }
  if (usuario === undefined || catalogos.data === undefined) {
    return (
      <EnConstruccion titulo="Nuevo ajuste">
        {catalogos.isError ? (
          <Aviso tipo="error" rol="alert">
            No se pudieron cargar los catálogos. Recarga la página.
          </Aviso>
        ) : (
          <p className="text-texto-2" role="status">
            Cargando
          </p>
        )}
      </EnConstruccion>
    );
  }
  return <FormularioAjuste usuario={usuario} catalogos={catalogos.data} />;
}
