# Contexto del proyecto

Documento de referencia para quien desarrolle, persona o agente. Reúne lo acordado en el informe de planificación, la validación técnica del 11-11-2026, el prototipo validado por el cliente y las decisiones tomadas hasta el 10-12-2026, incluidas las reuniones con participantes estructurados.

## Qué resuelve

En el IPSS la retroalimentación sobre las carreras llega por varios canales (reuniones con docentes, comités sectoriales, consejos empresariales, titulados, correo) y hoy queda repartida en actas y planillas. La plataforma la reúne en un solo lugar.

La unidad de ingreso es el ajuste: un registro sobre una asignatura de una carrera. Cada ajuste dice de dónde salió la información (procedencia), qué se modificó (tipo de modificación), la retroalimentación que lo motiva, un resumen opcional, si la modificación se incorpora y sus fechas de solicitud y de aplicación. El ajuste se cierra con evidencia del cambio hecho o se anula con un motivo. Un panel muestra los indicadores por año, sector y carrera.

Desde el 10-12-2026 la reunión vuelve a ser un registro propio, separado del ajuste: sector, fecha, tipo de instancia, nombre, participantes con nombre, profesión, cargo, organización y tipo de vínculo (una foto de esa reunión, sin directorio de personas) y el acta como evidencia de origen. A una reunión se le vinculan ajustes abiertos de su sector; el vínculo deja la trazabilidad de origen sin cambiar el ajuste. Crear un ajuste no crea una reunión ni la exige.

El modelo anterior, con reuniones de participantes en texto libre y varios registros por reunión, se conserva para el histórico: esos datos no se reescriben.

Queda fuera el seguimiento de tareas asignadas a personas y toda integración con otros sistemas del instituto (RNF-11).

## Personas, ambientes y fechas

- Equipo de desarrollo: tres estudiantes de la Clínica Tecnológica.
- Cliente: el socio formador, Director Sectorial de Tecnologías e Ingeniería.
- Tres ambientes con el mismo Compose: local, pruebas en un VPS del equipo detrás de Cloudflare, y producción. Producción la instala y opera TI del IPSS; el equipo entrega imágenes y una guía de instalación de una página.
- Avance 2: 13-12-2026. Entrega final: 20-12-2026.

Orden de construcción acordado:

1. Hasta el 29-11: esqueleto de punta a punta, base de datos con sus reglas, inicio de sesión y roles.
2. Del 30-11 al 06-12: sesión con acta y registros, listado con filtros, detalle con historial.
3. Del 07-12 al 13-12: cierre con evidencia, anulación y panel con filtros.
4. Del 14-12 al 20-12: carga de catálogos reales, respaldo con restauración probada, guía de instalación y pruebas de punta a punta.

Las versiones de malla (RF-06) y la exportación a Excel (RF-10) van al final, solo si lo anterior está cerrado.

## Perfiles y permisos

Así se comporta el prototipo. El alcance por perfil sigue pendiente de confirmación del cliente.

| Acción | Director Sectorial | Director de Carrera | Aseguramiento de la Calidad | Administradora sin rol |
|---|---|---|---|---|
| Consultar panel, listado y detalle | Todo | Todo | Todo | No |
| Descargar evidencia | Sí | Sí | Sí | No |
| Crear ajustes | Carreras de sus sectores | Sus carreras | No | No |
| Editar, cerrar y anular un registro | Carreras de sus sectores | Sus carreras | No | No |
| Subir versión de malla | Carreras de sus sectores | Sus carreras | No | No |
| Crear reuniones | Sus sectores | Sectores de sus carreras | No | No |
| Vincular ajustes a una reunión | Ajustes de sus sectores | Ajustes de sus carreras | No | No |
| Administrar cuentas (pantalla Usuarios) | Solo si además es administradora | Solo si además es administradora | Solo si además es administradora | Sí |

Fuera de su alcance, un director ve el registro en modo consulta con el motivo a la vista.

Desde el 15-12-2026 la administración de cuentas es un permiso aparte del rol (ADR 0028). Una administradora crea cuentas, elige su rol, les asigna uno o varios alcances, los corrige, las desactiva o activa y restablece claves. Si además tiene un rol, suma lo que ese rol permite, con el mismo correo; sin rol, solo ve «Usuarios». El permiso se da y se quita solo por línea de comandos, y desactivar o restablecer a una administradora también.

