# Documento de entrega

Plataforma de validación del perfil de egreso del IPSS. Estado al 15-12-2026: `main` en `0d0401b`, publicado como `v1.3.1`. Está dirigido a quienes evalúan el proyecto y al equipo de TI que lo instala y lo opera.

## Resumen

- Los 15 requerimientos funcionales están implementados y probados. Cuatro de ellos se construyeron sobre un supuesto que el cliente todavía no confirma (sección [Decisiones que esperan al cliente](#decisiones-que-esperan-al-cliente)).
- La CI de `main` está en verde. En local pasan `npm test`, `npm run e2e`, `npm run test:respaldo` y `npm run test:proxy`.
- Las dos últimas, que la CI no corre, estaban rotas por cambios de esquema y de `compose.yaml`. Se corrigieron en esta entrega, junto con el manifiesto de los respaldos, que salía sin conteos (sección [Verificación](#verificación)).
- La versión publicada más reciente es `v1.3.1` (`0d0401b`), y es la que corre en `ipss.futura.cl`, el ambiente de prueba del cliente, desde el 15-12-2026 (sección [Pendientes operativos](#pendientes-operativos)). Respecto de `v1.2.1` suma la administración de cuentas desde la aplicación (ADR 0028), los valores iniciales de procedencia y tipo de modificación (ADR 0027), y `index.html` sin caché, para que cada despliegue se vea de inmediato.
- Quien usa la plataforma tiene una guía paso a paso con imágenes: [`manual-usuario.md`](manual-usuario.md).

## Qué hace y qué queda fuera

La plataforma reúne en un solo lugar la retroalimentación curricular de cada carrera. Cada ajuste se registra sobre una asignatura con su procedencia y su tipo de modificación, y termina cerrado con evidencia o anulado con motivo. A un ajuste se le puede vincular la reunión de la que salió, con sus participantes y su acta. Un panel muestra los indicadores por año, sector y carrera. El dominio completo está en [`contexto-proyecto.md`](contexto-proyecto.md).

Queda fuera el seguimiento de tareas asignadas a personas y toda integración con otros sistemas del instituto (RNF-11).

## Ejecución local

Requiere Node 26.13.1 con npm 11.20 (`.nvmrc`) y Docker en ejecución. Los comandos se corren desde la raíz.

```sh
npm ci
npm run dev   # base, migraciones, datos de ejemplo, API en http://127.0.0.1:3000/api y web en http://127.0.0.1:5173
```

Usuarios de ejemplo, todos con la clave `Demo-2026`:

| Usuario | Rol |
| --- | --- |
| `carla.fuentes@instituto.example` | Director Sectorial |
| `matias.sepulveda@instituto.example` | Director de Carrera |
| `paula.henriquez@instituto.example` | Aseguramiento de la Calidad |

Para `npm run e2e` y `npm run test:rendimiento` hay que instalar Chromium una vez: `npx playwright install chromium`.

## Instalación y despliegue

La guía completa para TI está en [`instalacion.md`](instalacion.md). En el servidor solo se necesitan Docker Engine y Compose v2; no hace falta Node. Para Azure hay un manual aparte, [`instalacion-azure.md`](instalacion-azure.md): VM en Chile Central, encendida de lunes a viernes de 08:00 a 20:00, con respaldos copiados a Blob Storage. Ese manual se probó en Azure el 17-12-2026, por CLI, desde la creación de los recursos hasta la restauración de un respaldo desde Blob Storage, con una suscripción Azure for Students. Esa suscripción no permite Chile Central, así que la prueba se hizo en New Zealand North. El informe, con la evidencia y lo que quedó sin probar, está en [`prueba-azure.md`](prueba-azure.md).

| Paso | Qué hacer | Referencia |
| --- | --- | --- |
| 1. Archivos | Copiar `infra/` completa desde `main`, con permisos `644` y `755`. | `instalacion.md`, «Archivos» |
| 2. Variables | Copiar `infra/.env.ejemplo` a `infra/.env` (permisos `600`) y completarlo. `VERSION=v1.3.1`. | `instalacion.md`, «Variables» |
| 3. Modo | **Autónomo:** Caddy publica el 80 y el 443. **Detrás de un Traefik existente:** `COMPOSE_FILE=compose.yaml:compose.traefik.yaml`, más `RED_TRAEFIK`, `SUBRED_TRAEFIK` y `SECRETO_PROXY` (`openssl rand -hex 32`, solo hexadecimal). | ADR 0023 y 0024 |
| 4. Arranque | `docker compose up -d --wait`. `migrar` termina con `Exited (0)` y los demás servicios quedan *healthy*. | `instalacion.md`, «Puesta en marcha» |
| 5. Datos | Catálogos desde una planilla y cuentas por línea de comandos. | ADR 0018 |
| 6. Respaldos | Diarios a las 03:00 en el volumen `respaldos`, 14 días. TI debe copiarlos fuera del servidor. | ADR 0019 |

**Al actualizar desde una versión anterior a `v1.1.0`, todas las cuentas deben cambiar su contraseña en el primer ingreso.** La migración `20261213200000_debe_cambiar_clave` marca todas las cuentas que ya existen, porque cada clave la entregó un operador. Cada persona ingresa con la clave que ya tiene y elige una propia de al menos 15 caracteres. Conviene avisarlo antes. Quien la haya olvidado recibe una temporal nueva con `usuarios restablecer-clave --correo ...` (ADR 0025).

La etiqueta `v1.3.1` apunta a `0d0401b`. Su CI (ejecución `49650915491`) publicó `ipss-api` e `ipss-web` en GHCR con los cuatro jobs en verde, y es la versión instalada en `ipss.futura.cl`.

## Matriz de trazabilidad

Estados: **cumple**; **cumple con supuesto**, cuando depende de una decisión que el cliente no confirma; **parcial**; **pendiente**.

Rutas abreviadas: «API» es `apps/api/src/`, «web» es `apps/web/src/` y «prueba API» es `apps/api/test/`. Los flujos de punta a punta están en `e2e/pruebas/`:

1. Carla registra un ajuste y lo encuentra en Registros.
2. Carla cierra un registro con evidencia y el panel cuenta uno más.
3. Paula solo consulta: no ve acciones y descarga el acta.
4. Carla registra una reunión con participantes y le vincula un ajuste.

### Requerimientos funcionales

| RF | Requisito | Estado | Implementación | Pruebas | ADR |
| --- | --- | --- | --- | --- | --- |
| RF-01 | Inicio de sesión con correo y contraseña | cumple | API `acceso/` (`POST /api/acceso/ingresar`, `contrasenas.service.ts`); web `acceso/PaginaIngreso.tsx` | `acceso-ingreso.e2e-spec.ts`, `contrasenas.service.spec.ts`, `PaginaIngreso.test.tsx`; los 4 flujos ingresan | 0009, 0010 |
| RF-02 | Sesión activa y funciones según el rol | cumple con supuesto (decisiones 2 y 3) | API `acceso/autenticacion.guard.ts`, `roles.guard.ts`, `alcance.service.ts`, `tokens.service.ts`; web `comun/RutaProtegida.tsx`, `comun/useInactividad.ts` | `acceso-sesion.e2e-spec.ts`, `rutas-y-roles.e2e-spec.ts`, `clave-temporal.e2e-spec.ts`, `tokens.service.spec.ts`, `RutaProtegida.test.tsx`, `useInactividad.test.ts`; flujo 3 | 0002, 0009, 0025 |
| RF-03 | Registro del ajuste con sus campos y fechas | cumple | API `ajustes/` (`POST /api/ajustes`); migraciones `20261210120000_catalogos_ajuste` y `20261210130000_ajuste_campos`; web `ajustes/PaginaNuevoAjuste.tsx` | `ajustes.e2e-spec.ts`, `PaginaNuevoAjuste.test.tsx`; flujo 1 | 0011 |
| RF-04 | Evidencia de cierre en PDF, JPG o PNG | cumple | API `evidencias/` (`validador-archivos.ts`, `disco-local.ts`, `GET /api/evidencias/:id/descarga`) y `registros/cierre-anulacion.service.ts` | `evidencias.e2e-spec.ts`, `cierre-anulacion.e2e-spec.ts`, `disco-local.spec.ts`, `subida-evidencias.interceptor.spec.ts`; flujos 2 y 3 | 0005, 0013, 0016 |
| RF-05 | Ajuste sobre una asignatura del catálogo de su carrera | cumple | API `ajustes/ajustes.service.ts`; en la base, CHECK `registro_objeto_segun_nivel` y trigger `registro_validar_objeto` (migración `20261127090000_reglas_objeto`) | `reglas-objeto.e2e-spec.ts`, `ajustes.e2e-spec.ts` | 0004, 0012 |
| RF-06 | Versiones de malla por carrera | cumple con supuesto (decisión 9) | API `mallas/` (`GET` y `POST /api/mallas`); web `mallas/PaginaMallas.tsx`, `mallas/DialogoMalla.tsx` | `mallas.e2e-spec.ts`, `errores-malla.spec.ts`, `PaginaMallas.test.tsx` | 0005, 0022 |
| RF-07 | Indicadores del año | cumple | API `reportes/reportes.service.ts` (`GET /api/reportes/panel`); web `panel/PaginaPanel.tsx`, `panel/calculos.ts` | `reportes.e2e-spec.ts`, `PaginaPanel.test.tsx`, `calculos.test.ts`; flujo 2; `test:rendimiento` | 0017 |
| RF-08 | Distribuciones, participantes por vínculo y últimos ajustes | cumple | API `reportes/reportes.service.ts` (incluye `porVinculo`); web `panel/` | `reportes.e2e-spec.ts`, `PaginaPanel.test.tsx` | 0017 |
| RF-09 | Listado con filtros combinables | cumple con supuesto (decisión 8) | API `registros/registros.service.ts`, `registros/filtros-registros.ts`; web `registros/PaginaRegistros.tsx` | `registros.e2e-spec.ts`, `PaginaRegistros.test.tsx`; flujo 1; `test:rendimiento` | 0015, 0022 |
| RF-10 | Exportación a Excel de las filas filtradas | cumple con supuesto (decisión 9) | API `registros/exportacion-registros.service.ts` (`GET /api/registros/exportar`, mismo constructor de filtros que el listado) | `exportacion.e2e-spec.ts`, `ExportarRegistros.test.tsx` | 0022 |
| RF-11 | Ficha con datos, evidencia, historial y ajustes de la misma reunión | cumple | API `registros/registros.service.ts` (`GET /api/registros/:id`); web `registros/PaginaDetalle.tsx`, `registros/trazabilidad.ts` | `registros.e2e-spec.ts`, `PaginaDetalle.test.tsx`, `trazabilidad.test.ts` | 0003 |
| RF-12 | Cierre con fecha de aplicación, evidencia y comentario | cumple | API `registros/cierre-anulacion.service.ts` (`POST /api/registros/:id/cierre`); CHECK de cierre en la base; web `registros/DialogoCerrar.tsx` | `cierre-anulacion.e2e-spec.ts`, `CierreAnulacion.test.tsx`, `test:bd`; flujo 2 | 0006, 0016 |
| RF-13 | Anulación con motivo y sin borrado físico | cumple | API `POST /api/registros/:id/anulacion`; CHECK de anulación; `ipss_api` sin DELETE ni TRUNCATE, salvo DELETE sobre las tablas de alcance de usuario (`infra/bd/00_roles.sh` y migraciones; ADR 0028); web `registros/DialogoAnular.tsx` | `cierre-anulacion.e2e-spec.ts`, `CierreAnulacion.test.tsx`, `test:bd` | 0016 |
| RF-14 | Tres estados con el mismo nombre en toda la aplicación | cumple | Enumeración `EstadoRegistro` en `apps/api/prisma/schema.prisma`; trigger `proteger_registro`; etiquetas «Abierto», «Cerrado» y «Anulado» en la web | `test:bd`, `cierre-anulacion.e2e-spec.ts`, `PaginaRegistros.test.tsx` | 0016 |
| RF-15 | Reuniones con participantes estructurados, acta y vínculo de ajustes | cumple | API `reuniones/` (`GET`, `POST /api/reuniones`, `PATCH /api/reuniones/:id/vinculos`); migración `20261210150000_participantes`; web `reuniones/` | `reuniones.e2e-spec.ts`, `PaginaNuevaReunion.test.tsx`, `PaginaReunion.test.tsx`, `PaginaReuniones.test.tsx`, `test:bd`; flujo 4 | Sin ADR propio: decisiones en `contexto-proyecto.md`, «Decisiones tomadas» |

### Requerimientos no funcionales

| RNF | Requisito | Estado | Implementación | Pruebas | ADR |
| --- | --- | --- | --- | --- | --- |
| RNF-01 y 02 | Carga en menos de 2 s y filtro en menos de 1 s con 1.000 registros | cumple (medido en un equipo de desarrollo) | Paginación de 10 filas y agregación del panel en SQL | `npm run test:rendimiento`; resultados en [`rendimiento.md`](rendimiento.md) | 0017 |
| RNF-03 a 05 | Seguridad de acceso y de archivos | cumple, con las limitaciones de la sección [Limitaciones conocidas](#limitaciones-conocidas) | Ver [Seguridad](#seguridad) | `acceso-ingreso`, `acceso-sesion`, `cambio-clave`, `clave-temporal`, `rutas-y-roles`, `evidencias` (todas `*.e2e-spec.ts`); `npm run test:proxy` | 0008, 0009, 0010, 0013, 0021, 0023, 0024, 0025 |
| RNF-06 | Historial de solo inserción | cumple | Triggers que escriben `historial_estado` e `historial_cambio`; `ipss_api` solo lee los historiales | `test:bd`, `registros.e2e-spec.ts` | 0003, 0012 |
| RNF-10 | Todo levanta con un comando | cumple con supuesto | `docker compose up -d --wait` sobre `infra/compose.yaml`; las migraciones corren en el servicio `migrar` y no al arrancar la API (`contexto-proyecto.md`, «Decisiones tomadas») | `npm run e2e`; job `imagenes` de la CI | 0007 |
| RNF-11 | Sin integraciones; autenticación propia | cumple | Módulo `acceso`; la columna `usuario.proveedor_identidad` queda reservada | Las mismas de RF-01 y RF-02 | 0009, 0018 |
| RNF-12 | OpenAPI, ADR y comentarios en español | cumple | [`openapi.json`](openapi.json), generado con `npm run openapi` desde API `openapi/`; ADR 0001 a 0029 en [`adr/`](adr/) | `openapi.e2e-spec.ts` (falla si el documento queda desactualizado), `openapi/documento.spec.ts` | 0026 |
| RNF-13 | Respaldo diario con restauración probada | cumple; la copia fuera del servidor le toca a TI | Servicios `respaldo` y `restaurar` en `infra/compose.yaml`; scripts en `infra/respaldo/` | `npm run test:respaldo`: respaldo por el planificador, restauración, comparación, respaldos dañados o cortados, retención, salud y reintento | 0019 |

En resumen: de los 15 RF, 11 cumplen y 4 cumplen con supuesto (RF-02, RF-06, RF-09 y RF-10). De los 7 grupos de RNF, 6 cumplen y 1 cumple con supuesto (RNF-10). Ninguno está pendiente.

## Verificación

Corridas locales del 13-12-2026 (hora de Santiago), en un Apple M5 Max con Docker 29.8.2 y Node 26.13.1.

| Comando | Resultado | Detalle |
| --- | --- | --- |
| CI de `main` (`07077a4`, ejecución `49191793632`) | verde | `verificar`, `imagenes` y `e2e` correctos; `publicar` se omite sin etiqueta. `verificar` incluye `npm audit --omit=dev --audit-level=high`, `npm audit signatures`, lint, tipos y `npm test`. |
| `npm test` (21:00) | pasa, código 0 | Reglas de base: 37 correctas y 0 fallas. Migraciones: 9 y 5 comprobaciones correctas. Jest (API): 37 suites y 384 pruebas. Vitest (web): 25 archivos y 229 pruebas. |
| `npm run e2e` (20:45) | pasa, código 0 | 4 de 4 flujos en Chromium. Al bajar la pila quedaron 0 contenedores y 0 volúmenes. Duró 34 s. |
| `npm run test:respaldo` (20:58) | pasa, código 0 | El planificador real hizo el respaldo `2026-12-13_2058`, y su manifiesto trae el conteo de las 7 tablas principales, igual al de la base. Tras destruir la base y las evidencias se restauró: sumas `OK`, 19 tablas con conteo y md5 idénticos, 1 refresh token revocado, 33 descargas idénticas byte a byte, ingreso y panel con las mismas cifras. `ipss_api` pudo insertar un registro, con correlativo e historial. También salieron bien los casos de respaldo dañado, restauración fallida a medias, volcado cortado, retención, salud y reintento. Al bajar quedaron 0 volúmenes. Duró 3 min 11 s. |
| `npm run test:proxy` (20:54) | pasa, código 0 | 15 de 15 comprobaciones: modo Traefik con y sin `SECRETO_PROXY`, modo autónomo con un proxy de confianza y modo autónomo directo. |
| `npm run lint` | código 0 | Todos los workspaces. |
| `npm run test:rendimiento` | pasa (corrida del 13-12-2026) | Medianas: panel 105 ms, listado 92 ms y filtro por sector 23 ms. Las metas son 2.000, 2.000 y 1.000 ms. Fuente: [`rendimiento.md`](rendimiento.md). |
| `npm audit --omit=dev --audit-level=high` | código 0 | 5 avisos moderados, todos en el árbol de `exceljs`. |

**Correcciones de esta entrega.** La primera corrida del 13-12-2026 encontró tres defectos. Ninguno estaba en la aplicación; los tres venían de cambios que solo revisan pruebas que la CI no corre:

| Defecto | Causa | Corrección |
| --- | --- | --- |
| `test:respaldo` fallaba al insertar como `ipss_api`: `column "sesion_id" of relation "registro" does not exist` | `scripts/prueba-respaldo.mjs` seguía usando `sesion`, `sesion_id` y `descripcion`. El 10-12-2026 pasaron a llamarse `reunion`, `reunion_id` y `retroalimentacion` (migraciones `20261210130000_ajuste_campos` y `20261210140000_renombrado_reunion`). | La inserción y la vista de prueba usan el esquema actual. |
| El manifiesto de cada respaldo salía sin «Filas por tabla» | `infra/respaldo/respaldar.sh` contaba filas de `sesion`. El error de `psql` se perdía, porque la salida pasaba por `sed` y el bloque iba seguido de `\|\|`, lo que desactiva `set -e`. | Cuenta `reunion`. Los conteos se piden antes del manifiesto, y si `psql` falla el respaldo falla a la vista. `test:respaldo` ahora compara esos conteos con la base: con el script anterior falló con `El manifiesto debía contar 5 filas en usuario y trae undefined`. |
| `test:proxy` no arrancaba: `No encontré la imagen del servicio proxy en infra/compose.yaml` | La expresión de `scripts/prueba-proxy.mjs` exigía `image:` justo después de `proxy:`, y la rotación de registros (`f4d4c32`) puso `logging: *registros` antes. | Busca `image:` dentro del bloque del servicio, en cualquier posición. |

## Seguridad

| Área | Control | ADR |
| --- | --- | --- |
| Contraseñas | argon2id. En el cambio de contraseña, de 15 a 256 caracteres, distinta de la actual y exigiendo la actual. Una clave temporal obliga a elegir una propia antes de usar la API. | 0025 |
| Sesión | JWT de 15 minutos en la cookie `__Host-ipss_acceso` (`HttpOnly`, `Secure`, `SameSite=Strict`). Refresh token rotatorio y revocable, guardado como hash, con tope de 8 horas. | 0009 |
| Ingreso | Bloqueo de 15 minutos al quinto fallo, con reserva atómica. Límite por IP en `/ingresar` y `/cambiar-clave`. Mismo mensaje exista o no el correo. | 0010, 0025 |
| Autorización | Guard de rol en cada ruta, que niega por defecto. Alcance por sector o carrera. | 0002, 0025 |
| Evidencias | Hasta 20 MB. Tipo validado por contenido. SHA-256 al subir, verificado al descargar. Nombre en disco con UUID. Descarga solo por la API y con sesión. | 0005, 0013 |
| Base de datos | Invariantes en CHECK y triggers. Rol `ipss_api` sin DELETE ni TRUNCATE, salvo DELETE sobre `usuario_sector` y `usuario_carrera` (ADR 0028); la API nunca usa `ipss_migrador`. | 0003, 0006, 0012, 0016, 0028 |
| Proxy | Caddy con HTTPS. Errores propios en JSON y sin el encabezado `Server`. Detrás de Traefik, Caddy solo respeta los `X-Forwarded-*` si llega `SECRETO_PROXY`. | 0021, 0023, 0024 |
| Contenedores | `api`, `respaldo` y `restaurar` con sistema de archivos de solo lectura, `cap_drop: [ALL]` y `no-new-privileges`. | 0007, 0019 |
| Cadena de suministro | `.npmrc` con `min-release-age=7`, `save-exact` y `strict-allow-scripts`. Scripts de instalación aprobados uno por uno. `npm audit signatures` en la CI, acciones fijadas por SHA y Dependabot. | 0008, 0021, 0026 |
| Superficie | Sin Swagger UI en producción. Registros sin datos personales y con rotación de 3 archivos de 10 MB por contenedor. | 0026; `instalacion.md` |

## Limitaciones conocidas

### Pruebas y respaldos

| Limitación | Efecto | Referencia |
| --- | --- | --- |
| La CI no corre `test:respaldo`, `test:proxy` ni `test:rendimiento` | Una regresión en esas áreas solo aparece al correrlas a mano; por eso se corren antes de cada entrega. | `.github/workflows/ci.yml`; `CLAUDE.md`, «Pruebas y definición de terminado» |
| El rendimiento se midió en un equipo de desarrollo | En el servidor del IPSS las cifras pueden cambiar. | `rendimiento.md`, «Advertencia» |
| Sin prueba automática de contraste ni de ancho mínimo de 768 px | Los flujos de punta a punta buscan los controles por rol y etiqueta, así que sí comprueban que tengan nombre accesible. | ADR 0020 |

### Seguridad y operación

| Limitación | Efecto | Referencia |
| --- | --- | --- |
| Dos carreras sin resolver en el cambio de contraseña | Son dos cambios simultáneos en la misma sesión, y un ingreso con la clave anterior en medio del cambio. Quedaron como observaciones; `restablecerClave` ya tenía el segundo patrón. | `odd/tasks/cambio-de-clave.md`, L6 |
| La clave temporal no vence por tiempo | Sirve solo para elegir la propia. Si alguien la intercepta antes que su dueño, puede elegirla él; el canal de entrega importa. | ADR 0025 |
| Modo autónomo detrás de Cloudflare con `TRUST_PROXY: "1"` | La API recibe `X-Forwarded-For: <usuario>, <IP de Cloudflare>`. Así lo verifica `test:proxy` en el caso del proxy de confianza. Con un solo salto de confianza, Express toma la IP de Cloudflare, y el límite por IP agrupa a quienes entran por el mismo nodo. El bloqueo por cuenta no depende de la IP. Afecta al VPS de pruebas; producción usa la variante Traefik con `TRUST_PROXY: "2"`. | `infra/compose.yaml:81`, `infra/compose.traefik.yaml:44` |
| `proxy` y `web` sin `cap_drop` ni `no-new-privileges` | Esos dos contenedores corren con los privilegios por defecto de Docker. | `infra/compose.yaml`; `odd/tasks/despliegue-produccion.md`, «Pendientes» |
| Respaldos sin cifrar, en el mismo servidor y sin avisos | No protegen contra la pérdida del equipo. Contienen hashes de contraseña. Una falla solo se ve como *unhealthy* en `docker compose ps`. | ADR 0019 |
| 5 avisos moderados de `npm audit` | Están en `glob` ≤ 14.0.5, `archiver`, `archiver-utils` y `zip-stream`, todos dentro de `exceljs`. Corregirlos exige `glob` 15, que rompe a sus consumidores CJS. La CI solo bloquea los altos y críticos. | `.github/workflows/ci.yml` |
| 9 alertas de Dependabot descartadas el 17-12-2026 | Eran 1 crítica, 3 altas y 5 medias, y ninguna afecta a la aplicación en producción. Cinco estaban en `docs/validacion-stack/api/package-lock.json`, la evidencia de la validación del 11-11-2026, que nada instala; la aplicación ya usa `cross-spawn` 7.1.2 y `unzipper` 0.12.5, las versiones corregidas. Una es el `glob` de `exceljs` de la fila anterior: `exceljs` nunca llama a la función vulnerable. Tres son de herramientas de desarrollo (Jest, ts-jest y ESLint), que no van en la imagen de la API. Cada una se descartó en GitHub con su motivo. Una alerta descartada no se reabre sola: hay que revisar las de desarrollo al actualizar Jest o ts-jest. | Pestaña *Security* de GitHub; `apps/api/Dockerfile:35` |
| No queda historial de los alcances | Desde el ADR 0028, una administradora quita o cambia alcances desde la aplicación: `ipss_api` tiene DELETE solo sobre `usuario_sector` y `usuario_carrera`. Lo quitado no deja rastro; lo que hace cada persona sigue en el historial de cada registro. | ADR 0028 |
| El `readTimeout` de 60 s de Traefik | Un envío de 100 MB exige más de unos 13 Mbps de subida. Es configuración compartida del servidor. | ADR 0023 |

### Contrato y datos

| Limitación | Efecto | Referencia |
| --- | --- | --- |
| Respuestas exitosas sin esquema en OpenAPI | Se describen con su código y el nombre del tipo de `@ipss/shared`, que solo exporta tipos. Los errores sí tienen esquema. | ADR 0026 |
| `GET /registros/exportar` declara el parámetro `pagina` | La exportación lo ignora, pero el documento lo publica porque comparte el DTO con el listado. | `docs/openapi.json`; ADR 0022 |
| `swagger-ui-dist` viaja en la imagen de la API | Son 12 MB que no se sirven. | ADR 0026 |
| Deriva de `reunion.sector_id` en `prisma migrate diff` | El esquema declara la relación opcional sin `onDelete`, que en Prisma vale `SetNull`. La migración `20261210150000_participantes` creó la llave con `ON DELETE RESTRICT`. No tiene efecto práctico, porque nada se borra, pero el comando de deriva de `CLAUDE.md` no da cero. No se volvió a ejecutar para este documento. | `apps/api/prisma/schema.prisma`, migración `20261210150000_participantes` |
| El mensaje del CHECK de cierre sale en inglés | El 409 trae el texto técnico de PostgreSQL. El del trigger está en español. | ADR 0006 |
| Orden alfabético en el panel | Canales y sectores no siguen el orden fijo del prototipo. | ADR 0017 |
| Deuda de nombres | El catálogo `canal` se muestra como «Tipo de instancia». | `contexto-proyecto.md`, «Decisiones tomadas» |

## Decisiones que esperan al cliente

Vienen de `contexto-proyecto.md`, «Decisiones abiertas». Mientras no se resuelvan, rige el supuesto.

| N.º | Pregunta | Supuesto con el que se construyó | Estado |
| --- | --- | --- | --- |
| 2 | Alcance de cada perfil | La tabla de permisos de `contexto-proyecto.md`, con `usuario_sector` y `usuario_carrera` (ADR 0002). Quitar un alcance ya se resolvió: lo hace una administradora desde la aplicación (ADR 0028). | **Espera al cliente** |
| 3 | Registro fuera del alcance: 403 o 404 | Todos leen todo; modificar fuera del alcance devuelve 403. | **Espera al cliente** |
| 7 | Término visible | «Ajuste» en el panel y en el alta; «registro» en el listado y el detalle. | **Espera al cliente** |
| 6 | Año del correlativo frente al año del panel | El correlativo usa el año de ingreso y el panel el de la fecha de solicitud. | Supuesto vigente; confirmar |
| 8 | Filtro por asignatura en el listado | Se agregó el filtro. | Supuesto vigente; confirmar |
| 9 | Quién sube mallas y si Aseguramiento de la Calidad exporta | Los directores en su alcance suben mallas; todos los perfiles exportan. | Supuesto vigente; confirmar |
| 1, 4 y 5 | Validación duplicada, usuario en los historiales, módulos en el catálogo | Decisiones técnicas tomadas con su ADR (0003 y 0004) o con su supuesto. | No requieren al cliente |

## Pendientes operativos

| Pendiente | Responsable | Referencia |
| --- | --- | --- |
| Que cada cuenta elija su contraseña en el primer ingreso (lo exige desde `v1.1.0`; `v1.3.1` está instalada desde el 15-12-2026) | Equipo | ADR 0025 |
| Copiar el volumen `respaldos` fuera del servidor y protegerlo. Si se instala en Azure, el procedimiento está en `instalacion-azure.md`, sección 8; queda pendiente aplicarlo | TI | ADR 0019; `instalacion-azure.md` |
| Borrar `~/ipss/claves-iniciales.txt` del servidor una vez entregadas las claves | Equipo | `odd/tasks/despliegue-produccion.md` |
| PR de Dependabot abiertos: #13, #14, #15, #20 y #26 | Equipo, después de la entrega | `CLAUDE.md` prohíbe cambiar versiones fijadas sin un pedido explícito |
| Comunicar por un canal privado las observaciones sobre el servidor compartido | Equipo | `odd/tasks/despliegue-produccion.md`, «Pendientes» |
