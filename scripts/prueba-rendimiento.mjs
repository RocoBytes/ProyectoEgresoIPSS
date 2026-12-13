// Prueba de rendimiento (RNF-01 y RNF-02): con 1.000 registros, el panel y el listado deben cargar en menos de
// 2 segundos y un filtro debe responder en menos de 1 segundo. Levanta la pila completa de infra/compose.yaml bajo
// un proyecto propio (`ipss-prueba-rendimiento`) con secretos aleatorios y puertos libres, siembra los datos de
// ejemplo, completa los 1.000 registros por SQL con el rol de la API, mide con Chromium a través del proxy real por
// HTTPS y siempre baja el proyecto con sus volúmenes, también si algo falla o si llega Ctrl-C o SIGTERM.
// No toca ningún otro contenedor ni volumen de la máquina. Solo mide: no optimiza nada.
// Usa módulos de Node y el Playwright que el repositorio ya trae para las pruebas de punta a punta.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { cpus, release, totalmem, type } from 'node:os';
import { resolve } from 'node:path';
import process from 'node:process';
import { chromium, devices } from '@playwright/test';

const raiz = resolve(import.meta.dirname, '..');
const PROYECTO = 'ipss-prueba-rendimiento';
const TOTAL_REGISTROS = 1000;
const CORREO = 'paula.henriquez@instituto.example';
// El filtro que se mide: el de sector obliga a la API a cruzar registro con carrera, a diferencia del de estado.
const SECTOR_FILTRO = 'Tecnologías';
const CORRIDAS = 5;
const METAS = { panel: 2000, listado: 2000, filtro: 1000 };

// Se evita el rango efímero del sistema (`listen(0)`), donde otro proceso puede tomar el puerto antes de que lo publique Docker.
async function puertoLibre(excluir = []) {
  for (let intento = 0; intento < 50; intento += 1) {
    const candidato = 20000 + Math.floor(Math.random() * 10000);
    if (excluir.includes(candidato)) continue;
    const libre = await new Promise((alResolver) => {
      const servidor = createServer();
      servidor.once('error', () => alResolver(false));
      servidor.listen(candidato, '0.0.0.0', () => servidor.close(() => alResolver(true)));
    });
    if (libre) return candidato;
  }
  throw new Error('No encontré un puerto libre entre 20000 y 29999');
}

const secreto = (bytes) => randomBytes(bytes).toString('hex');
const puertoHttp = await puertoLibre();
const puertoHttps = await puertoLibre([puertoHttp]);
const base = `https://localhost:${String(puertoHttps)}`;

// Todo secreto nace aquí y solo vive en el entorno de los procesos hijos: nada se escribe en disco.
const entorno = {
  ...process.env,
  // Con `localhost` Caddy emite un certificado de su CA interna: se mide con TLS y HTTP/2, como en producción.
  DOMINIO: 'localhost',
  GHCR_ORG: 'local',
  VERSION: 'rendimiento',
  PUERTO_HTTP: String(puertoHttp),
  PUERTO_HTTPS: String(puertoHttps),
  CLAVE_BD_SUPERUSUARIO: secreto(16),
  CLAVE_BD_MIGRADOR: secreto(16),
  CLAVE_BD_API: secreto(16),
  JWT_SECRETO: secreto(32),
};

function paso(texto) {
  console.log(`\n== ${texto}`);
}

// Se usa `spawn` asíncrono: con `spawnSync` el proceso no atiende señales mientras dura el `up --build`.
// `hijoActual` apunta solo al trabajo interrumpible. Los hijos de limpieza (`down`, `logs`, `ps`) nacen `detached`,
// en su propio grupo de procesos: un Ctrl-C del terminal, que llega a todo el grupo, no interrumpe la bajada.
let hijoActual = null;
function ejecutar(comando, args, { permitirFallo = false, limpieza = false, entrada, reservado = false } = {}) {
  return new Promise((alResolver, alRechazar) => {
    const hijo = spawn(comando, args, { cwd: raiz, env: entorno, stdio: 'pipe', detached: limpieza });
    if (!limpieza) hijoActual = hijo;
    let stdout = '';
    let stderr = '';
    hijo.stdout.on('data', (d) => (stdout += d));
    hijo.stderr.on('data', (d) => (stderr += d));
    hijo.once('error', alRechazar);
    hijo.once('close', (status) => {
      if (hijoActual === hijo) hijoActual = null;
      if (status !== 0 && !permitirFallo) {
        // Una salida `reservado` puede traer la clave de ejemplo: ante un error se muestra solo stderr.
        console.error(reservado ? '' : stdout, stderr);
        alRechazar(new Error(`Falló: ${comando} ${args.slice(0, 8).join(' ')} (código ${String(status)})`));
      } else alResolver({ status: status ?? 1, stdout, stderr });
    });
    if (entrada !== undefined) hijo.stdin.end(entrada);
    else hijo.stdin.end();
  });
}

