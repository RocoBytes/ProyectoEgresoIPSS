import { useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { NuevaReunion, ReunionResumen, RespuestaCatalogos, TipoVinculo, UsuarioActual } from '@ipss/shared';
import { useSesion } from '../acceso/sesion';
import { ErrorApi } from '../api/cliente';
import { obtenerCatalogos } from '../catalogos/api';
import { validarArchivo } from '../comun/archivos';
import { Aviso } from '../comun/Aviso';
import { EnConstruccion } from '../comun/EnConstruccion';
import { aplanarErroresDeFormulario } from '../comun/errores-formulario';
import { hoyEnSantiago, fechaTexto } from '../comun/fecha-texto';
import { FilaArchivo } from '../comun/FilaArchivo';
import { Icono } from '../comun/Icono';
import { Boton, clasesBoton } from '../comun/ui/Boton';
import { Campo, Entrada, Selector } from '../comun/ui/Campo';
import { Tarjeta } from '../comun/ui/Marcas';
import { ZonaArchivo } from '../comun/ZonaArchivo';
import { crearReunion } from './api';
import {
  crearEsquemaReunion,
  MAXIMO_CARGO,
  MAXIMO_NOMBRE,
  MAXIMO_ORGANIZACION,
  MAXIMO_PROFESION,
  participanteVacio,
  type ParticipanteForm,
  type ReunionForm,
} from './esquema';
import { ETIQUETAS_VINCULO, exigeCargoYOrganizacion, TIPOS_VINCULO } from './vinculos';

const MAXIMO_FOTOS = 10;

type ErroresFila = Partial<Record<keyof ParticipanteForm, { message?: string }>>;

/** Mensaje bajo un control del formulario; el id coincide con el que usa `aria-describedby`. */
function ErrorDeCampo({ id, mensaje }: { id: string; mensaje?: string }) {
  if (mensaje === undefined) return null;
  return (
    <p id={`${id}-error`} className="text-[12.5px] font-medium text-error">
      {mensaje}
    </p>
  );
}

const mensajeDe = (e: { message?: string } | undefined) => e?.message;

function ReunionRegistrada({ reunion, alRegistrarOtra }: { reunion: ReunionResumen; alRegistrarOtra: () => void }) {
  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div>
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Reunión registrada
        </h1>
        <p className="text-texto-2">
          {reunion.instancia} · {fechaTexto(reunion.fecha)}
        </p>
      </div>
      <Aviso tipo="ok" rol="status" titulo="El acta quedó guardada como evidencia de origen">
        Desde su detalle puedes vincularle los ajustes del sector.
      </Aviso>
      <Tarjeta className="grid gap-3">
        <dl className="grid grid-cols-2 gap-3 text-[13px] max-[700px]:grid-cols-1">
          <div>
            <dt className="text-xs font-semibold text-texto-2">Sector</dt>
            <dd>{reunion.sector?.nombre ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Tipo de instancia</dt>
            <dd>{reunion.canal}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Fecha</dt>
            <dd>{fechaTexto(reunion.fecha)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-2">Participantes</dt>
            <dd>{String(reunion.participantes)}</dd>
          </div>
        </dl>
      </Tarjeta>
      <div className="flex flex-wrap gap-3">
        <Boton onClick={alRegistrarOtra}>
          <Icono nombre="nueva" />
          Registrar otra reunión
        </Boton>
        <Link to={`/reuniones/${reunion.id}`} className={clasesBoton({ variante: 'secundario' })}>
          Ver la reunión
        </Link>
        <Link to="/reuniones" className={clasesBoton({ variante: 'secundario' })}>
          Ir al listado
        </Link>
      </div>
    </section>
  );
}

function FormularioReunion({ usuario, catalogos }: { usuario: UsuarioActual; catalogos: RespuestaCatalogos }) {
  const clienteConsultas = useQueryClient();
  const hoy = hoyEnSantiago();

  // El alcance con el que se puede crear una reunión: los sectores propios de Dirección Sectorial y,
  // para Dirección de Carrera, los sectores de sus carreras. Calidad no llega aquí.
  const carrerasPropias = new Set(usuario.alcance.carreras.map((c) => c.id));
  const idsSectores = new Set(usuario.alcance.sectores.map((s) => s.id));
  for (const carrera of catalogos.carreras) if (carrerasPropias.has(carrera.id)) idsSectores.add(carrera.sectorId);
  const sectores = catalogos.sectores.filter((s) => idsSectores.has(s.id));
  const sectorPorDefecto = sectores.length === 1 ? (sectores[0]?.id ?? '') : '';

  const formulario = useForm<ReunionForm>({
    resolver: zodResolver(crearEsquemaReunion(hoy)),
    defaultValues: { sectorId: sectorPorDefecto, canalId: '', fecha: '', instancia: '', participantes: [participanteVacio()] },
  });
  const { register, control, handleSubmit, setError, reset, formState } = formulario;
  const filas = useFieldArray({ control, name: 'participantes' });
  const participantes = useWatch({ control, name: 'participantes' }) ?? [];

  const [acta, setActa] = useState<File | null>(null);
  const [errorActa, setErrorActa] = useState<string | null>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const [errorFotos, setErrorFotos] = useState<string | null>(null);
  const [intentado, setIntentado] = useState(false);
  const [avisoServidor, setAvisoServidor] = useState<string | null>(null);
  const [creada, setCreada] = useState<ReunionResumen | null>(null);

  const guardar = useMutation({
    mutationFn: (datos: NuevaReunion) => {
      if (acta === null) throw new Error('Falta el acta de la reunión.');
      return crearReunion(datos, acta, fotos);
    },
    onSuccess: (respuesta) => {
      setCreada(respuesta.reunion);
      void clienteConsultas.invalidateQueries({ queryKey: ['reuniones'] });
      void clienteConsultas.invalidateQueries({ queryKey: ['panel'] });
    },
    onError: (error) => {
      if (!(error instanceof ErrorApi)) {
        setAvisoServidor('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
        return;
      }
      const cuerpo = error.cuerpo as { errores?: Array<{ campo: string; mensaje: string }> } | undefined;
      if (error.estado === 400 && Array.isArray(cuerpo?.errores)) {
        const sobrantes: string[] = [];
        const claves = new Set(Object.keys(formulario.getValues()));
        for (const { campo, mensaje } of cuerpo.errores) {
          if (campo === 'acta') setErrorActa(mensaje);
          // «fotos.0» y los campos de una fila no tienen un control único: se muestran arriba.
          else if (/^fotos\.\d+$/.test(campo)) sobrantes.push(mensaje);
          else if (campo.startsWith('participantes.') || claves.has(campo)) setError(campo as keyof ReunionForm, { type: 'servidor', message: mensaje });
          else sobrantes.push(mensaje);
        }
        setAvisoServidor(sobrantes.length > 0 ? sobrantes.join(' ') : null);
      } else setAvisoServidor(error.message);
    },
  });

  if (creada !== null) {
    return (
      <ReunionRegistrada
        reunion={creada}
        alRegistrarOtra={() => {
          setCreada(null);
          setIntentado(false);
          setAvisoServidor(null);
          setActa(null);
          setErrorActa(null);
          setFotos([]);
          setErrorFotos(null);
          reset({ sectorId: sectorPorDefecto, canalId: '', fecha: '', instancia: '', participantes: [participanteVacio()] });
        }}
      />
    );
  }

  const alEnviar = (evento: React.FormEvent<HTMLFormElement>) => {
    setIntentado(true);
    setAvisoServidor(null);
    setErrorActa(acta === null ? 'Adjunta el acta en PDF: es la evidencia de origen de la reunión.' : null);
    void handleSubmit((v) => {
      if (acta === null) return;
      const datos: NuevaReunion = {
        sectorId: v.sectorId,
        canalId: v.canalId,
        fecha: v.fecha,
        instancia: v.instancia.trim(),
        participantes: v.participantes.map((p) => ({
          nombre: p.nombre.trim(),
          ...(p.profesion.trim() !== '' ? { profesion: p.profesion.trim() } : {}),
          ...(p.cargo.trim() !== '' ? { cargo: p.cargo.trim() } : {}),
          ...(p.organizacion.trim() !== '' ? { organizacion: p.organizacion.trim() } : {}),
          tipoVinculo: p.tipoVinculo as TipoVinculo,
        })),
      };
      guardar.mutate(datos);
    })(evento);
  };

  const recibirActa = (archivos: File[]) => {
    const elegido = archivos[0];
    if (elegido === undefined) return;
    const mensaje = validarArchivo(elegido.name, elegido.size, 'acta');
    setErrorActa(mensaje);
    if (mensaje === null) setActa(elegido);
  };

  const recibirFotos = (archivos: File[]) => {
    const validas: File[] = [];
    let mensaje: string | null = null;
    for (const archivo of archivos) {
      const error = validarArchivo(archivo.name, archivo.size, 'foto');
      if (error !== null) mensaje = error;
      else validas.push(archivo);
    }
    const total = [...fotos, ...validas];
    if (total.length > MAXIMO_FOTOS) setErrorFotos('Puedes adjuntar hasta 10 fotos.');
    else {
      setFotos(total);
      setErrorFotos(mensaje);
    }
  };

  const lista = aplanarErroresDeFormulario(formState.errors);
  const erroresFila = (i: number) => ((formState.errors.participantes as unknown as ErroresFila[] | undefined)?.[i] ?? {});
  const errorParticipantes = (formState.errors.participantes as unknown as { message?: string } | undefined)?.message;

  return (
    <section aria-labelledby="titulo-pagina" className="grid gap-4">
      <div>
        <h1 id="titulo-pagina" className="text-2xl font-bold text-navy">
          Nueva reunión
        </h1>
        <p className="text-texto-2">
          Registra la reunión, quiénes participaron y su acta como evidencia de origen. Los ajustes se vinculan después, desde el detalle.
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

      <form noValidate onSubmit={alEnviar} className="grid gap-5">
        <Tarjeta className="grid gap-4">
          <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
            <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">1</span>
            Datos de la reunión
          </h2>
          <div className="grid grid-cols-2 gap-3.5 max-[900px]:grid-cols-1">
            <Campo id="sectorId" etiqueta="Sector" error={mensajeDe(formState.errors.sectorId)}>
              <Selector id="sectorId" error={mensajeDe(formState.errors.sectorId)} {...register('sectorId')}>
                <option value="">Selecciona</option>
                {sectores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </Selector>
            </Campo>
            <Campo id="canalId" etiqueta="Tipo de instancia" error={mensajeDe(formState.errors.canalId)}>
              <Selector id="canalId" error={mensajeDe(formState.errors.canalId)} {...register('canalId')}>
                <option value="">Selecciona</option>
                {catalogos.canales.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Selector>
            </Campo>
            <Campo id="fecha" etiqueta="Fecha de la reunión" error={mensajeDe(formState.errors.fecha)}>
              <Entrada id="fecha" type="date" max={hoy} error={mensajeDe(formState.errors.fecha)} {...register('fecha')} />
            </Campo>
            <Campo id="instancia" etiqueta="Nombre de la reunión" ayuda="Por ejemplo, «Comité sectorial de ingeniería»." error={mensajeDe(formState.errors.instancia)}>
              <Entrada id="instancia" type="text" error={mensajeDe(formState.errors.instancia)} {...register('instancia')} />
            </Campo>
          </div>
        </Tarjeta>

        <Tarjeta className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">2</span>
              Participantes
            </h2>
            <Boton
              variante="secundario"
              onClick={() => {
                filas.append(participanteVacio());
              }}
              disabled={filas.fields.length >= 50}
            >
              <Icono nombre="mas" />
              Agregar participante
            </Boton>
          </div>
          <p className="text-xs text-texto-2">
            Cada reunión guarda su propia foto de los participantes. Cargo y organización son obligatorios para empleadores y colegios profesionales.
          </p>
          {errorParticipantes !== undefined && <p className="text-[12.5px] font-medium text-error">{errorParticipantes}</p>}
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[980px] border-separate border-spacing-x-3 border-spacing-y-2 text-left">
              <thead>
                <tr className="text-xs font-semibold text-texto-2">
                  <th scope="col" className="w-6">
                    <span className="sr-only">Número</span>#
                  </th>
                  <th scope="col">Nombre</th>
                  <th scope="col">
                    Profesión <span className="font-normal">(opcional)</span>
                  </th>
                  <th scope="col">Cargo</th>
                  <th scope="col">Organización</th>
                  <th scope="col">Tipo de vínculo</th>
                  <th scope="col">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.fields.map((fila, i) => {
                  const errores = erroresFila(i);
                  const exige = exigeCargoYOrganizacion(participantes[i]?.tipoVinculo ?? '');
                  const idNombre = `participantes.${i}.nombre`;
                  const idProfesion = `participantes.${i}.profesion`;
                  const idCargo = `participantes.${i}.cargo`;
                  const idOrganizacion = `participantes.${i}.organizacion`;
                  const idVinculo = `participantes.${i}.tipoVinculo`;
                  return (
                    <tr key={fila.id} className="align-top">
                      <td className="pt-2.5 text-xs text-texto-2">{i + 1}</td>
                      <td className="min-w-44">
                        <Entrada
                          id={idNombre}
                          aria-label={`Nombre del participante ${String(i + 1)}`}
                          maxLength={MAXIMO_NOMBRE}
                          error={mensajeDe(errores.nombre)}
                          {...register(`participantes.${i}.nombre`)}
                        />
                        <ErrorDeCampo id={idNombre} mensaje={mensajeDe(errores.nombre)} />
                      </td>
                      <td className="min-w-44">
                        <Entrada
                          id={idProfesion}
                          aria-label={`Profesión del participante ${String(i + 1)} (opcional)`}
                          maxLength={MAXIMO_PROFESION}
                          error={mensajeDe(errores.profesion)}
                          {...register(`participantes.${i}.profesion`)}
                        />
                        <ErrorDeCampo id={idProfesion} mensaje={mensajeDe(errores.profesion)} />
                      </td>
                      <td className="min-w-40">
                        <Entrada
                          id={idCargo}
                          aria-label={`Cargo del participante ${String(i + 1)}`}
                          maxLength={MAXIMO_CARGO}
                          aria-required={exige}
                          error={mensajeDe(errores.cargo)}
                          {...register(`participantes.${i}.cargo`)}
                        />
                        <ErrorDeCampo id={idCargo} mensaje={mensajeDe(errores.cargo)} />
                      </td>
                      <td className="min-w-40">
                        <Entrada
                          id={idOrganizacion}
                          aria-label={`Organización del participante ${String(i + 1)}`}
                          maxLength={MAXIMO_ORGANIZACION}
                          aria-required={exige}
                          error={mensajeDe(errores.organizacion)}
                          {...register(`participantes.${i}.organizacion`)}
                        />
                        <ErrorDeCampo id={idOrganizacion} mensaje={mensajeDe(errores.organizacion)} />
                      </td>
                      <td className="min-w-44">
                        <Selector
                          id={idVinculo}
                          aria-label={`Tipo de vínculo del participante ${String(i + 1)}`}
                          error={mensajeDe(errores.tipoVinculo)}
                          {...register(`participantes.${i}.tipoVinculo`)}
                        >
                          <option value="">Selecciona</option>
                          {TIPOS_VINCULO.map((tipo) => (
                            <option key={tipo} value={tipo}>
                              {ETIQUETAS_VINCULO[tipo]}
                            </option>
                          ))}
                        </Selector>
                        <ErrorDeCampo id={idVinculo} mensaje={mensajeDe(errores.tipoVinculo)} />
                      </td>
                      <td className="pt-0.5">
                        <Boton
                          variante="icono"
                          aria-label={`Quitar al participante ${String(i + 1)}`}
                          disabled={filas.fields.length === 1}
                          onClick={() => {
                            filas.remove(i);
                          }}
                        >
                          <Icono nombre="x" />
                        </Boton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>

        <Tarjeta className="grid gap-4">
          <h2 className="flex items-center gap-2.5 text-base font-bold text-navy">
            <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-navy text-xs text-white">3</span>
            Acta y fotos
          </h2>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-semibold text-navy">Acta de la reunión</span>
            {acta !== null ? (
              <ul className="grid gap-1.5">
                <FilaArchivo
                  archivo={acta}
                  {...(errorActa !== null ? { error: errorActa } : {})}
                  alQuitar={() => {
                    setActa(null);
                    setErrorActa(null);
                  }}
                />
              </ul>
            ) : (
              <>
                <ZonaArchivo
                  id="acta"
                  etiqueta="Acta de la reunión"
                  texto="Arrastra el acta aquí o"
                  ayuda="PDF obligatorio, hasta 20 MB."
                  accept=".pdf,application/pdf"
                  alRecibir={recibirActa}
                />
                {errorActa !== null && <p className="text-[12.5px] font-medium text-error">{errorActa}</p>}
              </>
            )}
          </div>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-semibold text-navy">
              Fotos de la reunión <span className="font-normal text-texto-2">(opcionales)</span>
            </span>
            <ZonaArchivo
              id="fotos"
              etiqueta="Fotos de la reunión"
              texto="Arrastra fotos aquí o"
              ayuda="JPG o PNG, hasta 10 fotos de 20 MB cada una."
              multiple
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              alRecibir={recibirFotos}
            />
            {fotos.length > 0 && (
              <ul className="grid gap-1.5">
                {fotos.map((foto, i) => (
                  <FilaArchivo
                    key={`${foto.name}-${String(i)}`}
                    archivo={foto}
                    alQuitar={() => {
                      setFotos(fotos.filter((_, j) => j !== i));
                    }}
                  />
                ))}
              </ul>
            )}
            {errorFotos !== null && <p className="text-[12.5px] font-medium text-error">{errorFotos}</p>}
          </div>
        </Tarjeta>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link to="/reuniones" className={clasesBoton({ variante: 'secundario' })}>
            Cancelar
          </Link>
          <Boton type="submit" disabled={guardar.isPending}>
            {guardar.isPending ? 'Guardando' : 'Guardar reunión'}
          </Boton>
        </div>
      </form>
    </section>
  );
}

export function PaginaNuevaReunion() {
  const { data: usuario } = useSesion();
  const catalogos = useQuery({ queryKey: ['catalogos'], queryFn: obtenerCatalogos, enabled: usuario?.puedeCrear === true });
  // Se respeta el permiso aunque alguien escriba la URL a mano; la API es la que lo hace cumplir de verdad.
  if (usuario?.puedeCrear === false) {
    return (
      <EnConstruccion titulo="Nueva reunión">
        <Aviso tipo="neutro" titulo="Solo consulta">
          Tu perfil es de consulta: puedes revisar las reuniones, pero no registrar nuevas.
        </Aviso>
      </EnConstruccion>
    );
  }
  if (usuario === undefined || catalogos.data === undefined) {
    return (
      <EnConstruccion titulo="Nueva reunión">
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
  return <FormularioReunion usuario={usuario} catalogos={catalogos.data} />;
}
