# Administración de usuarios desde la aplicación

- Fecha: 2026-12-15
- Estado: aprobado por el dueño del proyecto (2026-12-15)
- Despliegue de prueba: `ipss.futura.cl` (ambiente de prueba en un subdominio de futura.cl, no la producción del cliente)

## Intención

Hoy las cuentas solo se administran por línea de comandos en el servidor (`npm run usuarios`, ADR 0018). El IPSS quiere que dos personas sin acceso técnico, dos administradoras del área académica, administren las cuentas desde la plataforma: crear usuarios, elegir su rol y asignarles uno o varios alcances (sectores o carreras). Las dos lo van a probar en `ipss.futura.cl` antes de pasarlo a la producción del cliente.

Pidieron expresamente que, si más adelante quieren usar la plataforma para trabajar, puedan hacerlo **con su mismo correo**, asignándose sus propios alcances. Por ahora no tienen alcances.

## Objetivos

1. La cuenta tiene un **permiso de administración** independiente de su rol de trabajo.
2. El **rol de trabajo pasa a ser opcional**: una cuenta sin rol solo puede existir si es administradora.
3. Una administradora ve la pantalla **Usuarios**, donde puede:
   - listar todas las cuentas;
   - crear una cuenta con correo, nombre, rol y alcances, uno o varios;
   - cambiar el nombre, el rol y los alcances de una cuenta existente, incluida la suya, agregando y quitando sectores o carreras;
   - desactivar y activar una cuenta;
   - restablecer la clave de una cuenta y ver la clave temporal **una sola vez**.
4. Una administradora sin rol **solo** ve Usuarios y su menú de cuenta (cambiar contraseña, salir). Si se asigna un rol, ve además lo que ese rol permite, con la misma sesión y el mismo correo.
5. Las cuentas de las dos administradoras quedan creadas en `ipss.futura.cl` como administradoras sin rol, y sus claves temporales se entregan al usuario.

## No objetivos

- No hay rol «docente». Los roles de trabajo siguen siendo Director Sectorial, Director de Carrera y Aseguramiento de la Calidad. La palabra venía del dominio de los correos.
- El permiso de administración **no se da ni se quita desde la aplicación**: solo por línea de comandos.
- No se borran cuentas: se desactivan, como hasta ahora.
- No hay historial de cambios de alcance. Es una consecuencia aceptada de la opción A, más abajo.
- No se cambia el ingreso ni se agrega SSO.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que una administradora sin rol pueda leer datos del negocio (panel, registros, reuniones, mallas, evidencias o catálogos de negocio) por alguna ruta.
- Que una cuenta que no es administradora llegue a cualquier ruta de `/api/usuarios`.
- Que una administradora pueda tomar el control de otra administradora restableciéndole la clave, o dejarla fuera desactivándola.
- Que cambie el comportamiento actual de los tres roles para cuentas no administradoras.
- Que la API gane permiso de borrado sobre cualquier tabla que no sea `usuario_sector` o `usuario_carrera`.

## Restricciones

- CLAUDE.md exige aprobación explícita para tocar roles de base y la configuración de seguridad. El usuario aprobó la opción A el 15-12-2026.
- Las 37 pruebas de reglas de base tienen que seguir pasando. La prueba que enumera lo que `ipss_api` tiene prohibido se amplía, no se debilita.
- Sin dependencias nuevas, sin cambiar versiones fijadas.
- La API sigue siendo la autoridad de validación: los errores 400 van por campo y el formulario los muestra junto a cada campo.
- Textos al usuario en español; identidad visual del prototipo (Montserrat, `#102B42`, `#0077C2`, `#CFB47C`); funciona desde 768 px; contraste 4,5:1; navegación por teclado.
- Los correos se guardan en minúsculas, porque así lo exige el CHECK de la base: un correo con mayúsculas se normaliza al crearlo.
- Repositorio público y regla del CLAUDE.md «sin datos reales del IPSS»: los nombres y correos reales de las administradoras no se escriben en ningún archivo versionado (código, pruebas, documentación ni este diseño). Solo se usan al crear las cuentas en el servidor.

