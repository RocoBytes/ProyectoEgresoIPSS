# Reuniones con participantes estructurados

Ubicación: `odd/tasks/reuniones-participantes.md` · Espejo en Engram: `odd/reuniones-participantes/tasks`
Rama: `feat/reuniones-participantes` · Entrega: **`single-pr` con `size:exception`** (elegida por el usuario el 10-12-2026) · PR [#12](https://github.com/RocoBytes/ProyectoEgresoIPSS/pull/12) contra `main`, con los nueve commits `bfe6479`…`e51fc97`
Pruebas: `npm test` (BD + API + web), `npm run lint`, `npm run typecheck`, `npm run e2e`

## Specs

**S1. El registro interno «Sesion» pasa a llamarse «Reunion».**
Sin cambio de comportamiento: es un renombrado mecánico con migración de `RENAME`, no de `DROP`/`CREATE`.
Criterios:
- Modelo Prisma `Sesion` → `Reunion`, tabla `sesion` → `reunion`; `registro.sesion_id` y `evidencia.sesion_id` → `reunion_id`.
- Las filas históricas se conservan íntegras (mismos ids, mismos datos). La migración no reescribe valores.
- `proteger_registro()` se reescribe con `reunion_id` y sigue impidiendo cambiar `anio`, `numero`, `correlativo` y `creado_en`, además de seguir bloqueando cualquier cambio en un registro cerrado o anulado.
- La **sesión de autenticación** no se toca: `apps/web/src/acceso/sesion.ts`, `useCerrarSesion`, `usuario.sesion_iniciada_en`, `refresh_token`. Son homónimos, no la misma cosa.
- Contrato compartido: `DetalleRegistro.sesion` → `DetalleRegistro.reunion`; `SesionDelRegistro` → `ReunionDelRegistro`; `OtroRegistroDeSesion` → `OtroRegistroDeReunion`.
- La UI dice «Reunión» donde decía «Sesión».
- Pruebas: las suites actuales siguen verdes sin cambiar ninguna expectativa de negocio; `test:bd` gana el caso «cambiar `reunion_id` deja de estar prohibido, `correlativo` y `creado_en` no».

**S2. El acta sigue siendo la evidencia de origen de la reunión.**
- `POST /api/reuniones` es multipart: campo `datos` con el JSON, `acta` en PDF **obligatoria**, `fotos` opcionales (JPG/PNG, máximo 10).
- Si falta el acta: «Adjunta el acta en PDF: es la evidencia de origen de la reunión.»
- Los límites de tamaño, tipos y mensajes son los del `SubidaEvidenciasInterceptor` y `ValidadorArchivos` existentes; no se duplican.

**S3. Campos de la reunión.**
`sectorId`, `canalId` (tipo de instancia), `fecha`, `instancia` (nombre de la reunión) y `participantes` (S4).
- `sectorId` es obligatorio al crear y **nulo en el histórico** (no se rellena hacia atrás).
- `canalId` sigue apuntando al catálogo `canal`; en pantalla se etiqueta «Tipo de instancia».
- Mensajes: «Selecciona el sector.», «Selecciona el tipo de instancia.», «Indica la fecha de la reunión.», «Escribe el nombre de la reunión.» (5–200 caracteres).

**S4. Participantes estructurados, guardados como foto de esa reunión.**
Cada participante es una fila propia de la reunión: `nombre`, `profesion`, `cargo`, `organizacion`, `tipoVinculo`.
- `tipoVinculo` es un `enum` de PostgreSQL `tipo_vinculo` con `ACADEMICO`, `EMPLEADOR`, `EGRESADO`, `COLEGIO_PROFESIONAL`, `OTRO`. Es un conjunto estructural cerrado, no un catálogo editable.
- `nombre` y `tipoVinculo` son obligatorios. `cargo` y `organizacion` son obligatorios cuando el vínculo es `EMPLEADOR` o `COLEGIO_PROFESIONAL`. `profesion` es opcional.
- Mensajes: «Escribe el nombre del participante.», «Selecciona el tipo de vínculo.», «Indica el cargo: es obligatorio para empleadores y colegios profesionales.», «Indica la organización: es obligatoria para empleadores y colegios profesionales.»
- Entre 1 y 50 participantes por reunión, en el orden en que se escribieron.
- **No hay directorio de personas ni identidad entre reuniones**: profesión, cargo y organización cambian con el tiempo, así que cada reunión guarda su propia foto y no se deduce ni se cruza nada.

**S5. API de reuniones.**
- `POST /api/reuniones` → 201 `{ reunion: ReunionResumen }`.
- `GET /api/reuniones` → listado paginado por fecha descendente, con fecha, sector, instancia, tipo de instancia, cantidad de participantes, cantidad de ajustes y quién la creó. No hay folio propio: la reunión se identifica por su `id`, y en pantalla por su fecha e instancia. Inventar un correlativo habría exigido otro contador y otro trigger sin que el cliente lo pidiera.
- `GET /api/reuniones/:id` → detalle con participantes ordenados, evidencia de origen (acta y fotos) y ajustes vinculados.
- El diálogo de vínculo reutiliza `GET /api/registros?sectorId=…&estado=ABIERTO&q=…`: no hay endpoint de candidatos.
- El listado y el detalle se filtran por el alcance del usuario, igual que registros.

**S6. Vínculo reunión → ajustes.**
- `PATCH /api/reuniones/:id/vinculos` con `{ registroIds: string[] }` reemplaza el conjunto de ajustes vinculados; es idempotente y sirve para agregar y para quitar.
- Solo se puede vincular un ajuste cuya carrera pertenezca al **sector de la reunión**; otro sector se rechaza con un error de validación que nombra el ajuste.
- También se exige que el usuario pueda modificar esa carrera (`AlcanceService.puedeModificarCarrera`), que el ajuste esté `ABIERTO` y que no esté vinculado ya a otra reunión. El trigger `proteger_registro()` bloquea igualmente la modificación de un registro cerrado o anulado, así que la regla no depende de que la API se acuerde.
- Quitar un ajuste lo deja con `reunion_id` nulo; no borra nada.
- Los ajustes históricos conservan su `reunion_id` y no se reescriben.

**S7. Web: alta de reunión en `/reuniones/nueva`.**
Sector, tipo de instancia, fecha, nombre de la reunión, participantes (tabla con nombre, profesión, cargo, organización y vínculo, con alta y baja de filas) y acta. Las validaciones se repiten en Zod antes de enviar y el servidor sigue siendo la autoridad.

**S8. Web: listado `/reuniones` y detalle `/reuniones/:id`.**
Entrada «Reuniones» en el menú lateral. El listado muestra fecha, sector, instancia, tipo, participantes y ajustes. El detalle muestra la reunión, sus participantes, el acta y los ajustes vinculados con un diálogo para agregar o quitar ajustes del sector.

**S9. El detalle del ajuste muestra su reunión de origen.**
La tarjeta «Reunión de origen» muestra los participantes estructurados cuando existen y, en el histórico, los textos libres tal como se guardaron. «Otros registros de la reunión» se deriva del vínculo.

**S10. Permisos.**
Crear una reunión exige al menos una carrera del sector dentro del alcance modificable del usuario (`DIRECTOR_SECTORIAL` por sus sectores, `DIRECTOR_CARRERA` por sus carreras). `ASEGURAMIENTO_CALIDAD` consulta pero no crea ni vincula. Vincular exige alcance sobre la carrera del ajuste.

**S11. Pruebas y documentación.**
- API: alta con acta obligatoria, validación condicional de cargo/organización, listado y detalle, vínculo por sector y rechazo de otro sector, permiso denegado.
- BD: migración conserva las filas, `reunion_id` se puede cambiar, `correlativo`/`creado_en` no.
- Web: alta con participantes (incluida la validación condicional), listado y detalle.
- e2e: una reunión nueva con participantes estructurados y un ajuste vinculado; el detalle del ajuste muestra los participantes.
- `docs/contexto-proyecto.md` describe la reunión, los participantes y el vínculo.

## Tasks

- **T1 (S1).** ✅ `bfe6479` — Renombrado `Sesion` → `Reunion`: migración `20261210140000_renombrado_reunion` con `ALTER TABLE RENAME`, modelos Prisma, `proteger_registro()`/`auditar_registro()`, shared (`sesiones.ts` → `ajustes.ts` + `evidencias.ts`), API, semilla, web, pruebas y documentación. Evidencia: `npm test` → BD 26/26 + migración 9/9, API 322/322, Web 177/177; lint y typecheck en 0; `T7b` comprueba que el vínculo cambia y no deja huella de edición.
- **T2 (S2, S3, S4).** ✅ `05dd076` — Migración `20261210150000_participantes`: `reunion.sector_id` nulable con su `FK` e índice, tabla `participante` con los `CHECK` de nombre, orden y cargo/organización, enum `tipo_vinculo` y `GRANT INSERT`. Modelos Prisma y pruebas de BD. Evidencia: `npm run test:bd` → 37 correctas (incluye los seis casos `T7c`), migración 9/9; typecheck en 0.
- **T3 (S5).** ✅ `2b2c5dd` — `packages/shared/src/reuniones.ts` (`TipoVinculo`, `ParticipanteDatos`, `ParticipanteRegistrado`, `NuevaReunion`, `ReunionResumen`, `RespuestaListadoReuniones`, `AjusteVinculado`, `RespuestaReunionCreada`, `DetalleReunion`, `VinculosReunion`) y `ReunionDelRegistro.participantesEstructurados`; `registros.service.ts` ya los lee. Commit 4, junto con T4.
- **T4 (S2, S3, S4, S5, S10).** ✅ `2b2c5dd` — API `ReunionesModule`: alta multipart con acta obligatoria (reutiliza `SubidaEvidenciasInterceptor` y `ValidadorArchivos`), listado paginado, detalle con participantes, evidencias y ajustes, `AlcanceService.puedeCrearEnSector` y `apps/api/test/reuniones.e2e-spec.ts` (8 casos). Evidencia: `npm test` → BD 37 correctas + migración 9/9, API 330/330 (33 suites), Web 177/177; lint y typecheck en 0. Commit 4.
- **T5 (S6, S10).** ✅ `d8e82b7` — API `PATCH /api/reuniones/:id/vinculos`: reemplaza el conjunto (agrega y quita con la misma llamada), exige ajustes `ABIERTO` del sector de la reunión, sobre carreras del alcance del usuario y no vinculados a otra reunión; una reunión histórica sin sector responde 409 y un ajuste cerrado no se puede desvincular. Pruebas: 6 casos nuevos (14 en total en el archivo). Evidencia: `npm test` → BD 37 correctas + migración 9/9, API 336/336 en 33 suites, Web 177/177; lint y typecheck en 0. Commit 5.
- **T6 (S7).** ✅ — Web `/reuniones/nueva`: `reuniones/{api.ts,esquema.ts,vinculos.ts,PaginaNuevaReunion.tsx}` y su ruta. La tabla de participantes se arma con `useFieldArray` (alta y baja de filas, la última no se puede quitar), el acta es obligatoria y las fotos son opcionales; el esquema Zod repite los mensajes de la API, incluida la exigencia condicional de cargo y organización. Solo se ofrecen los sectores del alcance y el resumen de errores enfoca cada control, también los de una fila (`participantes.0.cargo`). El aplanador de errores del formulario pasó a `comun/errores-formulario.ts` y lo reutiliza la página de ajustes. Evidencia: `npm test` → BD 37 correctas + migración 9/9, API 336/336 en 33 suites, Web 185/185 en 20 archivos; lint y typecheck en 0. Commit 6.
- **T7 (S8).** ✅ — Web `/reuniones` y `/reuniones/:id`: listado paginado con el atajo «Nueva reunión» solo si se puede crear; detalle con datos, participantes estructurados (o los textos históricos), evidencia de origen y ajustes vinculados; diálogo que reemplaza el conjunto reutilizando `GET /api/registros` como buscador de candidatos, con lo ya vinculado premarcado. Una reunión sin sector o fuera del alcance muestra el motivo de consulta en vez del botón. Entrada «Reuniones» en el menú lateral, icono propio y rutas `reuniones`/`reuniones/:id` (la estática `reuniones/nueva` se resuelve antes que el parámetro). Pruebas web nuevas: listado (5) y detalle con diálogo (6). Evidencia: `npm test` → BD 37 correctas + migración 9/9, API 336/336 en 33 suites, Web 196/196 en 22 archivos; lint y typecheck en 0. Commit 7.
- **T8 (S9).** ✅ — Web `PaginaDetalle`: la tarjeta «Reunión de origen» lista los participantes estructurados con su vínculo y, en una línea aparte, profesión, cargo y organización; cuando la reunión es histórica muestra los textos libres tal como se guardaron, y cuando no hay ninguno dice «Sin participantes registrados.». Pruebas nuevas en `PaginaDetalle.test.tsx` (estructurados e histórico) y la aserción obsoleta «Sesión de origen» pasa a «Reunión de origen». Evidencia: Web 198/198 en 22 archivos; lint y typecheck en 0. Commit 8.
- **T9 (S11).** ✅ — Documentación `docs/contexto-proyecto.md`: la reunión deja de ser solo histórica (registro propio, reglas de reunión, tabla `participante`, enumeración `TipoVinculo`, RF-15, filas de permisos y decisiones); el e2e `4-carla-registra-reunion.spec.ts` crea un ajuste, registra la reunión con dos participantes y el acta, vincula el ajuste por folio y abre su detalle para ver los participantes. Evidencia final: `npm test` → BD 37 correctas + migración 9/9, API 336/336 en 33 suites, Web 198/198 en 22 archivos; `npm run lint` y `npm run typecheck` en 0; `npm run e2e` → 4/4 (incluye la reunión). Commit 9.

Todas las tareas van `inline`: ninguna cumple el disparador de escritor delegado (no hay dos unidades independientes de varias horas con superficies disjuntas; la web depende de los contratos de la API).

## Decisiones registradas

**D1. `Participante` desnormalizado por reunión.** Sin tabla de personas: profesión, cargo y organización cambian con el tiempo y el histórico debe conservar lo que se declaró ese día. No hay deduplicación ni identidad entre reuniones.

**D2. `tipoVinculo` es `enum` de PostgreSQL y no catálogo editable.** Es un conjunto estructural cerrado de cinco valores estables; los catálogos editables existen para valores que el negocio corrige seguido (procedencia, tipo de modificación), que no es el caso.

**D3. El vínculo usa `registro.reunion_id`, sin tabla intermedia.** Un ajuste pertenece a una reunión o a ninguna; la columna ya existía para el histórico. El endpoint reemplaza el conjunto de forma idempotente.

**D4. `proteger_registro()` deja de prohibir cambiar `reunion_id`.** El invariante que protegía era que el folio correlativo y la fecha de creación no se pueden falsear; el vínculo es dato nuevo y mutable por diseño. El trigger conserva esas prohibiciones y el bloqueo de modificar un registro cerrado o anulado, y la prueba de BD lo fija.

**D4b. `auditar_registro()` excluye `reunion_id` del historial de cambios.** Vincular una reunión no es una edición del ajuste: `textoHistorial` solo sabe nombrar retroalimentación, resumen e incorporación, así que un cambio de `reunion_id` aparecería como «Se editó el registro.» con dos UUID en el detalle. El vínculo se ve en el detalle del ajuste y en el de la reunión.

**D6. `ReunionResumen.sector` es nulable.** Las reuniones históricas no tienen sector y no se rellenan hacia atrás; el listado lo refleja en vez de inventar uno. El panel web muestra «—» para ese caso.

**D7. Los mensajes de largo y de campo obligatorio se ordenan en el DTO.** `class-validator` registra los decoradores de abajo hacia arriba y `aplanarErrores` se queda con la primera restricción que falla, así que `@MaxLength` va arriba: un valor ausente responde «Escribe…» / «Indica…» y solo un texto demasiado largo responde «admite como máximo…». La prueba de API fija ambos mensajes.

**D8. El vínculo solo toca las filas que cambian.** `proteger_registro()` rechaza cualquier `UPDATE` sobre un registro cerrado, incluso si el valor no cambia; por eso el `PATCH` calcula qué vínculos se agregan y cuáles se quitan y actualiza únicamente esas filas. Reenviar el mismo conjunto no produce ninguna escritura y un ajuste vinculado que luego se cerró sigue vinculado sin error. Quitarlo sí es imposible (409), porque desvincular es una modificación.

**D5. `Canal` no se renombra.** En pantalla es «Tipo de instancia», pero el catálogo sigue siendo `canal` en la base y la API. Renombrar dos cosas a la vez habría hecho ilegible la revisión; queda anotado como deuda de nombres en `docs/contexto-proyecto.md`.

## Entrega

Estrategia: **`single-pr` con `size:exception`** (elegida por el usuario el 10-12-2026). Un PR de `feat/reuniones-participantes` a `main`, con commits por unidad de trabajo.

## Log

**L1** — Pedido original, según el registro de la sesión (texto truncado por el resumen de contexto; el mensaje completo está en la sesión del 10-12-2026 16:04):
> «Tuvimos la reunión con el cliente y valora el registro de evidencias y sugiere añadir profesión, cargo y empresa a los datos de los participantes. Explica la composición habitual de los comités sectoriales…»

**L2** — Autorización del usuario, textual:
> «si por favor»

Alcance aprobado en la conversación: participantes como foto por reunión (sin directorio global de personas), reutilizar y renombrar el registro `Sesion`, el ajuste sigue siendo la unidad, vínculo reunión → ajustes, y no reescribir datos históricos.

**L3** — Estrategia de entrega elegida por el usuario (10-12-2026): «single-pr con size:exception», con una previsión de ~1400 líneas autoradas.

**L4** — Exploración previa (10-12-2026). El módulo API `sesiones` se eliminó en `0ee464f`, pero su historial (`b0e4c5d:apps/api/src/sesiones/*`, `b0e4c5d:apps/web/src/sesiones/*`) sirve de plantilla para el alta multipart con acta. Hoy el modelo `Sesion` solo sobrevive como contenedor histórico: `Registro.sesionId` y `Evidencia.sesionId`. `SubidaEvidenciasInterceptor` y `ValidadorArchivos` siguen vigentes y son reutilizables tal cual. `AlcanceService.puedeModificarCarrera` es la autoridad de permisos. La función `auditar_registro()` referencia `NEW.sesion_id`, así que el renombrado de columna obliga a reescribirla en la misma migración.

**L5** — T3 y T4 (10-12-2026). Decisiones tomadas al implementar: el listado no lleva folio (S5 enmendada) y `ReunionResumen.sector` es nulable (D6) porque el histórico no tiene sector. Al probar el alta apareció un defecto de mensajes: con `@MaxLength` abajo, un `cargo` ausente respondía «El cargo admite como máximo 120 caracteres.» en vez de «Indica el cargo…»; se reordenaron los decoradores de `nombre`, `cargo`, `organizacion` e `instancia` (D7) y la prueba de API comprueba los dos mensajes. El detalle se probó vinculando un ajuste por SQL, porque `PATCH /vinculos` es T5.

**L6** — T5 (10-12-2026). La prueba de vínculos cerró un ajuste con SQL directo (`estado = 'CERRADO'`, `fecha_aplicacion`, `evidencia_cierre_id`) porque el cierre por API es otra suite; el caso «un ajuste cerrado no se puede desvincular» exige que siga vinculado, que es justo lo que el `PATCH` debe tolerar sin tocar la fila (D8).

**L7** — T6 (10-12-2026). La tabla de participantes usa `<input>`/`<select>` con `aria-label` por fila y un `<p id="participantes.N.campo-error">` propio, porque `Campo` está pensado para una columna de formulario y repetir cinco etiquetas visibles por fila habría duplicado el encabezado de la tabla. El resumen de errores enfoca el control por su id con puntos, que es también la ruta del error de Zod. Los errores que no corresponden a un control (`fotos.N`) se muestran arriba, en el aviso de la página.

**L8** — T7 (10-12-2026). El diálogo no distingue en la lista qué ajustes abiertos del sector ya pertenecen a otra reunión: la API no lo expone en `FilaRegistro` y agregar un endpoint de candidatos estaba fuera de alcance (S5). Se resuelve con el error de la API, que nombra los correlativos rechazados, y el diálogo queda abierto con el mensaje. Lo ya vinculado a esta reunión llega seleccionado, así que guardar sin tocar nada conserva los vínculos (y los de ajustes que después se cerraron, que no se pueden desvincular). La paginación del diálogo se resuelve con el mismo `GET /api/registros` y la búsqueda se aplica al enviar el formulario, no en cada tecla.

**L9** — T9 (10-12-2026). La documentación deja de decir que la reunión solo existe para el histórico: ahora describe la reunión como registro propio con participantes estructurados y acta, y el vínculo con ajustes abiertos de su sector, incluida la regla de que un ajuste cerrado conserva el vínculo pero no se desvincula. El e2e crea su propio ajuste antes de la reunión porque la prueba 2 cierra el registro abierto más reciente de Tecnologías; el candidato se elige buscando por folio en el diálogo, que es la forma más estable de apuntar a una fila concreta.

**L10** — Entrega (10-12-2026). El usuario autorizó el push y el PR único. La rama se publicó (`git push -u origin feat/reuniones-participantes`) y el PR [#12](https://github.com/RocoBytes/ProyectoEgresoIPSS/pull/12) se abrió contra `main` con la etiqueta `size:exception` y el desglose por commit. El merge queda a decisión del usuario. El PR describe por qué no se rebanó en slices independientes: el renombrado de tabla, las dos migraciones y el vínculo no se pueden probar ni revertir por separado.
