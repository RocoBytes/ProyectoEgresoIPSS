import { useState } from 'react';
import { Aviso } from '../comun/Aviso';
import { Boton } from '../comun/ui/Boton';
import { Dialogo } from '../comun/ui/Dialogo';

interface Props {
  correo: string;
  clave: string;
  alCerrar: () => void;
}

/** La clave temporal existe en claro solo en esta respuesta: se muestra una vez y la persona la cambia al ingresar (ADR 0025). */
export function DialogoClaveTemporal({ correo, clave, alCerrar }: Props) {
  const [copiada, setCopiada] = useState(false);
  return (
    <Dialogo abierto titulo="Clave temporal" alCerrar={alCerrar}>
      <div className="grid gap-4">
        <p className="text-texto-2">
          Entrega esta clave a <b className="text-navy">{correo}</b> por un canal seguro. Al ingresar deberá elegir una propia.
        </p>
        <code className="rounded-r border border-borde bg-superficie-2 px-3 py-2.5 font-mono text-[15px] tracking-wide text-navy [overflow-wrap:anywhere]">{clave}</code>
        <Aviso tipo="alerta">Esta clave no se volverá a mostrar.</Aviso>
        <div className="flex justify-end gap-3">
          <Boton
            variante="secundario"
            onClick={() => {
              void navigator.clipboard?.writeText(clave).then(() => {
                setCopiada(true);
              });
            }}
          >
            {copiada ? 'Copiada' : 'Copiar'}
          </Boton>
          <Boton onClick={alCerrar}>Listo</Boton>
        </div>
      </div>
    </Dialogo>
  );
}
