-- Valores iniciales de los catálogos de «Nuevo Ajuste» (ADR 0027).
-- Sin ellos una instalación nueva no permite crear ajustes: el formulario exige procedencia y tipo.
-- ON CONFLICT DO NOTHING: en una base en uso no duplica ni reactiva lo que el cliente ya corrigió.

INSERT INTO "procedencia_informacion" ("nombre", "activo") VALUES
  ('Consejo de Carrera', true),
  ('Comité Curricular', true),
  ('Dirección de Escuela', true),
  ('Dirección Académica', true),
  ('Aseguramiento de la Calidad', true),
  ('Comisión de Autoevaluación', true),
  ('Docentes', true),
  ('Estudiantes', true),
  ('Egresados', true),
  ('Empleadores', true),
  ('Proceso de Acreditación', true)
ON CONFLICT ("nombre") DO NOTHING;

INSERT INTO "tipo_modificacion" ("nombre", "activo") VALUES
  ('Creación de asignatura', true),
  ('Eliminación de asignatura', true),
  ('Actualización de contenidos', true),
  ('Cambio de prerrequisitos', true),
  ('Cambio de créditos', true),
  ('Cambio de horas', true),
  ('Cambio de metodología', true),
  ('Cambio de evaluación', true),
  ('Reordenamiento en la malla', true),
  ('Redenominación', true),
  ('Sin modificación', true)
ON CONFLICT ("nombre") DO NOTHING;
