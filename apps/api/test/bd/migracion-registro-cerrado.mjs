// Regresión de la migración de «Nuevo ajuste» sobre registros cerrados y anulados.
//
// En producción `20261210130000_ajuste_campos` falló con «El registro R-2026-001 está cerrado y no
// admite modificaciones» (23514): sus UPDATE de relleno pasaban por el trigger que protege los
// registros cerrados o anulados. Un registro cerrado es histórico legítimo y el relleno de una
// migración no es una edición de un usuario, así que la migración debe aplicarse sin tocar su estado
// ni escribir historial a nombre de nadie, y dejar los triggers activos al terminar.
//
// Esta prueba crea una base aparte, aplica las migraciones hasta `20261127100000_correlativo_desde_mil`,
// siembra un conjunto parecido al de producción (reunión, evidencias, un registro cerrado por el camino
// normal, uno anulado y uno abierto) y aplica todas las migraciones restantes.
//
// Se ejecuta desde `npm run test:bd`, con la base de pruebas ya levantada.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';

const { Client } = pg;

const BD = 'ipss_migracion_registro_cerrado';
const URL_MIGRADOR = process.env.DATABASE_URL_MIGRADOR ?? 'postgresql://ipss_migrador:migrador_dev@127.0.0.1:55433/ipss';
// Crear la base exige un rol con CREATEDB; `ipss_migrador` no lo tiene, igual que en el entorno real.
const URL_ADMIN = process.env.DATABASE_URL_ADMIN ?? 'postgresql://postgres:postgres_dev@127.0.0.1:55433/postgres';
// Último estado que tenía producción antes del despliegue que falló.
const ULTIMA_PREVIA = '20261127100000_correlativo_desde_mil';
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

if (!migraciones.includes(ULTIMA_PREVIA)) {
  console.error(`FALLA No encuentro la migración ${ULTIMA_PREVIA} en ${carpetaMigraciones}`);
  process.exit(1);
}

const antes = migraciones.filter((nombre) => nombre <= ULTIMA_PREVIA);
const despues = migraciones.filter((nombre) => nombre > ULTIMA_PREVIA);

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

const contarHistorial = async () => {
  const { rows: [conteo] } = await cliente.query(
    `SELECT (SELECT count(*) FROM historial_estado)::int AS estados,
            (SELECT count(*) FROM historial_cambio)::int AS cambios`,
  );
  return conteo;
};

