-- Cambio de contraseña obligatorio (ADR 0025).
--
-- Una cuenta marcada solo puede ver su perfil y cambiar la contraseña: la API responde 403 a todo lo
-- demás hasta que la cambie. `npm run usuarios -- crear` y `restablecer-clave` marcan la cuenta, porque
-- la clave temporal la conoce el operador que la entregó; el cambio de clave quita la marca.
--
-- Por defecto false: una cuenta nueva solo queda marcada cuando quien la crea lo pide.
ALTER TABLE "usuario" ADD COLUMN "debe_cambiar_clave" BOOLEAN NOT NULL DEFAULT false;

-- Todas las cuentas que existen al migrar quedan marcadas: ninguna contraseña actual la eligió su
-- dueño, todas las entregó un operador (o salieron de la semilla, con una clave publicada en el
-- repositorio). La semilla de desarrollo vuelve a desmarcar a sus usuarios de ejemplo.
UPDATE "usuario" SET "debe_cambiar_clave" = true;
