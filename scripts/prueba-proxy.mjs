// Prueba de la cadena de confianza del proxy (ADR 0024). Arma con Docker una red que hace de la red compartida de
// Traefik y otra que hace de `frontal`, con el Caddyfile real y un upstream falso que responde con los X-Forwarded-*
// que recibe. Desde un contenedor de la red "de Traefik" comprueba qué encabezados le llegan a la API según la
// petición traiga o no el secreto que agrega Traefik. Todo usa el prefijo `ipss-prueba-proxy` y se borra al terminar,
// aunque algo falle. Usa solo módulos de Node para no sumar dependencias.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

const raiz = resolve(import.meta.dirname, '..');
const PREFIJO = 'ipss-prueba-proxy';
const RED_TRAEFIK = `${PREFIJO}-traefik`;
const RED_FRONTAL = `${PREFIJO}-frontal`;
const PROXY = `${PREFIJO}-caddy`;
const UPSTREAM = `${PREFIJO}-api`;
const HOST = 'ipss.prueba';
// TEST-NET-3 (RFC 5737): nunca es la IP de un contenedor, así que si aparece en la respuesta es la inventada.
const IP_INVENTADA = '203.0.113.7';
const SECRETO = randomBytes(32).toString('hex');

// La misma imagen del proxy de producción: se lee de infra/compose.yaml para que no quede atrás cuando se actualice.
// También hace de upstream falso y de cliente, porque trae wget.
// Se busca `image:` dentro del bloque del servicio `proxy`, en cualquier posición: otras claves pueden ir antes
// (`logging: *registros` ya va primero). El bloque termina en la primera línea con sangría de dos espacios o menos.
function imagenDelProxy(compose) {
  const lineas = compose.split(/\r?\n/);
  const inicio = lineas.findIndex((linea) => /^ {2}proxy:\s*$/.test(linea));
  if (inicio === -1) return undefined;
  for (const linea of lineas.slice(inicio + 1)) {
    if (linea.trim() === '' || linea.trimStart().startsWith('#')) continue;
    if (!/^ {3}/.test(linea)) return undefined;
    const clave = /^ {4}image:\s*(\S+)/.exec(linea);
    if (clave !== null) return clave[1];
  }
  return undefined;
}
const imagen = imagenDelProxy(readFileSync(join(raiz, 'infra/compose.yaml'), 'utf8'));
if (imagen === undefined) throw new Error('No encontré la imagen del servicio proxy en infra/compose.yaml');

const temporal = mkdtempSync(join(tmpdir(), `${PREFIJO}-`));
const fallas = [];

function docker(args, { permitirFallo = false } = {}) {
  const resultado = spawnSync('docker', args, { cwd: raiz, encoding: 'utf8' });
  // Sin Docker (no instalado o detenido) no hay salida: se informa esa causa y no un TypeError posterior.
  if (resultado.error !== undefined) throw new Error(`No se pudo ejecutar docker: ${resultado.error.message}`);
  if (resultado.status !== 0 && !permitirFallo) {
    console.error(resultado.stdout);
    console.error(resultado.stderr);
    throw new Error(`Falló: docker ${args.slice(0, 6).join(' ')} (código ${String(resultado.status)})`);
  }
  return resultado.stdout.trim();
}

function limpiar() {
  docker(['rm', '-f', PROXY, UPSTREAM], { permitirFallo: true });
  docker(['network', 'rm', RED_TRAEFIK, RED_FRONTAL], { permitirFallo: true });
}

/** Espera a que el contenedor responda en `url` desde adentro, con wget como el healthcheck de compose.yaml. */
function esperar(contenedor, url) {
  for (let intento = 0; intento < 30; intento += 1) {
    if (spawnSync('docker', ['exec', contenedor, 'wget', '-q', '-O', '/dev/null', url]).status === 0) return;
    spawnSync('sleep', ['1']);
  }
  throw new Error(`${contenedor} no respondió en ${url}:\n${docker(['logs', contenedor], { permitirFallo: true })}`);
}

/** Levanta el proxy con el Caddyfile real y lo une a las dos redes, como en compose.yaml + compose.traefik.yaml. */
function levantarProxy(variables) {
  docker(['rm', '-f', PROXY], { permitirFallo: true });
  const entorno = Object.entries({ DOMINIO: `http://${HOST}`, ...variables }).flatMap(([clave, valor]) => ['-e', `${clave}=${valor}`]);
  docker(['run', '-d', '--name', PROXY, '--network', RED_FRONTAL, ...entorno, '-v', `${join(raiz, 'infra/Caddyfile')}:/etc/caddy/Caddyfile:ro`, imagen]);
  docker(['network', 'connect', RED_TRAEFIK, PROXY]);
  // La API de administración responde cuando la configuración cargó.
  esperar(PROXY, 'http://127.0.0.1:2019/config/');
}

/**
 * Pide `ruta` desde otro contenedor de la red de Traefik y devuelve su IP y los encabezados que vio el upstream.
 * El upstream falso responde `clave=valor|clave=valor`; cada par se corta en el primer `=`.
 */
