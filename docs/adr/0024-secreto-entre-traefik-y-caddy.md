# 0024. Secreto compartido entre Traefik y Caddy

- Estado: Aceptada
- Fecha: 2026-12-13

## Contexto

Detrás del Traefik compartido (ADR 0023), Caddy confía en toda la subred de la red de Traefik (`SUBRED_TRAEFIK`) y la API usa `TRUST_PROXY=2`. En esa subred también están los contenedores de las otras aplicaciones del servidor. Cualquiera de ellos puede hablarle directo a Caddy en el puerto 80, sin pasar por Traefik, y mandar un `X-Forwarded-For` inventado. Caddy lo conserva porque el contenedor está en una subred de confianza, y la API lo toma como la IP del usuario. Así el límite de ingreso por IP deja de servir. El bloqueo por cuenta sigue en pie.

No se puede confiar solo en la IP de Traefik, porque cambia cada vez que el contenedor se recrea. Tampoco se puede poner una red dedicada entre Traefik y Caddy sin modificar el Traefik compartido, que no es nuestro.

## Decisión

- **Traefik agrega un secreto.** El middleware `ipss-secreto` se declara en las etiquetas de nuestro `proxy`, no en la configuración de Traefik. Agrega `X-Ipss-Proxy: <SECRETO_PROXY>` en el router HTTPS. Traefik reemplaza cualquier valor que mande el cliente.
- **Caddy solo respeta los `X-Forwarded-*` si viene el secreto.** Si `X-Ipss-Proxy` no coincide con `SECRETO_PROXY`, se descartan `X-Forwarded-For`, `X-Forwarded-Proto` y `X-Forwarded-Host` antes del `reverse_proxy`. Caddy los arma con la IP real del contenedor que le habló. El encabezado del secreto nunca llega a la API ni a la web.
- **En modo autónomo nada cambia.** `SECRETO_PROXY` queda vacío y la regla no se aplica, aunque el cliente mande `X-Ipss-Proxy`. En `compose.traefik.yaml` la variable es obligatoria: si falta, Compose se detiene.
- **Prueba propia:** `npm run test:proxy` levanta el Caddyfile real con un upstream que responde con los encabezados que recibe. Comprueba los dos modos desde un contenedor de la red de Traefik.

## Consecuencias

- Hay una variable más en el servidor. Quien tenga acceso a Docker en el host puede leer el secreto en las etiquetas, pero con ese acceso ya podría hacer cosas peores.
- Para rotar el secreto basta con cambiar la variable y correr `docker compose up -d`, que actualiza a la vez Caddy y la etiqueta que lee Traefik.
- Un contenedor vecino todavía puede mandarle peticiones a Caddy, pero ahora el límite por IP lo cuenta con su IP real.
- La prueba no levanta Traefik: la etiqueta se revisa con `docker compose config`, y su efecto se confirma en el servidor.