try {
  for (const nombre of antes) await aplicar(cliente, nombre);
  paso(`se aplicaron las ${String(antes.length)} migraciones hasta ${ULTIMA_PREVIA}`, true);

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
  const insertarEvidencia = async (nombreOriginal) => {
    const { rows: [evidencia] } = await cliente.query(
      `INSERT INTO evidencia (sesion_id, nombre_original, mime, tamano, sha256, ruta, subido_por)
       VALUES ($1, $2, 'application/pdf', 1024, $3, $4, $5) RETURNING id`,
      [sesion.id, nombreOriginal, 'a'.repeat(64), `${nombreOriginal}.pdf`, usuario.id],
    );
    return evidencia.id;
  };
  await insertarEvidencia('acta-reunion');
  const evidenciaCierre = await insertarEvidencia('evidencia-cierre');

  const insertarRegistro = async (descripcion) => {
    const { rows: [registro] } = await cliente.query(
      `INSERT INTO registro (sesion_id, carrera_id, nivel_impacto, descripcion, fecha_comprometida, actualizado_por)
       VALUES ($1, $2, 'PERFIL_EGRESO', $3, '2026-12-01', $4)
       RETURNING id, correlativo`,
      [sesion.id, carrera.id, descripcion, usuario.id],
    );
    return registro;
  };
  const cerrado = await insertarRegistro('Ajuste cerrado en producción');
  const anulado = await insertarRegistro('Ajuste anulado');
  const abierto = await insertarRegistro('Ajuste abierto');

  // Cierre y anulación por el camino normal: el registro está abierto, así que los triggers y los
  // CHECK los aceptan y escriben su historial como lo haría la API.
  await cliente.query(
    `UPDATE registro SET estado = 'CERRADO', fecha_efectiva = '2026-11-20', evidencia_cierre_id = $2,
       comentario_cierre = 'Cerrado con evidencia', actualizado_por = $3 WHERE id = $1`,
    [cerrado.id, evidenciaCierre, usuario.id],
  );
  await cliente.query(
    "UPDATE registro SET estado = 'ANULADO', motivo_anulacion = 'Duplicado', actualizado_por = $2 WHERE id = $1",
    [anulado.id, usuario.id],
  );
  const historialAntes = await contarHistorial();
  paso(
    'la línea base tiene un registro cerrado, uno anulado y su historial',
    historialAntes.estados === 5 && historialAntes.cambios === 2,
    `${String(historialAntes.estados)} estados, ${String(historialAntes.cambios)} cambios`,
  );

  for (const nombre of despues) {
    await aplicar(cliente, nombre);
    paso(`se aplica ${nombre}`, true);
  }

  const leer = async (id) => {
    const { rows: [fila] } = await cliente.query(
      `SELECT estado, correlativo, retroalimentacion, fecha_aplicacion::text AS fecha_aplicacion,
              evidencia_cierre_id, comentario_cierre, motivo_anulacion,
              fecha_solicitud::text AS fecha_solicitud, procedencia_id
       FROM registro WHERE id = $1`,
      [id],
    );
    return fila;
  };
  const filaCerrado = await leer(cerrado.id);
  const filaAnulado = await leer(anulado.id);
  const filaAbierto = await leer(abierto.id);

  paso(
    'el registro cerrado conserva su estado y sus datos de cierre',
    filaCerrado.estado === 'CERRADO' &&
      filaCerrado.correlativo === cerrado.correlativo &&
      filaCerrado.retroalimentacion === 'Ajuste cerrado en producción' &&
      filaCerrado.fecha_aplicacion === '2026-11-20' &&
      filaCerrado.evidencia_cierre_id === evidenciaCierre &&
      filaCerrado.comentario_cierre === 'Cerrado con evidencia',
    `${filaCerrado.correlativo} ${filaCerrado.estado}`,
  );
  paso(
    'el registro anulado conserva su estado y su motivo',
    filaAnulado.estado === 'ANULADO' && filaAnulado.motivo_anulacion === 'Duplicado' && filaAnulado.correlativo === anulado.correlativo,
    `${filaAnulado.correlativo} ${filaAnulado.estado}`,
  );
  paso(
    'la fecha de solicitud se rellena con la fecha de la reunión en los tres registros',
    [filaCerrado, filaAnulado, filaAbierto].every((fila) => fila.fecha_solicitud === '2026-06-15'),
    [filaCerrado, filaAnulado, filaAbierto].map((fila) => fila.fecha_solicitud).join(', '),
  );
  paso(
    'la procedencia se rellena también en los registros cerrados y anulados',
    [filaCerrado, filaAnulado, filaAbierto].every((fila) => fila.procedencia_id !== null),
  );

  const historialDespues = await contarHistorial();
  paso(
    'las migraciones no escriben historial a nombre de un usuario',
    historialDespues.estados === historialAntes.estados && historialDespues.cambios === historialAntes.cambios,
    `${String(historialDespues.estados)} estados, ${String(historialDespues.cambios)} cambios`,
  );

  const { rows: triggers } = await cliente.query(
    `SELECT tgname, tgenabled FROM pg_trigger
     WHERE tgrelid = 'registro'::regclass AND NOT tgisinternal ORDER BY tgname`,
  );
  paso(
    'los triggers de registro quedan activos',
    triggers.length === 4 && triggers.every((trigger) => trigger.tgenabled === 'O'),
    triggers.map((trigger) => `${trigger.tgname}=${trigger.tgenabled}`).join(', '),
  );

  let rechazo;
  try {
    await cliente.query("UPDATE registro SET retroalimentacion = 'Edición indebida' WHERE id = $1", [cerrado.id]);
  } catch (error) {
    rechazo = error;
  }
  paso(
    'un registro cerrado sigue sin admitir modificaciones',
    rechazo?.code === '23514' && /está cerrado y no admite modificaciones/.test(rechazo.message),
    rechazo ? `${String(rechazo.code)} ${rechazo.message}` : 'el UPDATE no se rechazó',
  );

  await cliente.query("UPDATE registro SET retroalimentacion = 'Ajuste abierto editado' WHERE id = $1", [abierto.id]);
  const { rows: [auditoria] } = await cliente.query(
    'SELECT count(*)::int AS cambios FROM historial_cambio WHERE registro_id = $1',
    [abierto.id],
  );
  paso('una edición de un registro abierto sigue quedando en el historial', auditoria.cambios === 1, `${String(auditoria.cambios)} cambio`);
} catch (error) {
  fallas++;
  console.log(
    `FALLA la migración no se pudo aplicar sobre registros cerrados -> ${String(error.code ?? '')} ${String(error.message).split('\n')[0]}`,
  );
} finally {
  await cliente.end();
  const limpieza = new Client({ connectionString: URL_ADMIN });
  await limpieza.connect();
  await limpieza.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
  await limpieza.end();
}

console.log(`\n${ok} OK, ${fallas} FALLA`);
process.exit(fallas === 0 ? 0 : 1);
