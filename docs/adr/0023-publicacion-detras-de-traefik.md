# 0023. Publicación detrás de un Traefik existente

- Estado: Aceptada
- Fecha: 2026-12-03

## Contexto

El servidor de producción ya tiene un Traefik compartido que ocupa el 80 y el 443 y atiende a unas veinte aplicaciones. El `proxy` de `compose.yaml` publica esos mismos puertos, así que no puede arrancar ahí. Además, en la red de Traefik hay al menos diez contenedores con el alias DNS `web`: al unir nuestro proxy a esa red, `reverse_proxy web:80` podía resolver al contenedor de otra aplicación. Y si Caddy no confía en Traefik, reemplaza `X-Forwarded-For` por la IP de Traefik y el límite de ingreso bloquea a todos juntos.

## Decisión

- **Traefik es dueño del 80 y el 443.** `compose.traefik.yaml` es una variante opcional (`-f compose.yaml -f compose.traefik.yaml`): quita los puertos del `proxy`, lo une a la red de Traefik, le pone las etiquetas de ruteo y hace que Caddy sirva HTTP plano. Solo `proxy` entra a esa red. El modo autónomo, que prueban el CI y e2e, no cambia.
- **Alias únicos:** `api` e `web` se publican en `frontal` como `ipss-api` e `ipss-web`, y el `Caddyfile` apunta a ellos.
- **Cadena de confianza:** `PROXIES_ADICIONALES` (vacío por defecto) agrega la subred de Traefik a `trusted_proxies`, y la API usa `TRUST_PROXY=2` (cliente → Traefik → Caddy → API; Caddy agrega la IP de Traefik). Como esa subred también es de otros contenedores, el ADR 0024 exige además un secreto que solo agrega Traefik.
- **Imágenes construidas en el servidor para este despliegue:** `npm audit` falla por `cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m, solo Windows) y la corrección, 7.1.2 (publicada el 2026-11-29), queda retenida por `min-release-age=7` hasta el 2026-12-06. No se salta esa defensa. Al actualizar la dependencia se retoma la ruta normal: CI publica en GHCR y el servidor hace `pull`.

## Consecuencias

- Nombres de entrypoint, certresolver y middleware de las etiquetas son los del Traefik actual; en otro servidor hay que adaptarlos.
- El `readTimeout` por defecto de Traefik v3 (60 s) limita las cargas grandes: 100 MB exigen más de unos 13 Mbps de subida. Es configuración compartida y no se cambia aquí.
- Si la subred de Traefik cambia, hay que actualizar `SUBRED_TRAEFIK`; si no, vuelve el bloqueo conjunto.
- Revertir es `docker compose down`: el router desaparece con el contenedor, sin tocar Traefik ni las otras aplicaciones.
