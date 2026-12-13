# Despliegue en producción detrás de un Traefik existente

Ubicación: `odd/tasks/despliegue-produccion.md` · Espejo en Engram: `odd/despliegue-produccion/tasks`

## Objetivo

Publicar la plataforma el 03-12-2026 en el servidor `emgusprod` con el dominio `ipss.futura.cl`, después de validar la ciberseguridad.

## Problema

En el servidor, un Traefik compartido (`docuseal_traefik` v3.6.7) ya ocupa los puertos 80 y 443 y atiende a otras aplicaciones. El `proxy` de `infra/compose.yaml` publica esos mismos puertos, así que no puede arrancar ahí.

Si Caddy queda detrás de Traefik sin más cambios, no confía en Traefik y reemplaza `X-Forwarded-For` por la IP de Traefik. La API vería entonces una sola IP para todos y el límite de ingreso bloquearía a todos juntos.

## Por qué así

- **Variante opcional `infra/compose.traefik.yaml`:** el modo autónomo, que prueban el CI y e2e, no cambia.
- **Imágenes construidas en el servidor (decisión del usuario):** `npm audit` falla por `cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m, solo afecta a Windows). La corrección (7.1.2, del 29-11) queda fuera de `min-release-age=7` hasta el 06-12, y no se salta esa defensa.
- **Datos (decisión del usuario):** catálogos con las filas de ejemplo de la plantilla del CLI y 3 cuentas demo con claves temporales aleatorias.

## Alcance autorizado

Plan aprobado por el usuario el 03-12-2026.

- **En `infra/Caddyfile`:** `{$PROXIES_ADICIONALES}` al final de `trusted_proxies`, vacío por defecto.
- **Alias únicos en `infra/compose.yaml` y upstreams del Caddyfile:** `api` y `web` reciben los alias `ipss-api` e `ipss-web` en `frontal`, y el Caddyfile apunta a ellos. En la red compartida `docuseal_docuseal-net` al menos 10 contenedores ajenos tienen el alias `web`, así que `reverse_proxy web:80` podía resolver a otra aplicación (hallazgo durante D1).
- **`infra/compose.traefik.yaml`:** el proxy sin puertos publicados, en HTTP plano, unido a la red de Traefik y con etiquetas de ruteo. La API usa `TRUST_PROXY=2`.
- **Documentación:** ADR 0023 y una sección nueva en `docs/instalacion.md`.
- **Entrega:** push de la rama `despliegue-traefik` y PR hacia `main`. El merge lo decide el usuario.
- **En el servidor:**
  - crear `~/ipss`, construir y levantar el proyecto Compose `ipss`;
  - unir solo `proxy` a `docuseal_docuseal-net`;
  - cargar los catálogos de ejemplo y las 3 cuentas;
  - hacer 22 intentos de ingreso de prueba.

Fuera de alcance:
- **Sin tocar:** Traefik, las otras aplicaciones del servidor, las reglas SQL, los roles, las versiones, `.npmrc` y el CI.
- **Lo crea el usuario:** el archivo de variables del servidor, porque el hook de secretos bloquea los comandos que lo nombran.

## Restricciones

- Las de `CLAUDE.md`.
- Los secretos se generan en el servidor y nunca pasan por la conversación.
- Las claves temporales van a un archivo con permisos 600 en el servidor.

## Modo de pruebas

TDD no está configurado en el proyecto, así que se usan checks funcionales:
- `caddy adapt` sobre el Caddyfile;
- `docker compose config` con la variante Traefik;
- `npm run lint`, `npm run typecheck` y `npm test`, con `npm run e2e` en Compose;
- después del despliegue, comprobaciones con `curl`.

## Tareas

- [x] **D1. Variante Traefik, ADR 0023 y documentación de instalación.**
  - Ruta: delegada a un escritor.
  - Disparador: 2 o más archivos no triviales (compose nuevo, ADR, guía).
- [x] **D2. Verificación local.** `caddy adapt` con y sin variables, `compose config` con la variante, lint, typecheck, test y e2e.
- [x] **D3. Commit de unidad de trabajo, evaluación de revisión nativa, push y PR.**
- [x] **D4. Servidor.**
  - Copiar el commit con `git archive`.
  - El usuario crea el archivo de variables.
  - `build`, `up --wait` y `ps`.
- [x] **D5. Comprobaciones públicas.** TLS válido, redirección HTTP→HTTPS, cabeceras, `/api/salud` 200 y 401 sin sesión.
- [x] **D6. Datos.** Catálogos de ejemplo (primero `--prueba`, después la carga) y 3 cuentas demo.
- [x] **D7. Límite por IP en producción.** 429 desde el servidor, sigue en 429 con un XFF falso y 401 desde el Mac del usuario.
- [x] **D8. Informe de cierre.** Pendientes de seguridad y riesgos del servidor compartido.

## Criterios de aceptación

- `migrar` termina en `Exited (0)` y `proxy`, `web`, `api`, `bd` y `respaldo` quedan healthy, sin puertos publicados.
- `https://ipss.futura.cl` responde con un certificado válido, HSTS y CSP, y sin cabecera `Server`.
- El límite de ingreso distingue a cada cliente y no se puede falsear con `X-Forwarded-For`.
- El modo autónomo pasa e2e sin cambios.

