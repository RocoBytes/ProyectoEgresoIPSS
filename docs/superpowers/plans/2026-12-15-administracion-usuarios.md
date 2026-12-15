# Administración de usuarios: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que una cuenta con permiso de administración, con o sin rol de trabajo, cree y edite cuentas (rol y uno o varios alcances), las desactive o active y restablezca claves desde la pantalla «Usuarios».

**Architecture:**
- La administración es un permiso de la cuenta (`usuario.es_administrador`) y el rol pasa a ser opcional.
- El `RolesGuard` suma dos decoradores: `@ConSesion()` para cualquier cuenta autenticada y `@SoloAdministrador()`.
- Un módulo nuevo `usuarios` expone `/api/usuarios`, con un servicio que también usa la línea de comandos.
- La web agrega la ruta `/usuarios` y adapta el menú y el inicio a las cuentas sin rol.

**Tech Stack:** NestJS 11, Prisma 7 con `@prisma/adapter-pg`, PostgreSQL 16, React 19, React Router 7, TanStack Query 5, react-hook-form + zod, Jest, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-administracion-usuarios-design.md`

## Global Constraints

- Sin dependencias nuevas ni cambios de versión.
- TypeScript `strict` y `noUncheckedIndexedAccess`, sin `any`, con `switch-exhaustiveness-check`.
- **Dominio y textos:**
  - nombres del dominio en español;
  - textos al usuario en español;
  - comentarios en español que expliquen el porqué.
- **Base de datos:**
  - `ipss_api` gana DELETE **solo** sobre `usuario_sector` y `usuario_carrera`;
  - las 37 pruebas de reglas de base siguen pasando.
- **Errores:** 400 por campo con `RespuestaErrorValidacion`; correo duplicado da 409 en el campo `correo`, con «Ya existe una cuenta con ese correo.».
- **Repositorio público:** ningún nombre ni correo real de las administradoras en archivos versionados.
- **Web:**
  - Montserrat, `#102B42`, `#0077C2` y `#CFB47C`;
  - desde 768 px;
  - contraste de 4,5:1;
  - etiquetas en todos los controles y navegación por teclado.
- **Commits:** en español, en imperativo, con Conventional Commits y sin atribución de IA. Un commit por tarea.
- **Después de cambiar una ruta o un DTO:** `npm run openapi`.

## Review Focus

1. **Correo con mayúsculas o espacios de un correo ya existente:** debe dar 409, no crear una segunda cuenta. Prueba en la Tarea 4.
2. **`sectorIds` o `carreraIds` con un UUID mal formado o inexistente:** 400 en ese campo, nunca 500. Prueba en la Tarea 4.
3. **Quitar una carrera del alcance de un director:** debe regir en su petición siguiente. Su `PATCH /api/registros/:id` de esa carrera responde 403. Prueba en la Tarea 4.
4. **Desactivar una cuenta con sesión abierta:** su siguiente `/api/acceso/yo` responde 401. Prueba en la Tarea 4.
5. **Una administradora con rol que se deja sin rol:** su `/yo` muestra `rol: null` y `puedeCrear: false`, y el panel le responde 403. Prueba en la Tarea 4.

---

### Task 1: Base de datos — permiso de administración, rol opcional y DELETE en alcances

**Files:**
- Create: `apps/api/prisma/migrations/20261215140000_administracion_usuarios/migration.sql`
- Modify: `apps/api/prisma/schema.prisma` (modelo `Usuario`)
- Create: `apps/api/test/bd/migracion-administracion-usuarios.mjs`
- Modify: `apps/api/test/bd/ejecutar.mjs`, `apps/api/test/bd/reglas-bd.mjs:49-66`

**Interfaces:**
- **Produces:**
  - Prisma `Usuario.rol: Rol | null` y `Usuario.esAdministrador: boolean` (`@map("es_administrador")`).
  - CHECK `usuario_rol_o_administrador`.
  - `GRANT DELETE` a `ipss_api` sobre las dos tablas de alcance.

