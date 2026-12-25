# Plataforma de validación del perfil de egreso

Aplicación web interna del IPSS orientada a centralizar el registro de reuniones de retroalimentación curricular y los ajustes acordados para cada carrera. Permite mantener la trazabilidad de los registros y consultar indicadores relacionados con las modificaciones curriculares.

**Stack:** monorepo npm; API NestJS 11 + Prisma 7 + PostgreSQL 16; web React 19 + Vite + Tailwind; Docker Compose con Caddy.

## Informe final y video

- [Informe final del proyecto (PDF)](docs/informes/Informe_final_-_Plataforma_de_validacion_del_perfil_de_egreso_-_IPSS.pdf): incluye como anexos los informes 1 y 2

[![Ver en YouTube el video de presentación de la plataforma](https://img.youtube.com/vi/6atYJGROECU/maxresdefault.jpg)](https://www.youtube.com/watch?v=6atYJGROECU)

*Haz clic en la imagen para ver el video en YouTube.*

## Desarrollo

Requiere Node 26.13.1 (`.nvmrc`) y Docker en ejecución.

```sh
npm ci
npm run dev   # base, migraciones, datos de ejemplo, API en :3000 y web en http://127.0.0.1:5173
```

Usuarios de ejemplo (clave `Demo-2026`): `carla.fuentes@instituto.example`, `matias.sepulveda@instituto.example` y `paula.henriquez@instituto.example`.

## Pruebas

- `npm test`: las pruebas de reglas de base y de migraciones, Jest (API) y Vitest (web).
- `npm run e2e`: cuatro flujos con Playwright contra la pila completa en Compose, más la prueba de caché de la web.
- `npm run test:respaldo`: respalda, destruye, restaura y compara.
- `npm run test:rendimiento`: con 1.000 registros, mide con Chromium la carga del panel y del listado y la respuesta a un filtro (RNF-01 y 02; resultados en [`docs/rendimiento.md`](docs/rendimiento.md)).
- `npm run test:proxy`: comprueba qué IP del usuario le llega a la API detrás de Traefik y en modo autónomo.

## API

El contrato de la API está en [`docs/openapi.json`](docs/openapi.json) (OpenAPI 3.0). Después de cambiar una ruta o un DTO, regenerarlo con `npm run openapi` y versionarlo: `npm test` falla si quedó desactualizado (ADR 0026).

## Más información

- [Manual de uso](docs/manual-usuario.md): guía paso a paso, con imágenes, para quienes usan la plataforma
- [Documento de entrega](docs/entrega.md): trazabilidad de requerimientos, verificación, limitaciones y pendientes
- [Instalación en el servidor](docs/instalacion.md)
- [Instalación en Azure](docs/instalacion-azure.md): VM en Chile Central con horario de encendido y respaldos en Blob Storage
- [Contexto del proyecto](docs/contexto-proyecto.md)
- [Arquitectura](docs/arquitectura.md): diagramas de contexto, contenedores, módulos, modelo de datos, flujos y despliegue
- [Decisiones de arquitectura](docs/adr/)
- [Contrato de la API (OpenAPI)](docs/openapi.json)
- [Guía para quien programa (`CLAUDE.md`)](CLAUDE.md)
