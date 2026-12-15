import { randomUUID } from 'node:crypto';
import type { CuentaAdministrada, OpcionesUsuarios, RespuestaClaveTemporal, RespuestaCuentaCreada, RespuestaErrorValidacion, UsuarioActual } from '@ipss/shared';
import { conMigrador, cookiesDe, crearUsuario, ingresar, levantarApp, sesionDe, type AppDePruebas, type UsuarioPrueba } from './ayudas/acceso';
import { cookiesDeUsuario, crearEscenario, llamar, type Escenario } from './ayudas/escenario';

const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

// Administración de cuentas desde la aplicación (ADR 0028): solo cuentas con el permiso de administración.
describe('/api/usuarios: administración de cuentas (e2e contra PostgreSQL real)', () => {
  let ap: AppDePruebas;
  let e: Escenario;
  let admin: UsuarioPrueba;
  let cAdmin: Record<string, string>;

  const correoNuevo = (prefijo: string): string => `${prefijo}-${randomUUID().slice(0, 8)}@ejemplo.cl`;
  const crear = (cuerpo: unknown, cookies = cAdmin) => llamar<RespuestaCuentaCreada & RespuestaErrorValidacion>(ap.url, 'POST', '/api/usuarios', { cookies, json: cuerpo });
  const cambiar = (id: string, cuerpo: unknown, cookies = cAdmin) => llamar<CuentaAdministrada & RespuestaErrorValidacion>(ap.url, 'PATCH', `/api/usuarios/${id}`, { cookies, json: cuerpo });
  const accion = (id: string, que: 'desactivacion' | 'activacion' | 'restablecimiento-clave', cookies = cAdmin) => llamar<RespuestaClaveTemporal>(ap.url, 'POST', `/api/usuarios/${id}/${que}`, { cookies });
  const listar = async () => (await llamar<CuentaAdministrada[]>(ap.url, 'GET', '/api/usuarios', { cookies: cAdmin })).cuerpo;
  const yo = (cookies: Record<string, string>) => llamar<UsuarioActual>(ap.url, 'GET', '/api/acceso/yo', { cookies });
  const errorEn = (cuerpo: RespuestaErrorValidacion | undefined, campo: string) => cuerpo?.errores.find((x) => x.campo === campo);
  const entrar = async (correo: string, clave: string) => {
    const r = await ingresar(ap.url, { id: '', correo, nombre: '' }, clave);
    expect(r.estado).toBe(200);
    return cookiesDe(sesionDe(r));
  };

  beforeAll(async () => {
    ap = await levantarApp();
    e = await crearEscenario();
    admin = await crearUsuario(null, { administrador: true });
    cAdmin = await cookiesDeUsuario(ap, admin);
  });
  afterAll(() => ap.app.close());

  it('rechaza a quien no es administradora y a quien no tiene sesión', async () => {
    for (const usuario of [e.sectorial, e.directorCarrera, e.calidad]) {
      const cookies = await cookiesDeUsuario(ap, usuario);
      expect((await llamar(ap.url, 'GET', '/api/usuarios', { cookies })).estado).toBe(403);
      expect((await crear({ correo: correoNuevo('x'), nombre: 'X', rol: 'ASEGURAMIENTO_CALIDAD', sectorIds: [], carreraIds: [] }, cookies)).estado).toBe(403);
    }
    expect((await llamar(ap.url, 'GET', '/api/usuarios')).estado).toBe(401);
  });

  it('crea un director sectorial con dos sectores y devuelve la clave temporal una vez', async () => {
    const correo = correoNuevo('sectorial');
    const r = await crear({ correo, nombre: 'Directora Nueva', rol: 'DIRECTOR_SECTORIAL', sectorIds: [e.sectorA, e.sectorB], carreraIds: [] });
    expect(r.estado).toBe(201);
    expect(r.cuerpo.claveTemporal).toHaveLength(24);
    expect(r.cuerpo.cuenta).toMatchObject({ correo, nombre: 'Directora Nueva', rol: 'DIRECTOR_SECTORIAL', esAdministrador: false, activo: true, clave: 'temporal', carreras: [] });
    expect(r.cuerpo.cuenta.sectores.map((s) => s.id).sort()).toEqual([e.sectorA, e.sectorB].sort());
    const cookies = await entrar(correo, r.cuerpo.claveTemporal);
    expect((await yo(cookies)).cuerpo).toMatchObject({ rol: 'DIRECTOR_SECTORIAL', debeCambiarClave: true, esAdministrador: false });
  });

  it('valida el alcance según el rol, con el error en su campo', async () => {
    const sinSectores = await crear({ correo: correoNuevo('a'), nombre: 'A', rol: 'DIRECTOR_SECTORIAL', sectorIds: [], carreraIds: [] });
    expect(sinSectores.estado).toBe(400);
    expect(errorEn(sinSectores.cuerpo, 'sectorIds')?.mensaje).toBe('Un director sectorial necesita al menos un sector.');
    const carreraConSector = await crear({ correo: correoNuevo('b'), nombre: 'B', rol: 'DIRECTOR_CARRERA', sectorIds: [e.sectorA], carreraIds: [e.carreraA] });
    expect(carreraConSector.estado).toBe(400);
    expect(errorEn(carreraConSector.cuerpo, 'sectorIds')?.mensaje).toBe('Un director de carrera no lleva sectores: su alcance son sus carreras.');
    const calidadConCarrera = await crear({ correo: correoNuevo('c'), nombre: 'C', rol: 'ASEGURAMIENTO_CALIDAD', sectorIds: [], carreraIds: [e.carreraA] });
    expect(calidadConCarrera.estado).toBe(400);
    expect(errorEn(calidadConCarrera.cuerpo, 'carreraIds')?.mensaje).toBe('Aseguramiento de la Calidad consulta todo y no lleva alcance.');
  });

  it('crear exige un rol', async () => {
    const r = await crear({ correo: correoNuevo('sin-rol'), nombre: 'Sin rol', sectorIds: [], carreraIds: [] });
    expect(r.estado).toBe(400);
    expect(errorEn(r.cuerpo, 'rol')).toBeDefined();
  });

  it('rechaza un correo repetido aunque cambien las mayúsculas y los espacios', async () => {
    const correo = correoNuevo('repetido');
    expect((await crear({ correo, nombre: 'Uno', rol: 'ASEGURAMIENTO_CALIDAD', sectorIds: [], carreraIds: [] })).estado).toBe(201);
    const r = await crear({ correo: `  ${correo.toUpperCase()} `, nombre: 'Dos', rol: 'ASEGURAMIENTO_CALIDAD', sectorIds: [], carreraIds: [] });
    expect(r.estado).toBe(409);
    expect(errorEn(r.cuerpo, 'correo')?.mensaje).toBe('Ya existe una cuenta con ese correo.');
  });

  it('un id de sector o carrera mal formado o inexistente es un 400 en su campo, no un 500', async () => {
    const malFormado = await crear({ correo: correoNuevo('mal'), nombre: 'Mal', rol: 'DIRECTOR_SECTORIAL', sectorIds: ['no-es-un-uuid'], carreraIds: [] });
    expect(malFormado.estado).toBe(400);
    expect(errorEn(malFormado.cuerpo, 'sectorIds')).toBeDefined();
    const inexistente = await crear({ correo: correoNuevo('inex'), nombre: 'Inex', rol: 'DIRECTOR_CARRERA', sectorIds: [], carreraIds: [ID_INEXISTENTE] });
    expect(inexistente.estado).toBe(400);
    expect(errorEn(inexistente.cuerpo, 'carreraIds')?.mensaje).toBe('Alguna de las carreras elegidas no existe.');
  });

  it('edita el rol y el alcance agregando y quitando, y el listado lo refleja', async () => {
    const creada = await crear({ correo: correoNuevo('editar'), nombre: 'Editar', rol: 'DIRECTOR_SECTORIAL', sectorIds: [e.sectorA], carreraIds: [] });
    const id = creada.cuerpo.cuenta.id;
    const r = await cambiar(id, { nombre: 'Editada', sectorIds: [e.sectorB] });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ nombre: 'Editada', rol: 'DIRECTOR_SECTORIAL' });
    expect(r.cuerpo.sectores.map((s) => s.id)).toEqual([e.sectorB]);
    const comoCarrera = await cambiar(id, { rol: 'DIRECTOR_CARRERA', sectorIds: [], carreraIds: [e.carreraA, e.carreraB] });
    expect(comoCarrera.estado).toBe(200);
    expect(comoCarrera.cuerpo.sectores).toEqual([]);
    expect(comoCarrera.cuerpo.carreras.map((c) => c.id).sort()).toEqual([e.carreraA, e.carreraB].sort());
    expect((await listar())?.find((c) => c.id === id)).toMatchObject({ nombre: 'Editada', rol: 'DIRECTOR_CARRERA' });
  });

  it('cambiar el rol sin indicar el alcance nuevo valida el alcance que quedaría', async () => {
    const creada = await crear({ correo: correoNuevo('rol'), nombre: 'Rol', rol: 'DIRECTOR_SECTORIAL', sectorIds: [e.sectorA], carreraIds: [] });
    const r = await cambiar(creada.cuerpo.cuenta.id, { rol: 'DIRECTOR_CARRERA' });
    expect(r.estado).toBe(400);
    expect(errorEn(r.cuerpo, 'carreraIds')?.mensaje).toBe('Un director de carrera necesita al menos una carrera.');
  });

  it('quitar una carrera del alcance rige en la petición siguiente del director', async () => {
    const director = await crearUsuario('DIRECTOR_CARRERA', { carreras: [e.carreraA] });
    const cDirector = await cookiesDeUsuario(ap, director);
    const registro = await conMigrador(async (c) =>
      (await c.query<{ id: string }>(
        `INSERT INTO registro (carrera_id, nivel_impacto, asignatura_id, retroalimentacion, fecha_solicitud, procedencia_id, tipo_modificacion_id, actualizado_por)
         VALUES ($1, 'ASIGNATURA', $2, 'Retroalimentación de prueba con más de veinte letras', '2026-12-01', $3, $4, $5) RETURNING id`,
        [e.carreraA, e.asignaturaA, e.procedencia, e.tipoModificacion, director.id],
      )).rows[0]?.id ?? '',
    );
    const editar = () => llamar(ap.url, 'PATCH', `/api/registros/${registro}`, { cookies: cDirector, json: { retroalimentacion: `Retroalimentación editada ${randomUUID()}` } });
    expect((await editar()).estado).toBe(200);
    expect((await cambiar(director.id, { carreraIds: [e.carreraA2] })).estado).toBe(200);
    expect((await editar()).estado).toBe(403);
  });

  it('una administradora puede asignarse alcances y después quitarse el rol', async () => {
    const propia = await crearUsuario(null, { administrador: true });
    const cPropia = await cookiesDeUsuario(ap, propia);
    expect((await cambiar(propia.id, { rol: 'DIRECTOR_SECTORIAL', sectorIds: [e.sectorA] }, cPropia)).estado).toBe(200);
    expect((await yo(cPropia)).cuerpo).toMatchObject({ rol: 'DIRECTOR_SECTORIAL', esAdministrador: true, puedeCrear: true });
    expect((await llamar(ap.url, 'GET', '/api/reportes/panel', { cookies: cPropia })).estado).toBe(200);
    expect((await cambiar(propia.id, { rol: null, sectorIds: [] }, cPropia)).estado).toBe(200);
    expect((await yo(cPropia)).cuerpo).toMatchObject({ rol: null, puedeCrear: false, esAdministrador: true });
    expect((await llamar(ap.url, 'GET', '/api/reportes/panel', { cookies: cPropia })).estado).toBe(403);
  });

  it('al editar, un nombre nulo o un id de alcance malo es un 400 en su campo, no un 500', async () => {
    const creada = await crear({ correo: correoNuevo('nulo'), nombre: 'Nulo', rol: 'DIRECTOR_SECTORIAL', sectorIds: [e.sectorA], carreraIds: [] });
    const id = creada.cuerpo.cuenta.id;
    const nombreNulo = await cambiar(id, { nombre: null });
    expect(nombreNulo.estado).toBe(400);
    expect(errorEn(nombreNulo.cuerpo, 'nombre')).toBeDefined();
    const malFormado = await cambiar(id, { sectorIds: ['no-es-un-uuid'] });
    expect(malFormado.estado).toBe(400);
    expect(errorEn(malFormado.cuerpo, 'sectorIds')).toBeDefined();
    const inexistente = await cambiar(id, { sectorIds: [ID_INEXISTENTE] });
    expect(inexistente.estado).toBe(400);
    expect(errorEn(inexistente.cuerpo, 'sectorIds')?.mensaje).toBe('Alguno de los sectores elegidos no existe.');
  });

  it('solo una cuenta administradora puede quedar sin rol', async () => {
    const r = await cambiar(e.calidad.id, { rol: null });
    expect(r.estado).toBe(400);
    expect(errorEn(r.cuerpo, 'rol')?.mensaje).toBe('Solo una cuenta administradora puede quedar sin rol.');
  });

  it('desactivar cierra las sesiones abiertas y activar deja volver a entrar', async () => {
    const usuario = await crearUsuario('ASEGURAMIENTO_CALIDAD');
    const cookies = await cookiesDeUsuario(ap, usuario);
    expect((await yo(cookies)).estado).toBe(200);
    expect((await accion(usuario.id, 'desactivacion')).estado).toBe(204);
    expect((await yo(cookies)).estado).toBe(401);
    expect((await ingresar(ap.url, usuario)).estado).toBe(401);
    expect((await accion(usuario.id, 'activacion')).estado).toBe(204);
    expect((await ingresar(ap.url, usuario)).estado).toBe(200);
  });

  it('restablecer la clave devuelve una nueva y obliga a cambiarla', async () => {
    const usuario = await crearUsuario('ASEGURAMIENTO_CALIDAD');
    const r = await accion(usuario.id, 'restablecimiento-clave');
    expect(r.estado).toBe(200);
    expect(r.cuerpo.claveTemporal).toHaveLength(24);
    expect((await ingresar(ap.url, usuario)).estado).toBe(401);
    const cookies = await entrar(usuario.correo, r.cuerpo.claveTemporal);
    expect((await yo(cookies)).cuerpo).toMatchObject({ debeCambiarClave: true });
  });

  it('no desactiva, activa ni restablece una cuenta administradora, tampoco la propia', async () => {
    const otra = await crearUsuario(null, { administrador: true });
    for (const id of [otra.id, admin.id]) {
      for (const que of ['desactivacion', 'activacion', 'restablecimiento-clave'] as const) {
        expect([id === admin.id ? 'propia' : 'otra', que, (await accion(id, que)).estado]).toEqual([id === admin.id ? 'propia' : 'otra', que, 403]);
      }
    }
  });

  it('una cuenta inexistente es un 404', async () => {
    expect((await cambiar(ID_INEXISTENTE, { nombre: 'Nadie' })).estado).toBe(404);
    expect((await accion(ID_INEXISTENTE, 'desactivacion')).estado).toBe(404);
  });

  it('las opciones traen los sectores y las carreras con su sector', async () => {
    const r = await llamar<OpcionesUsuarios>(ap.url, 'GET', '/api/usuarios/opciones', { cookies: cAdmin });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.sectores.map((s) => s.id)).toEqual(expect.arrayContaining([e.sectorA, e.sectorB]));
    expect(r.cuerpo.carreras.find((c) => c.id === e.carreraB)).toMatchObject({ sectorId: e.sectorB });
  });

  it('el listado trae el permiso y la clave de cada cuenta y nunca un hash', async () => {
    const lista = await listar();
    expect(lista?.find((c) => c.id === admin.id)).toMatchObject({ rol: null, etiquetaRol: null, esAdministrador: true, clave: 'propia' });
    expect(JSON.stringify(lista)).not.toMatch(/argon2/i);
  });
});