## Enfoques considerados

**Cómo representar al administrador**

1. **Permiso aparte del rol (elegido).** Columna `usuario.es_administrador` y `usuario.rol` nulo. Permite que la misma cuenta administre y trabaje con alcances, que es lo que pidió el usuario. Su costo es revisar cada lugar que daba por hecho que toda cuenta tiene rol; el compilador los marca.
2. **Cuarto rol `ADMINISTRADOR`.** Es más simple, pero una administradora no podría tener alcances y necesitaría otra cuenta con otro correo. Se descartó.

**Cómo quitar un alcance**

- **A. Permitir DELETE a `ipss_api` solo sobre `usuario_sector` y `usuario_carrera` (elegida).** Es la configuración de la cuenta, no un dato del negocio. Lo que hace cada persona ya queda en el historial de cada registro.
- B. Marcar el alcance como retirado con un `activo` en las tablas de unión. Conserva historial, pero obliga a filtrar en cada consulta de permisos. Se descartó.

## Diseño decidido

### Base de datos (una migración)

- `usuario.es_administrador BOOLEAN NOT NULL DEFAULT false`.
- `usuario.rol` deja de ser `NOT NULL`.
- `CHECK (rol IS NOT NULL OR es_administrador)`: una cuenta sin rol tiene que ser administradora.
- `GRANT DELETE ON usuario_sector, usuario_carrera TO ipss_api`. Nada más cambia en los permisos.
- Las cuentas existentes no cambian: conservan su rol y quedan con `es_administrador = false`.
- Prueba de migración en `apps/api/test/bd/` siguiendo el patrón de `migracion-debe-cambiar-clave.mjs`:
  - las cuentas previas conservan su rol;
  - el CHECK rechaza una cuenta sin rol que no es administradora;
  - el DELETE funciona en las dos tablas.
- En `reglas-bd.mjs`, `ipss_api` sigue sin DELETE sobre todas las demás tablas.

### Sesión y permisos en la API

- El JWT acepta `rol` nulo. El guard ya relee la cuenta en cada petición; ahora relee también `es_administrador`.
- `UsuarioAutenticado` pasa a `{ id, rol: Rol | null, esAdministrador: boolean }`.
- **Dos decoradores nuevos.** El `RolesGuard` mantiene la negación por defecto y los acepta:
  - `@ConSesion()`: cualquier cuenta autenticada, con rol o sin él. Lo usan `GET /api/acceso/yo` y `POST /api/acceso/cambiar-clave`, que hoy exigen `@Roles(...TODOS_LOS_ROLES)`.
  - `@SoloAdministrador()`: exige `esAdministrador`. Lo usan todas las rutas de `/api/usuarios`.
- `@Roles(...)` rechaza una cuenta sin rol. Una administradora con rol pasa `@Roles` como cualquier cuenta con ese rol.
- La prueba de auditoría de rutas (`test/rutas-y-roles.e2e-spec.ts`) y el generador de OpenAPI (`openapi/documento.ts`) aceptan y documentan los decoradores nuevos.
- **Perfil (`/yo` e `/ingresar`):**
  - `rol: Rol | null`;
  - `etiquetaRol: string | null`;
  - `esAdministrador: boolean`;
  - `puedeCrear` es `false` cuando no hay rol;
  - el alcance de una cuenta sin rol es vacío.

  El tipo compartido `UsuarioActual` cambia igual.
- `AlcanceService` sigue recibiendo un `Rol` no nulo. Los controladores de negocio solo llegan ahí con `@Roles`, así que el rol ya está garantizado. Se agrega un estrechamiento explícito para el tipo.

### Módulo nuevo `usuarios` (API)

Todas sus rutas llevan `@SoloAdministrador()`.