- [ ] **Step 1:** Escribir `migracion-administracion-usuarios.mjs` con el patrón de `migracion-debe-cambiar-clave.mjs`: aplicar las migraciones anteriores, sembrar una cuenta con rol y aplicar la nueva. Pasos esperados:
  - la cuenta previa conserva su rol y tiene `es_administrador = false`;
  - insertar una cuenta con `rol NULL` y `es_administrador = false` falla con SQLSTATE `23514`;
  - con `rol NULL` y `es_administrador = true` se inserta;
  - como `ipss_api`, `DELETE FROM usuario_sector …` y `DELETE FROM usuario_carrera …` funcionan.
- [ ] **Step 2:** En `reglas-bd.mjs`, agregar a la lista de operaciones prohibidas a `ipss_api`: DELETE en `usuario`, `refresh_token`, `sector`, `carrera` y `registro`. Algunas ya pueden estar; solo se agregan las que falten.
- [ ] **Step 3:** Registrar la prueba nueva en `ejecutar.mjs`, con su comentario de una línea. Correr `npm run test:bd`. Esperado: la prueba nueva FALLA con «No encuentro la migración».
- [ ] **Step 4:** Escribir la migración, con el mismo estilo de comentarios que `20261213200000_debe_cambiar_clave`:
  - `ADD COLUMN es_administrador BOOLEAN NOT NULL DEFAULT false`;
  - `ALTER COLUMN rol DROP NOT NULL`;
  - `ADD CONSTRAINT usuario_rol_o_administrador CHECK (rol IS NOT NULL OR es_administrador)`;
  - `GRANT DELETE ON usuario_sector, usuario_carrera TO ipss_api`.

  Actualizar `schema.prisma` con `rol Rol?` y `esAdministrador Boolean @default(false) @map("es_administrador")`.
- [ ] **Step 5:** Correr `npm run test:bd`. Esperado: «37 correctas, 0 fallas» y todas las pruebas de migraciones en 0 FALLA.
- [ ] **Step 6:** Hacer commit con el mensaje `feat: agrega el permiso de administración y el rol opcional en la base`.

### Task 2: Sesión y permisos — cuentas sin rol y administradoras

**Files:**
- Modify:
  - `apps/api/src/acceso/usuario-autenticado.ts`, `roles.ts`, `roles.guard.ts`;
  - `autenticacion.guard.ts:46-53`, `tokens.service.ts:49,71-75`;
  - `acceso.service.ts:19-23,95-111,168-201,226-238`, `acceso.controller.ts:84-85,149-150`;
  - `alcance.service.ts`;
  - `apps/api/src/openapi/documento.ts:28,45-66,104`;
  - `apps/api/src/cli/usuarios.ts` (solo lo que rompa el tipo);
  - `packages/shared/src/acceso.ts`.
- Modify tests:
  - `apps/api/test/ayudas/acceso.ts:76-99`;
  - `apps/api/test/rutas-y-roles.e2e-spec.ts:160-170`;
  - `apps/api/test/acceso-ingreso.e2e-spec.ts:90-98`;
  - `apps/api/test/acceso-sesion.e2e-spec.ts`.
- Create: `apps/api/test/acceso-administradora.e2e-spec.ts`

**Interfaces:**
- **Produces:**
  - `UsuarioAutenticado { id: string; rol: Rol | null; esAdministrador: boolean }`.
  - `conRol(usuario: UsuarioAutenticado): { id: string; rol: Rol }` en `usuario-autenticado.ts`. Lanza `ForbiddenException('No tienes permisos para esta acción')` si `rol` es null.
  - `ConSesion()` (clave `ipss:con-sesion`) y `SoloAdministrador()` (clave `ipss:solo-administrador`) en `roles.ts`.
  - Shared `UsuarioActual`: `rol: Rol | null`, `etiquetaRol: string | null`, `esAdministrador: boolean`. El alcance de una cuenta sin rol es `{ descripcion: 'Sin rol de trabajo', sectores: [], carreras: [] }`.
  - Helper de prueba: `crearUsuario(rol: RolPrueba | null, opciones: { activo?; sectores?; carreras?; administrador?: boolean })`.