function pedir(encabezados, ruta = '/api/eco') {
  const args = Object.entries({ Host: HOST, ...encabezados }).flatMap(([clave, valor]) => ['--header', `${clave}: ${valor}`]);
  const salida = docker(['run', '--rm', '--network', RED_TRAEFIK, imagen, 'sh', '-c', 'hostname -i && exec wget -qO- "$@"', 'sh', ...args, `http://${PROXY}${ruta}`]);
  const [ip = '', cuerpo = ''] = salida.split('\n');
  const pares = cuerpo.split('|').map((par) => [par.slice(0, par.indexOf('=')), par.slice(par.indexOf('=') + 1)]);
  return { ip: ip.trim(), ...Object.fromEntries(pares) };
}

function comprobar(caso, obtenido, esperado) {
  const ok = obtenido === esperado;
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${caso}: ${JSON.stringify(obtenido)}${ok ? '' : ` (se esperaba ${JSON.stringify(esperado)})`}`);
  if (!ok) fallas.push(caso);
}

try {
  limpiar();
  writeFileSync(
    join(temporal, 'Caddyfile'),
    // Hace de API (:3000) y de web (:80) a la vez, para cubrir las dos rutas del Caddyfile.
    ':3000, :80 {\n\trespond "xff={header.X-Forwarded-For}|proto={header.X-Forwarded-Proto}|host={header.X-Forwarded-Host}|secreto={header.X-Ipss-Proxy}"\n}\n',
  );
  docker(['network', 'create', RED_TRAEFIK]);
  docker(['network', 'create', '--internal', RED_FRONTAL]);
  docker(['run', '-d', '--name', UPSTREAM, '--network', RED_FRONTAL, '--network-alias', 'ipss-api', '--network-alias', 'ipss-web', '-v', `${temporal}:/etc/caddy:ro`, imagen]);
  esperar(UPSTREAM, 'http://127.0.0.1:3000/');
  // El mismo comando que indica docs/instalacion.md para SUBRED_TRAEFIK.
  const subred = docker(['network', 'inspect', RED_TRAEFIK, '--format', '{{range .IPAM.Config}}{{.Subnet}}{{end}}']);
  const inventados = { 'X-Forwarded-For': IP_INVENTADA, 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'otro.example' };

  console.log(`\n== Modo Traefik (subred de confianza ${subred}, con SECRETO_PROXY)`);
  levantarProxy({ PROXIES_ADICIONALES: subred, SECRETO_PROXY: SECRETO });

  const deTraefik = pedir({ ...inventados, 'X-Ipss-Proxy': SECRETO });
  comprobar('con el secreto se respeta el X-Forwarded-For', deTraefik.xff, `${IP_INVENTADA}, ${deTraefik.ip}`);
  comprobar('con el secreto se respeta el X-Forwarded-Proto', deTraefik.proto, 'https');
  comprobar('con el secreto se respeta el X-Forwarded-Host', deTraefik.host, 'otro.example');
  comprobar('el secreto no llega a la API', deTraefik.secreto, '');

  const vecino = pedir(inventados);
  comprobar('sin el secreto la API ve la IP real del contenedor vecino', vecino.xff, vecino.ip);
  comprobar('sin el secreto se descarta el X-Forwarded-Proto inventado', vecino.proto, 'http');
  comprobar('sin el secreto se descarta el X-Forwarded-Host inventado', vecino.host, HOST);

  const adivino = pedir({ ...inventados, 'X-Ipss-Proxy': 'no-es-el-secreto' });
  comprobar('con un secreto incorrecto la API ve la IP real', adivino.xff, adivino.ip);
  comprobar('un secreto incorrecto tampoco llega a la API', adivino.secreto, '');

  const cadena = pedir({ 'X-Forwarded-For': `${IP_INVENTADA}, 198.51.100.9` });
  comprobar('sin el secreto se descarta también una cadena de varias IPs', cadena.xff, cadena.ip);
  const webDeTraefik = pedir({ ...inventados, 'X-Ipss-Proxy': SECRETO }, '/');
  comprobar('el secreto tampoco llega a la web', webDeTraefik.secreto, '');
  const webVecino = pedir(inventados, '/');
  comprobar('en la ruta de la web, sin el secreto, también se ve la IP real', webVecino.xff, webVecino.ip);

  console.log('\n== Modo autónomo con un proxy de confianza (como Cloudflare), sin SECRETO_PROXY: igual que antes');
  levantarProxy({ PROXIES_ADICIONALES: subred });
  const deConfianza = pedir(inventados);
  comprobar('se respeta el X-Forwarded-For del proxy de confianza', deConfianza.xff, `${IP_INVENTADA}, ${deConfianza.ip}`);
  const conEncabezado = pedir({ ...inventados, 'X-Ipss-Proxy': 'cualquier-valor' });
  comprobar('un X-Ipss-Proxy cualquiera no cambia nada sin SECRETO_PROXY', conEncabezado.xff, `${IP_INVENTADA}, ${conEncabezado.ip}`);

  console.log('\n== Modo autónomo sin proxies adicionales: igual que antes');
  levantarProxy({});
  const directo = pedir(inventados);
  comprobar('Caddy reemplaza el X-Forwarded-For de un cliente que no es de confianza', directo.xff, directo.ip);
} finally {
  limpiar();
  rmSync(temporal, { recursive: true, force: true });
}

if (fallas.length > 0) {
  console.error(`\n${String(fallas.length)} comprobaciones fallaron.`);
  process.exit(1);
}
console.log('\nTodas las comprobaciones pasaron.');
