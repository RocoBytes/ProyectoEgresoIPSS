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
- [ ] **D3. Commit de unidad de trabajo, evaluación de revisión nativa, push y PR.**
- [ ] **D4. Servidor.**
  - Copiar el commit con `git archive`.
  - El usuario crea el archivo de variables.
  - `build`, `up --wait` y `ps`.
- [ ] **D5. Comprobaciones públicas.** TLS válido, redirección HTTP→HTTPS, cabeceras, `/api/salud` 200 y 401 sin sesión.
- [ ] **D6. Datos.** Catálogos de ejemplo (primero `--prueba`, después la carga) y 3 cuentas demo.
- [ ] **D7. Límite por IP en producción.** 429 desde el servidor, sigue en 429 con un XFF falso y 401 desde el Mac del usuario.
- [ ] **D8. Informe de cierre.** Pendientes de seguridad y riesgos del servidor compartido.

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

## Siguiente paso

D3: commit de unidad de trabajo, evaluación de revisión nativa, push y PR.
