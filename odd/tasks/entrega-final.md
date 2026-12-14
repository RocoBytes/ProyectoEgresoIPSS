# Proyecto entregable

Ubicación: `odd/tasks/entrega-final.md` · Espejo en Engram: `odd/entrega-final/tasks`
Ramas: una por tarea, desde `main` · Entrega: un PR por tarea, con merge cuando la CI pasa (aprobado por el usuario el 13-12-2026)
Pruebas: `npm test`, `npm run lint`, `npm run typecheck`; además, `npm run e2e`, `npm run test:respaldo` y `npm run test:rendimiento`

## Specs

**S1. OpenAPI (RNF-12).** Plan aprobado:
- «agregar `@nestjs/swagger` en versión 11, compatible con NestJS 11 y fijada exacta según el ADR 0008. Con su plugin, la especificación se arma sola a partir de los DTO y los controladores que ya existen.»
- «Se publica como archivo versionado, `docs/openapi.json`, generado con `npm run openapi`. Una prueba falla si el archivo queda desactualizado respecto del código.»
- «**Sin Swagger UI en producción,** para no exponer el mapa de la API a internet.»
- Supuesto: la API compila con `tsc` y no con `nest build`, así que el plugin de compilación de `@nestjs/swagger` puede no aplicarse. En ese caso los DTO se describen con decoradores explícitos. Lo que importa es el resultado: cada ruta y cada cuerpo de petición descritos.

**S2. Rendimiento (RNF-01 y 02).** «`npm run test:rendimiento` levanta la pila en Compose con 1.000 registros y mide con Playwright la carga del panel y del listado (meta: menos de 2 segundos) y la respuesta a un filtro (meta: menos de 1 segundo). El resultado queda documentado. Si algo no cumple, te aviso antes de optimizar.»

**S3. Rotación de logs.** «Rotación de logs en `infra/compose.yaml`: un tamaño máximo y unos pocos archivos por servicio, para que los logs no llenen el disco de la base.»

**S4. Evidencia y documento de entrega.** «Correr una vez `npm run e2e` y `npm run test:respaldo` (RNF-13), que la CI no ejecuta.» Además, «Escribir `docs/entrega.md`» con:
- cada RF y RNF, dónde está implementado, su prueba y su ADR;
- cómo se instala y se despliega;
- las limitaciones conocidas;
- las decisiones que esperan al cliente.

**Fuera de alcance (plan aprobado):** los PR de Dependabot, porque CLAUDE.md prohíbe cambiar versiones fijadas sin un pedido explícito; el despliegue en el servidor, que queda en manos del usuario; y las decisiones del cliente.

## Tasks

| ID | Specs | Ruta | Estado | Commit / PR |
| --- | --- | --- | --- | --- |
| T1 | S1 | delegada: respaldo de contexto | hecha, rama `feat/openapi` | `3e347c4` (dependencia), `2731d79` (OpenAPI) y el seguimiento de la revisión |
| T2 | S2 | delegada: respaldo de contexto | hecha | rama `feat/prueba-rendimiento` |
| T3 | S3 | en la sesión principal (pocas líneas), en un worktree | hecha | `f4d4c32`, PR #24 mergeado como `ef3d5f4` |
| T4 | S4 | delegada: escritor acotado | hecha: `docs/entrega.md`, tres defectos de pruebas e infraestructura corregidos y todas las pruebas en verde (L10 a L12) | rama `docs/entrega`, sin commit |

## Log

- **L1 (13-12-2026, usuario):** «Perfecto, estamos listos para hacer entrega del sistema ?» La revisión encontró que faltaba OpenAPI (RNF-12), que el rendimiento no estaba medido y que la producción seguía en la versión anterior.
- **L2 (13-12-2026, usuario):** «quiero que quede de tal forma que sea un proyecto entregable».
- **L3 (13-12-2026, usuario):** «apruebo el plan», incluida la dependencia nueva `@nestjs/swagger`.
- **L4:** La instalación de `@nestjs/swagger@11.4.8` (publicada el 04-11-2026) falla con ESTRICTALLOWSCRIPTS. La cadena es `swagger-ui-dist`, luego `@scarf/scarf@1.4.0`, cuyo `postinstall` envía telemetría.
- **L5 (13-12-2026, usuario):** elige «Negar el script (Recomendado)»: se agrega `"@scarf/scarf": false` a `allowScripts`, igual que `fsevents` y `@parcel/watcher`, y se registra en el ADR 0026.
- **L6 (T1):**
  - Se instala `@nestjs/swagger@11.4.8` con `"@scarf/scarf": false`. `npm ci` y `docker build` de la API pasan.
  - Los DTO llevan decoradores explícitos, porque el plugin no corre con `tsc`.
  - `docs/openapi.json` tiene 24 operaciones en 21 rutas, y es determinista.
  - RED primero: faltaba el documento y faltaban los esquemas de los DTO. Tres mutaciones se detectaron.
  - El verificador dio PASS: la cadena de suministro solo suma `@nestjs/swagger` y lo que necesita, con firmas verificadas y sin que corra el script de Scarf; 85 peticiones dan lo mismo que en `main`; no se sirve documentación en ninguna ruta.
  - La revisión de Gentle AI quedó aprobada.
  - En el seguimiento: un solo camino de generación, el 401 sin pisar, límites tomados de las constantes y referencias cruzadas en los ADR 0026 y 0008.
