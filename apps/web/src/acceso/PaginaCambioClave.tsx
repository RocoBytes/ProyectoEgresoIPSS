import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente';
import { traducirErrorApi } from '../comun/errores-api';
import { useToast } from '../comun/Toasts';
import { esquemaCambioClave, type ValoresCambioClave } from './esquemaCambioClave';
import { formatoHora } from './formatoHora';
import { cambiarClave } from './sesion';
import { VistaCambioClave, type AvisoCambioClave } from './VistaCambioClave';

type CampoApi = 'claveActual' | 'claveNueva';

function esCampoApi(campo: string): campo is CampoApi {
  return campo === 'claveActual' || campo === 'claveNueva';
}

/** El 429 trae `bloqueadoHasta` si es la cuenta bloqueada; sin él es el límite por IP, con su propio mensaje. */
function avisoDeLimite(error: ErrorApi): AvisoCambioClave {
  const cuerpo = error.cuerpo;
  const texto = typeof cuerpo === 'object' && cuerpo !== null && 'bloqueadoHasta' in cuerpo ? cuerpo.bloqueadoHasta : undefined;
  const hasta = typeof texto === 'string' ? Date.parse(texto) : NaN;
  if (Number.isNaN(hasta)) return { tipo: 'alerta', titulo: error.message };
  return {
    tipo: 'alerta',
    titulo: 'Cuenta bloqueada por intentos fallidos',
    contenido: `Podrás intentar de nuevo a las ${formatoHora.format(new Date(hasta))}.`,
  };
}

/** Contenedor: formulario y llamada a la API; la vista solo dibuja. */
export function PaginaCambioClave() {
  const navegar = useNavigate();
  const mostrarToast = useToast();
  const [aviso, setAviso] = useState<AvisoCambioClave | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<ValoresCambioClave>({
    resolver: zodResolver(esquemaCambioClave),
    defaultValues: { claveActual: '', claveNueva: '', repetirClave: '' },
  });

  const mutacion = useMutation({
    mutationFn: cambiarClave,
    onSuccess: () => {
      mostrarToast('Tu contraseña quedó cambiada.');
      void navegar('/', { replace: true });
    },
    onError: (error) => {
      if (error instanceof ErrorApi && error.estado === 429) {
        setAviso(avisoDeLimite(error));
        return;
      }
      // La API es la autoridad: sus errores 400 van junto a cada campo, con el foco en el primero.
      const delCampo = Object.entries(traducirErrorApi(error).campos).filter((entrada): entrada is [CampoApi, string] => esCampoApi(entrada[0]));
      const primero = delCampo[0];
      if (primero !== undefined) {
        for (const [campo, mensaje] of delCampo) setError(campo, { type: 'servidor', message: mensaje });
        setFocus(primero[0]);
        return;
      }
      setAviso({ tipo: 'error', titulo: 'No pudimos cambiar la contraseña', contenido: 'Intenta de nuevo en unos minutos.' });
    },
  });

  // La repetición se queda en la web: la API no la recibe (y rechazaría un campo de más).
  const enviar = handleSubmit(({ claveActual, claveNueva }) => {
    mutacion.mutate({ claveActual, claveNueva });
  });

  const alEnviar = (evento: FormEvent<HTMLFormElement>) => {
    setAviso(null);
    void enviar(evento);
  };

  return <VistaCambioClave registrar={register} errores={errors} alEnviar={alEnviar} enviando={mutacion.isPending} aviso={aviso} />;
}
