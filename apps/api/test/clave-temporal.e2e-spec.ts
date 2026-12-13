import { Controller, Get } from '@nestjs/common';
import type { RespuestaCambioClavePendiente, UsuarioActual } from '@ipss/shared';
import { AdmiteClaveTemporal, Roles, TODOS_LOS_ROLES } from '../src/acceso/roles';
import {
  CLAVE_PRUEBAS,
  conMigrador,
  cookiesDe,
  crearUsuario,
  ingresar,
  levantarApp,
  pedir,
  sesionDe,
  type AppDePruebas,
  type RolPrueba,
  type Sesion,
  type UsuarioPrueba,
} from './ayudas/acceso';

// Controlador solo de pruebas: una ruta nueva queda bloqueada por defecto y solo la abre el decorador.
@Controller('pruebas-clave-temporal')
class ControladorClaveTemporal {
  @Roles(...TODOS_LOS_ROLES)
  @Get('nueva')
  nueva(): { ok: true } {
    return { ok: true };
  }

  @AdmiteClaveTemporal()
  @Roles(...TODOS_LOS_ROLES)
  @Get('admitida')
  admitida(): { ok: true } {
    return { ok: true };
  }
}

const CLAVE_NUEVA = 'una frase larga elegida por mí';

const PENDIENTE: Omit<RespuestaCambioClavePendiente, 'idPeticion'> = {
  statusCode: 403,
  message: 'Debes cambiar tu contraseña temporal antes de continuar.',
  codigo: 'CAMBIO_DE_CLAVE_PENDIENTE',
};

function marcar(usuarioId: string, valor = true): Promise<unknown> {
  return conMigrador((c) => c.query('UPDATE usuario SET debe_cambiar_clave = $2 WHERE id = $1', [usuarioId, valor]));
}

function marcaDe(usuarioId: string): Promise<boolean | undefined> {
  return conMigrador(async (c) => (await c.query<{ debe_cambiar_clave: boolean }>('SELECT debe_cambiar_clave FROM usuario WHERE id = $1', [usuarioId])).rows[0]?.debe_cambiar_clave);
}

