import { MENSAJE_LIMITE_POR_IP } from '../src/acceso/limite-por-ip.guard';
import {
  CLAVE_PRUEBAS,
  MINUTO,
  conMigrador,
  cookiesDe,
  crearUsuario,
  ingresar,
  levantarApp,
  pedir,
  sesionDe,
  type AppDePruebas,
  type Respuesta,
  type RolPrueba,
  type Sesion,
  type UsuarioPrueba,
} from './ayudas/acceso';

// Una frase de varias palabras, como sugiere la pantalla: cumple los 15 caracteres sin reglas de composición.
const CLAVE_NUEVA = 'una frase larga de prueba';

interface FilaUsuario {
  hash_contrasena: string;
  intentos_fallidos: number;
  bloqueado_hasta: Date | null;
  ultimo_fallo_en: Date | null;
}

function filaDe(usuarioId: string): Promise<FilaUsuario> {
  return conMigrador(async (c) => {
    const { rows } = await c.query<FilaUsuario>('SELECT hash_contrasena, intentos_fallidos, bloqueado_hasta, ultimo_fallo_en FROM usuario WHERE id = $1', [usuarioId]);
    const fila = rows[0];
    if (fila === undefined) throw new Error('No existe el usuario');
    return fila;
  });
}

function sesionesActivas(usuarioId: string): Promise<string[]> {
  return conMigrador(async (c) => (await c.query<{ familia: string }>('SELECT familia FROM refresh_token WHERE usuario_id = $1 AND revocado_en IS NULL', [usuarioId])).rows.map((f) => f.familia));
}

// El idPeticion cambia en cada respuesta: se compara todo lo demás.
function sinIdPeticion(r: Respuesta): Record<string, unknown> {
  return Object.fromEntries(Object.entries(r.cuerpo as Record<string, unknown>).filter(([clave]) => clave !== 'idPeticion'));
}

function errorDeCampo(campo: string, mensaje: string): Record<string, unknown> {
  return { statusCode: 400, message: 'La solicitud tiene datos inválidos', errores: [{ campo, mensaje }] };
}