- **L7 (T3):** PR #24 mergeado como `ef3d5f4`: rotación de logs en los 7 servicios.
- **L8 (T1):** PR #25 mergeado como `0c04a4a`.
- **L9 (T2):** `npm run test:rendimiento` con 1.000 registros (19 de la semilla y 981 generados con SQL usando el rol `ipss_api`). Cinco corridas después de un calentamiento: panel con mediana de 105 ms y máximo de 107; listado de 92 ms, igual en todas las corridas, un dato anotado; filtro por sector con mediana de 23 ms y máximo de 25. Todas las metas se cumplen. El método y la máquina quedan en `docs/rendimiento.md`.
- **L10 (T4, 13-12-2026, hora de Santiago):** corridas en local sobre `docs/entrega` (desde `af2404b`).
  - `npm run e2e` (20:45): 4 de 4 flujos pasan; quedan 0 contenedores y 0 volúmenes; código 0.
  - `npm run test:respaldo` (20:45): **código 1.** Respaldo del planificador, sumas, restauración, 19 tablas idénticas, 1 token revocado, 33 descargas idénticas, ingreso y panel: todo bien. Luego falla la inserción de prueba: `column "sesion_id" of relation "registro" does not exist` (`scripts/prueba-respaldo.mjs:307-308`; la línea 335 también usa `sesion`). Quedan 0 volúmenes.
  - `npm test` (20:48): reglas de base 37 correctas y 0 fallas; migraciones 9 y 5 correctas; Jest 37 suites y 384 pruebas; Vitest 25 archivos y 229 pruebas; código 0.
  - `npm run test:proxy` (20:49): **código 1** antes de empezar: `No encontré la imagen del servicio proxy en infra/compose.yaml`. La expresión de `scripts/prueba-proxy.mjs:26` espera `image:` justo después de `proxy:`, y `f4d4c32` (T3) puso `logging: *registros` en medio.
  - `npm audit --omit=dev --audit-level=high`: 5 moderadas en el árbol de `exceljs`; código 0.
  - CI de `main` en `af2404b` (ejecución `49180537328`): `verificar`, `imagenes` y `e2e` en verde. La etiqueta `v1.1.0` (`34b07de`) publicó las imágenes con los cuatro jobs en verde.
- **L11 (T4):** hallazgos que no se corrigieron, porque la tarea no autoriza cambiar código:
  - `infra/respaldo/respaldar.sh:72` cuenta filas de `sesion`, que ya no existe. El manifiesto de cada respaldo sale sin «Filas por tabla», porque el error de `psql` se pierde en la tubería a `sed`. El volcado, el tar y las sumas no se ven afectados.
  - S4 decía que la CI no corre `npm run e2e`, pero sí lo corre (job `e2e`). Los que no corre son `test:respaldo`, `test:proxy` y `test:rendimiento`.
  - `CLAUDE.md` sigue hablando de 26 pruebas de base y de tres flujos, y nombra un módulo `sesiones` que ya no existe. El ADR 0020 también describe tres flujos. En el README se corrigieron las pruebas y los flujos, y se agregó el enlace a `docs/entrega.md`.
  - Siguiente paso: que el usuario decida si se corrigen las dos pruebas y el manifiesto, y después volver a correr `test:respaldo` y `test:proxy`.
- **L12 (T4, 13-12-2026):** el coordinador autoriza corregir los tres defectos de L10 y L11, porque hacen falta para la evidencia de S4. Corrección a la premisa de S4: la CI sí corre `npm run e2e` (job `e2e`); las que no corre son `test:respaldo`, `test:proxy` y `test:rendimiento`.
  - `scripts/prueba-proxy.mjs`: busca `image:` dentro del bloque del servicio `proxy`, en cualquier posición. RED: el error de L10. GREEN: `npm run test:proxy` (20:54), 15 de 15 comprobaciones, código 0.
  - `scripts/prueba-respaldo.mjs`: la inserción de prueba usa `reunion_id` y `retroalimentacion` (más `procedencia_id`, `tipo_modificacion_id`, `incorporacion` y `fecha_solicitud`, que es NOT NULL), y la vista de bloqueo usa `reunion`. Se agregó una comprobación: los conteos del manifiesto deben ser iguales a los de la base en las 7 tablas principales.
  - RED con el `respaldar.sh` anterior (20:56): `El manifiesto debía contar 5 filas en usuario y trae undefined`, código 1.
  - `infra/respaldo/respaldar.sh`: cuenta `reunion` en vez de `sesion`. Los conteos se piden con `filas=$(psql ... -v ON_ERROR_STOP=1 ...) || fallar ...`, antes del bloque del manifiesto y fuera de una tubería. En el `sh` de `postgres:16.16-alpine` se comprobaron tres cosas: `sh -n` pasa; el patrón anterior seguía con código 0 ante un `psql` fallido; el nuevo sale con 1 y el mensaje.
  - GREEN: `npm run test:respaldo` (20:58), «PRUEBA DE RESTAURACIÓN: correcta», código 0, 3 min 11 s. Todas sus escenas pasaron, también la inserción como `ipss_api` (R-2026-020, historial escrito y deshecho). Quedan 0 volúmenes.
  - `CLAUDE.md`: 37 pruebas de reglas, cuatro flujos, módulos `ajustes` y `reuniones` en lugar de `sesiones`, y la nota de que la CI no corre `test:respaldo`, `test:proxy` ni `test:rendimiento`. El ADR 0020 pasa a cuatro flujos.
  - `npm test` (21:00): 37 reglas, 9 y 5 de migraciones, Jest 384 en 37 suites, Vitest 229 en 25 archivos; código 0. `npm run lint`: código 0. No quedan objetos `ipss-prueba-*` en Docker.
  - `docs/entrega.md` se actualizó: RNF-13 pasa a cumple, y la copia fuera del servidor sigue a cargo de TI.
