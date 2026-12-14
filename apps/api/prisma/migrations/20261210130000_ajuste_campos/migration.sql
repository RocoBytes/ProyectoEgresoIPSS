-- «Nuevo Ajuste»: el registro pasa a ser la unidad que se registra, con sus propias fechas,
-- procedencia, tipo de modificación y textos. Todo es aditivo o renombra columnas: no se borra
-- ningún dato y el histórico sigue funcionando.
--
-- Transacción explícita: `prisma migrate deploy` no envuelve el script en una. En producción esta
-- migración falló en el relleno y dejó aplicados los ALTER anteriores; con BEGIN/COMMIT un error
-- deshace todo y la migración se puede volver a aplicar desde el estado previo.
BEGIN;

-- 1. La sesión deja de ser obligatoria: los ajustes nuevos no cuelgan de una sesión.
ALTER TABLE "registro" ALTER COLUMN "sesion_id" DROP NOT NULL;

-- 2. Retroalimentación: la descripción existente se conserva con su nuevo nombre.
--    La columna sigue siendo TEXT a propósito. La línea base permitía descripciones de hasta 2000
--    caracteres, así que estrecharla a 1000 abortaría esta migración en cuanto existiera una más
--    larga, y perder texto histórico no es una opción. El límite de 1000 para los ajustes nuevos lo
--    aplican el DTO y el formulario; la base conserva lo que ya tenía.
ALTER TABLE "registro" RENAME COLUMN "descripcion" TO "retroalimentacion";

-- 3. Fecha de aplicación: la fecha efectiva existente se conserva con su nuevo nombre.
ALTER TABLE "registro" RENAME COLUMN "fecha_efectiva" TO "fecha_aplicacion";

-- 3.1 Antes la fecha efectiva solo podía existir en un registro cerrado. Ahora «Fecha de aplicación»
--     es un dato del formulario y un ajuste abierto puede tenerla, así que esa restricción sobra.
--     El cierre sigue exigiendo fecha de aplicación y evidencia (registro_cierre_completo).
ALTER TABLE "registro" DROP CONSTRAINT "registro_fecha_efectiva_solo_cerrado";

-- 4. Fecha de solicitud: se rellena con la fecha de la sesión y pasa a ser obligatoria.
ALTER TABLE "registro" ADD COLUMN "fecha_solicitud" DATE;
--    El relleno no es una edición de un usuario: se apagan registro_proteger, que rechaza los registros
--    cerrados o anulados (histórico legítimo; en producción abortó con R-2026-001 cerrado), y
--    registro_auditar, que atribuiría el relleno a actualizado_por en el historial.
--    registro_validar_objeto queda activo: es UPDATE OF columnas que este relleno no asigna.
ALTER TABLE "registro" DISABLE TRIGGER "registro_proteger";
ALTER TABLE "registro" DISABLE TRIGGER "registro_auditar";
UPDATE "registro" r SET "fecha_solicitud" = s."fecha" FROM "sesion" s WHERE s."id" = r."sesion_id";
UPDATE "registro" SET "fecha_solicitud" = COALESCE("fecha_solicitud", "fecha_comprometida", CURRENT_DATE);
ALTER TABLE "registro" ENABLE TRIGGER "registro_proteger";
ALTER TABLE "registro" ENABLE TRIGGER "registro_auditar";
ALTER TABLE "registro" ALTER COLUMN "fecha_solicitud" SET NOT NULL;

-- 5. La fecha comprometida deja de pedirse en el formulario; el histórico la conserva.
ALTER TABLE "registro" ALTER COLUMN "fecha_comprometida" DROP NOT NULL;

-- 6. Columnas nuevas del ajuste.
ALTER TABLE "registro" ADD COLUMN "procedencia_id" UUID;
ALTER TABLE "registro" ADD COLUMN "tipo_modificacion_id" UUID;
ALTER TABLE "registro" ADD COLUMN "incorporacion" BOOLEAN;
ALTER TABLE "registro" ADD COLUMN "resumen_ajuste" VARCHAR(300);

-- 7. Todo ajuste nuevo es sobre una asignatura; el nivel se conserva para el histórico.
ALTER TABLE "registro" ALTER COLUMN "nivel_impacto" SET DEFAULT 'ASIGNATURA';

-- 8. Procedencia del histórico: los canales antiguos se conservan como procedencias inactivas,
--    de modo que cada registro viejo queda vinculado sin ensuciar el desplegable nuevo.
INSERT INTO "procedencia_informacion" ("nombre", "activo")
SELECT DISTINCT c."nombre", false FROM "canal" c
ON CONFLICT ("nombre") DO NOTHING;

-- Mismo relleno sin triggers que en el paso 4.
ALTER TABLE "registro" DISABLE TRIGGER "registro_proteger";
ALTER TABLE "registro" DISABLE TRIGGER "registro_auditar";
UPDATE "registro" r
SET "procedencia_id" = pi."id"
FROM "sesion" s
JOIN "canal" c ON c."id" = s."canal_id"
JOIN "procedencia_informacion" pi ON pi."nombre" = c."nombre"
WHERE s."id" = r."sesion_id";
ALTER TABLE "registro" ENABLE TRIGGER "registro_proteger";
ALTER TABLE "registro" ENABLE TRIGGER "registro_auditar";

-- 9. Claves foráneas e índices.
ALTER TABLE "registro" ADD CONSTRAINT "registro_procedencia_id_fkey"
  FOREIGN KEY ("procedencia_id") REFERENCES "procedencia_informacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "registro" ADD CONSTRAINT "registro_tipo_modificacion_id_fkey"
  FOREIGN KEY ("tipo_modificacion_id") REFERENCES "tipo_modificacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "registro_procedencia_id_idx" ON "registro"("procedencia_id");
CREATE INDEX "registro_tipo_modificacion_id_idx" ON "registro"("tipo_modificacion_id");
CREATE INDEX "registro_fecha_solicitud_idx" ON "registro"("fecha_solicitud");

COMMIT;
