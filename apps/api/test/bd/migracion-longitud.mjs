// Regresión de la migración de «Nuevo ajuste» sobre datos históricos.
//
// La línea base guardaba `descripcion` como TEXT y la API permitía hasta 2000 caracteres. Una
// migración que estrechara la columna a VARCHAR(1000) abortaría el despliegue en cuanto existiera un
// texto más largo, con lo que la entrega quedaría bloqueada. Esta prueba crea una base aparte, aplica
// las migraciones anteriores, siembra un registro histórico de 1500 caracteres y exige que la última
// migración lo conserve sin tocar el texto.
//
// Se ejecuta desde `npm run test:bd`, con la base de pruebas ya levantada.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';

const { Client } = pg;

const BD = 'ipss_migracion_longitud';
const URL_MIGRADOR = process.env.DATABASE_URL_MIGRADOR ?? 'postgresql://ipss_migrador:migrador_dev@127.0.0.1:55433/ipss';
// Crear la base exige un rol con CREATEDB; `ipss_migrador` no lo tiene, igual que en el entorno real.
const URL_ADMIN = process.env.DATABASE_URL_ADMIN ?? 'postgresql://postgres:postgres_dev@127.0.0.1:55433/postgres';
const MIGRACION_AJUSTE = '20261210130000_ajuste_campos';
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

if (!migraciones.includes(MIGRACION_AJUSTE)) {
  console.error(`No encuentro la migración ${MIGRACION_AJUSTE} en ${carpetaMigraciones}`);
  process.exit(1);
}

const antes = migraciones.filter((nombre) => nombre < MIGRACION_AJUSTE);
const despues = migraciones.filter((nombre) => nombre >= MIGRACION_AJUSTE);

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

try {
  for (const nombre of antes) await aplicar(cliente, nombre);
  paso(`se aplicaron las ${String(antes.length)} migraciones anteriores`, true);

  const texto = 'D'.repeat(1500);
  const { rows: [sector] } = await cliente.query("INSERT INTO sector (nombre) VALUES ('Sector histórico') RETURNING id");
  const { rows: [carrera] } = await cliente.query('INSERT INTO carrera (sector_id, nombre) VALUES ($1, $2) RETURNING id', [
    sector.id,
    'Carrera histórica',
  ]);
  const { rows: [canal] } = await cliente.query("INSERT INTO canal (nombre) VALUES ('Comité histórico') RETURNING id");
  const { rows: [usuario] } = await cliente.query(
    "INSERT INTO usuario (correo, nombre, hash_contrasena, rol) VALUES ('historico@instituto.example', 'Histórico', '$argon2id$hash-de-prueba', 'DIRECTOR_CARRERA') RETURNING id",
  );
  const { rows: [sesion] } = await cliente.query(
    "INSERT INTO sesion (canal_id, fecha, instancia, participantes, creado_por) VALUES ($1, '2026-06-15', 'Comité histórico', '{}', $2) RETURNING id",
    [canal.id, usuario.id],
  );
  const { rows: [registro] } = await cliente.query(
    `INSERT INTO registro (sesion_id, carrera_id, nivel_impacto, descripcion, fecha_comprometida, actualizado_por)
     VALUES ($1, $2, 'PERFIL_EGRESO', $3, '2026-12-01', $4)
     RETURNING id, correlativo`,
    [sesion.id, carrera.id, texto, usuario.id],
  );
  paso('el registro histórico acepta 1500 caracteres en la línea base', registro.id !== undefined, registro.correlativo);

  for (const nombre of despues) await aplicar(cliente, nombre);

  const { rows: [guardado] } = await cliente.query(
    'SELECT retroalimentacion, fecha_solicitud, procedencia_id FROM registro WHERE id = $1',
    [registro.id],
  );
  paso('la migración conserva el texto completo', guardado.retroalimentacion === texto, `${guardado.retroalimentacion.length} caracteres`);
  paso(
    'la fecha de solicitud se rellena con la fecha de la sesión',
    guardado.fecha_solicitud instanceof Date && guardado.fecha_solicitud.toISOString().startsWith('2026-06-15'),
    String(guardado.fecha_solicitud),
  );

  const { rows: [procedencia] } = await cliente.query(
    'SELECT p.nombre, p.activo FROM procedencia_informacion p WHERE p.id = $1',
    [guardado.procedencia_id],
  );
  paso(
    'el canal histórico queda como procedencia inactiva',
    procedencia?.nombre === 'Comité histórico' && procedencia.activo === false,
    procedencia ? `${procedencia.nombre}, activo=${String(procedencia.activo)}` : 'sin procedencia',
  );

  const { rows: [reunion] } = await cliente.query('SELECT id FROM reunion WHERE id = $1', [sesion.id]);
  paso('el renombrado conserva la reunión histórica con el mismo id', reunion?.id === sesion.id);
  const { rows: [vinculo] } = await cliente.query('SELECT reunion_id FROM registro WHERE id = $1', [registro.id]);
  paso('el renombrado conserva el vínculo del registro con su reunión', vinculo.reunion_id === sesion.id);

  const { rows: [restricciones] } = await cliente.query(
    `SELECT count(*) FILTER (WHERE conname = 'registro_cierre_completo')::int AS cierre,
            count(*) FILTER (WHERE conname = 'registro_fecha_efectiva_solo_cerrado')::int AS anterior
     FROM pg_constraint WHERE conrelid = 'registro'::regclass`,
  );
  paso('se conserva la restricción de cierre completo', restricciones.cierre === 1);
  paso('se retira la restricción de fecha efectiva solo en cerrado', restricciones.anterior === 0);
} catch (error) {
  fallas++;
  console.log(`FALLA la migración no se pudo aplicar sobre datos históricos -> ${String(error.message).split('\n')[0]}`);
} finally {
  await cliente.end();
  const limpieza = new Client({ connectionString: URL_ADMIN });
  await limpieza.connect();
  await limpieza.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
  await limpieza.end();
}

console.log(`\n${ok} OK, ${fallas} FALLA`);
process.exit(fallas === 0 ? 0 : 1);