- [ ] **Step 1:** Escribir `acceso-administradora.e2e-spec.ts`:
  - Una administradora sin rol recibe estas respuestas:
    - `GET /api/acceso/yo` da 200, con `rol: null`, `etiquetaRol: null`, `esAdministrador: true`, `puedeCrear: false` y `alcance.descripcion: 'Sin rol de trabajo'`;
    - `POST /api/acceso/cambiar-clave` da 204;
    - `GET /api/reportes/panel`, `GET /api/registros`, `GET /api/reuniones`, `GET /api/mallas` y `GET /api/catalogos` dan 403.
  - Una administradora con rol `DIRECTOR_SECTORIAL` y un sector obtiene 200 en `GET /api/reportes/panel`.
  - Una cuenta no administradora conserva su `/yo`, con `esAdministrador: false`.
- [ ] **Step 2:** En `rutas-y-roles.e2e-spec.ts`, la auditoría acepta `@Roles`, `@Publica`, `@ConSesion` o `@SoloAdministrador`. Agregar una prueba: `AccesoController.yo` y `AccesoController.cambiarClave` declaran `@ConSesion`.
- [ ] **Step 3:** Correr las dos pruebas. Esperado: FALLA (no hay columna ni decoradores en el código).
- [ ] **Step 4:** Implementar los cambios en este orden:
  1. **Tokens:** emiten `rol` como valor o `null` y aceptan `null` en la verificación.
  2. **Guard de autenticación:** selecciona `esAdministrador` y lo pone en `req.usuario`.
  3. **`RolesGuard`:** decide en este orden:
     - `@Publica`: pasa;
     - `@ConSesion`: pasa con usuario;
     - `@SoloAdministrador`: pasa si `usuario.esAdministrador`;
     - `@Roles`: pasa si `usuario.rol !== null` y está en la lista;
     - nada declarado: se niega y se registra en el log.
  4. **`yo` y `cambiarClave`:** cambian `@Roles(...TODOS_LOS_ROLES)` por `@ConSesion()` y mantienen `@AdmiteClaveTemporal()`.
  5. **`perfil()`:** devuelve `etiquetaRol` en `null` sin rol, `puedeCrear` con `rol !== null && rol !== 'ASEGURAMIENTO_CALIDAD'`, y `esAdministrador`.
  6. **Servicios:** los que pasan el usuario a `AlcanceService` usan `conRol(usuario)`.
  7. **`documento.ts`:** describe el 403 de `@ConSesion` como «cualquier cuenta con sesión» y el de `@SoloAdministrador` como «solo administradoras».
- [ ] **Step 5:** Ajustar las aserciones de forma exacta del perfil en `acceso-ingreso` y `acceso-sesion`, agregando `esAdministrador: false`. Correr `npm run typecheck`, `npm test -w @ipss/api` y `npm run openapi`. Esperado: todo en verde y `docs/openapi.json` actualizado.
- [ ] **Step 6:** Hacer commit con el mensaje `feat: admite cuentas sin rol y el permiso de administración en la sesión`.

### Task 3: Servicio de cuentas compartido y línea de comandos

**Files:**
- Create:
  - `apps/api/src/usuarios/cuentas.service.ts`
  - `apps/api/src/usuarios/error-cuenta.ts`
  - `apps/api/src/usuarios/usuarios.module.ts` (exporta `CuentasService`; el controlador llega en la Tarea 4)