const compose = (args, opciones) => ejecutar('docker', ['compose', '-p', PROYECTO, '-f', 'infra/compose.yaml', ...args], opciones);

// Por el socket local del contenedor `bd` y con el rol de la API: los datos pasan por los mismos permisos,
// CHECK y triggers que una escritura de la aplicación (correlativo, protección e historial incluidos).
const psqlApi = (args, opciones) => compose(['exec', '-T', 'bd', 'psql', '-U', 'ipss_api', '-d', 'ipss', '-v', 'ON_ERROR_STOP=1', ...args], opciones);
const consultar = async (sql) => (await psqlApi(['-At', '-F', '|', '-c', sql])).stdout.trim();

async function restos() {
  const filtro = `label=com.docker.compose.project=${PROYECTO}`;
  const lista = async (args) => (await ejecutar('docker', args, { permitirFallo: true, limpieza: true })).stdout.split('\n').filter(Boolean).length;
  return {
    contenedores: await lista(['ps', '-aq', '--filter', filtro]),
    volumenes: await lista(['volume', 'ls', '-q', '--filter', filtro]),
    redes: await lista(['network', 'ls', '-q', '--filter', filtro]),
  };
}

// La misma promesa para todos los llamadores: la bajada nunca corre dos veces a la vez.
let bajada = null;
function bajar() {
  bajada ??= (async () => {
    paso(`Bajando ${PROYECTO} con sus volúmenes`);
    try {
      const limpieza = await compose(['down', '--volumes', '--remove-orphans'], { permitirFallo: true, limpieza: true });
      if (limpieza.status !== 0) console.error(limpieza.stderr);
      const { contenedores, volumenes, redes } = await restos();
      console.log(`   contenedores restantes: ${String(contenedores)}, volúmenes restantes: ${String(volumenes)}, redes restantes: ${String(redes)}`);
    } catch (error) {
      console.error(`No se pudo bajar ${PROYECTO}: ${error instanceof Error ? error.message : String(error)}`);
    }
  })();
  return bajada;
}