| Ruta | Qué hace |
|---|---|
| `GET /api/usuarios` | Lista las cuentas: id, correo, nombre, rol, etiqueta del rol, `esAdministrador`, activo, clave `temporal` o `propia`, y sectores y carreras con id y nombre. Nunca devuelve el hash. |
| `GET /api/usuarios/opciones` | Sectores y carreras (id, nombre, sector de cada carrera) para los formularios. Así una administradora sin rol no necesita las rutas de catálogos de negocio. |
| `POST /api/usuarios` | `{ correo, nombre, rol, sectorIds, carreraIds }`. Crea la cuenta con clave temporal y el cambio obligatorio (ADR 0025). Responde 201 con la cuenta y `claveTemporal`. Desde la aplicación el rol es obligatorio, porque una cuenta sin rol tiene que ser administradora y eso solo se da por línea de comandos. |
| `PATCH /api/usuarios/:id` | `{ nombre?, rol?, sectorIds?, carreraIds? }`. Reemplaza el conjunto de alcances en una transacción y solo toca las filas que cambian. `rol: null` se admite solo si la cuenta es administradora. Una administradora puede editar su propia cuenta para asignarse alcances. |
| `POST /api/usuarios/:id/desactivacion` | Desactiva la cuenta y revoca sus sesiones. |
| `POST /api/usuarios/:id/activacion` | Reactiva la cuenta. |
| `POST /api/usuarios/:id/restablecimiento-clave` | Genera una clave temporal nueva, marca el cambio obligatorio, limpia intentos y bloqueo, y revoca sesiones. Responde con `claveTemporal`. |

**Reglas**

- Mismas reglas de alcance que la línea de comandos:
  - Director Sectorial: uno o más sectores, sin carreras.
  - Director de Carrera: una o más carreras, sin sectores.
  - Calidad: sin alcance.
  - Sin rol: sin alcance.
- Errores 400 por campo, con el formato de siempre.
- Correo duplicado: 409 en el campo `correo`, con el texto «Ya existe una cuenta con ese correo.».
- **Protección entre administradoras.**
  - Desactivar, activar o restablecer la clave de una cuenta administradora, incluida la propia, se rechaza con 403. Para la propia clave está «Cambiar contraseña».
  - Esas tres acciones sobre una administradora se hacen solo por línea de comandos.
  - Editar el rol y los alcances de otra administradora sí está permitido, porque no le da a nadie más poder del que ya tiene.
- Un cambio de rol o de alcance rige desde la petición siguiente, porque el guard relee la cuenta.
- **Lógica compartida.** La lógica de `apps/api/src/cli/administrar-usuarios.ts` se mueve a un servicio del módulo `usuarios`, con el reloj inyectado y errores por campo. La línea de comandos usa ese mismo servicio y conserva sus mensajes, opciones y códigos de salida.

### Línea de comandos

- `usuarios crear` acepta `--administrador`; con esa opción, `--rol` es opcional.
- Comando nuevo `usuarios administrador --correo <c> [--quitar]`, que da o quita el permiso. No permite quitarlo a una cuenta sin rol, porque el CHECK lo impediría: hay que asignarle un rol antes.
- `listar` agrega la columna `ADMIN` y muestra `—` cuando no hay rol.

### Web

- **Sesión.** El perfil trae `rol` nulo y `esAdministrador`.
- **Menú.**
  - «Usuarios» aparece solo para administradoras.
  - Panel, Registros, Reuniones, Mallas y Nuevo ajuste aparecen solo si hay rol, con la regla de `puedeCrear` de siempre.
- **Inicio.** Una cuenta sin rol que entra a `/`, al ingresar o después de cambiar la clave, va a `/usuarios`.
- **Ruta `/usuarios`.** Solo para administradoras. Otra cuenta que la abra ve el aviso de acceso no autorizado del límite de error.
- **Pantalla Usuarios.**
  - Una tabla con nombre, correo, rol, alcance, estado y clave (temporal o propia), y la marca «Administradora» cuando corresponde.
  - El botón «Nueva cuenta» abre un diálogo con correo, nombre y rol.
  - Según el rol se muestra la lista de sectores o la de carreras, agrupadas por sector y con casillas para elegir varias.
  - «Editar» abre el mismo diálogo sin el correo.
  - Desactivar, activar y restablecer clave piden confirmación.
  - La clave temporal se muestra en un diálogo propio con un botón para copiarla y el aviso de que no se volverá a mostrar.