- Modify:
  - `apps/api/src/cli/administrar-usuarios.ts` (pasa a ser un adaptador fino sobre `CuentasService`)
  - `apps/api/src/cli/usuarios.ts`
  - `apps/api/src/app.module.ts`
- Test: `apps/api/test/usuarios-cli.e2e-spec.ts`

**Interfaces:**
- **Produces** (`packages/shared/src/usuarios.ts`, exportado en `index.ts`):
  - `CuentaAdministrada { id; correo; nombre; rol: Rol | null; etiquetaRol: string | null; esAdministrador: boolean; activo: boolean; clave: 'temporal' | 'propia'; sectores: ReferenciaNombrada[]; carreras: ReferenciaNombrada[] }`
  - `OpcionesUsuarios { sectores: ReferenciaNombrada[]; carreras: Array<ReferenciaNombrada & { sectorId: string }> }`
  - `DatosCuentaNueva { correo: string; nombre: string; rol: Rol; sectorIds: string[]; carreraIds: string[] }`
  - `CambiosCuenta { nombre?: string; rol?: Rol | null; sectorIds?: string[]; carreraIds?: string[] }`
  - `RespuestaCuentaCreada { cuenta: CuentaAdministrada; claveTemporal: string }`
  - `RespuestaClaveTemporal { claveTemporal: string }`
- **Produces** (`error-cuenta.ts`): `ErrorCuenta extends Error`, con `tipo: 'validacion' | 'conflicto' | 'no-encontrada' | 'prohibida'` y `campo: string | null`.
- **Produces** (`CuentasService`): se puede construir fuera de Nest con `new CuentasService(prisma: PrismaClient, contrasenas: Pick<ContrasenasService,'hashear'>, reloj: Reloj, generarClave = generarClaveTemporal)`. Métodos:
  - `listar(): Promise<CuentaAdministrada[]>`
  - `opciones(): Promise<OpcionesUsuarios>`
  - `crear(datos: Omit<DatosCuentaNueva,'rol'> & { rol: Rol | null; esAdministrador?: boolean }): Promise<RespuestaCuentaCreada>`
  - `actualizar(id: string, cambios: CambiosCuenta): Promise<CuentaAdministrada>`
  - `desactivar(id: string): Promise<void>`
  - `activar(id: string): Promise<void>`
  - `restablecerClave(id: string): Promise<RespuestaClaveTemporal>`
  - `fijarAdministrador(id: string, valor: boolean): Promise<void>`
  - `idPorCorreo(correo: string): Promise<string>`

  Errores: lanza `ErrorCuenta` con el campo (`correo`, `nombre`, `rol`, `sectorIds`, `carreraIds`).

**Reglas que el servicio aplica** (son las de la línea de comandos):
- **Correo:** se normaliza con `normalizarCorreo` y se valida con la expresión `CORREO`.
- **Alcance según el rol:**
  - `DIRECTOR_SECTORIAL`: uno o más sectores y sin carreras;
  - `DIRECTOR_CARRERA`: una o más carreras y sin sectores;
  - `ASEGURAMIENTO_CALIDAD` o `null`: sin alcance.
- **Rol nulo:** solo se admite si la cuenta es o será administradora.
- **`actualizar`:**
  - valida el alcance resultante con el rol resultante;
  - reemplaza el conjunto en una transacción: borra las filas que salen e inserta las que entran;
  - si quedan sectores o carreras de otro tipo que el rol nuevo no admite, los quita.
- **Desactivar y restablecer:** revocan los refresh tokens con `reloj.ahora()`.

- [ ] **Step 1:** En `usuarios-cli.e2e-spec.ts` agregar:
  - `usuarios crear --correo x@ejemplo.cl --nombre "X" --administrador` sin `--rol` sale con 0, y `listar` muestra `—` en ROL y `sí` en ADMIN;
  - `usuarios administrador --correo <c>` da el permiso y `--quitar` lo quita;
  - quitarlo a una cuenta sin rol sale con 1 y el mensaje «Asígnale un rol antes de quitarle la administración.»;
  - las pruebas existentes de la línea de comandos siguen iguales.
