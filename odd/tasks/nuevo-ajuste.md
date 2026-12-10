# Nuevo Ajuste (reemplazo de «Nueva Sesión»)

Ubicación: `odd/tasks/nuevo-ajuste.md` · Espejo en Engram: `odd/nuevo-ajuste/tasks`

## Objetivo

Renombrar «Nueva Sesión» a «Nuevo Ajuste» y redefinir los campos que se registran por ajuste curricular: carrera, asignatura, procedencia de la información, retroalimentación, incorporación, tipo de modificación, resumen del ajuste y sus dos fechas. Alinear el panel (filtro de procedencia, gráfico por año) y el listado de registros con esos nombres.

## Por qué

El registro actual responde a otro modelo: `nivelImpacto` discrimina seis tipos de objeto (recurso, asignatura, módulo, malla, perfil de ingreso, perfil de egreso) y `canal` vive en la sesión, no en el ajuste. La retroalimentación que el IP necesita registrar es más simple y más específica: siempre sobre una asignatura, con procedencia explícita y tipo de modificación.

## Specs

**S1. El menú y la pantalla pasan a llamarse «Nuevo Ajuste».**
> «esto para el menú Nueva Sesión. Sugiero llamarlo Nuevo Ajuste»

**S2. Campos que se registran por ajuste.**
> «Carrera — Dejar una lista desplegable con el listado de carreras del IP»
> «Nombre Asignatura»
> «Procedencia de la Información — Lista desplegable con las opciones en el excel»
> «Retroalimentación (espacio para escribir de unos 1000 caracteres)»
> «Incorporación (Opción SI o NO)»
> «Tipo de Modificación — Lista desplegable con opciones en el excel»
> «Resumen de Ajuste (espacio para escribir de unos 300 caracteres)»
> «Fecha de solicitud de Modificación»
> «Fecha de aplicación de Modificación»

**S3. Panel: filtros.**
> «los filtros por año, sector, carrera están OK. Agregar uno que sea "Procedencia de la información"»

**S4. Panel: gráfico.**
> «el que indica ajustes por mes yo lo cambiaría por año (no serán tan rápidos para reflejar muchos cambios entre meses)»

**S5. Registros: columnas.**
> «reemplazar Canal por "Procedencia de la Información". Reemplazar también Nivel de Impacto por "Tipo de Modificación"»

## Catálogos propuestos

El Excel no existe, así que estos valores los propongo yo. Se siembran como **catálogo editable en tabla** (no como `enum` de Postgres), para que corregir o agregar un valor sea un `UPDATE`/`INSERT`, nunca una migración de esquema. `activo` permite retirar un valor sin borrar el histórico.

**Procedencia de la Información**

| Valor |
|---|
| Consejo de Carrera |
| Comité Curricular |
| Dirección de Escuela |
| Dirección Académica |
| Aseguramiento de la Calidad |
| Comisión de Autoevaluación |
| Docentes |
| Estudiantes |
| Egresados |
| Empleadores |
| Proceso de Acreditación |

**Tipo de Modificación**

| Valor |
|---|
| Creación de asignatura |
| Eliminación de asignatura |
| Actualización de contenidos |
| Cambio de prerrequisitos |
| Cambio de créditos |
| Cambio de horas |
| Cambio de metodología |
| Cambio de evaluación |
| Reordenamiento en la malla |
| Redenominación |
| Sin modificación |

## Decisiones pendientes

**D1. ¿El formulario sigue creando una sesión con varios ajustes?**
Hoy «Nueva Sesión» crea una `Sesion` (fecha, instancia, participantes, canal) con N `Registro`. La lista de S2 no incluye fecha de sesión, instancia ni participantes, y S5 mueve `canal` al ajuste. Interpretación propuesta: **se conserva `Sesion` como contenedor** (fecha, instancia, participantes) y solo `canal` baja al ajuste como procedencia. Es la opción de menor impacto: 321 pruebas de API dependen de ese contenedor.

