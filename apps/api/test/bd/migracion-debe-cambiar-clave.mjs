// Regresión de la migración que agrega `usuario.debe_cambiar_clave` (ADR 0025).
//
// Ninguna contraseña que existe antes de esta migración la eligió su dueño: todas las entregó un
// operador, con la semilla o con `npm run usuarios`. Por eso la migración marca todas las cuentas
// existentes, y en cambio una cuenta insertada después queda sin marcar salvo que quien la crea lo
// pida. Esta prueba crea una base aparte, aplica las migraciones anteriores, siembra dos cuentas
// (una activa y una inactiva), aplica la nueva y comprueba las dos mitades de la regla.
//
// Se ejecuta desde `npm run test:bd`, con la base de pruebas ya levantada.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';

const { Client } = pg;

const BD = 'ipss_migracion_debe_cambiar_clave';
const URL_MIGRADOR = process.env.DATABASE_URL_MIGRADOR ?? 'postgresql://ipss_migrador:migrador_dev@127.0.0.1:55433/ipss';
// Crear la base exige un rol con CREATEDB; `ipss_migrador` no lo tiene, igual que en el entorno real.
const URL_ADMIN = process.env.DATABASE_URL_ADMIN ?? 'postgresql://postgres:postgres_dev@127.0.0.1:55433/postgres';
const MIGRACION = '20261213200000_debe_cambiar_clave';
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

const aplicar = async (cliente, nombre) => {
  const sql = readFileSync(join(carpetaMigraciones, nombre, 'migration.sql'), 'utf8');
  await cliente.query(sql);
};

const creadora = new Client({ connectionString: URL_ADMIN });
await creadora.connect();
await creadora.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
await creadora.query(`CREATE DATABASE ${BD} OWNER ipss_migrador`);
await creadora.end();

const cliente = new Client({ connectionString: urlDe(BD) });
await cliente.connect();

const marcaDe = async (correo) => {
  const { rows } = await cliente.query('SELECT debe_cambiar_clave FROM usuario WHERE correo = $1', [correo]);
  return rows[0]?.debe_cambiar_clave;
};

try {
  for (const nombre of antes) await aplicar(cliente, nombre);
  paso(`se aplicaron las ${String(antes.length)} migraciones anteriores`, true);

  await cliente.query(
    `INSERT INTO usuario (correo, nombre, hash_contrasena, rol, activo) VALUES
       ('operador@instituto.example', 'Cuenta entregada', '$argon2id$hash-de-prueba', 'DIRECTOR_CARRERA', true),
       ('inactiva@instituto.example', 'Cuenta inactiva', '$argon2id$hash-de-prueba', 'ASEGURAMIENTO_CALIDAD', false)`,
  );

  for (const nombre of despues) await aplicar(cliente, nombre);

  paso('una cuenta activa que existía antes queda marcada', (await marcaDe('operador@instituto.example')) === true);
  paso('una cuenta inactiva que existía antes también queda marcada', (await marcaDe('inactiva@instituto.example')) === true);

  await cliente.query(
    "INSERT INTO usuario (correo, nombre, hash_contrasena, rol) VALUES ('nueva@instituto.example', 'Cuenta nueva', '$argon2id$hash-de-prueba', 'DIRECTOR_SECTORIAL')",
  );
  paso('una cuenta insertada después queda sin marcar por defecto', (await marcaDe('nueva@instituto.example')) === false);

  const { rows: [columna] } = await cliente.query(
    "SELECT is_nullable, column_default FROM information_schema.columns WHERE table_name = 'usuario' AND column_name = 'debe_cambiar_clave'",
  );
  paso('la columna no admite nulos y su valor por defecto es false', columna?.is_nullable === 'NO' && columna?.column_default === 'false', JSON.stringify(columna));
} catch (error) {
  fallas++;
  console.log(`FALLA la migración no se pudo aplicar sobre cuentas existentes -> ${String(error.message).split('\n')[0]}`);
} finally {
  await cliente.end();
  const limpieza = new Client({ connectionString: URL_ADMIN });
  await limpieza.connect();
  await limpieza.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
  await limpieza.end();
}

console.log(`\n${ok} OK, ${fallas} FALLA`);
process.exit(fallas === 0 ? 0 : 1);
