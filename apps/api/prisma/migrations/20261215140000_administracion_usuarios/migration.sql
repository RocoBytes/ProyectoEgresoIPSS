-- Administración de usuarios desde la aplicación (ADR 0028).
--
-- La administración es un permiso de la cuenta y no un rol: la misma persona, con el mismo correo,
-- puede administrar cuentas y además trabajar con un rol y sus alcances. El rol de trabajo pasa a ser
-- opcional, pero una cuenta sin rol solo tiene sentido si administra: el CHECK lo exige.
-- Las cuentas que ya existen conservan su rol y quedan sin el permiso.
ALTER TABLE "usuario" ADD COLUMN "es_administrador" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "usuario" ALTER COLUMN "rol" DROP NOT NULL;
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_rol_o_administrador" CHECK ("rol" IS NOT NULL OR "es_administrador");

-- Corregir un alcance exige quitar filas de las tablas de alcance (decisión del dueño, 15-12-2026,
-- pendiente desde ADR 0018). Es configuración de la cuenta, no un dato del negocio: la API sigue
-- sin DELETE sobre todas las demás tablas.
GRANT DELETE ON "usuario_sector", "usuario_carrera" TO ipss_api;