describe('cuenta con clave temporal: cambio de contraseña obligatorio (e2e contra PostgreSQL real)', () => {
  let ctx: AppDePruebas;

  beforeAll(async () => {
    ctx = await levantarApp([ControladorClaveTemporal]);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const conSesion = async (opciones: { marcada: boolean; rol?: RolPrueba }): Promise<{ usuario: UsuarioPrueba; sesion: Sesion }> => {
    const usuario = await crearUsuario(opciones.rol ?? 'DIRECTOR_CARRERA');
    if (opciones.marcada) await marcar(usuario.id);
    const r = await ingresar(ctx.url, usuario);
    expect(r.estado).toBe(200);
    return { usuario, sesion: sesionDe(r) };
  };

  // Una ruta de cada módulo con sesión, incluida una escritura: el 403 llega antes que la validación del cuerpo.
  const RUTAS_BLOQUEADAS: ReadonlyArray<['GET' | 'POST', string, unknown?]> = [
    ['GET', '/api/catalogos'],
    ['GET', '/api/registros'],
    ['GET', '/api/reportes/panel'],
    ['GET', '/api/reuniones'],
    ['POST', '/api/ajustes', {}],
    ['GET', '/api/pruebas-clave-temporal/nueva'],
  ];

  it.each<RolPrueba>(['DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA', 'ASEGURAMIENTO_CALIDAD'])(
    '%s marcado: toda ruta con sesión responde 403 con el mensaje y el código, y el id de la petición',
    async (rol) => {
      const { sesion } = await conSesion({ marcada: true, rol });
      for (const [metodo, ruta, cuerpo] of RUTAS_BLOQUEADAS) {
        const r = await pedir<Record<string, unknown>>(ctx.url, metodo, ruta, { cookies: cookiesDe(sesion), cuerpo });
        expect([ruta, r.estado]).toEqual([ruta, 403]);
        expect(r.cuerpo).toEqual({ ...PENDIENTE, idPeticion: r.cabeceras.get('x-request-id') });
      }
    },
  );

  it('marcado: el ingreso responde 200 y avisa que debe cambiarla; /yo también', async () => {
    const usuario = await crearUsuario('DIRECTOR_CARRERA');
    await marcar(usuario.id);
    const r = await ingresar(ctx.url, usuario);
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ id: usuario.id, debeCambiarClave: true } satisfies Partial<UsuarioActual>);

    const yo = await pedir<UsuarioActual>(ctx.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesionDe(r)) });
    expect(yo.estado).toBe(200);
    expect(yo.cuerpo).toMatchObject({ id: usuario.id, rol: 'DIRECTOR_CARRERA', debeCambiarClave: true });
  });

  it('marcado: renovar, salir y /salud siguen respondiendo', async () => {
    const { sesion } = await conSesion({ marcada: true });
    expect((await pedir(ctx.url, 'GET', '/api/salud')).estado).toBe(200);
    const renovada = await pedir(ctx.url, 'POST', '/api/acceso/renovar', { cookies: cookiesDe(sesion) });
    expect(renovada.estado).toBe(204);
    expect((await pedir(ctx.url, 'POST', '/api/acceso/salir', { cookies: cookiesDe(sesionDe(renovada)) })).estado).toBe(204);
  });

  it('una ruta nueva queda bloqueada por defecto; solo la abre @AdmiteClaveTemporal()', async () => {
    const { sesion } = await conSesion({ marcada: true });
    expect((await pedir(ctx.url, 'GET', '/api/pruebas-clave-temporal/nueva', { cookies: cookiesDe(sesion) })).estado).toBe(403);
    expect((await pedir(ctx.url, 'GET', '/api/pruebas-clave-temporal/admitida', { cookies: cookiesDe(sesion) })).estado).toBe(200);
  });

  it('cambiar la clave quita la marca: /yo lo informa y las demás rutas vuelven a responder', async () => {
    const { usuario, sesion } = await conSesion({ marcada: true });

    const r = await pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cookies: cookiesDe(sesion), cuerpo: { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA } });

    expect(r.estado).toBe(204);
    expect(await marcaDe(usuario.id)).toBe(false);
    expect((await pedir(ctx.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesion) })).cuerpo).toMatchObject({ debeCambiarClave: false });
    expect((await pedir(ctx.url, 'GET', '/api/catalogos', { cookies: cookiesDe(sesion) })).estado).toBe(200);
  });

  it('un cambio rechazado no quita la marca', async () => {
    const { usuario, sesion } = await conSesion({ marcada: true });

    const incorrecta = await pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cookies: cookiesDe(sesion), cuerpo: { claveActual: 'no es la clave actual', claveNueva: CLAVE_NUEVA } });
    const igual = await pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cookies: cookiesDe(sesion), cuerpo: { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_PRUEBAS } });

    expect([incorrecta.estado, igual.estado]).toEqual([400, 400]);
    expect(await marcaDe(usuario.id)).toBe(true);
    expect((await pedir(ctx.url, 'GET', '/api/catalogos', { cookies: cookiesDe(sesion) })).estado).toBe(403);
  });

  it('la marca rige en la petición siguiente, con el mismo JWT', async () => {
    const { usuario, sesion } = await conSesion({ marcada: false });
    expect((await pedir(ctx.url, 'GET', '/api/catalogos', { cookies: cookiesDe(sesion) })).estado).toBe(200);
    await marcar(usuario.id);
    expect((await pedir(ctx.url, 'GET', '/api/catalogos', { cookies: cookiesDe(sesion) })).estado).toBe(403);
    await marcar(usuario.id, false);
    expect((await pedir(ctx.url, 'GET', '/api/catalogos', { cookies: cookiesDe(sesion) })).estado).toBe(200);
  });

  it('sin marca, todo sigue igual: las rutas responden y /yo informa debeCambiarClave en false', async () => {
    const { sesion } = await conSesion({ marcada: false });
    for (const ruta of ['/api/catalogos', '/api/registros', '/api/reportes/panel', '/api/reuniones', '/api/pruebas-clave-temporal/nueva']) {
      expect([ruta, (await pedir(ctx.url, 'GET', ruta, { cookies: cookiesDe(sesion) })).estado]).toEqual([ruta, 200]);
    }
    expect((await pedir(ctx.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesion) })).cuerpo).toMatchObject({ debeCambiarClave: false });
  });
});