- [ ] **Step 2:** Correr `npm test -w @ipss/api -- usuarios-cli`. Esperado: FALLA.
- [ ] **Step 3:** Implementar `CuentasService` y `ErrorCuenta`, y reescribir `administrar-usuarios.ts` sobre ellos:
  - resuelve los nombres de sector y carrera a ids con `buscarPorNombre`, como hoy;
  - traduce `ErrorCuenta` a `ErrorUsuarios` con los mismos textos;
  - en `usuarios.ts`: `crear --administrador`, el comando `administrador [--quitar]` y la columna ADMIN en `listar`, todo reflejado en `USO`.
- [ ] **Step 4:** Correr `npm test -w @ipss/api -- usuarios-cli clave-temporal` y `npm run typecheck`. Esperado: PASS.
- [ ] **Step 5:** Hacer commit con el mensaje `refactor: comparte la administración de cuentas entre la línea de comandos y la API`.

### Task 4: API `/api/usuarios`

**Files:**
- Create:
  - `apps/api/src/usuarios/usuarios.controller.ts`
  - `apps/api/src/usuarios/dto/crear-cuenta.dto.ts`
  - `apps/api/src/usuarios/dto/cambiar-cuenta.dto.ts`
- Modify: `apps/api/src/usuarios/usuarios.module.ts`, `docs/openapi.json`
- Test: `apps/api/test/usuarios.e2e-spec.ts`

**Interfaces:**
- **Consumes:** `CuentasService`, `ErrorCuenta` y `SoloAdministrador()`, de las Tareas 2 y 3.
- **Produces** (todas con `@SoloAdministrador()` en la clase):

  | Ruta | Respuesta |
  |---|---|
  | `GET /api/usuarios` | `CuentaAdministrada[]` |
  | `GET /api/usuarios/opciones` | `OpcionesUsuarios` |
  | `POST /api/usuarios` | 201 `RespuestaCuentaCreada` |
  | `PATCH /api/usuarios/:id` | `CuentaAdministrada` |
  | `POST /api/usuarios/:id/desactivacion` | 204 |
  | `POST /api/usuarios/:id/activacion` | 204 |
  | `POST /api/usuarios/:id/restablecimiento-clave` | `RespuestaClaveTemporal` |

  Errores de `ErrorCuenta`:
  - `validacion`: 400 por campo;
  - `conflicto`: 409, con `RespuestaErrorValidacion` en el campo;
  - `no-encontrada`: 404;
  - `prohibida`: 403.

- [ ] **Step 1:** Escribir `usuarios.e2e-spec.ts` con estas pruebas:
  - `rechaza a quien no es administradora` (403 para los tres roles) y `rechaza sin sesión` (401);
  - `crea un director sectorial con dos sectores y devuelve la clave temporal`: 201; `claveTemporal` de 24 caracteres; `cuenta.clave === 'temporal'`; los dos sectores; la cuenta nueva puede ingresar con esa clave y su `/yo` trae `debeCambiarClave: true`;
  - `valida el alcance por rol`: un director sectorial sin sectores da 400 en `sectorIds`; un director de carrera con sectores da 400 en `sectorIds`; Calidad con carreras da 400 en `carreraIds`;
  - `crear exige rol`: 400 en `rol`;
  - Review Focus 1: `rechaza un correo duplicado aunque cambien mayúsculas y espacios`: 409 en `correo`, con «Ya existe una cuenta con ese correo.»;
  - Review Focus 2: `un id mal formado o inexistente es un 400 en su campo`;
  - `edita rol y alcance agregando y quitando`: el sector A pasa a ser el sector B y `listar` lo refleja;
  - Review Focus 3: `quitar una carrera rige en la petición siguiente`: el `PATCH /api/registros/:id` del director en esa carrera da 403;
  - Review Focus 5: `una administradora puede asignarse alcances y quitarse el rol`: `PATCH` de su propia cuenta; `/yo` cambia; al quedar sin rol, el panel da 403;
  - `rol null solo para administradoras`: `PATCH` con `rol: null` a una cuenta no administradora da 400 en `rol`;
  - Review Focus 4: `desactivar revoca las sesiones`: el `/yo` de la cuenta desactivada da 401; `activar` la deja ingresar de nuevo;
  - `restablecer devuelve una clave nueva y marca el cambio obligatorio`;
  - `protege a las administradoras`: desactivar, activar o restablecer una cuenta administradora, incluida la propia, da 403;
  - `opciones trae sectores y carreras con su sector`.