## Requerimientos funcionales

- RF-01 Inicio de sesión con correo institucional y contraseña.
- RF-02 Sesión activa y funciones restringidas según el rol.
- RF-03 Registro del ajuste: carrera, asignatura, procedencia de la información, retroalimentación, incorporación, tipo de modificación, resumen y fechas de solicitud y de aplicación.
- RF-04 Evidencia de cierre: documento en PDF, JPG o PNG. Respalda el ajuste cerrado. Los ajustes históricos conservan la evidencia de origen de su reunión.
- RF-05 Un ajuste por asignatura y carrera, siempre sobre una asignatura del catálogo de la carrera.
- RF-06 Versiones de malla por carrera, con año y fecha de vigencia.
- RF-07 Indicadores del año: total, abiertos, cerrados y carreras con ajustes.
- RF-08 Distribuciones por procedencia de la información, tipo de modificación, sector, carrera y año, participantes de las reuniones de origen por tipo de vínculo, y últimos ajustes.
- RF-09 Listado con filtros combinables por año, sector, carrera, asignatura, procedencia, tipo de modificación y estado.
- RF-10 Exportación a Excel de exactamente las filas del listado filtrado.
- RF-11 Ficha del ajuste con sus datos, la evidencia de cierre, el historial y, si es histórico, los demás ajustes de su reunión.
- RF-12 Cierre con fecha de aplicación, evidencia y comentario opcional.
- RF-13 Anulación con motivo. No existe borrado físico.
- RF-14 Tres estados con el mismo nombre en toda la aplicación: abierto, cerrado y anulado.
- RF-15 Registro de reuniones con sector, fecha, tipo de instancia, nombre, participantes estructurados y acta, y vínculo de los ajustes de su sector.

No funcionales que condicionan el código: menos de 2 segundos de carga y menos de 1 segundo al filtrar con 1.000 registros (RNF-01 y 02); seguridad de acceso y de archivos (RNF-03 a 05); historial de solo inserción (RNF-06); todo levanta con un comando (RNF-10); OpenAPI, ADR y comentarios en español (RNF-12; el documento es `docs/openapi.json`, generado con `npm run openapi`, ADR 0026); respaldo diario con restauración probada (RNF-13).

## Reglas de negocio, como las aplica el prototipo

Ajuste:
- Carrera y asignatura son obligatorias; la asignatura sale del catálogo de esa carrera.
- Procedencia de la información y tipo de modificación son obligatorios y salen de catálogos editables.
- La retroalimentación tiene al menos 20 y como máximo 1000 caracteres. El resumen del ajuste es opcional y admite hasta 300 caracteres.
- El límite de 1000 se valida en la API y en el formulario; la columna guarda TEXT porque el histórico podía tener hasta 2000 caracteres y no se recorta ningún texto existente.
- La incorporación es Sí o No.
- La fecha de solicitud no puede ser posterior a hoy. La fecha de aplicación es opcional; si viene, no puede ser posterior a hoy ni anterior a la solicitud.
- Nace abierto y con correlativo. Todo ajuste nuevo es sobre una asignatura (`nivelImpacto = ASIGNATURA`) y no crea reunión.
- Solo un ajuste abierto se edita, y solo su retroalimentación, su resumen y su incorporación; cada edición queda en el historial.
- Cierre: fecha de aplicación obligatoria, ni posterior a hoy ni anterior a la solicitud; evidencia obligatoria en PDF, JPG o PNG; comentario opcional.
- Anulación: motivo de al menos 10 caracteres.
- Cerrado y anulado son finales. No hay reapertura.
- Vencido es un ajuste abierto histórico cuya fecha comprometida ya pasó. No es un estado. Los ajustes nuevos no fijan fecha comprometida, así que no vencen.

