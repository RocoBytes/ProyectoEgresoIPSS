# 0027. Valores iniciales de procedencia y tipo de modificación en una migración

- Estado: Aceptada
- Fecha: 2026-12-15

## Contexto

«Nuevo ajuste» exige elegir la procedencia de la información y el tipo de modificación. Las dos tablas, `procedencia_informacion` y `tipo_modificacion`, las creaba vacías la migración `20261210120000_catalogos_ajuste`. Solo `npm run semilla` les ponía valores, y la semilla se niega a correr en producción porque crea cuentas con una clave publicada. La carga por planilla (`npm run catalogos`, ADR 0018) tampoco las incluye.

El 15-12-2026 producción mostró las dos listas vacías y no permitía crear ningún ajuste. Las únicas procedencias que había eran las 6 históricas, que la migración `20261210130000_ajuste_campos` copia de los canales y deja inactivas a propósito. Se corrigió a mano con un `INSERT` después de tomar un respaldo. Una instalación nueva, por ejemplo la que sigue `docs/instalacion-azure.md`, habría tenido el mismo problema.

## Decisión

- La migración `20261215120000_catalogos_ajuste_iniciales` inserta las 11 procedencias y los 11 tipos de modificación de `apps/api/src/cli/datos-ejemplo.ts`, todos activos.
- Usa `ON CONFLICT ("nombre") DO NOTHING`: en una base en uso no duplica un valor ni reactiva uno que el cliente haya desactivado. En producción, que ya tiene los valores, no cambia nada.
- La planilla de `npm run catalogos` sigue sin cubrir estos dos catálogos. Un valor se corrige con `UPDATE` y se retira con `activo = false`, como ya decía la migración que creó las tablas.

## Consecuencias

- Una instalación nueva permite crear ajustes sin ningún paso manual.
- La semilla sigue haciendo `upsert` de los mismos nombres, así que en desarrollo no cambia nada.
- Los valores son la propuesta inicial del prototipo y no una lista validada por el IPSS. Si el cliente entrega la suya, se carga con `UPDATE` e `INSERT`; esta migración no se modifica, porque Prisma registra su suma de verificación.
- `apps/api/test/bd/migracion-catalogos-iniciales.mjs` prueba que una base nueva queda con las dos listas completas y que volver a aplicar la migración no duplica ni reactiva nada.