- [ ] **Step 2:** Correr `npm test -w @ipss/api -- usuarios.e2e`. Esperado: FALLA con 404.
- [ ] **Step 3:** Implementar el controlador y los DTO:
  - DTO con class-validator: `@IsUUID('4', { each: true })` y `@IsArray()`;
  - `@ApiProperty` explícito;
  - `@CuerpoMultipart` no hace falta;
  - registrar el controlador en `UsuariosModule`.
- [ ] **Step 4:** Correr `npm run openapi`, después `npm test -w @ipss/api` y `npm run lint`. Esperado: todo en verde, con `openapi.e2e-spec` al día.
- [ ] **Step 5:** Hacer commit con el mensaje `feat: agrega la administración de cuentas en /api/usuarios`.

### Task 5: Web — menú, inicio y pantalla Usuarios

**Files:**
- Create:
  - `apps/web/src/usuarios/PaginaUsuarios.tsx`
  - `apps/web/src/usuarios/DialogoCuenta.tsx`
  - `apps/web/src/usuarios/DialogoClaveTemporal.tsx`
  - `apps/web/src/usuarios/esquema.ts`
  - `apps/web/src/usuarios/api.ts`
  - sus pruebas: `PaginaUsuarios.test.tsx` y `DialogoCuenta.test.tsx`
- Modify:
  - `apps/web/src/rutas.tsx`
  - `apps/web/src/comun/EstructuraApp.tsx:15-24`
  - `apps/web/src/comun/RutaProtegida.tsx:46`
  - `apps/web/src/acceso/PaginaIngreso.tsx:146`
  - `apps/web/src/acceso/PaginaCambioClave.tsx:65`
  - `apps/web/src/pruebas/ayudas.tsx:20-52` (agrega `administradora` y `administradoraConRol`)
  - `EstructuraApp.test.tsx`
  - `RutaProtegida.test.tsx`

**Interfaces:**
- **Consumes:** los tipos compartidos de las Tareas 2 y 3 y las rutas de la Tarea 4.
- **Produces** (`api.ts`):
  - `useCuentas()`
  - `useOpcionesUsuarios()`
  - `useCrearCuenta()`
  - `useCambiarCuenta(id)`
  - `useAccionCuenta(id, 'desactivacion' | 'activacion')`
  - `useRestablecerClave(id)`

  Al terminar bien, invalidan `['usuarios']`; si la cuenta editada es la propia, también `['yo']`.

- [ ] **Step 1:** Escribir las pruebas:
  - `EstructuraApp`:
    - una administradora sin rol ve solo «Usuarios»;
    - una con rol ve «Usuarios» y el menú de su rol;
    - un director no ve «Usuarios».
  - `RutaProtegida`: una cuenta sin rol que entra a `/` va a `/usuarios`.
  - `PaginaUsuarios`:
    - lista las cuentas con rol, alcance, estado y la marca «Administradora»;
    - «Nueva cuenta» muestra los sectores al elegir Director Sectorial y las carreras agrupadas por sector al elegir Director de Carrera;
    - un 400 de la API se ve junto al campo;
    - al crear, aparece el diálogo con la clave temporal y el aviso «Esta clave no se volverá a mostrar.»;
    - las acciones sobre una cuenta administradora no se ofrecen;
    - un director que abre `/usuarios` ve el aviso de acceso no autorizado.