Reunión:
- Sector, tipo de instancia, fecha y nombre son obligatorios; el nombre admite de 5 a 200 caracteres y la fecha no puede ser posterior a hoy.
- El acta en PDF es obligatoria; las fotos son opcionales, hasta 10.
- Cada participante lleva nombre y tipo de vínculo (`ACADEMICO`, `EMPLEADOR`, `EGRESADO`, `COLEGIO_PROFESIONAL`, `OTRO`). Cargo y organización son obligatorios para empleadores y colegios profesionales; la profesión es opcional. Una reunión admite entre 1 y 50 participantes, en el orden en que se escribieron.
- Los participantes son una foto de esa reunión: no hay directorio de personas ni identidad entre reuniones.
- Solo se vinculan ajustes abiertos de una carrera del sector de la reunión, que el usuario pueda modificar y que no estén ya en otra reunión. La operación reemplaza el conjunto completo, así que sirve para agregar y para quitar. Quitar exige el mismo alcance: nadie desvincula un ajuste de una carrera que no puede modificar.
- Un ajuste cerrado o anulado no se desvincula; si se cerró después de vincularse, conserva el vínculo. Una reunión histórica no tiene sector y no admite ajustes vinculados.

Los ajustes históricos conservan su nivel de impacto, su fecha comprometida, su evidencia de origen y su reunión; no se migran ni se borran.

Archivos: 20 MB como máximo. HEIC se rechaza con un mensaje que pide convertir a JPG. La malla se sube en PDF, una por carrera y año.

Acceso: el error de credenciales es genérico. Al tercer fallo se avisa que quedan dos intentos y al quinto la cuenta se bloquea 15 minutos con cuenta regresiva.

Cambio de contraseña (ADR 0025): al menos 15 caracteres y como máximo 256, distinta de la actual, y exige la actual. Una cuenta creada o restablecida por línea de comandos queda marcada con `debe_cambiar_clave`, porque su clave la conoce el operador que la entregó. Mientras esté marcada, la API responde 403 `CAMBIO_DE_CLAVE_PENDIENTE` a todo salvo `/yo`, el cambio de clave, renovar, salir y `/salud`, y la web la lleva a «Cambia tu contraseña» en modo obligatorio. Cambiarla quita la marca. La migración que creó la columna marcó todas las cuentas existentes; la semilla de desarrollo desmarca a sus usuarios de ejemplo.

Panel:
- Filtros de año, sector, carrera y procedencia de la información. El año de un ajuste es el de su fecha de solicitud.
- Total del año incluye anulados; «vigentes» los excluye.
- Cierre con evidencia: cerrados sobre vigentes. Cierres en plazo y abiertos al día se calculan solo sobre los ajustes históricos que tienen fecha comprometida; los ajustes nuevos no aportan a esas dos métricas.
- El gráfico principal muestra los ajustes por año, no por mes; el detalle por año queda en la tarjeta «Histórico por año».
- Los desgloses por procedencia de la información, tipo de modificación, sector y carrera son clicables.
- Con un sector elegido, el desglose por sector pasa a ser por carrera.
- Un clic en un gráfico abre el listado con los filtros del panel más la dimensión elegida.
- «Participantes de las reuniones de origen» muestra quién está detrás de los ajustes filtrados: los participantes estructurados de sus reuniones de origen por tipo de vínculo, de mayor a menor. Cada reunión cuenta una vez aunque haya originado varios ajustes, y las reuniones del histórico, con participantes en texto libre, se informan aparte como «sin clasificar». Cada vínculo muestra a la vista su total y su porcentaje sobre los participantes clasificados. Responde a lo que planteó el cliente el 10-12-2026: la mayoría de un comité sectorial suele venir del sector productivo, y conviene ver cuánto aportan los profesionales externos y los académicos. No es clicable, porque el listado no filtra por vínculo.

Listado: 10 filas por página, búsqueda por número, asignatura o texto, y el estado admite el valor «Abierto y vencido».

## Modelo de datos

Dieciséis tablas previstas. La validación ya probó seis con sus reglas: `reunion`, `evidencia`, `registro`, `historial_estado`, `historial_cambio` y `contador_correlativo`. El esquema del producto las amplía sin debilitar ninguna regla.

