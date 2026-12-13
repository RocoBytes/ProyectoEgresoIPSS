import type { FormEvent, ReactNode } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { Aviso, type TipoAviso } from '../comun/Aviso';
import { Icono } from '../comun/Icono';
import { CampoContrasena } from './CampoContrasena';
import type { ValoresIngreso } from './esquemaIngreso';
import { CLASE_BOTON_PRINCIPAL, CLASE_ERROR, CLASE_INPUT } from './estilosAcceso';
import { MarcoAcceso } from './MarcoAcceso';

export interface AvisoIngreso {
  tipo: TipoAviso;
  titulo: string;
  rol: 'alert' | 'status';
  contenido?: ReactNode;
}

interface Props {
  registrar: UseFormRegister<ValoresIngreso>;
  errores: FieldErrors<ValoresIngreso>;
  alEnviar: (evento: FormEvent<HTMLFormElement>) => void;
  enviando: boolean;
  aviso: AvisoIngreso | null;
  olvidoAbierto: boolean;
  alAlternarOlvido: () => void;
}

/** Presentacional: dibuja la pantalla de ingreso; el contenedor decide qué pasa al enviar. */
export function VistaIngreso({
  registrar,
  errores,
  alEnviar,
  enviando,
  aviso,
  olvidoAbierto,
  alAlternarOlvido,
}: Props) {
  return (
    <MarcoAcceso>
      <div>
        <h1 className="text-2xl leading-[1.2] font-bold tracking-[-0.01em] text-balance text-navy">Inicia sesión</h1>
        <p className="mt-1.5 text-texto-2">Ingresa con tu correo institucional.</p>
      </div>

      {aviso !== null && (
        <Aviso tipo={aviso.tipo} titulo={aviso.titulo} rol={aviso.rol}>
          {aviso.contenido}
        </Aviso>
      )}

      <form onSubmit={alEnviar} noValidate className="grid gap-4">
        <div className="grid min-w-0 content-start gap-1.5">
          <label htmlFor="ingreso-correo" className="text-[12.5px] font-semibold">
            Correo institucional
          </label>
          <input
            type="email"
            id="ingreso-correo"
            autoComplete="username"
            placeholder="nombre.apellido@instituto.example"
            aria-invalid={errores.correo ? true : undefined}
            aria-describedby={errores.correo ? 'ingreso-correo-error' : undefined}
            className={CLASE_INPUT}
            {...registrar('correo')}
          />
          {errores.correo?.message !== undefined && (
            <span id="ingreso-correo-error" className={CLASE_ERROR}>
              {errores.correo.message}
            </span>
          )}
        </div>

        <CampoContrasena
          id="ingreso-contrasena"
          etiqueta="Contraseña"
          nombreAlternar="contraseña"
          autoComplete="current-password"
          registro={registrar('contrasena')}
          error={errores.contrasena?.message}
        />

        <button
          type="submit"
          disabled={enviando}
          className={CLASE_BOTON_PRINCIPAL}
        >
          {enviando ? (
            <>
              <span className="giro" aria-hidden="true" />
              Verificando
            </>
          ) : (
            'Iniciar sesión'
          )}
        </button>

        <div>
          <button
            type="button"
            aria-expanded={olvidoAbierto}
            onClick={alAlternarOlvido}
            className="cursor-pointer text-left text-[12.5px] font-semibold text-azul-osc hover:underline hover:underline-offset-[3px]"
          >
            ¿Olvidaste tu contraseña?
          </button>
        </div>
        {olvidoAbierto && (
          <Aviso tipo="neutro">
            La contraseña la restablece el administrador del sistema. Escríbele desde tu correo institucional y te
            enviará una clave temporal.
          </Aviso>
        )}
      </form>

      <p className="flex items-start gap-2 border-t border-borde pt-4 text-xs text-texto-2">
        <Icono nombre="candado" />
        <span>Acceso para personal autorizado. Tras cinco intentos fallidos, la cuenta se bloquea por 15 minutos.</span>
      </p>
    </MarcoAcceso>
  );
}
