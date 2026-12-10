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
- **T2 (S2).** `Registro`: columnas `procedencia_id`, `tipo_modificacion_id`, `retroalimentacion VARCHAR(1000)`, `incorporacion BOOLEAN`, `resumen_ajuste VARCHAR(300)`, `fecha_solicitud`, `fecha_aplicacion`. Migración con relleno desde `canal` (a través de `sesion`) y desde `nivel_impacto` para no dejar nulos.
- **T3 (S2, S5).** API: DTO y validación (límites 1000/300, incorporación booleana, fechas), creación y edición, listado con las nuevas columnas y filtro por procedencia.
- **T4 (S1, S2).** Web: formulario «Nuevo Ajuste» con los nueve campos y los límites de longitud.
- **T5 (S5).** Web: listado de Registros con las columnas renombradas.
- **T6 (S3, S4).** Web y API del panel: filtro «Procedencia de la información» y gráfico «Ajustes por año».
- **T7 (S5).** Exportación `.xlsx`: columnas nuevas.
- **T8.** Semilla y datos de ejemplo coherentes con el modelo nuevo.
- **T9.** Documentación: `docs/contexto-proyecto.md` y el `CLAUDE.md` si nombran canal o nivel de impacto.

Cada tarea entra con sus pruebas y su documentación en la misma unidad de commit. Los límites de 1000 y 300 caracteres se validan en Zod (web), en el DTO (API) y en la base.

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