## Avance y evidencia

- **D1 (delegada, sonnet):** `infra/Caddyfile`, `infra/compose.yaml`, `infra/compose.traefik.yaml`, ADR 0023 y `docs/instalacion.md`.
- **D2 (03-12-2026):**
  - `caddy adapt` autónomo: escucha en :443, HTTPS automático, proxies de confianza = los 15 rangos de Cloudflare, destinos `ipss-api:3000` e `ipss-web:80`.
  - `caddy adapt` en modo Traefik: escucha solo en :80, sin certificado, proxies de confianza + 172.18.0.0/16.
  - `caddy validate` válido en ambos modos.
  - `compose config` con la variante: el proxy no publica puertos, 12 etiquetas interpoladas, `TRUST_PROXY=2`. Solo con el base: publica 80/443 y `TRUST_PROXY=1`.
  - `npm run lint` rc=0 · `npm run typecheck` rc=0.
  - `npm test` rc=0: 26 de 26 reglas de base, Jest 321/321, Vitest 173/173.
  - `npm run e2e` rc=0: 3 de 3 flujos.
- **D3:**
  - Commit `330d3bb`.
  - `gentle-ai review assess --base-ref main --committed-only`: riesgo medio (`executable_change` en el Caddyfile), 193 líneas, `review_due=false` (`under_budget`). Queda pendiente en el tramo.
  - Push de `despliegue-traefik` y PR #8 hacia `main`. Se espera que el CI falle en `npm audit` por `cross-spawn`; el merge lo decide el usuario.
- **D4 (03-12-2026):**
  - El usuario creó el archivo de variables (permisos 600, 10 variables; claves de 48, 48, 48 y 64 caracteres). Ya existía de una corrida suya anterior y su comando no lo sobrescribió.
  - Primer intento fallido. El `umask` del usuario en el servidor es `0007`, así que el árbol extraído quedó en `660`/`770`:
    - `postgres` no pudo leer `00_roles.sh` («Permission denied»): la base quedó sin roles ni base `ipss`.
    - `migrar` falló con `EACCES` en `prisma.config.ts`, que se había copiado a la imagen con `660`.
  - Corrección:
    - `docker compose down -v`: se borraron los 5 volúmenes `ipss_*` recién creados y vacíos.
    - `chmod go=rX` sobre el árbol, sin tocar el archivo de variables, que sigue en 600.
    - Reconstrucción de las imágenes.
    - Nota en `docs/instalacion.md` («Permisos»).
  - Resultado: `build` en 3 min 47 s; `up -d --wait` con rc=0.
  - `migrar`: `Exited (0)`. `bd`, `api`, `web`, `proxy` y `respaldo`: healthy, sin puertos publicados en el equipo.
- **D5:**
  - Certificado de Let's Encrypt (YR1) para `ipss.futura.cl`, válido hasta el 03-03-2027.
  - `/`: HTTP/2 200 con HSTS, CSP estricta, `nosniff` y `Referrer-Policy`, sin `Server` ni `X-Powered-By`.
  - `http://` → 301 a `https://`.
  - `/api/salud` 200, con la base en `ok`.
  - `/api/registros` sin sesión: 401.
- **D6:**
  - `catalogos --prueba`, luego la carga: 4 sectores, 10 carreras, 52 asignaturas y módulos, 6 canales.
  - Tres cuentas activas, según `usuarios listar`:
    - Carla: DIRECTOR_SECTORIAL, Ingeniería y Tecnologías.
    - Matías: DIRECTOR_CARRERA, Ingeniería en Informática.
    - Paula: ASEGURAMIENTO_CALIDAD.
  - Las claves temporales están en `~/ipss/claves-iniciales.txt` (600) y no pasaron por la conversación.
- **D7:**
  - Desde el servidor, 20 intentos dan 401 y el 21.º da 429.
  - Con `X-Forwarded-For` y `CF-Connecting-IP` falsos sigue en 429: la IP no se puede falsear.
  - Desde el Mac del usuario da 401: cada cliente tiene su propio contador.
- **D8:** informe entregado en la conversación. Queda pendiente que el usuario confirme el ingreso en el navegador con una cuenta demo.

## Pendientes

- **Medio.** Actualizar `cross-spawn` a 7.1.2 desde el 06-12. Con eso vuelve el CI verde y la publicación por etiqueta en GHCR.
- **Medio.** `proxy` y `web` corren con privilegios por defecto. Falta agregar `cap_drop`, `no-new-privileges` y `NET_BIND_SERVICE`.
- **Medio.** Los respaldos no van cifrados y quedan en el mismo equipo. Falta una copia fuera del servidor.
- **Bajo.** El `readTimeout` de 60 s de Traefik limita los envíos grandes.
- **Servidor compartido.** Las observaciones para quien lo administra se retiraron de este documento porque el repositorio es público. Deben comunicarse por un canal privado.

## Siguiente paso

El usuario confirma el ingreso en el navegador, lee las claves y borra el archivo. Las decisiones sobre el merge de PR #8 y sobre los pendientes son suyas.
