import type { FormEvent } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { Link } from 'react-router';
import { Aviso, type TipoAviso } from '../comun/Aviso';
import { CampoContrasena } from './CampoContrasena';
import type { ValoresCambioClave } from './esquemaCambioClave';
import { CLASE_BOTON_PRINCIPAL } from './estilosAcceso';
import { MarcoAcceso } from './MarcoAcceso';

export interface AvisoCambioClave {
  tipo: TipoAviso;
  titulo: string;
  contenido?: string;
}

interface Props {
  registrar: UseFormRegister<ValoresCambioClave>;
  errores: FieldErrors<ValoresCambioClave>;
  alEnviar: (evento: FormEvent<HTMLFormElement>) => void;
  enviando: boolean;
  aviso: AvisoCambioClave | null;
}

/** Presentacional: la pantalla de cambio de contraseña, con el mismo marco que la de ingreso. */
export function VistaCambioClave({ registrar, errores, alEnviar, enviando, aviso }: Props) {
  return (
    <MarcoAcceso>
      <h1 className="text-2xl leading-[1.2] font-bold tracking-[-0.01em] text-balance text-navy">Cambia tu contraseña</h1>

      {aviso !== null && (
        <Aviso tipo={aviso.tipo} titulo={aviso.titulo} rol="alert">
          {aviso.contenido}
        </Aviso>
      )}

      <form onSubmit={alEnviar} noValidate className="grid gap-4">
        <CampoContrasena
          id="cambio-actual"
          etiqueta="Contraseña actual"
          nombreAlternar="contraseña actual"
          autoComplete="current-password"
          registro={registrar('claveActual')}
          error={errores.claveActual?.message}
        />
        <CampoContrasena
          id="cambio-nueva"
          etiqueta="Contraseña nueva"
          nombreAlternar="contraseña nueva"
          autoComplete="new-password"
          registro={registrar('claveNueva')}
          error={errores.claveNueva?.message}
          ayuda="Al menos 15 caracteres. Una frase de varias palabras es fácil de recordar."
        />
        <CampoContrasena
          id="cambio-repetida"
          etiqueta="Repite la contraseña nueva"
          nombreAlternar="contraseña repetida"
          autoComplete="new-password"
          registro={registrar('repetirClave')}
          error={errores.repetirClave?.message}
        />

        <button type="submit" disabled={enviando} className={CLASE_BOTON_PRINCIPAL}>
          {enviando ? (
            <>
              <span className="giro" aria-hidden="true" />
              Guardando
            </>
          ) : (
            'Guardar contraseña'
          )}
        </button>

        <div>
          <Link
            to="/"
            className="text-[12.5px] font-semibold text-azul-osc hover:underline hover:underline-offset-[3px]"
          >
            Volver
          </Link>
        </div>
      </form>
    </MarcoAcceso>
  );
}
