import type { RouteObject } from 'react-router';
import { PaginaCambioClave } from './acceso/PaginaCambioClave';
import { PaginaIngreso } from './acceso/PaginaIngreso';
import { RutaConSesion } from './acceso/RutaConSesion';
import { ErrorDeRuta } from './comun/ErrorDeRuta';
import { PaginaNoEncontrada } from './comun/PaginaNoEncontrada';
import { RutaProtegida } from './comun/RutaProtegida';
import { PaginaNuevoAjuste } from './ajustes/PaginaNuevoAjuste';
import { PaginaMallas } from './mallas/PaginaMallas';
import { PaginaPanel } from './panel/PaginaPanel';
import { PaginaDetalle } from './registros/PaginaDetalle';
import { PaginaRegistros } from './registros/PaginaRegistros';
import { PaginaNuevaReunion } from './reuniones/PaginaNuevaReunion';
import { PaginaReunion } from './reuniones/PaginaReunion';
import { PaginaReuniones } from './reuniones/PaginaReuniones';
import { PaginaSalud } from './salud/PaginaSalud';
import { PaginaUsuarios } from './usuarios/PaginaUsuarios';

const errorElement = <ErrorDeRuta />;

/** Definición de rutas; main.tsx crea el enrutador y las pruebas pueden usar una memoria. */
export const rutasApp: RouteObject[] = [
  { path: '/ingresar', element: <PaginaIngreso />, errorElement },
  { path: '/estado', element: <PaginaSalud />, errorElement },
  // Exige sesión pero va fuera del menú lateral, con el estilo del ingreso (ADR 0025).
  {
    element: <RutaConSesion />,
    errorElement,
    children: [{ path: '/cambiar-clave', element: <PaginaCambioClave />, errorElement }],
  },
  {
    element: <RutaProtegida />,
    errorElement,
    children: [
      { index: true, element: <PaginaPanel />, errorElement },
      { path: 'ajustes/nuevo', element: <PaginaNuevoAjuste />, errorElement },
      { path: 'registros', element: <PaginaRegistros />, errorElement },
      { path: 'registros/:id', element: <PaginaDetalle />, errorElement },
      { path: 'mallas', element: <PaginaMallas />, errorElement },
      { path: 'reuniones', element: <PaginaReuniones />, errorElement },
      { path: 'reuniones/nueva', element: <PaginaNuevaReunion />, errorElement },
      { path: 'reuniones/:id', element: <PaginaReunion />, errorElement },
      { path: 'usuarios', element: <PaginaUsuarios />, errorElement },
      { path: '*', element: <PaginaNoEncontrada />, errorElement },
    ],
  },
];