- **Componentes.** Se reutilizan los existentes: `Dialogo`, `Campo`, `Selector`, `Boton`, `useToast` y `traducirErrorApi`, con react-hook-form, zod y TanStack Query.

### Documentación

- ADR 0028, «Administración de usuarios desde la aplicación». Reemplaza en ADR 0018 la frase «La API no tiene pantallas de administración» y registra la decisión A sobre los permisos.
- `docs/contexto-proyecto.md`: la matriz de permisos con la columna Administradora y el modelo de `usuario`.
- `CLAUDE.md`:
  - lista de módulos;
  - la excepción de DELETE de `ipss_api`;
  - el comando `usuarios`.
- `docs/instalacion.md` y `docs/instalacion-azure.md`: cómo crear la primera administradora.
- `docs/openapi.json` regenerado.

### Pruebas

- **Base:** la prueba de migración y la ampliación de `reglas-bd.mjs`, descritas arriba.
- **API (Jest contra PostgreSQL real):**
  - matriz de acceso:
    - una cuenta no administradora recibe 403 en `/api/usuarios`;
    - una administradora sin rol recibe 403 en las rutas de negocio y 200 en `/yo` y `/cambiar-clave`;
    - una administradora con rol accede a lo de su rol;
  - crear, editar (agregar y quitar alcances), desactivar, activar y restablecer;
  - validaciones 400 por campo y el 409 por correo duplicado;
  - protección entre administradoras;
  - el cambio de rol rige en la petición siguiente;
  - la auditoría de rutas, actualizada;
  - el OpenAPI, al día.
- **Web (Vitest):**
  - el menú según rol y permiso;
  - la redirección de una cuenta sin rol;
  - crear una cuenta con errores por campo;
  - el diálogo de la clave temporal.
- **Playwright:** no se agrega un quinto flujo. Es decisión del constructor si cabe en el tiempo; si se agrega, se actualizan las menciones a «cuatro flujos».

### Despliegue

- Publicar como `v1.3.0`.
- En `ipss.futura.cl`:
  1. respaldar;
  2. cambiar `VERSION`;
  3. levantar con Compose, que aplica la migración con `migrar`;
  4. verificar salud;
  5. crear las dos administradoras sin rol con `usuarios crear --administrador`.
- Entregar al usuario las claves temporales. En el primer ingreso tienen que cambiarlas.

### Decisiones tomadas después de la revisión del constructor

- **Servidor:** `ipss.futura.cl` es el servidor `emgusprod` y se llega con `ssh emgusprod`. Tiene la misma estructura que la guía: `~/ipss/infra`, servicio `respaldo` y `respaldar.sh`. El dueño autorizó dejarlo listo ahí.
- **Claves temporales:** se entregan al dueño por la conversación, como ya pidió para otra cuenta.
- **Datos personales:** no van a archivos versionados (ver Restricciones).
- **Edición sin alcances:** en `PATCH`, si cambia el rol y no vienen las listas de alcance, se valida el alcance resultante con las reglas del rol nuevo. Si no cumple, se responde 400 en el campo del alcance.
- **Texto del alcance:** una cuenta sin rol muestra «Sin rol de trabajo».
- **Catálogos inactivos:** `GET /api/usuarios/opciones` ofrece solo sectores y carreras vigentes, con el mismo criterio que la carga de catálogos.

## Lo que queda al constructor

- Los nombres exactos de archivos, componentes, decoradores y mensajes, dentro de las convenciones del proyecto.
- La forma de mover la lógica de la línea de comandos al servicio compartido.
- Cómo se ve la tabla y el diálogo, dentro de la identidad visual y de los componentes existentes.
- Si se agrega o no un flujo de Playwright.