**D2. ¿Qué pasa con `nivel_impacto`?**
Hoy discrimina el objeto afectado (asignatura, módulo, malla, perfil de ingreso, perfil de egreso, recurso) y arrastra `version_malla_id` y `recurso`. Si «Tipo de Modificación» lo reemplaza y el formulario solo pide «Nombre Asignatura», entonces todo ajuste es sobre una asignatura. Interpretación propuesta: **no se borra nada**. Los registros históricos conservan su `nivel_impacto` y su malla; los ajustes nuevos nacen como `ASIGNATURA` y el campo deja de pedirse en el formulario. `VersionMalla` y la pantalla «Mallas» siguen funcionando para el histórico.

Ambas propuestas son las de menor riesgo y las que no destruyen datos en producción.

## Tasks

- **T1 (S2).** ✅ `0dcf7cd` — Catálogos `procedencia_informacion` y `tipo_modificacion`: modelos Prisma, migración con los `GRANT` del patrón existente (INSERT/UPDATE, sin DELETE), semilla con los valores de arriba y exposición en `GET /api/catalogos`. Verificado: BD 26/26, API 322/322, Web 173/173, lint y typecheck en 0; `ipss_api` puede SELECT/INSERT/UPDATE y DELETE responde `42501` en ambas tablas.
- **T2 (S2).** ✅ `324c62b` + corrección — `Registro`: columnas `procedencia_id`, `tipo_modificacion_id`, `retroalimentacion VARCHAR(1000)`, `incorporacion BOOLEAN`, `resumen_ajuste VARCHAR(300)`, `fecha_solicitud`, `fecha_aplicacion`. Migración `20261210130000_ajuste_campos` con relleno desde `canal` (a través de `sesion`) y de la fecha de sesión para no dejar nulos. `sesion_id` pasa a nulable, `nivel_impacto` con `DEFAULT 'ASIGNATURA'`, `fecha_comprometida` nulable y se elimina `registro_fecha_efectiva_solo_cerrado`. Los canales históricos se copian a `procedencia_informacion` como filas inactivas. La corrección posterior deja `retroalimentacion` como TEXT (ver L6).
- **T3 (S2, S5).** ✅ `324c62b` — API: `POST /api/ajustes` con el DTO validado (límites 1000/300, incorporación booleana, fechas), edición acotada a retroalimentación/resumen/incorporación, listado con `fechaSolicitud`, `asignatura`, `procedencia`, `tipoModificacion` y filtros por procedencia y tipo.
- **T4 (S1, S2).** ✅ `0ee464f` — Web: formulario «Nuevo ajuste» en `/ajustes/nuevo` con los nueve campos, los límites y la fecha de aplicación opcional.
- **T5 (S5).** ✅ `0ee464f` — Web: listado de Registros con N°, fecha de solicitud, carrera, asignatura, procedencia de la información, tipo de modificación y estado.
- **T6 (S3, S4).** ✅ `324c62b` (API) + `0ee464f` (web) — Panel: filtro «Procedencia de la información», gráfico «Ajustes por año» con la tarjeta «Histórico por año», desgloses por procedencia y tipo de modificación, y «últimos ajustes» en lugar de «últimas sesiones».
- **T7 (S5).** ✅ `324c62b` — Exportación `.xlsx`: columnas nuevas y sin `nivel de impacto`.
- **T8.** ✅ `324c62b` — Semilla y datos de ejemplo coherentes con el modelo nuevo (`sembrar-registros.ts`).
- **T9.** ✅ — Documentación: `docs/contexto-proyecto.md` actualizado al modelo de ajuste.
- **T10 (S1–S5).** ✅ — Pruebas de punta a punta al flujo de ajuste: el alta va por `/ajustes/nuevo` con «Guardar ajuste», el listado se afirma por procedencia y tipo de modificación, el panel se mide por año de la fecha de solicitud y la consulta de Paula comprueba que no ve «Nuevo ajuste».

