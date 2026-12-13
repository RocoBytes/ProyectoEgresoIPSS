-- Participantes estructurados por reunión y sector de la reunión.
--
-- La reunión gana el sector al que pertenece (obligatorio al crear, nulo en el histórico: no se
-- rellena hacia atrás). Los participantes pasan de una lista de textos a filas propias, guardadas
-- como foto de esa reunión: profesión, cargo y organización cambian con el tiempo y el histórico
-- debe conservar lo que se declaró ese día. La columna `participantes` (TEXT[]) se conserva para
-- los registros históricos y no se reescribe.

-- Conjunto estructural cerrado, no catálogo editable: estos cinco vínculos no cambian con el negocio.
CREATE TYPE "tipo_vinculo" AS ENUM ('ACADEMICO', 'EMPLEADOR', 'EGRESADO', 'COLEGIO_PROFESIONAL', 'OTRO');

ALTER TABLE "reunion" ADD COLUMN "sector_id" UUID;
CREATE INDEX "reunion_sector_id_idx" ON "reunion"("sector_id");
ALTER TABLE "reunion" ADD CONSTRAINT "reunion_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "participante" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reunion_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "profesion" TEXT,
    "cargo" TEXT,
    "organizacion" TEXT,
    "tipo_vinculo" "tipo_vinculo" NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "participante_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "participante_nombre_no_vacio" CHECK (btrim("nombre") <> ''),
    CONSTRAINT "participante_orden_no_negativo" CHECK ("orden" >= 0),
    -- Misma regla que el DTO, también en la base: un empleador o un colegio profesional sin cargo ni
    -- organización no identifica a nadie. Se escribe aquí para que ningún camino de la API la esquive.
    CONSTRAINT "participante_empleador_con_cargo_y_organizacion" CHECK (
        "tipo_vinculo" NOT IN ('EMPLEADOR', 'COLEGIO_PROFESIONAL')
        OR (btrim(coalesce("cargo", '')) <> '' AND btrim(coalesce("organizacion", '')) <> '')
    )
);

CREATE INDEX "participante_reunion_id_idx" ON "participante"("reunion_id");
ALTER TABLE "participante" ADD CONSTRAINT "participante_reunion_id_fkey" FOREIGN KEY ("reunion_id") REFERENCES "reunion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Los participantes se escriben al crear la reunión y todavía no se editan: el mismo criterio que "evidencia".
GRANT INSERT ON "participante" TO ipss_api;
