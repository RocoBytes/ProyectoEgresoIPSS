-- Renombrado del registro histórico «Sesion» a «Reunion».
--
-- La UI y el cliente llaman «reunión» al acto donde se recoge la evidencia de origen, y en este
-- código «sesión» ya significa la sesión de autenticación. Se usa RENAME y no DROP/CREATE: las
-- filas históricas, sus ids y sus permisos se conservan intactos, y la migración no reescribe valores.

ALTER TABLE "sesion" RENAME TO "reunion";
ALTER TABLE "reunion" RENAME CONSTRAINT "sesion_pkey" TO "reunion_pkey";
ALTER TABLE "reunion" RENAME CONSTRAINT "sesion_canal_id_fkey" TO "reunion_canal_id_fkey";
ALTER TABLE "reunion" RENAME CONSTRAINT "sesion_creado_por_fkey" TO "reunion_creado_por_fkey";

ALTER TABLE "registro" RENAME COLUMN "sesion_id" TO "reunion_id";
ALTER TABLE "evidencia" RENAME COLUMN "sesion_id" TO "reunion_id";

ALTER INDEX "registro_sesion_id_idx" RENAME TO "registro_reunion_id_idx";
ALTER INDEX "evidencia_sesion_id_idx" RENAME TO "evidencia_reunion_id_idx";

ALTER TABLE "registro" RENAME CONSTRAINT "registro_sesion_id_fkey" TO "registro_reunion_id_fkey";
ALTER TABLE "evidencia" RENAME CONSTRAINT "evidencia_sesion_id_fkey" TO "evidencia_reunion_id_fkey";

-- proteger_registro() leía NEW.sesion_id. Se reescribe con el nombre nuevo conservando sus dos
-- invariantes: el folio y la fecha de creación no se falsean, y un registro cerrado o anulado no se
-- modifica. La reunión deja de estar en la tupla inmutable porque vincular una reunión es una
-- operación nueva y explícita (ver 20261210150000_participantes).
CREATE OR REPLACE FUNCTION proteger_registro() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.estado <> 'ABIERTO' THEN
    RAISE EXCEPTION 'El registro % está % y no admite modificaciones', OLD.correlativo, lower(OLD.estado::text)
      USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.anio, NEW.numero, NEW.correlativo, NEW.creado_en)
     IS DISTINCT FROM (OLD.anio, OLD.numero, OLD.correlativo, OLD.creado_en) THEN
    RAISE EXCEPTION 'El correlativo y la fecha de creación de % no se pueden cambiar', OLD.correlativo
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- auditar_registro() comparaba todas las columnas; reunion_id entra en la lista excluida junto a
-- actualizado_por y estado. Vincular una reunión no es editar el ajuste y no debe aparecer como una
-- edición en la trazabilidad (textoHistorial solo sabe nombrar retroalimentación, resumen e incorporación).
CREATE OR REPLACE FUNCTION auditar_registro() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cambios jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO historial_estado (registro_id, estado_anterior, estado_nuevo, usuario)
    VALUES (NEW.id, NULL, NEW.estado, NEW.actualizado_por);
    RETURN NULL;
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    INSERT INTO historial_estado (registro_id, estado_anterior, estado_nuevo, usuario)
    VALUES (NEW.id, OLD.estado, NEW.estado, NEW.actualizado_por);
  END IF;
  SELECT jsonb_object_agg(n.key, jsonb_build_object('antes', o.value, 'despues', n.value))
    INTO v_cambios
    FROM jsonb_each(to_jsonb(NEW)) n
    JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
   WHERE n.value IS DISTINCT FROM o.value AND n.key NOT IN ('actualizado_por', 'estado', 'reunion_id');
  IF v_cambios IS NOT NULL THEN
    INSERT INTO historial_cambio (registro_id, usuario, cambios) VALUES (NEW.id, NEW.actualizado_por, v_cambios);
  END IF;
  RETURN NULL;
END $$;