Cada tarea entra con sus pruebas y su documentación en la misma unidad de commit. Los límites de 1000 y 300 caracteres se validan en Zod (web), en el DTO (API) y en la base.

## Entrega

Estrategia: **`single-pr` con `size:exception`** (elegida por el usuario el 10-12-2026). Un PR de `feat/nuevo-ajuste` a `main`.

Motivo del exceso: la rama suma 5331 líneas autoradas en 6 commits. Los dos commits grandes son unidades coherentes —`324c62b` (API, shared, migración y sus pruebas: 2169 líneas) y `0ee464f` (web con sus pruebas: 2847 líneas)—. Partirlos obligaría a separar las pruebas del código que verifican, que es justo lo que la política de slices prohíbe; por eso se acepta la excepción en vez de fabricar cortes artificiales.

Revisión nativa: no ejecutable sobre este candidato (`lens_context_budget_exceeded`: 5331 líneas y 77 archivos superan el presupuesto de contexto del lente; START no creó autoridad y no hay nada que abandonar). La prueba de esta entrega es la verificación independiente (S1–S5) más las suites completas. Push, PR y merge siguen siendo decisiones del usuario.

## Log

**L1** — Pedido original, textual:
> «retroalimentación para ajustar el proyecto (esto para el menú Nueva Sesión. Sugiero llamarlo Nuevo Ajuste). En las columnas podrán ver los campos que se necesitan registrar:
> Carrera - Dejar una lista desplegable con el listado de carreras del IP
> Nombre Asignatura
> Procedencia de la Información - Lista desplegable con las opciones en el excel
> Retroalimentación (espacio para escribir de unos 1000 caracteres)
> Incorporación (Opción SI o NO)
> Tipo de Modificación - Lista desplegable con opciones en el excel
> Resumen de Ajuste (espacio para escribir de unos 300 caracteres)
> Fecha de solicitud de Modificación
> Fecha de aplicación de Modificación
> Para el caso del panel, los filtros por año, sector, carrera están OK. Agregar uno que sea "Procedencia de la información". De los dashboard, el que indica ajustes por mes yo lo cambiaría por año (no serán tan rápidos para reflejar muchos cambios entre meses).
> En la opción Registros, reemplazar Canal por "Procedencia de la Información". Reemplazar también Nivel de Impacto por "Tipo de Modificación".
> Esos serían los ajustes.»

**L2** — Aclaración del usuario, textual:
> «no existe ese excel, podrías avanzar?»

**L3** — Verificación de contexto (10-12-2026): no existe en el repositorio ninguna lista de procedencia ni de tipo de modificación; los únicos catálogos cargados por Excel son `Sectores`, `Carreras`, `Asignaturas` y `Canales` (`apps/api/src/cli/cargar-catalogos.ts`). El modelo actual está en `apps/api/prisma/schema.prisma` (`Sesion.canalId`, `Registro.nivelImpacto`, `VersionMalla`). El formulario actual está en `apps/web/src/sesiones/esquema.ts` y `PaginaNuevaSesion.tsx`; el listado en `apps/web/src/registros/PaginaRegistros.tsx`; el panel en `apps/web/src/panel/PaginaPanel.tsx` (ya calcula `porAnio` además de `porMes`).

**L4** — T1 implementada y verificada (10-12-2026). Rama `feat/nuevo-ajuste` creada desde `main` (`b0e4c5d`). Catálogos en tablas editables, no enums: `procedencia_informacion` y `tipo_modificacion` con `id`, `nombre` único y `activo`; migración `20261210120000_catalogos_ajuste` con `GRANT INSERT, UPDATE` (el `SELECT` viene del privilegio por defecto del rol migrador). Semilla idempotente por `upsert`. `GET /api/catalogos` devuelve `procedencias` y `tiposModificacion` activos en orden alfabético. Evidencia: `npm test` → BD 26/26, API 322/322 (una prueba nueva), Web 173/173; `npm run lint` y `npm run typecheck` en 0. Comprobado contra la base de pruebas que `ipss_api` puede SELECT/INSERT/UPDATE y que DELETE falla con `42501` en ambas tablas. Commit `0dcf7cd`.

