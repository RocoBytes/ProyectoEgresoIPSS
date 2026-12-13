import type { ReactNode } from 'react';
import { Marca } from '../comun/Logo';

function FichaDeMuestra() {
  return (
    <div
      aria-hidden="true"
      className="grid max-w-[400px] gap-3.5 rounded-r border border-linea-navy bg-navy-2 px-5 py-[18px] shadow-sombra-2 max-[900px]:hidden"
    >
      <div className="flex items-center justify-between gap-2.5">
        <span className="inline-block whitespace-nowrap rounded-xs border border-linea-navy bg-navy-3 px-[7px] py-0.5 font-mono text-[12.5px] leading-normal text-oro">
          R-2026-012
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-azul-borde bg-azul-claro px-2.5 py-[3px] text-xs font-bold text-azul-osc">
          <i className="size-1.5 rounded-full bg-current" />
          Abierto
        </span>
      </div>
      <div>
        <b className="block text-[14.5px]">Ingeniería en Informática</b>
        <span className="text-[12.5px] text-sobre-navy-2">Asignatura · Gestión de Proyectos</span>
      </div>
      <ol className="pista-ficha">
        <li className="hecho sig">
          <b>Sesión</b>
          <span className="det">22-10-2026 · Reunión con docentes</span>
        </li>
        <li className="hecho">
          <b>Registro</b>
          <span className="det">23-10-2026 · con el acta como origen</span>
        </li>
        <li>
          <b>Compromiso</b>
          <span className="det">Fecha acordada para el cambio</span>
        </li>
        <li>
          <b>Cierre</b>
          <span className="det">Fecha efectiva y evidencia</span>
        </li>
      </ol>
    </div>
  );
}

/**
 * Marco de las pantallas que van fuera del menú lateral: la marca a la izquierda y el formulario
 * a la derecha. Lo comparten el ingreso y el cambio de contraseña para que se vean iguales.
 */
export function MarcoAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-[minmax(0,11fr)_minmax(0,10fr)] max-[900px]:grid-cols-1 max-[900px]:grid-rows-[auto_1fr]">
      <section className="acceso-marca relative flex flex-col justify-between gap-8 overflow-hidden bg-navy py-10 pr-12 pb-8 pl-12 text-white max-[900px]:gap-[18px] max-[900px]:px-5 max-[900px]:py-6 *:relative *:z-[1]">
        <Marca tamano={40} />
        <div>
          <p className="max-w-[15ch] text-[32px] leading-[1.16] font-bold tracking-[-0.015em] text-balance max-[900px]:max-w-[24ch] max-[900px]:text-[22px]">
            Cada cambio curricular, trazado <em className="text-oro not-italic">del acta a la evidencia</em>
          </p>
          <p className="mt-3.5 max-w-[44ch] text-[14.5px] text-sobre-navy-2">
            Registra las sesiones con docentes, empresas y titulados, los cambios comprometidos en cada carrera y el
            cierre de cada uno con su respaldo.
          </p>
        </div>
        <FichaDeMuestra />
        <p className="text-xs text-sobre-navy-3 max-[900px]:hidden">Versión 1.0</p>
      </section>

      <section className="flex items-center justify-center bg-superficie px-6 py-10 max-[900px]:items-start max-[900px]:px-5 max-[900px]:pt-7 max-[900px]:pb-10">
        <div className="grid w-full max-w-[380px] gap-[22px]">{children}</div>
      </section>
    </div>
  );
}