- [ ] **Step 2:** Correr `npm test -w @ipss/web`. Esperado: FALLA.
- [ ] **Step 3:** Implementar:
  - la ruta `usuarios` dentro de `RutaProtegida`;
  - `elementosDe` agrega «Usuarios» (icono existente de la lista de iconos) cuando `esAdministrador` y muestra las entradas de negocio solo si `rol !== null`;
  - `RutaProtegida` redirige `/` a `/usuarios` si `rol === null`;
  - ingreso y cambio de clave llevan a `/usuarios` cuando no hay rol;
  - formularios con `Dialogo`, `Campo`, `Selector`, `Boton`, `useToast` y `traducirErrorApi`;
  - casillas para varios sectores o carreras;
  - confirmación antes de desactivar o restablecer;
  - botón «Copiar» con `navigator.clipboard`.
- [ ] **Step 4:** Correr `npm test -w @ipss/web`, `npm run lint` y `npm run typecheck`. Esperado: PASS.
- [ ] **Step 5:** Hacer commit con el mensaje `feat: agrega la pantalla de usuarios para administradoras`.

### Task 6: Documentación

**Files:**
- Create: `docs/adr/0028-administracion-de-usuarios.md`
- Modify:
  - `docs/adr/0018-*.md` (nota «Reemplazada en parte por ADR 0028»)
  - `docs/contexto-proyecto.md`: matriz de permisos con la columna Administradora, y modelo `usuario`
  - `CLAUDE.md`: módulos, la excepción de DELETE de `ipss_api` y el comando `usuarios`
  - `docs/instalacion.md` y `docs/instalacion-azure.md`: «Crear la primera administradora» con `usuarios crear --administrador`

- [ ] **Step 1:** Escribir el ADR 0028 en media página: contexto, decisión (opción 1 y opción A) y consecuencias, incluida la falta de historial de alcances.
- [ ] **Step 2:** Correr `grep -rn -i "no tiene pantallas de administración\|sin DELETE ni TRUNCATE" CLAUDE.md docs/`. Esperado: cada aparición quedó actualizada o con su excepción.
- [ ] **Step 3:** Correr `npm test`. Esperado: todo en verde.
- [ ] **Step 4:** Hacer commit con el mensaje `docs: documenta la administración de usuarios (ADR 0028)`.

### Task 7: Publicación y despliegue en `ipss.futura.cl`

- [ ] **Step 1:** Crear el PR de `feat/administracion-usuarios` y esperar `verificar`, `e2e` e `imagenes` en verde. La fusión y la etiqueta `v1.3.0` se hacen con la autorización del dueño.
- [ ] **Step 2:** En `ssh emgusprod`, `~/ipss/infra`, en este orden:
  1. `docker compose exec -T respaldo sh /respaldo/respaldar.sh`
  2. `cp -p .env .env.antes-v1.3.0`
  3. `VERSION=v1.3.0`
  4. `docker compose pull && docker compose up -d`

  Esperado:
  - `migrar` sale con 0;
  - los 5 servicios quedan *healthy*;
  - `/api/salud` responde 200;
  - `usuarios listar` sigue mostrando las cuentas existentes.
- [ ] **Step 3:** Crear las dos administradoras sin rol con `usuarios crear --correo … --nombre "…" --administrador`, con los correos que dio el dueño en la conversación. Entregarle las claves temporales por la conversación.
- [ ] **Step 4:** Probar a mano en el navegador, con una de las cuentas nuevas:
  1. ingresar;
  2. cambiar la clave;
  3. ver solo «Usuarios»;
  4. crear un director de prueba;
  5. desactivarlo.
