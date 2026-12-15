import { randomUUID } from 'node:crypto';
import { type AppDePruebas, conMigrador, crearCarrera, crearSector, levantarApp, pedir, sesionDe, cookiesDe, URL_API } from './ayudas/acceso';
import { formatearListado, principal } from '../src/cli/usuarios';

describe('administración de usuarios por línea de comandos (e2e contra PostgreSQL real)', () => {
  let ap: AppDePruebas;
  let s: string;
  let sectorA: string;
  let nombreSector: string;
  let nombreCarrera: string;
  let salida: string[];
  let avisos: string[];

  const correo = (n: string): string => `${n}-${s}@ejemplo.cl`;
  const ejecutar = (...args: string[]) => principal(args, { url: URL_API, salida: (l) => salida.push(l), error: (l) => avisos.push(l) });
  const claveDe = (): string => {
    const linea = salida.find((l) => l.startsWith('Clave temporal de'));
    if (linea === undefined) throw new Error('No se mostró la clave temporal');
    return linea.slice(linea.indexOf(': ') + 2);
  };
  const ingresar = (c: string, contrasena: string) => pedir<{ message?: string }>(ap.url, 'POST', '/api/acceso/ingresar', { cuerpo: { correo: c, contrasena } });
  const fila = async (c: string) => (await conMigrador((cl) => cl.query<{ activo: boolean; intentos_fallidos: number; bloqueado_hasta: Date | null; hash_contrasena: string; debe_cambiar_clave: boolean }>('SELECT activo, intentos_fallidos, bloqueado_hasta, hash_contrasena, debe_cambiar_clave FROM usuario WHERE correo = $1', [c]))).rows[0];
  const cambiarClave = (cookies: Record<string, string>, claveActual: string) =>
    pedir(ap.url, 'POST', '/api/acceso/cambiar-clave', { cookies, cuerpo: { claveActual, claveNueva: 'una frase propia y bastante larga' } });

  beforeAll(async () => {
    ap = await levantarApp();
  });
  beforeEach(async () => {
    s = randomUUID().slice(0, 8);
    salida = [];
    avisos = [];
    nombreSector = `Sector usuarios ${s}`;
    nombreCarrera = `Carrera usuarios ${s}`;
    sectorA = await crearSector(nombreSector);
    await crearCarrera(sectorA, nombreCarrera);
  });
  afterAll(() => ap.app.close());

  it('una cuenta creada entra por la API con la clave temporal y queda con su alcance', async () => {
    expect(await ejecutar('crear', '--correo', `  ${correo('Ana').toUpperCase()} `, '--nombre', 'Ana Prueba', '--rol', 'DIRECTOR_SECTORIAL', '--sector', nombreSector.toUpperCase())).toBe(0);
    const clave = claveDe();
    expect(clave.length).toBeGreaterThanOrEqual(16);
    const r = await ingresar(correo('ana'), clave);
    expect(r.estado).toBe(200);
    const yo = await pedir<{ rol: string }>(ap.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesionDe(r)) });
    expect(yo.cuerpo).toMatchObject({ rol: 'DIRECTOR_SECTORIAL' });
    const enBd = await conMigrador((c) => c.query('SELECT 1 FROM usuario_sector us JOIN usuario u ON u.id = us.usuario_id WHERE u.correo = $1 AND us.sector_id = $2', [correo('ana'), sectorA]));
    expect(enBd.rowCount).toBe(1);
    // La clave aparece una sola vez y solo por la salida normal.
    expect(salida.filter((l) => l.includes(clave))).toHaveLength(1);
    expect(avisos.join('\n')).not.toContain(clave);
    expect(avisos.join('\n')).toContain('canal seguro');
  });

  it('crear deja la cuenta marcada: entra con la clave temporal, pero solo ve su perfil hasta cambiarla', async () => {
    expect(await ejecutar('crear', '--correo', correo('marca'), '--nombre', 'Marca', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(0);
    expect(await fila(correo('marca'))).toMatchObject({ debe_cambiar_clave: true });
    expect(avisos.join('\n')).toContain('deberá cambiarla por una propia en su primer ingreso');
    const r = await ingresar(correo('marca'), claveDe());
    expect(r.estado).toBe(200);
    const cookies = cookiesDe(sesionDe(r));
    expect((await pedir(ap.url, 'GET', '/api/acceso/yo', { cookies })).cuerpo).toMatchObject({ debeCambiarClave: true });
    expect((await pedir(ap.url, 'GET', '/api/catalogos', { cookies })).cuerpo).toMatchObject({ statusCode: 403, codigo: 'CAMBIO_DE_CLAVE_PENDIENTE' });
  });

  it('restablecer la clave vuelve a marcar una cuenta que ya había elegido la suya', async () => {
    await ejecutar('crear', '--correo', correo('remarca'), '--nombre', 'Remarca', '--rol', 'ASEGURAMIENTO_CALIDAD');
    const temporal = claveDe();
    expect((await cambiarClave(cookiesDe(sesionDe(await ingresar(correo('remarca'), temporal))), temporal)).estado).toBe(204);
    expect(await fila(correo('remarca'))).toMatchObject({ debe_cambiar_clave: false });
    salida = [];
    avisos = [];

    expect(await ejecutar('restablecer-clave', '--correo', correo('remarca'))).toBe(0);

    expect(await fila(correo('remarca'))).toMatchObject({ debe_cambiar_clave: true });
    expect(avisos.join('\n')).toContain('deberá cambiarla por una propia en su primer ingreso');
    const cookies = cookiesDe(sesionDe(await ingresar(correo('remarca'), claveDe())));
    expect((await pedir(ap.url, 'GET', '/api/acceso/yo', { cookies })).cuerpo).toMatchObject({ debeCambiarClave: true });
  });

  it('crea directores de carrera y de calidad, y cada una con su regla de alcance', async () => {
    expect(await ejecutar('crear', '--correo', correo('car'), '--nombre', 'Carla', '--rol', 'DIRECTOR_CARRERA', '--carrera', nombreCarrera)).toBe(0);
    expect(await ejecutar('crear', '--correo', correo('cal'), '--nombre', 'Paula', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(0);
    for (const args of [
      ['--rol', 'DIRECTOR_SECTORIAL'],
      ['--rol', 'DIRECTOR_SECTORIAL', '--sector', nombreSector, '--carrera', nombreCarrera],
      ['--rol', 'DIRECTOR_CARRERA'],
      ['--rol', 'DIRECTOR_CARRERA', '--sector', nombreSector],
      ['--rol', 'ASEGURAMIENTO_CALIDAD', '--sector', nombreSector],
      ['--rol', 'DIRECTOR_CARRERA', '--carrera', 'Carrera que no existe'],
      ['--rol', 'JEFE'],
    ]) {
      avisos = [];
      expect(await ejecutar('crear', '--correo', correo('x'), '--nombre', 'X', ...args)).toBe(1);
      expect(avisos).toHaveLength(1);
    }
    expect(await fila(correo('x'))).toBeUndefined();
  });

  it('rechaza un correo repetido, aunque cambien las mayúsculas, y un correo mal escrito', async () => {
    expect(await ejecutar('crear', '--correo', correo('dup'), '--nombre', 'Uno', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(0);
    avisos = [];
    expect(await ejecutar('crear', '--correo', correo('DUP'), '--nombre', 'Dos', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(1);
    expect(avisos[0]).toContain('Ya existe una cuenta');
    expect(await ejecutar('crear', '--correo', 'sin-arroba', '--nombre', 'Tres', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(1);
  });

  it('una cuenta desactivada no entra y sus sesiones quedan revocadas; al activarla vuelve a entrar', async () => {
    await ejecutar('crear', '--correo', correo('baja'), '--nombre', 'Baja', '--rol', 'ASEGURAMIENTO_CALIDAD');
    const clave = claveDe();
    const viva = await ingresar(correo('baja'), clave);
    const cookies = cookiesDe(sesionDe(viva));
    expect((await pedir(ap.url, 'GET', '/api/acceso/yo', { cookies })).estado).toBe(200);
    salida = [];
    expect(await ejecutar('desactivar', '--correo', correo('baja'))).toBe(0);
    expect(salida[0]).toContain('Sesiones cerradas: 1');
    expect((await pedir(ap.url, 'GET', '/api/acceso/yo', { cookies })).estado).toBe(401);
    expect((await pedir(ap.url, 'POST', '/api/acceso/renovar', { cookies })).estado).toBe(401);
    expect((await ingresar(correo('baja'), clave)).estado).toBe(401);
    const sinRevocar = await conMigrador((c) => c.query('SELECT 1 FROM refresh_token r JOIN usuario u ON u.id = r.usuario_id WHERE u.correo = $1 AND r.revocado_en IS NULL', [correo('baja')]));
    expect(sinRevocar.rowCount).toBe(0);
    expect(await ejecutar('activar', '--correo', correo('baja'))).toBe(0);
    expect((await ingresar(correo('baja'), clave)).estado).toBe(200);
  });

  it('restablecer la clave invalida la anterior, limpia el bloqueo y cierra las sesiones', async () => {
    await ejecutar('crear', '--correo', correo('reset'), '--nombre', 'Reset', '--rol', 'ASEGURAMIENTO_CALIDAD');
    const vieja = claveDe();
    const cookies = cookiesDe(sesionDe(await ingresar(correo('reset'), vieja)));
    for (let i = 0; i < 5; i += 1) await ingresar(correo('reset'), 'clave-incorrecta');
    expect((await fila(correo('reset')))?.bloqueado_hasta).not.toBeNull();
    salida = [];
    expect(await ejecutar('restablecer-clave', '--correo', correo('reset'))).toBe(0);
    const nueva = claveDe();
    expect(nueva).not.toBe(vieja);
    expect(await fila(correo('reset'))).toMatchObject({ intentos_fallidos: 0, bloqueado_hasta: null });
    expect((await pedir(ap.url, 'GET', '/api/acceso/yo', { cookies })).estado).toBe(401);
    expect((await ingresar(correo('reset'), vieja)).estado).toBe(401);
    expect((await ingresar(correo('reset'), nueva)).estado).toBe(200);
  });

  it('listar muestra correo, nombre, rol, estado y alcance, y nunca un hash', async () => {
    await ejecutar('crear', '--correo', correo('lista'), '--nombre', 'Lista', '--rol', 'DIRECTOR_CARRERA', '--carrera', nombreCarrera);
    const hash = (await fila(correo('lista')))?.hash_contrasena ?? '';
    expect(hash).toMatch(/^\$argon2id\$/);
    salida = [];
    expect(await ejecutar('listar')).toBe(0);
    const texto = salida.join('\n');
    expect(texto).toContain(correo('lista'));
    expect(texto).toContain('DIRECTOR_CARRERA');
    expect(texto).toContain(nombreCarrera);
    expect(texto).not.toMatch(/argon2/i);
    expect(texto).not.toContain(hash);
    expect(formatearListado([])).toEqual(['No hay cuentas.']);
  });

  it('listar indica qué cuentas tienen una clave temporal pendiente de cambio', async () => {
    await ejecutar('crear', '--correo', correo('temporal'), '--nombre', 'Temporal', '--rol', 'ASEGURAMIENTO_CALIDAD');
    await ejecutar('crear', '--correo', correo('propia'), '--nombre', 'Propia', '--rol', 'ASEGURAMIENTO_CALIDAD');
    const lineas = salida.filter((l) => l.startsWith('Clave temporal de'));
    const clavePropia = lineas[1]?.slice((lineas[1]?.indexOf(': ') ?? 0) + 2) ?? '';
    expect((await cambiarClave(cookiesDe(sesionDe(await ingresar(correo('propia'), clavePropia))), clavePropia)).estado).toBe(204);
    salida = [];

    expect(await ejecutar('listar')).toBe(0);

    const filaDe = (c: string): string[] => salida.find((l) => l.startsWith(c))?.split(/\s{2,}/) ?? [];
    expect(salida[0]?.split(/\s{2,}/)).toEqual(['CORREO', 'NOMBRE', 'ROL', 'ADMIN', 'ESTADO', 'CLAVE', 'ALCANCE']);
    expect(filaDe(correo('temporal'))).toEqual([correo('temporal'), 'Temporal', 'ASEGURAMIENTO_CALIDAD', 'no', 'activa', 'temporal', '—']);
    expect(filaDe(correo('propia'))).toEqual([correo('propia'), 'Propia', 'ASEGURAMIENTO_CALIDAD', 'no', 'activa', 'propia', '—']);
  });

  it('crear --administrador sin --rol deja una administradora sin rol que entra y solo administra (ADR 0028)', async () => {
    expect(await ejecutar('crear', '--correo', correo('admin'), '--nombre', 'Admin Prueba', '--administrador')).toBe(0);
    expect(salida[0]).toBe(`Cuenta creada: ${correo('admin')} (sin rol, administradora).`);
    const r = await ingresar(correo('admin'), claveDe());
    expect(r.estado).toBe(200);
    const yo = await pedir<{ rol: string | null; esAdministrador: boolean }>(ap.url, 'GET', '/api/acceso/yo', { cookies: cookiesDe(sesionDe(r)) });
    expect(yo.cuerpo).toMatchObject({ rol: null, esAdministrador: true });
    salida = [];
    expect(await ejecutar('listar')).toBe(0);
    expect(salida.find((l) => l.startsWith(correo('admin')))?.split(/\s{2,}/)).toEqual([correo('admin'), 'Admin Prueba', '—', 'sí', 'activa', 'temporal', '—']);
  });

  it('crear sin --rol ni --administrador es un error de argumentos (2) y no crea nada', async () => {
    expect(await ejecutar('crear', '--correo', correo('nadie'), '--nombre', 'Nadie')).toBe(2);
    expect(await fila(correo('nadie'))).toBeUndefined();
  });

  it('una administradora sin rol no lleva alcance', async () => {
    expect(await ejecutar('crear', '--correo', correo('admin-alcance'), '--nombre', 'Admin', '--administrador', '--sector', nombreSector)).toBe(1);
    expect(avisos).toContain('Una cuenta sin rol solo administra cuentas: no lleva --sector ni --carrera.');
    expect(await fila(correo('admin-alcance'))).toBeUndefined();
  });

  it('administrador da y quita el permiso a una cuenta con rol', async () => {
    await ejecutar('crear', '--correo', correo('dir'), '--nombre', 'Directora', '--rol', 'DIRECTOR_CARRERA', '--carrera', nombreCarrera);
    const adminDe = async () => (await conMigrador((c) => c.query<{ es_administrador: boolean }>('SELECT es_administrador FROM usuario WHERE correo = $1', [correo('dir')]))).rows[0]?.es_administrador;
    expect(await ejecutar('administrador', '--correo', correo('dir'))).toBe(0);
    expect(salida).toContain('Permiso de administración otorgado.');
    expect(await adminDe()).toBe(true);
    expect(await ejecutar('administrador', '--correo', correo('dir'), '--quitar')).toBe(0);
    expect(salida).toContain('Permiso de administración quitado.');
    expect(await adminDe()).toBe(false);
  });

  it('no se puede quitar la administración a una cuenta sin rol', async () => {
    await ejecutar('crear', '--correo', correo('solo-admin'), '--nombre', 'Solo Admin', '--administrador');
    expect(await ejecutar('administrador', '--correo', correo('solo-admin'), '--quitar')).toBe(1);
    expect(avisos).toContain('Asígnale un rol antes de quitarle la administración.');
  });

  it('un correo inexistente es un error de datos (1) y los argumentos incorrectos devuelven 2', async () => {
    expect(await ejecutar('desactivar', '--correo', correo('nadie'))).toBe(1);
    expect(await ejecutar('activar', '--correo', correo('nadie'))).toBe(1);
    expect(await ejecutar('restablecer-clave', '--correo', correo('nadie'))).toBe(1);
    for (const args of [[], ['otro'], ['crear'], ['crear', '--correo', 'a@b.cl'], ['desactivar'], ['desactivar', '--nombre', 'x'], ['listar', '--correo', 'a@b.cl'], ['crear', '--correo'], ['crear', '--correo', '--nombre', 'x', '--rol', 'DIRECTOR_CARRERA'], ['desactivar', '--correo', '--nombre', 'x']]) {
      expect(await ejecutar(...args)).toBe(2);
    }
  });

  it('una bandera no puede quedar como valor de otra: no se crea ninguna cuenta', async () => {
    expect(await ejecutar('crear', '--correo', '--nombre', 'Ana', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(2);
    expect(await ejecutar('crear', '--correo', correo('b'), '--nombre', '--rol', 'ASEGURAMIENTO_CALIDAD')).toBe(2);
    expect(await fila('--nombre')).toBeUndefined();
    expect(await fila(correo('b'))).toBeUndefined();
  });
});
