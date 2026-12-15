# 0028. Administración de usuarios desde la aplicación

- Estado: Aceptada
- Fecha: 2026-12-15
- Reemplaza en parte: ADR 0018 (la frase «La API no tiene pantallas de administración» y la decisión pendiente sobre quitar alcances)

## Contexto

Hasta ahora las cuentas se administraban solo por línea de comandos en el servidor (ADR 0018). El IPSS quiere que dos personas del área académica, sin acceso técnico, creen cuentas, elijan su rol y les asignen uno o varios alcances (sectores o carreras) desde la plataforma. También pidieron que esas personas, si más adelante trabajan en la plataforma, lo hagan con su mismo correo y se asignen sus propios alcances.

Cada correo tiene una sola cuenta y cada cuenta un solo rol. Además, `ipss_api` no podía quitar un sector ni una carrera del alcance, porque no tenía DELETE sobre `usuario_sector` ni `usuario_carrera`. ADR 0018 había dejado esa decisión al dueño del proyecto.

## Decisión

- **La administración es un permiso, no un rol.**
  - La columna `usuario.es_administrador` va aparte del rol de trabajo, y `usuario.rol` pasa a ser opcional.
  - El CHECK `usuario_rol_o_administrador` exige que una cuenta sin rol sea administradora.
  - Se descartó un cuarto rol `ADMINISTRADOR`: obligaba a usar otra cuenta, con otro correo, para trabajar con alcances.
- **El permiso se da y se quita solo por línea de comandos.** `usuarios crear --administrador` y `usuarios administrador --correo <c> [--quitar]`. La aplicación no lo ofrece, así nadie se sube los permisos desde una pantalla.
- **Permisos en la API.** Hay dos decoradores nuevos, y el `RolesGuard` sigue negando por defecto:
  - `@ConSesion()`: cualquier cuenta con sesión. Solo lo usan `/api/acceso/yo` y `/api/acceso/cambiar-clave`.
  - `@SoloAdministrador()`: rutas de `/api/usuarios`.

  `@Roles` rechaza una cuenta sin rol. El JWT admite `rol` nulo, y el guard relee rol y permiso en cada petición, así un cambio rige en la siguiente.
- **`/api/usuarios`.** Permite listar, consultar opciones, crear, cambiar nombre, rol y alcance, desactivar, activar y restablecer la clave.
  - Las reglas de alcance son las de la línea de comandos, compartidas en `reglas-alcance.ts`.
  - Los errores van por campo. Un correo repetido da 409 en `correo`.
  - Una administradora puede editar su propia cuenta para asignarse alcances.
  - Desactivar, activar o restablecer la clave de una cuenta administradora, incluida la propia, responde 403 y se hace solo por línea de comandos. Si no, una administradora podría dejar fuera a otra o entrar como ella.
- **Quitar alcances: DELETE solo en las tablas de alcance.** `ipss_api` gana DELETE sobre `usuario_sector` y `usuario_carrera` (opción A, aprobada por el dueño el 15-12-2026). Sobre todas las demás tablas sigue sin DELETE, y la prueba de la migración lo comprueba.
- **Web.**
  - La pantalla `/usuarios` y la sección «Usuarios» del menú son solo para administradoras.
  - Una cuenta sin rol ve solo esa sección, y cualquier otra ruta la lleva ahí.

## Consecuencias

- Las administradoras pueden corregir un alcance mal cargado sin TI.
- No queda historial de qué alcances tuvo una cuenta. Lo que hace cada persona sigue en el historial de cada registro.
- Una administradora con rol tiene a la vez su alcance de trabajo y la administración de cuentas. Puede asignarse a sí misma cualquier alcance: es lo que se pidió, y el permiso solo lo da TI.
- La creación de cuentas vive en dos lugares: la línea de comandos, que trabaja por correo y con nombres de sector, y la API, que trabaja por id. Comparten la regla de alcance, pero no el código de escritura.
- La primera administradora la crea TI por línea de comandos (`docs/instalacion.md`).
