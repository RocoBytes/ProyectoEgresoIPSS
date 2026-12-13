// La hora se muestra en la zona de la institución, sin depender del equipo del usuario.
export const formatoHora = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
