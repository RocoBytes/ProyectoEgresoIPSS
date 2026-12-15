// Regresión de la migración de la administración de usuarios (ADR 0028).
//
// El permiso de administración va aparte del rol, y el rol pasa a ser opcional: una cuenta sin rol
// solo puede existir si es administradora. Para quitar un alcance, la API gana DELETE sobre las dos
// tablas de alcance y sobre ninguna otra. Esta prueba crea una base aparte, aplica las migraciones
// anteriores, siembra una cuenta con rol, aplica la nueva y comprueba las tres cosas.
//
// Se ejecuta desde `npm run test:bd`, con la base de pruebas ya levantada.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';

const { Client } = pg;

const BD = 'ipss_migracion_administracion_usuarios';
const URL_MIGRADOR = process.env.DATABASE_URL_MIGRADOR ?? 'postgresql://ipss_migrador:migrador_dev@127.0.0.1:55433/ipss';
// Crear la base exige un rol con CREATEDB; `ipss_migrador` no lo tiene, igual que en el entorno real.
const URL_ADMIN = process.env.DATABASE_URL_ADMIN ?? 'postgresql://postgres:postgres_dev@127.0.0.1:55433/postgres';
const MIGRACION = '20261215140000_administracion_usuarios';
const carpetaMigraciones = resolve(import.meta.dirname, '../../prisma/migrations');

const urlDe = (nombreBd) => {
  const url = new URL(URL_MIGRADOR);
  url.pathname = `/${nombreBd}`;
  return url.toString();
};

let ok = 0;
let fallas = 0;
const paso = (nombre, condicion, detalle = '') => {
  condicion ? ok++ : fallas++;
  console.log(`${condicion ? 'OK   ' : 'FALLA'} ${nombre}${detalle ? ' -> ' + detalle : ''}`);
};

const migraciones = readdirSync(carpetaMigraciones, { withFileTypes: true })
  .filter((entrada) => entrada.isDirectory())
  .map((entrada) => entrada.name)
  .sort();

if (!migraciones.includes(MIGRACION)) {
  console.error(`FALLA No encuentro la migración ${MIGRACION} en ${carpetaMigraciones}`);
  process.exit(1);
}

const antes = migraciones.filter((nombre) => nombre < MIGRACION);
const despues = migraciones.filter((nombre) => nombre >= MIGRACION);
const aplicar = async (cliente, nombre) => cliente.query(readFileSync(join(carpetaMigraciones, nombre, 'migration.sql'), 'utf8'));

const creadora = new Client({ connectionString: URL_ADMIN });
await creadora.connect();
await creadora.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
await creadora.query(`CREATE DATABASE ${BD} OWNER ipss_migrador`);
await creadora.end();

const cliente = new Client({ connectionString: urlDe(BD) });
await cliente.connect();

const insertar = (correo, rol, esAdministrador) =>
  cliente.query(
    `INSERT INTO usuario (correo, nombre, hash_contrasena, rol, es_administrador) VALUES ($1, 'Cuenta de prueba', '$argon2id$hash-de-prueba', $2, $3)`,
    [correo, rol, esAdministrador],
  );
const sqlstateDe = async (promesa) => {
  try {
    await promesa;
    return null;
  } catch (error) {
    return error.code;
  }
};
// Se consulta el privilegio en el catálogo y no conectándose como ipss_api: la base temporal no tiene los
// privilegios por defecto de 00_roles, y un DELETE con WHERE exige además SELECT sobre la columna.
const puedeBorrar = async (tabla) => (await cliente.query("SELECT has_table_privilege('ipss_api', $1, 'DELETE') AS si", [tabla])).rows[0]?.si;

try {
  for (const nombre of antes) await aplicar(cliente, nombre);
  paso(`se aplicaron las ${String(antes.length)} migraciones anteriores`, true);

  await cliente.query(
    "INSERT INTO usuario (correo, nombre, hash_contrasena, rol) VALUES ('previa@instituto.example', 'Cuenta previa', '$argon2id$hash-de-prueba', 'DIRECTOR_CARRERA')",
  );

  for (const nombre of despues) await aplicar(cliente, nombre);

  const { rows: [previa] } = await cliente.query("SELECT rol::text AS rol, es_administrador FROM usuario WHERE correo = 'previa@instituto.example'");
  paso('una cuenta previa conserva su rol y no queda como administradora', previa?.rol === 'DIRECTOR_CARRERA' && previa?.es_administrador === false, JSON.stringify(previa));

  paso('una cuenta sin rol que no es administradora se rechaza con 23514', (await sqlstateDe(insertar('sin-rol@instituto.example', null, false))) === '23514');
  paso('una administradora sin rol se acepta', (await sqlstateDe(insertar('admin@instituto.example', null, true))) === null);
  paso('una administradora con rol se acepta', (await sqlstateDe(insertar('admin-rol@instituto.example', 'DIRECTOR_SECTORIAL', true))) === null);

  paso('ipss_api puede borrar en usuario_sector', (await puedeBorrar('usuario_sector')) === true);
  paso('ipss_api puede borrar en usuario_carrera', (await puedeBorrar('usuario_carrera')) === true);
  // El conjunto completo, no una lista de tablas: así una migración futura que dé DELETE o TRUNCATE sobre
  // cualquier otra tabla rompe esta prueba.
  const { rows: borrables } = await cliente.query(
    "SELECT DISTINCT table_name AS tabla FROM information_schema.role_table_grants WHERE grantee = 'ipss_api' AND privilege_type IN ('DELETE', 'TRUNCATE') ORDER BY 1",
  );
  const tablas = borrables.map((f) => f.tabla);
  paso('ipss_api solo puede borrar en las dos tablas de alcance, y no puede truncar ninguna', JSON.stringify(tablas) === JSON.stringify(['usuario_carrera', 'usuario_sector']), tablas.join(', '));
} catch (error) {
  fallas++;
  console.log(`FALLA la migración no se pudo aplicar -> ${String(error.message).split('\n')[0]}`);
} finally {
  await cliente.end();
  const limpieza = new Client({ connectionString: URL_ADMIN });
  await limpieza.connect();
  await limpieza.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
  await limpieza.end();
}

console.log(`\n${ok} OK, ${fallas} FALLA`);
process.exit(fallas === 0 ? 0 : 1);