- `sector`: nombre. Son 4.
- `carrera`: sector y nombre. Son 48.
- `asignatura`: carrera, código y nombre.
- `canal`: nombre y activo. Son 6. Es el «tipo de instancia» de la reunión y queda para el histórico.
- `procedencia_informacion`: nombre y activo. Catálogo editable; once valores iniciales, que carga la migración `20261215120000_catalogos_ajuste_iniciales` (ADR 0027).
- `tipo_modificacion`: nombre y activo. Catálogo editable; once valores iniciales, cargados por la misma migración.
- `version_malla`: carrera, año, vigente desde, archivo y quién la subió. Única por carrera y año.
- `usuario`: correo único, nombre, hash de la contraseña, rol (opcional: solo falta en una administradora), `es_administrador`, activo, proveedor de identidad, intentos fallidos, bloqueado hasta y `debe_cambiar_clave`.
- `refresh_token`: usuario, hash, expira en y revocado en.
- `reunion`: sector (nulo en el histórico), canal (tipo de instancia), fecha, instancia, participantes de texto libre (histórico), creada por y creada en. Antes se llamaba `sesion`.
- `participante`: reunión, nombre, profesión, cargo, organización, tipo de vínculo y orden. Es la foto de esa reunión; la API solo inserta y nunca actualiza.
- `evidencia`: reunión (solo en evidencia de origen), nombre original, tipo, tamaño, SHA-256, ruta, subida por y creada en.
- `registro`: reunión (opcional; nula en los ajustes nuevos y mientras no se vincule), carrera, asignatura, procedencia de la información, tipo de modificación, retroalimentación, resumen del ajuste, incorporación, fechas de solicitud y de aplicación, nivel de impacto, objeto afectado, recurso, fecha comprometida (legado), estado, evidencia de cierre, comentario de cierre, motivo de anulación, año, número, correlativo único y actualizado por.
- `historial_estado`: registro, estado anterior, estado nuevo, usuario y fecha. Lo escribe un trigger.
- `historial_cambio`: registro, usuario, cambios en JSONB y fecha. Lo escribe un trigger.
- `contador_correlativo`: año y último número. Lo usa el trigger del correlativo.

Enumeraciones: `EstadoRegistro` (ABIERTO, CERRADO, ANULADO), `NivelImpacto` (RECURSO, ASIGNATURA, MODULO, MALLA, PERFIL_INGRESO, PERFIL_EGRESO), `TipoVinculo` (ACADEMICO, EMPLEADOR, EGRESADO, COLEGIO_PROFESIONAL, OTRO) y `Rol` (DIRECTOR_SECTORIAL, DIRECTOR_CARRERA, ASEGURAMIENTO_CALIDAD). El nivel de impacto es enumeración y no tabla porque de su valor depende qué objeto referencia el registro.

Reglas que hace cumplir la base:
- El correlativo R-AAAA-NNN lo asigna un trigger. Toma el año de ingreso en hora de Santiago y bloquea la fila contadora hasta el commit. Con 200 inserciones concurrentes no hubo duplicados ni saltos.
- La API no puede fijar correlativo, estado inicial ni fecha de creación.
- Cerrado exige fecha de aplicación y evidencia. Anulado exige motivo.
- Un registro cerrado o anulado no admite cambios. El correlativo y la fecha de creación no cambian nunca; la reunión sí se puede vincular o desvincular mientras el registro está abierto, y esa operación no cuenta como edición en la trazabilidad.
- Cada cambio de estado y cada edición quedan en los historiales, que la API solo puede leer.

## Infraestructura

Docker Compose con cinco servicios: `proxy` (Caddy, el único que publica 80 y 443), `web` (archivos estáticos), `api` (usuario `node`, sistema de archivos de solo lectura), `migrar` (corre `prisma migrate deploy` una vez con el rol migrador y termina) y `bd` (PostgreSQL 16 en una red interna). Volúmenes para la base y para las evidencias.

Variables: `DOMINIO`, `GHCR_ORG`, `VERSION`, `CLAVE_BD_SUPERUSUARIO`, `CLAVE_BD_MIGRADOR`, `CLAVE_BD_API` y `JWT_SECRETO`. La API recibe además `DATABASE_URL` con el rol `ipss_api`, `TRUST_PROXY=1`, `TZ=America/Santiago` y `DIRECTORIO_EVIDENCIAS=/datos/evidencias`. El healthcheck llama a `/api/salud`.

Integración continua en GitHub Actions: lint, tipos, pruebas y construcción de imágenes hacia GHCR.

## Lo que dejó la validación del 11-11-2026

Probado: 26 de 26 reglas de base con el rol `ipss_api`; 11 de 12 pruebas HTTP de la API; exportación a Excel; `npm audit` sin hallazgos.