describe('POST /api/acceso/cambiar-clave (e2e contra PostgreSQL real)', () => {
  let ctx: AppDePruebas;

  beforeAll(async () => {
    ctx = await levantarApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const cambiar = (sesion: Sesion, cuerpo: unknown, ip?: string): Promise<Respuesta> =>
    pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cookies: cookiesDe(sesion), cuerpo, ip });

  const conSesion = async (rol: RolPrueba = 'DIRECTOR_CARRERA'): Promise<{ usuario: UsuarioPrueba; sesion: Sesion }> => {
    const usuario = await crearUsuario(rol);
    const r = await ingresar(ctx.url, usuario);
    expect(r.estado).toBe(200);
    return { usuario, sesion: sesionDe(r) };
  };

  describe('cambio correcto', () => {
    it.each<RolPrueba>(['DIRECTOR_SECTORIAL', 'DIRECTOR_CARRERA', 'ASEGURAMIENTO_CALIDAD'])(
      '%s: responde 204 sin cuerpo y guarda un hash argon2id nuevo; entra con la nueva y ya no con la anterior',
      async (rol) => {
        const { usuario, sesion } = await conSesion(rol);
        const antes = await filaDe(usuario.id);

        const r = await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA });

        expect(r.estado).toBe(204);
        expect(r.cuerpo).toBeUndefined();
        const despues = await filaDe(usuario.id);
        expect(despues.hash_contrasena).not.toBe(antes.hash_contrasena);
        expect(despues.hash_contrasena.startsWith('$argon2id$')).toBe(true);
        expect(despues.hash_contrasena).not.toContain(CLAVE_NUEVA);
        expect((await ingresar(ctx.url, usuario, CLAVE_PRUEBAS)).estado).toBe(401);
        expect((await ingresar(ctx.url, usuario, CLAVE_NUEVA)).estado).toBe(200);
      },
    );

    it('cierra las demás sesiones de la cuenta y mantiene viva la que hizo el cambio', async () => {
      const { usuario, sesion } = await conSesion();
      const otra = sesionDe(await ingresar(ctx.url, usuario));
      const ajeno = await conSesion();
      expect(await sesionesActivas(usuario.id)).toHaveLength(2);

      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA })).estado).toBe(204);

      expect(await sesionesActivas(usuario.id)).toHaveLength(1);
      // La otra sesión cae de inmediato, con su JWT vigente y con su refresh token.
      expect((await pedir(ctx.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(otra) })).estado).toBe(401);
      expect((await pedir(ctx.url, 'POST', '/api/acceso/renovar', { cookies: cookiesDe(otra) })).estado).toBe(401);
      // La sesión que hizo el cambio sigue sirviendo y se puede renovar.
      expect((await pedir(ctx.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesion) })).estado).toBe(200);
      expect((await pedir(ctx.url, 'POST', '/api/acceso/renovar', { cookies: cookiesDe(sesion) })).estado).toBe(204);
      // Las sesiones de otras cuentas no se tocan.
      expect(await sesionesActivas(ajeno.usuario.id)).toHaveLength(1);
    });

    it('limpia los intentos fallidos que había', async () => {
      const { usuario, sesion } = await conSesion();
      await ingresar(ctx.url, usuario, 'incorrecta');
      await ingresar(ctx.url, usuario, 'incorrecta');
      expect((await filaDe(usuario.id)).intentos_fallidos).toBe(2);

      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA })).estado).toBe(204);

      expect(await filaDe(usuario.id)).toMatchObject({ intentos_fallidos: 0, bloqueado_hasta: null, ultimo_fallo_en: null });
    });

    it('acepta exactamente 15 y exactamente 256 caracteres', async () => {
      const { sesion } = await conSesion();
      const quince = 'q'.repeat(15);
      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: quince })).estado).toBe(204);
      expect((await cambiar(sesion, { claveActual: quince, claveNueva: 'd'.repeat(256) })).estado).toBe(204);
    });
  });

  describe('errores por campo', () => {
    it('sin la contraseña actual pide escribirla y no cuenta un intento', async () => {
      const { usuario, sesion } = await conSesion();
      for (const cuerpo of [{ claveActual: '', claveNueva: CLAVE_NUEVA }, { claveNueva: CLAVE_NUEVA }]) {
        const r = await cambiar(sesion, cuerpo);
        expect(r.estado).toBe(400);
        expect(sinIdPeticion(r)).toEqual(errorDeCampo('claveActual', 'Escribe tu contraseña actual.'));
        expect(r.cabeceras.get('x-request-id')).toBe((r.cuerpo as { idPeticion: string }).idPeticion);
      }
      expect((await filaDe(usuario.id)).intentos_fallidos).toBe(0);
    });

    it('con la contraseña actual equivocada responde en el campo, cuenta el intento y no cambia nada', async () => {
      const { usuario, sesion } = await conSesion();
      const antes = await filaDe(usuario.id);

      const r = await cambiar(sesion, { claveActual: 'equivocada', claveNueva: CLAVE_NUEVA });

      expect(r.estado).toBe(400);
      expect(sinIdPeticion(r)).toEqual(errorDeCampo('claveActual', 'La contraseña actual no es correcta.'));
      const despues = await filaDe(usuario.id);
      expect(despues.hash_contrasena).toBe(antes.hash_contrasena);
      expect(despues.intentos_fallidos).toBe(1);
      expect(despues.ultimo_fallo_en).toEqual(ctx.reloj.ahora());
      expect(await sesionesActivas(usuario.id)).toHaveLength(1);
    });

    it.each([
      ['menos de 15 caracteres', 'c'.repeat(14), 'Usa al menos 15 caracteres.'],
      ['vacía', '', 'Usa al menos 15 caracteres.'],
      ['más de 256 caracteres', 'l'.repeat(257), 'Usa como máximo 256 caracteres.'],
    ])('una contraseña nueva %s se rechaza en su campo sin contar un intento', async (_nombre, claveNueva, mensaje) => {
      const { usuario, sesion } = await conSesion();
      const r = await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva });
      expect(r.estado).toBe(400);
      expect(sinIdPeticion(r)).toEqual(errorDeCampo('claveNueva', mensaje));
      expect((await filaDe(usuario.id)).intentos_fallidos).toBe(0);
    });

    it('una contraseña nueva igual a la actual se rechaza en su campo sin contar un intento', async () => {
      const igual = 'la misma frase de siempre';
      const { usuario, sesion } = await conSesion();
      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: igual })).estado).toBe(204);
      const antes = await filaDe(usuario.id);

      const r = await cambiar(sesion, { claveActual: igual, claveNueva: igual });

      expect(r.estado).toBe(400);
      expect(sinIdPeticion(r)).toEqual(errorDeCampo('claveNueva', 'La contraseña nueva debe ser distinta de la actual.'));
      expect(await filaDe(usuario.id)).toEqual(antes);
    });

    it('una propiedad de más sigue siendo 400, con "Campo no permitido"', async () => {
      const { sesion } = await conSesion();
      const r = await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA, repetirClave: CLAVE_NUEVA });
      expect(r.estado).toBe(400);
      expect((r.cuerpo as { errores: unknown[] }).errores).toEqual([{ campo: 'repetirClave', mensaje: 'Campo no permitido' }]);
    });
  });

  describe('intentos fallidos y bloqueo', () => {
    const bloqueoEsperado = (): Record<string, unknown> => ({
      statusCode: 429,
      message: 'Cuenta bloqueada por intentos fallidos',
      bloqueadoHasta: new Date(ctx.reloj.ahora().getTime() + 15 * MINUTO).toISOString(),
    });

    it('al quinto fallo bloquea 15 minutos y responde igual que el ingreso con la cuenta bloqueada', async () => {
      const { usuario, sesion } = await conSesion();
      const hashAntes = (await filaDe(usuario.id)).hash_contrasena;
      const estados: number[] = [];
      for (let i = 0; i < 4; i++) estados.push((await cambiar(sesion, { claveActual: 'equivocada', claveNueva: CLAVE_NUEVA })).estado);
      expect(estados).toEqual([400, 400, 400, 400]);

      const quinto = await cambiar(sesion, { claveActual: 'equivocada', claveNueva: CLAVE_NUEVA });
      expect(quinto.estado).toBe(429);
      expect(sinIdPeticion(quinto)).toEqual(bloqueoEsperado());
      expect(quinto.cabeceras.get('retry-after')).toBe('900');

      // Mientras dure el bloqueo, ni la contraseña correcta sirve: ni aquí ni en el ingreso, y con la misma respuesta.
      const conLaCorrecta = await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA });
      const delIngreso = await ingresar(ctx.url, usuario);
      expect(conLaCorrecta.estado).toBe(429);
      expect(sinIdPeticion(conLaCorrecta)).toEqual(sinIdPeticion(delIngreso));
      expect(conLaCorrecta.cabeceras.get('retry-after')).toBe(delIngreso.cabeceras.get('retry-after'));
      expect((await filaDe(usuario.id)).hash_contrasena).toBe(hashAntes);

      // A los 15 minutos la sesión también venció por inactividad: se vuelve a entrar con la contraseña de siempre.
      ctx.reloj.avanzar(15 * MINUTO + 1_000);
      const nueva = sesionDe(await ingresar(ctx.url, usuario));
      expect((await cambiar(nueva, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA })).estado).toBe(204);
      expect((await ingresar(ctx.url, usuario, CLAVE_NUEVA)).estado).toBe(200);
    });

    it('los fallos del cambio y los del ingreso comparten el contador: el ingreso sigue con 3, 2, 1 y bloquea', async () => {
      const { usuario, sesion } = await conSesion();
      expect((await cambiar(sesion, { claveActual: 'equivocada', claveNueva: CLAVE_NUEVA })).estado).toBe(400);

      const respuestas: Record<string, unknown>[] = [];
      for (let i = 0; i < 3; i++) respuestas.push(sinIdPeticion(await ingresar(ctx.url, usuario, 'equivocada')));
      expect(respuestas).toEqual([3, 2, 1].map((intentosRestantes) => ({ statusCode: 401, message: 'Correo o contraseña incorrectos', intentosRestantes })));

      const quinto = await ingresar(ctx.url, usuario, 'equivocada');
      expect(quinto.estado).toBe(429);
      expect(sinIdPeticion(quinto)).toEqual(bloqueoEsperado());
      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA })).estado).toBe(429);
    });
  });

  describe('acceso a la ruta', () => {
    it('sin sesión responde 401 y no toca la cuenta', async () => {
      const r = await pedir(ctx.url, 'POST', '/api/acceso/cambiar-clave', { cuerpo: { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA } });
      expect(r.estado).toBe(401);
    });

    it('con una sesión ya cerrada responde 401', async () => {
      const { sesion } = await conSesion();
      await pedir(ctx.url, 'POST', '/api/acceso/salir', { cookies: cookiesDe(sesion) });
      expect((await cambiar(sesion, { claveActual: CLAVE_PRUEBAS, claveNueva: CLAVE_NUEVA })).estado).toBe(401);
    });

    it('usa el mismo límite por IP que el ingreso: la petición 21 en 15 minutos recibe 429 con su propio mensaje', async () => {
      const { sesion } = await conSesion();
      const ip = '198.51.100.77';
      const estados: number[] = [];
      // Cuerpos vacíos: el límite corre antes de validar, así que cuentan sin gastar hashes ni intentos de la cuenta.
      for (let i = 0; i < 20; i++) estados.push((await cambiar(sesion, {}, ip)).estado);
      expect(estados).toEqual(Array<number>(20).fill(400));

      const excedida = await cambiar(sesion, {}, ip);
      expect(excedida.estado).toBe(429);
      expect(excedida.cuerpo).toMatchObject({ statusCode: 429, message: MENSAJE_LIMITE_POR_IP });
      expect(excedida.cuerpo).not.toHaveProperty('bloqueadoHasta');
      expect((await cambiar(sesion, {}, '198.51.100.78')).estado).toBe(400);
    }, 30_000);
  });
});