/** Últimas líneas de los servicios que explican la mayoría de las fallas, antes de que la bajada las borre. */
async function mostrarRegistros() {
  try {
    console.error(`\n== Últimas líneas de api y proxy`);
    console.error((await compose(['logs', '--no-color', '--tail', '40', 'api', 'proxy'], { permitirFallo: true, limpieza: true })).stdout);
  } catch (error) {
    console.error(`No se pudieron leer los registros: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Solo la primera señal actúa: las siguientes se ignoran para que un segundo Ctrl-C no interrumpa la bajada.
let interrumpido = false;
let navegador = null;
for (const [senal, numero] of [['SIGINT', 2], ['SIGTERM', 15]]) {
  process.on(senal, () => {
    if (interrumpido) return;
    interrumpido = true;
    console.error(`\nRecibí ${senal}: interrumpo y bajo ${PROYECTO}`);
    hijoActual?.kill('SIGTERM');
    void (navegador?.close() ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => bajar())
      .finally(() => process.exit(128 + numero));
  });
}

/**
 * Completa la base hasta TOTAL_REGISTROS con ajustes nuevos repartidos entre las 10 carreras (y por eso los 4 sectores),
 * tres años de fecha de solicitud, los tres estados y las procedencias y tipos de modificación activos.
 * `setseed` fija la secuencia de `random()`: dos corridas generan la misma distribución.
 * El trigger asigna el correlativo y deja el registro ABIERTO; el cierre y la anulación se hacen después con UPDATE,
 * igual que en la aplicación, así que los CHECK de cierre (fecha de aplicación y evidencia) y de anulación (motivo)
 * y los historiales se cumplen. Cada cierre lleva su propia fila de evidencia; para no escribir archivos en el
 * volumen, esa fila apunta al archivo (ruta, tamaño y SHA-256) de un cierre de la semilla, que sí existe.
 */
const SQL_GENERAR = `
DO $generar$
DECLARE
  v_hoy constant date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_anio constant integer := extract(year FROM v_hoy)::integer;
  v_faltan constant integer := ${String(TOTAL_REGISTROS)} - (SELECT count(*) FROM registro)::integer;
  v_carreras constant uuid[] := ARRAY(SELECT id FROM carrera ORDER BY nombre);
  v_procedencias constant uuid[] := ARRAY(SELECT id FROM procedencia_informacion WHERE activo ORDER BY nombre);
  v_tipos constant uuid[] := ARRAY(SELECT id FROM tipo_modificacion WHERE activo ORDER BY nombre);
  v_retroalimentaciones constant text[] := ARRAY[
    'Los empleadores piden reforzar el trabajo con casos reales dentro de la asignatura.',
    'Los titulados señalan que faltan horas prácticas antes de la pasantía.',
    'Los docentes proponen actualizar la bibliografía y los recursos digitales de la asignatura.',
    'El comité observa que la evaluación final no mide el resultado de aprendizaje declarado.',
    'Se solicita incorporar herramientas de uso actual en la industria.',
    'Los estudiantes indican que los contenidos se superponen con otra asignatura del mismo semestre.'];
  v_resumenes constant text[] := ARRAY[
    'Incorporar casos aplicados.', 'Aumentar horas prácticas.', 'Actualizar bibliografía.',
    'Ajustar la evaluación final.', 'Incorporar herramientas actuales.', 'Reordenar unidades.'];
  v_motivos constant text[] := ARRAY[
    'Se ingresó dos veces por error.',
    'La observación ya estaba resuelta en la versión vigente del programa.',
    'Corresponde a otra carrera y se registró de nuevo donde corresponde.'];
  v_plantilla record;
  v_anio_solicitud integer;
  v_solicitud date;
  v_desde date;
  v_hasta date;
  v_carrera uuid;
  v_asignatura uuid;
  v_nombre_asignatura text;
  v_autor uuid;
  v_frase integer;
  v_id uuid;
  v_evidencia uuid;
  v_aplicacion date;
  v_prob_cerrado double precision;
  v_azar double precision;
BEGIN
  IF v_faltan < 0 THEN
    RAISE EXCEPTION 'La base ya tiene más de % registros', ${String(TOTAL_REGISTROS)};
  END IF;
  SELECT e.mime, e.tamano, e.sha256, e.ruta INTO v_plantilla
    FROM evidencia e WHERE e.id IN (SELECT evidencia_cierre_id FROM registro)
    ORDER BY e.nombre_original LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La semilla no dejó ningún registro cerrado con evidencia que sirva de plantilla';
  END IF;

  PERFORM setseed(0.2026);
  FOR i IN 1..v_faltan LOOP
    -- Fecha de solicitud: 20 % hace dos años, 35 % el año pasado y 45 % este año, nunca después de hoy.
    v_azar := random();
    v_anio_solicitud := CASE WHEN v_azar < 0.20 THEN v_anio - 2 WHEN v_azar < 0.55 THEN v_anio - 1 ELSE v_anio END;
    v_desde := make_date(v_anio_solicitud, 1, 1);
    v_hasta := LEAST(make_date(v_anio_solicitud, 12, 31), v_hoy);
    v_solicitud := v_desde + floor(random() * (v_hasta - v_desde + 1))::integer;

    -- Carrera al azar y una asignatura de esa carrera: el trigger rechaza una asignatura ajena.
    v_carrera := v_carreras[1 + floor(random() * array_length(v_carreras, 1))::integer];
    SELECT a.id, a.nombre INTO v_asignatura, v_nombre_asignatura
      FROM asignatura a WHERE a.carrera_id = v_carrera AND a.tipo = 'ASIGNATURA' ORDER BY a.nombre
      OFFSET floor(random() * (SELECT count(*) FROM asignatura x WHERE x.carrera_id = v_carrera AND x.tipo = 'ASIGNATURA'))::integer
      LIMIT 1;

    -- Autor: el director de la carrera si tiene uno; si no, el director sectorial de su sector.
    v_autor := coalesce(
      (SELECT uc.usuario_id FROM usuario_carrera uc JOIN usuario u ON u.id = uc.usuario_id
        WHERE uc.carrera_id = v_carrera ORDER BY u.correo LIMIT 1),
      (SELECT us.usuario_id FROM usuario_sector us JOIN carrera c ON c.sector_id = us.sector_id JOIN usuario u ON u.id = us.usuario_id
        WHERE c.id = v_carrera ORDER BY u.correo LIMIT 1));
    IF v_autor IS NULL THEN
      RAISE EXCEPTION 'Ningún usuario de la semilla tiene a cargo la carrera %', v_carrera;
    END IF;

    v_frase := 1 + floor(random() * array_length(v_retroalimentaciones, 1))::integer;
    INSERT INTO registro (carrera_id, nivel_impacto, asignatura_id, procedencia_id, tipo_modificacion_id,
                          retroalimentacion, resumen_ajuste, incorporacion, fecha_solicitud, fecha_comprometida, actualizado_por)
    VALUES (v_carrera, 'ASIGNATURA', v_asignatura,
            v_procedencias[1 + floor(random() * array_length(v_procedencias, 1))::integer],
            v_tipos[1 + floor(random() * array_length(v_tipos, 1))::integer],
            v_retroalimentaciones[v_frase], v_resumenes[v_frase], random() < 0.7,
            v_solicitud, v_solicitud + 30 + floor(random() * 180)::integer, v_autor)
    RETURNING id INTO v_id;

    -- Estado: mientras más antigua la solicitud, más probable que ya esté cerrada; un 7 % se anula.
    v_prob_cerrado := CASE v_anio - v_anio_solicitud WHEN 2 THEN 0.75 WHEN 1 THEN 0.55 ELSE 0.25 END;
    v_azar := random();
    IF v_azar < v_prob_cerrado THEN
      v_aplicacion := LEAST(v_solicitud + 15 + floor(random() * 200)::integer, v_hoy);
      INSERT INTO evidencia (nombre_original, mime, tamano, sha256, ruta, subido_por)
      VALUES ('Programa ' || v_nombre_asignatura || ' ' || to_char(v_aplicacion, 'YYYY') || '.pdf',
              v_plantilla.mime, v_plantilla.tamano, v_plantilla.sha256, v_plantilla.ruta, v_autor)
      RETURNING id INTO v_evidencia;
      UPDATE registro
         SET estado = 'CERRADO', fecha_aplicacion = v_aplicacion, evidencia_cierre_id = v_evidencia,
             comentario_cierre = CASE WHEN random() < 0.3 THEN 'Vigente desde el semestre siguiente.' END,
             actualizado_por = v_autor
       WHERE id = v_id;
    ELSIF v_azar < v_prob_cerrado + 0.07 THEN
      UPDATE registro
         SET estado = 'ANULADO', motivo_anulacion = v_motivos[1 + floor(random() * array_length(v_motivos, 1))::integer],
             actualizado_por = v_autor
       WHERE id = v_id;
    END IF;
  END LOOP;
END
$generar$;
`;

// Año en curso en Santiago: el mismo que usan el trigger del correlativo y el panel para su año por defecto.
const ANIO_SANTIAGO = "extract(year FROM (now() AT TIME ZONE 'America/Santiago'))::int";

/** Lo que cada pantalla debe mostrar con los datos cargados; se calcula en la base, no en la pantalla que se mide. */
async function esperados() {
  const [total, anio, delAnio, delSector] = (
    await consultar(`
      SELECT count(*), ${ANIO_SANTIAGO},
             count(*) FILTER (WHERE extract(year FROM fecha_solicitud)::int = ${ANIO_SANTIAGO}),
             count(*) FILTER (WHERE carrera_id IN (SELECT c.id FROM carrera c JOIN sector s ON s.id = c.sector_id WHERE s.nombre = '${SECTOR_FILTRO}'))
      FROM registro`)
  )
    .split('|')
    .map(Number);
  return { total, anio, delAnio, delSector, sector: SECTOR_FILTRO };
}

async function mostrarDistribucion() {
  const porAnio = await consultar(`
    SELECT extract(year FROM fecha_solicitud)::int, count(*),
           count(*) FILTER (WHERE estado = 'ABIERTO'), count(*) FILTER (WHERE estado = 'CERRADO'), count(*) FILTER (WHERE estado = 'ANULADO')
    FROM registro GROUP BY 1 ORDER BY 1`);
  console.log('   Año de solicitud | total | abiertos | cerrados | anulados');
  for (const fila of porAnio.split('\n')) console.log(`   ${fila.split('|').join(' | ')}`);
  const porSector = await consultar(`
    SELECT s.nombre, count(*) FROM registro r JOIN carrera c ON c.id = r.carrera_id JOIN sector s ON s.id = c.sector_id
    GROUP BY 1 ORDER BY 1`);
  console.log(`   Por sector: ${porSector.split('\n').map((f) => f.replace('|', ': ')).join(', ')}`);
  const [carreras, procedencias, tipos, historiales] = (
    await consultar(`
      SELECT count(DISTINCT carrera_id), count(DISTINCT procedencia_id), count(DISTINCT tipo_modificacion_id),
             (SELECT count(*) FROM historial_estado)
      FROM registro`)
  ).split('|');
  console.log(`   Carreras distintas: ${String(carreras)}, procedencias: ${String(procedencias)}, tipos de modificación: ${String(tipos)}, filas de historial de estado: ${String(historiales)}`);
}

/**
 * Corre dentro de la página. Marca el instante en que la pantalla muestra los datos esperados y, un cuadro después
 * (`requestAnimationFrame` y luego una tarea), el instante en que ese cuadro ya se pintó: ese segundo instante es
 * la medida. En una navegación el cero de `performance.now()` es el inicio de la navegación; en el filtro el cero es
 * el evento `input` o `change` del selector, así que la espera de Playwright no entra en la cifra.
 * Se escribe con `globalThis` porque el lint de los .mjs solo conoce los globales de Node.
 */
function observar({ tipo, esperado, desdeEvento }) {
  const g = globalThis;
  const doc = g.document;
  const estado = { inicio: desdeEvento ? undefined : 0, dom: undefined, pintado: undefined };
  g.__rendimiento = estado;
  const texto = (el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const encabezado = (contenido) => [...doc.querySelectorAll('h2')].find((h) => texto(h) === contenido);
  const filas = () => doc.querySelectorAll('table tbody tr').length;
  const cumple = () => {
    if (tipo === 'panel') {
      // Las cifras del año, la lista de últimos ajustes y al menos una barra del gráfico ya dibujada.
      const cifra = [...doc.querySelectorAll('p[aria-live="polite"]')].some((p) => texto(p) === `${String(esperado.delAnio)} ajustes en ${String(esperado.anio)}`);
      const ultimos = encabezado('Últimos ajustes')?.parentElement?.parentElement?.querySelectorAll('li').length ?? 0;
      return cifra && ultimos >= Math.min(5, esperado.delAnio) && doc.querySelector('.recharts-bar-rectangle') !== null;
    }
    if (tipo === 'listado') return encabezado(`${String(esperado.total)} registros en total`) !== undefined && filas() === Math.min(10, esperado.total);
    return encabezado(`${String(esperado.delSector)} registros con los filtros aplicados`) !== undefined && filas() === Math.min(10, esperado.delSector);
  };
  const observador = new g.MutationObserver(() => revisar());
  function revisar() {
    if (estado.dom !== undefined || estado.inicio === undefined || !cumple()) return;
    estado.dom = g.performance.now();
    observador.disconnect();
    g.requestAnimationFrame(() => g.setTimeout(() => (estado.pintado = g.performance.now()), 0));
  }
  observador.observe(doc, { childList: true, subtree: true, characterData: true, attributes: true });
  if (desdeEvento) {
    const marcar = (evento) => {
      if (estado.inicio === undefined && evento.target?.id === 'f-sector') estado.inicio = g.performance.now();
    };
    doc.addEventListener('input', marcar, true);
    doc.addEventListener('change', marcar, true);
  }
  revisar();
}

/** Espera la marca de `observar` y devuelve los milisegundos medidos; si no llega, dice qué mostraba la pantalla. */
async function esperarMarca(pagina, tipo) {
  try {
    await pagina.waitForFunction(() => globalThis.__rendimiento?.pintado !== undefined, undefined, { timeout: 30_000 });
  } catch (error) {
    const visible = await pagina
      .evaluate(() => [...globalThis.document.querySelectorAll('h1, h2, p[aria-live], [role="alert"], [role="status"]')].map((e) => (e.textContent ?? '').trim()).join(' | '))
      .catch(() => '(no se pudo leer la página)');
    throw new Error(`La medición «${tipo}» no vio los datos esperados en 30 s. La página mostraba: ${visible}`, { cause: error });
  }
  const { inicio, pintado } = await pagina.evaluate(() => globalThis.__rendimiento);
  return pintado - inicio;
}

/** Una navegación en una pestaña nueva: desde el inicio de la navegación hasta los datos pintados. */
async function medirCarga(contexto, ruta, tipo, esperado) {
  const pagina = await contexto.newPage();
  try {
    await pagina.addInitScript(observar, { tipo, esperado, desdeEvento: false });
    await pagina.goto(ruta, { waitUntil: 'commit' });
    return await esperarMarca(pagina, tipo);
  } finally {
    await pagina.close();
  }
}

/** Abre el listado en una pestaña nueva, espera a que cargue y mide desde el cambio del filtro hasta la tabla filtrada. */
async function medirFiltro(contexto, esperado) {
  const pagina = await contexto.newPage();
  try {
    await pagina.addInitScript(observar, { tipo: 'listado', esperado, desdeEvento: false });
    await pagina.goto('/registros', { waitUntil: 'commit' });
    await esperarMarca(pagina, 'listado');
    await pagina.locator('#f-sector option', { hasText: esperado.sector }).waitFor({ state: 'attached' });
    await pagina.evaluate(observar, { tipo: 'filtro', esperado, desdeEvento: true });
    await pagina.selectOption('#f-sector', { label: esperado.sector });
    return await esperarMarca(pagina, 'filtro');
  } finally {
    await pagina.close();
  }
}

const mediana = (valores) => [...valores].sort((a, b) => a - b)[Math.floor(valores.length / 2)];
const ms = (valor) => `${String(Math.round(valor))} ms`;

function imprimirResultados(resultados, frio) {
  const columnas = ['Medición', 'Meta', ...Array.from({ length: CORRIDAS }, (_, i) => `Corrida ${String(i + 1)}`), 'Mediana', 'Máximo', 'Resultado'];
  const filas = Object.entries(resultados).map(([clave, { nombre, corridas }]) => [
    nombre,
    `< ${String(METAS[clave])} ms`,
    ...corridas.map(ms),
    ms(mediana(corridas)),
    ms(Math.max(...corridas)),
    corridas.every((v) => v < METAS[clave]) ? 'cumple' : 'NO CUMPLE',
  ]);
  const anchos = columnas.map((c, i) => Math.max(c.length, ...filas.map((f) => f[i].length)));
  const linea = (celdas) => `| ${celdas.map((c, i) => c.padEnd(anchos[i])).join(' | ')} |`;
  console.log(linea(columnas));
  console.log(`|${anchos.map((a) => '-'.repeat(a + 2)).join('|')}|`);
  for (const f of filas) console.log(linea(f));
  console.log(`\nCarga en frío del panel (caché del navegador vacía, informativa): ${ms(frio)}`);
  console.log(`Calentamiento descartado: ${Object.values(resultados).map((r) => `${r.nombre} ${ms(r.calentamiento)}`).join(', ')}`);
}

let codigo = 1;
try {
  paso(`Levantando la pila (${PROYECTO}, ${base})`);
  await compose(['up', '-d', '--build', '--wait']);

  paso('Sembrando los datos de ejemplo dentro del contenedor de la API');
  await compose(['exec', '-T', '-e', 'NODE_ENV=development', 'api', 'sh', '-c', 'node dist/cli/semilla.js']);

  paso(`Completando ${String(TOTAL_REGISTROS)} registros por SQL con el rol ipss_api`);
  await psqlApi(['-q', '-f', '-'], { entrada: SQL_GENERAR });
  await mostrarDistribucion();
  const esperado = await esperados();
  if (esperado.total !== TOTAL_REGISTROS) throw new Error(`La base quedó con ${String(esperado.total)} registros y no con ${String(TOTAL_REGISTROS)}`);
  console.log(`   El panel debe mostrar ${String(esperado.delAnio)} ajustes en ${String(esperado.anio)}; el filtro por ${SECTOR_FILTRO}, ${String(esperado.delSector)} registros.`);

  // La clave sale de la misma fuente que usó la semilla dentro del contenedor; vive solo en memoria y no se imprime.
  const clave = (await compose(['exec', '-T', 'api', 'node', '-e', "process.stdout.write(require('./dist/cli/datos-ejemplo.js').CLAVE_EJEMPLO)"], { reservado: true })).stdout;

  paso('Midiendo con Chromium');
  navegador = await chromium.launch();
  const contexto = await navegador.newContext({
    ...devices['Desktop Chrome'],
    baseURL: base,
    // Caddy firma `localhost` con su propia CA interna, que el navegador de la prueba no conoce.
    ignoreHTTPSErrors: true,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
  });
  // Se ingresa por la API y no por el formulario: así ninguna pantalla se carga antes de la medición en frío.
  const ingreso = await contexto.request.post('/api/acceso/ingresar', { data: { correo: CORREO, contrasena: clave } });
  if (!ingreso.ok()) throw new Error(`El ingreso de ${CORREO} respondió ${String(ingreso.status())}`);
  console.log(`   Chromium ${navegador.version()}, sesión de ${CORREO}`);

  const frio = await medirCarga(contexto, '/', 'panel', esperado);
  const medir = {
    panel: { nombre: 'Carga del panel', correr: () => medirCarga(contexto, '/', 'panel', esperado) },
    listado: { nombre: 'Carga del listado', correr: () => medirCarga(contexto, '/registros', 'listado', esperado) },
    filtro: { nombre: `Filtro por sector (${SECTOR_FILTRO})`, correr: () => medirFiltro(contexto, esperado) },
  };
  const resultados = {};
  for (const [clave, { nombre, correr }] of Object.entries(medir)) {
    const calentamiento = await correr();
    const corridas = [];
    for (let i = 0; i < CORRIDAS; i += 1) corridas.push(await correr());
    resultados[clave] = { nombre, calentamiento, corridas };
  }
  await navegador.close();
  navegador = null;

  paso(`Resultados (${String(CORRIDAS)} corridas por medición después de una de calentamiento)`);
  imprimirResultados(resultados, frio);
  const cumple = Object.entries(resultados).every(([clave, { corridas }]) => corridas.every((v) => v < METAS[clave]));
  console.log(cumple ? '\nRENDIMIENTO: todas las corridas cumplen sus metas.' : '\nRENDIMIENTO: al menos una corrida no cumple su meta.');

  const docker = (await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}|{{.NCPU}}|{{.MemTotal}}'], { permitirFallo: true })).stdout.trim().split('|');
  const procesador = cpus()[0]?.model ?? 'desconocido';
  console.log(
    `Equipo: ${procesador}, ${String(cpus().length)} núcleos, ${String(Math.round(totalmem() / 2 ** 30))} GiB, ${type()} ${release()}; ` +
      `Docker ${docker[0] ?? '?'} con ${docker[1] ?? '?'} CPU y ${String(Math.round(Number(docker[2]) / 2 ** 30))} GiB para la máquina virtual.`,
  );
  codigo = cumple ? 0 : 1;
} catch (error) {
  console.error(`\nPRUEBA DE RENDIMIENTO: no se pudo completar\n${error instanceof Error ? error.message : String(error)}`);
  await mostrarRegistros();
} finally {
  // El código de la medición se fija antes y ninguna falla de la bajada lo cambia.
  await navegador?.close().catch(() => undefined);
  await bajar();
  process.exitCode = codigo;
}