Hallazgos que el código debe respetar:
- Multer entrega los nombres con tilde en latin1. Se corrige con `Buffer.from(nombre, 'latin1').toString('utf8')`.
- Sin `trust proxy`, cinco fallos de un usuario bloquean a todos. Además Caddy debe sobrescribir `X-Forwarded-For`, y declarar `trusted_proxies` si hay Cloudflare delante.
- `file-type` mira solo los primeros bytes: un archivo que empieza con `%PDF` pasa aunque contenga otra cosa. Las evidencias se sirven siempre como descarga, nunca en línea.
- Una columna DATE leída como `Date` muestra el día anterior en Santiago.
- Para quitar a PUBLIC la ejecución de funciones se usa `ALTER DEFAULT PRIVILEGES FOR ROLE ipss_migrador REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`, sin `IN SCHEMA`.
- El CLI de Prisma descarga `schema-engine` al ejecutarse: debe quedar dentro de la imagen.
- Los puertos que publica Docker no pasan por ufw.

No ejecutado en la validación, por límites de red del entorno: levantar los contenedores, el Caddyfile, `prisma generate` y `prisma migrate deploy`. Tampoco se probó que el Dockerfile cree `/datos/evidencias` con dueño `node`, ni cómo entrega Prisma el error 23514.

## Decisiones tomadas

- Monolito modular. Sin microservicios, por tamaño del equipo y volumen.
- Sin Redis ni colas: nada se procesa en segundo plano y la sesión cabe en un JWT.
- Invariantes en la base, con triggers y CHECK, para que valgan aunque la API falle.
- Correlativo con fila contadora y no con secuencia, porque una secuencia pierde números al revertir.
- Las migraciones corren en un servicio aparte con otro rol. Reemplaza lo que dice RNF-10 sobre aplicarlas al arrancar la API.
- El registro apunta a su evidencia de cierre, de modo que el CHECK la exija en la misma fila.
- Autenticación propia (RNF-11). El campo de proveedor de identidad queda reservado.
- Versiones fijadas al 11-11-2026.
- El participante se guarda desnormalizado por reunión: profesión, cargo y organización cambian con el tiempo y el histórico debe conservar lo que se declaró ese día. No hay tabla de personas.
- `tipo_vinculo` es una enumeración de PostgreSQL y no un catálogo editable: sus cinco valores son estructurales, a diferencia de procedencia o tipo de modificación, que el negocio corrige seguido.
- El vínculo reunión–ajuste usa `registro.reunion_id`, sin tabla intermedia, y reemplaza el conjunto de forma idempotente. Solo toca las filas que cambian, porque el trigger rechaza cualquier `UPDATE` sobre un registro cerrado aunque el valor sea el mismo.
- El catálogo `canal` conserva su nombre en la base y en la API aunque en pantalla se etiquete «Tipo de instancia»: renombrarlo junto con `sesion` habría mezclado un cambio de nombres con el de comportamiento. Queda como deuda de nombres.

## Decisiones abiertas

Mientras no se resuelvan, se construye con el supuesto indicado y se deja un ADR.

1. Validación: class-validator en la API y zod en la web, con reglas duplicadas. Supuesto: se mantiene así y la API es la autoridad.
2. Alcance por perfil y su modelo. Supuesto: el de la tabla de permisos, con tablas `usuario_sector` y `usuario_carrera`.
3. Registro fuera de alcance: 403 o 404. Supuesto: la lectura está permitida a todos; modificar devuelve 403.
4. `usuario` en los historiales, como texto o como llave foránea. Supuesto: llave foránea, y los usuarios se desactivan en vez de borrarse.
5. Módulos en el catálogo: el prototipo distingue asignaturas y módulos por carrera, y el modelo solo tiene `asignatura`. Supuesto: una columna `tipo` en `asignatura` con los valores ASIGNATURA y MODULO.
6. Año del correlativo frente al año del panel: el correlativo usa el año de ingreso y el panel el de la fecha de solicitud. Supuesto: se mantiene así.
7. Término visible: «ajuste» en el panel y en el alta, «registro» en el listado y el detalle. Pendiente de que el cliente diga si unifica el término en toda la aplicación.
8. Filtro por asignatura en el listado: RF-09 lo pide y el prototipo lo resuelve con la búsqueda de texto. Supuesto: agregar el filtro.
9. Quién sube las versiones de malla y si Aseguramiento de la Calidad exporta a Excel. Supuesto: los de la tabla de permisos, y sí exporta.
