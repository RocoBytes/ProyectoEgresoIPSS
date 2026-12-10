import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DetalleRegistro, EdicionRegistro } from '@ipss/shared';
import { ErrorApi } from '../api/cliente';
import { Aviso } from '../comun/Aviso';
import { useToast } from '../comun/Toasts';
import { Boton } from '../comun/ui/Boton';
import { AreaTexto, Campo, Selector } from '../comun/ui/Campo';
import { Dialogo } from '../comun/ui/Dialogo';
import { editarRegistro } from './api';

const MINIMO_RETROALIMENTACION = 20;
const MAXIMO_RETROALIMENTACION = 1000;
const MAXIMO_RESUMEN = 300;

interface Valores {
  retroalimentacion: string;
  resumenAjuste: string;
  incorporacion: '' | 'SI' | 'NO';
}

interface Props {
  registro: DetalleRegistro;
  abierto: boolean;
  alCerrar: () => void;
}

function Contenido({ registro, alCerrar }: Omit<Props, 'abierto'>) {
  const cliente = useQueryClient();
  const toast = useToast();
  const { register, handleSubmit, setError, formState } = useForm<Valores>({
    defaultValues: {
      retroalimentacion: registro.retroalimentacion,
      resumenAjuste: registro.resumenAjuste ?? '',
      incorporacion: registro.incorporacion === null ? '' : registro.incorporacion ? 'SI' : 'NO',
    },
  });
  const guardar = useMutation({
    mutationFn: (v: Valores) => {
      const cuerpo: EdicionRegistro = {
        retroalimentacion: v.retroalimentacion.trim(),
        resumenAjuste: v.resumenAjuste.trim(),
        ...(v.incorporacion === '' ? {} : { incorporacion: v.incorporacion === 'SI' }),
      };
      return editarRegistro(registro.id, cuerpo);
    },
    onSuccess: async (respuesta) => {
      toast(respuesta.sinCambios ? 'No había cambios que guardar.' : 'Cambios guardados. Quedaron en el historial.');
      await cliente.invalidateQueries({ queryKey: ['registros'] });
      alCerrar();
    },
    onError: (error) => {
      if (error instanceof ErrorApi && error.estado === 400) {
        const cuerpo = error.cuerpo as { errores?: Array<{ campo: string; mensaje: string }> } | undefined;
        for (const { campo, mensaje } of cuerpo?.errores ?? []) {
          if (campo === 'retroalimentacion' || campo === 'resumenAjuste' || campo === 'incorporacion')
            setError(campo, { message: mensaje });
        }
      }
    },
  });
  const errorGeneral = guardar.error instanceof ErrorApi && guardar.error.estado !== 400 ? guardar.error.message : null;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        void handleSubmit((v) => {
          guardar.mutate(v);
        })(e);
      }}
    >
      <p className="text-texto-2">
        El número, la carrera y la procedencia de la información no cambian. Cada edición queda en el historial con el valor anterior.
      </p>
      <Campo id="m-retroalimentacion" etiqueta="Retroalimentación" error={formState.errors.retroalimentacion?.message}>
        <AreaTexto
          id="m-retroalimentacion"
          error={formState.errors.retroalimentacion?.message}
          {...register('retroalimentacion', {
            validate: (v) => {
              const texto = v.trim();
              if (texto.length < MINIMO_RETROALIMENTACION) return 'La retroalimentación necesita al menos 20 caracteres.';
              if (texto.length > MAXIMO_RETROALIMENTACION) return 'La retroalimentación admite como máximo 1000 caracteres.';
              return true;
            },
          })}
        />
      </Campo>
      <Campo
        id="m-resumen"
        etiqueta={
          <>
            Resumen del ajuste <span className="font-normal text-texto-2">(opcional)</span>
          </>
        }
        error={formState.errors.resumenAjuste?.message}
      >
        <AreaTexto
          id="m-resumen"
          className="min-h-20"
          error={formState.errors.resumenAjuste?.message}
          {...register('resumenAjuste', {
            validate: (v) => v.trim().length <= MAXIMO_RESUMEN || 'El resumen del ajuste admite hasta 300 caracteres.',
          })}
        />
      </Campo>
      <Campo id="m-incorporacion" etiqueta="¿La modificación se incorpora?" error={formState.errors.incorporacion?.message}>
        <Selector id="m-incorporacion" error={formState.errors.incorporacion?.message} {...register('incorporacion')}>
          <option value="">Sin definir</option>
          <option value="SI">Sí</option>
          <option value="NO">No</option>
        </Selector>
      </Campo>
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
          {guardar.isPending ? 'Guardando' : 'Guardar cambios'}
        </Boton>
      </div>
    </form>
  );
}

export function DialogoEditar({ registro, abierto, alCerrar }: Props) {
  return (
    <Dialogo abierto={abierto} titulo={`Editar el registro ${registro.correlativo}`} alCerrar={alCerrar}>
      <Contenido registro={registro} alCerrar={alCerrar} />
    </Dialogo>
  );
}
