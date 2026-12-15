// Regresión de los valores iniciales de procedencia y tipo de modificación (ADR 0027).
//
// Las migraciones creaban las dos tablas vacías y solo la semilla de desarrollo las llenaba, así que
// una instalación nueva no permitía crear ajustes: el formulario exige ambos campos. Esta prueba
// aplica todas las migraciones sobre una base nueva y comprueba que las listas quedan completas.
// Después simula una base en uso: un valor desactivado por el cliente y una procedencia histórica,
// y vuelve a correr la migración para comprobar que no duplica ni reactiva nada.
//
// Se ejecuta desde `npm run test:bd`, con la base de pruebas ya levantada.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';

const { Client } = pg;

const BD = 'ipss_migracion_catalogos_iniciales';
const URL_MIGRADOR = process.env.DATABASE_URL_MIGRADOR ?? 'postgresql://ipss_migrador:migrador_dev@127.0.0.1:55433/ipss';
// Crear la base exige un rol con CREATEDB; `ipss_migrador` no lo tiene, igual que en el entorno real.
const URL_ADMIN = process.env.DATABASE_URL_ADMIN ?? 'postgresql://postgres:postgres_dev@127.0.0.1:55433/postgres';
const MIGRACION = '20261215120000_catalogos_ajuste_iniciales';
const carpetaMigraciones = resolve(import.meta.dirname, '../../prisma/migrations');

const PROCEDENCIAS = [
  'Consejo de Carrera', 'Comité Curricular', 'Dirección de Escuela', 'Dirección Académica', 'Aseguramiento de la Calidad',
  'Comisión de Autoevaluación', 'Docentes', 'Estudiantes', 'Egresados', 'Empleadores', 'Proceso de Acreditación',
];
const TIPOS = [
  'Creación de asignatura', 'Eliminación de asignatura', 'Actualización de contenidos', 'Cambio de prerrequisitos', 'Cambio de créditos',
  'Cambio de horas', 'Cambio de metodología', 'Cambio de evaluación', 'Reordenamiento en la malla', 'Redenominación', 'Sin modificación',
];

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

const sqlDe = (nombre) => readFileSync(join(carpetaMigraciones, nombre, 'migration.sql'), 'utf8');

const creadora = new Client({ connectionString: URL_ADMIN });
await creadora.connect();
await creadora.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
await creadora.query(`CREATE DATABASE ${BD} OWNER ipss_migrador`);
await creadora.end();

const cliente = new Client({ connectionString: urlDe(BD) });
await cliente.connect();

const activos = async (tabla) => (await cliente.query(`SELECT nombre FROM ${tabla} WHERE activo ORDER BY nombre`)).rows.map((f) => f.nombre);
const total = async (tabla) => Number((await cliente.query(`SELECT count(*) AS n FROM ${tabla}`)).rows[0]?.n);
const activoDe = async (tabla, nombre) => (await cliente.query(`SELECT activo FROM ${tabla} WHERE nombre = $1`, [nombre])).rows[0]?.activo;
const ordenar = (lista) => [...lista].sort();

try {
  for (const nombre of migraciones) await cliente.query(sqlDe(nombre));
  paso(`se aplicaron las ${String(migraciones.length)} migraciones sobre una base nueva`, true);

  const procedencias = await activos('procedencia_informacion');
  paso('una base nueva trae las 11 procedencias activas', JSON.stringify(procedencias) === JSON.stringify(ordenar(PROCEDENCIAS)), procedencias.join(', '));
  const tipos = await activos('tipo_modificacion');
  paso('una base nueva trae los 11 tipos de modificación activos', JSON.stringify(tipos) === JSON.stringify(ordenar(TIPOS)), tipos.join(', '));

  // Una base en uso: el cliente desactivó un valor y existe una procedencia histórica inactiva.
  await cliente.query("UPDATE procedencia_informacion SET activo = false WHERE nombre = 'Docentes'");
  await cliente.query("INSERT INTO procedencia_informacion (nombre, activo) VALUES ('Comité sectorial', false)");
  const [procedenciasAntes, tiposAntes] = [await total('procedencia_informacion'), await total('tipo_modificacion')];

  await cliente.query(sqlDe(MIGRACION));
  paso('la migración se puede volver a aplicar sin error', true);
  paso('no duplica procedencias', (await total('procedencia_informacion')) === procedenciasAntes);
  paso('no duplica tipos de modificación', (await total('tipo_modificacion')) === tiposAntes);
  paso('no reactiva un valor que el cliente desactivó', (await activoDe('procedencia_informacion', 'Docentes')) === false);
  paso('la procedencia histórica sigue inactiva', (await activoDe('procedencia_informacion', 'Comité sectorial')) === false);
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
