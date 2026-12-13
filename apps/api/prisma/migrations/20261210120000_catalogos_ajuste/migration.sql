-- Catálogos editables de «Nuevo Ajuste»: procedencia de la información y tipo de modificación.
-- Son tablas y no enums de PostgreSQL: corregir un valor es un UPDATE, no una migración.

-- CreateTable
CREATE TABLE "procedencia_informacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "procedencia_informacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tipo_modificacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tipo_modificacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "procedencia_informacion_nombre_key" ON "procedencia_informacion"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "tipo_modificacion_nombre_key" ON "tipo_modificacion"("nombre");

-- Permisos del rol de la API: las mismas reglas que "canal" (insertar y actualizar, nunca borrar).
GRANT INSERT, UPDATE ON "procedencia_informacion", "tipo_modificacion" TO ipss_api;
