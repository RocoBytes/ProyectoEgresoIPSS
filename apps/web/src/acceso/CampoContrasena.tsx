import { useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Icono } from '../comun/Icono';
import { CLASE_ERROR, CLASE_INPUT } from './estilosAcceso';

interface Props {
  id: string;
  etiqueta: string;
  /** Completa el nombre del botón: «Mostrar {nombreAlternar}». Distinto por campo cuando hay varios. */
  nombreAlternar: string;
  autoComplete: 'current-password' | 'new-password';
  registro: UseFormRegisterReturn;
  error?: string;
  ayuda?: string;
}

/** Contraseña con el botón para mostrarla y el aviso de Bloq Mayús; la comparten el ingreso y el cambio de clave. */
export function CampoContrasena({ id, etiqueta, nombreAlternar, autoComplete, registro, error, ayuda }: Props) {
  const [visible, setVisible] = useState(false);
  const [mayusculas, setMayusculas] = useState(false);
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const descripcion = [ayuda !== undefined ? idAyuda : null, error !== undefined ? idError : null].filter((parte) => parte !== null).join(' ');

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="text-[12.5px] font-semibold">
        {etiqueta}
      </label>
      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          id={id}
          autoComplete={autoComplete}
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={descripcion === '' ? undefined : descripcion}
          className={`${CLASE_INPUT} pr-[46px]`}
          {...registro}
          onBlur={(evento) => {
            setMayusculas(false);
            void registro.onBlur(evento);
          }}
          onKeyDown={(evento) => {
            setMayusculas(evento.getModifierState('CapsLock'));
          }}
          onKeyUp={(evento) => {
            setMayusculas(evento.getModifierState('CapsLock'));
          }}
        />
        <button
          type="button"
          aria-label={visible ? `Ocultar ${nombreAlternar}` : `Mostrar ${nombreAlternar}`}
          aria-pressed={visible}
          onClick={() => {
            setVisible((actual) => !actual);
          }}
          className="absolute top-0.5 right-0.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-s text-texto-2 hover:bg-neutro-fondo hover:text-navy"
        >
          <Icono nombre={visible ? 'ojoNo' : 'ojo'} />
        </button>
      </div>
      {ayuda !== undefined && (
        <span id={idAyuda} className="text-xs text-texto-2">
          {ayuda}
        </span>
      )}
      {mayusculas && <span className="text-xs text-texto-2">Bloq Mayús está activado.</span>}
      {error !== undefined && (
        <span id={idError} className={CLASE_ERROR}>
          {error}
        </span>
      )}
    </div>
  );
}