**L5** — T2–T9 implementadas y verificadas (10-12-2026). Dos unidades de trabajo sobre `feat/nuevo-ajuste`:
`324c62b` (API, shared y migración) y `0ee464f` (web). Evidencia final del árbol completo: `npm test` → BD 26/26, API 321/321, Web 177/177; `npm run lint` y `npm run typecheck` en 0 para los cuatro workspaces. Se eliminó el módulo `sesiones` de la API y el directorio `apps/web/src/sesiones`; el histórico conserva sus filas y los canales se backfillean a `procedencia_informacion` como filas inactivas. Supuestos registrados en `docs/contexto-proyecto.md`: `vencidos`/`enPlazo` solo cuentan ajustes históricos con `fechaComprometida`; un ajuste nuevo nace `ABIERTO` aunque traiga fecha de aplicación; «Nombre Asignatura» sale del catálogo de asignaturas (`tipo = ASIGNATURA`) de la carrera elegida; se eliminó la restricción `registro_fecha_efectiva_solo_cerrado`; el filtro por `nivel` desaparece del listado y de la exportación (lo reemplaza `tipoModificacion`).

**L6** — Corrección tras verificación independiente (10-12-2026). El verificador encontró un bloqueador real: la migración estrechaba `descripcion`/`retroalimentacion` de TEXT a `VARCHAR(1000)`, y la línea base permitía hasta 2000 caracteres, así que el despliegue abortaba con `22001 value too long for type character varying(1000)` en cuanto existiera un texto histórico más largo. Reproducido sobre una base con un registro de 1500 caracteres (`P3018`), y no lo detectaba la suite porque los datos de prueba se insertan después de migrar. Corrección: la columna sigue siendo TEXT; el límite de 1000 para los ajustes nuevos se queda en el DTO y en el formulario, y ningún texto existente se recorta. Regresión comprometida en `apps/api/test/bd/migracion-longitud.mjs`, enganchada a `npm run test:bd`: crea una base aparte, aplica las seis migraciones previas, siembra un registro de 1500 caracteres y exige que la última migración conserve el texto, tome la fecha de solicitud de la sesión, deje el canal como procedencia inactiva y mantenga `registro_cierre_completo` sin `registro_fecha_efectiva_solo_cerrado`. Evidencia: RED con la migración anterior (`value too long for type character varying(1000)`), GREEN con la corrección (7 OK, 0 FALLA); `npm test` → BD 26/26 + migración 7/7, API 321/321, Web 177/177; `npm run lint` y `npm run typecheck` en 0.

**L7** — Corrección de las pruebas de punta a punta (10-12-2026). El job `e2e` del PR #11 falló con 2 de 3 pruebas: `1-carla-crea-sesion.spec.ts` esperaba el botón «Guardar sesión» (ya no existe) y `2-carla-cierra-registro.spec.ts` leía `fila.sesion.fecha`, un campo que el listado dejó de exponer. Causa: las pruebas describían el flujo anterior y `npm test` no las incluye, así que ni el typecheck ni las suites las tocaban. Corrección: `1-carla-crea-ajuste.spec.ts` registra el ajuste en `/ajustes/nuevo` con los nueve campos, guarda, toma el folio y lo busca en Registros comprobando carrera, procedencia, tipo y estado; la prueba 2 toma el año de `fechaSolicitud` y afirma el texto vigente de cierre («fecha de aplicación»); la prueba 3 exige que Paula no vea «Nuevo ajuste». Evidencia: `npm run e2e` → 3 passed (2.5s) con la pila Docker completa y la semilla real; `npm run typecheck -w @ipss/e2e` en 0. Sin cambios de producto: la corrección es solo de las pruebas.
