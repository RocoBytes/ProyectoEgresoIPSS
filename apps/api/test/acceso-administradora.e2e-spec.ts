import { randomUUID } from 'node:crypto';
import type { UsuarioActual } from '@ipss/shared';
import { CLAVE_PRUEBAS, cookiesDe, crearSector, crearUsuario, ingresar, levantarApp, pedir, sesionDe, type AppDePruebas, type RolPrueba } from './ayudas/acceso';

const CLAVE_NUEVA = 'una frase larga elegida por la administradora';

// La administración es un permiso aparte del rol (ADR 0028): una cuenta sin rol solo administra cuentas,
// y una con rol suma ese permiso a lo que su rol ya le daba.
describe('administradoras: permiso aparte del rol (e2e contra PostgreSQL real)', () => {
  let ctx: AppDePruebas;

  beforeAll(async () => {
    ctx = await levantarApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  async function cookiesDeNueva(rol: RolPrueba | null, opciones: { administrador?: boolean; sectores?: string[] } = {}): Promise<Record<string, string>> {
    const usuario = await crearUsuario(rol, opciones);
    const respuesta = await ingresar(ctx.url, usuario);
    expect(respuesta.estado).toBe(200);
    return cookiesDe(sesionDe(respuesta));
  }

  it('una administradora sin rol ingresa y su perfil no trae rol ni alcance', async () => {
    const cookies = await cookiesDeNueva(null, { administrador: true });
    const r = await pedir<UsuarioActual>(ctx.url, 'GET', '/api/acceso/yo', { cookies });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({
      rol: null,
      etiquetaRol: null,
      esAdministrador: true,
      puedeCrear: false,
      alcance: { descripcion: 'Sin rol de trabajo', sectores: [], carreras: [] },
    });
  });

  it('una administradora sin rol puede cambiar su clave', async () => {
    const cookies = await cookiesDeNueva(null, { administrador: true });
    const r = await pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cookies, cuerpo: { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA } });
    expect(r.estado).toBe(204);
  });

  it('una administradora sin rol no llega a ninguna ruta de negocio', async () => {
    const cookies = await cookiesDeNueva(null, { administrador: true });
    const rutas = ['/api/reportes/panel', '/api/registros', '/api/reuniones', '/api/mallas', '/api/catalogos'];
    const estados = await Promise.all(rutas.map(async (ruta) => [ruta, (await pedir(ctx.url, 'GET', ruta, { cookies })).estado] as const));
    expect(estados).toEqual(rutas.map((ruta) => [ruta, 403]));
  });

  it('una administradora con rol accede a lo que su rol permite', async () => {
    const sector = await crearSector(`Sector administradora ${randomUUID()}`);
    const cookies = await cookiesDeNueva('DIRECTOR_SECTORIAL', { administrador: true, sectores: [sector] });
    const yo = await pedir<UsuarioActual>(ctx.url, 'GET', '/api/acceso/yo', { cookies });
    expect(yo.cuerpo).toMatchObject({ rol: 'DIRECTOR_SECTORIAL', esAdministrador: true, puedeCrear: true });
    expect((await pedir(ctx.url, 'GET', '/api/reportes/panel', { cookies })).estado).toBe(200);
  });

  it('una cuenta que no administra tiene el permiso en falso', async () => {
    const cookies = await cookiesDeNueva('ASEGURAMIENTO_CALIDAD');
    const yo = await pedir<UsuarioActual>(ctx.url, 'GET', '/api/acceso/yo', { cookies });
    expect(yo.cuerpo).toMatchObject({ rol: 'ASEGURAMIENTO_CALIDAD', esAdministrador: false });
  });
});
