# Arquitectura

Vista general de la plataforma en la versión 1.3.1. Cada sección muestra un diagrama y enlaza las decisiones de arquitectura (ADR) que lo explican. Las reglas, los permisos y el modelo completo están en [`contexto-proyecto.md`](contexto-proyecto.md), y la trazabilidad de requerimientos en [`entrega.md`](entrega.md).

## Contexto

La plataforma la usan los directores sectoriales y de carrera, que registran y cierran ajustes; Aseguramiento de la Calidad, que consulta y exporta; y las administradoras, que crean y corrigen cuentas. TI del IPSS la instala, la opera y carga los catálogos por línea de comandos (ADR [0018](adr/0018-catalogos-y-usuarios-por-linea-de-comandos.md)).

![Diagrama de contexto: la plataforma, sus usuarios y los sistemas con que se relaciona.](arquitectura/contexto.png)

![Casos de uso por perfil.](arquitectura/casos-de-uso.png)

## Contenedores

Todo corre con Docker Compose ([`infra/compose.yaml`](../infra/compose.yaml)):

| Servicio | Tecnología | Responsabilidad |
| --- | --- | --- |
| `proxy` | Caddy 2 | HTTPS automático; envía `/api/*` a la API y el resto a la web |
| `web` | React 19 + Vite, servida por Caddy | Interfaz; `index.html` sin caché y archivos con hash en caché |
| `api` | NestJS 11 + Prisma 7 | Reglas de negocio, autorización y archivos; sistema de archivos de solo lectura |
| `bd` | PostgreSQL 16 | Datos e invariantes (CHECK y triggers), en una red interna |
| `migrar` | Prisma Migrate | Aplica las migraciones con `ipss_migrador` y termina (ADR [0007](adr/0007-imagen-api-y-migraciones.md)) |
| `respaldo` | `pg_dump` + evidencias | Respaldo diario a la hora de `HORA_RESPALDO` (03:00 por defecto) y retención de 14 días (ADR [0019](adr/0019-respaldo-y-restauracion.md)) |

![Contenedores de la plataforma en Docker Compose.](arquitectura/contenedores.png)

## Módulos y capas de la API

La API es un monolito modular. `acceso` registra los guards globales y exporta el alcance de cada usuario; `evidencias` exporta el almacenamiento, el validador de archivos y los interceptores de subida. Configuración, utilidades comunes y Prisma son módulos globales.

![Módulos de la API y sus dependencias de importación.](arquitectura/modulos.png)

Cada petición pasa por tres capas: el controlador valida el DTO y declara el permiso, el servicio aplica las reglas, el alcance y la transacción, y `PrismaService` accede a los datos. No hay un repositorio genérico por tabla.

![Capas por las que pasa una petición dentro de un módulo.](arquitectura/capas.png)

## Modelo de datos

Las invariantes viven en la base: CHECK de cierre y de anulación, trigger del correlativo, trigger que protege los registros cerrados o anulados y trigger de auditoría (ADR [0012](adr/0012-reglas-del-objeto-en-la-base.md), [0015](adr/0015-correlativo-desde-mil.md) y [0016](adr/0016-cierre-y-anulacion.md)).

![Modelo de datos: catálogo académico, registro del ajuste y trazabilidad.](arquitectura/modelo-registro.png)

![Modelo de datos: acceso, alcance de los usuarios y reuniones.](arquitectura/modelo-acceso-reuniones.png)

## Estados y ciclo de un ajuste

Un ajuste (en el código, `registro`) nace abierto. Se cierra con fecha de aplicación y evidencia, o se anula con un motivo. Cerrado o anulado ya no cambia.

![Máquina de estados de un ajuste.](arquitectura/estados-ajuste.png)

![Flujo de un ajuste, desde la retroalimentación hasta el panel.](arquitectura/flujo-ajuste.png)

## Sesión

JWT de 15 minutos en cookie y refresh token rotatorio guardado como hash. Si se reutiliza un refresh token ya rotado, la API revoca toda la familia (ADR [0009](adr/0009-sesion-jwt-y-renovacion.md) y [0010](adr/0010-bloqueo-y-limite-de-intentos.md)).

![Secuencia del inicio de sesión y de una petición con sesión.](arquitectura/secuencia-ingreso.png)

![Secuencia de la renovación de la sesión.](arquitectura/secuencia-renovacion.png)

## Cierre con evidencia

El archivo se valida por su contenido y se guarda antes de la transacción. Si la base rechaza el cierre, la API responde 409 y borra el archivo (ADR [0013](adr/0013-almacenamiento-y-descarga-de-evidencias.md) y [0016](adr/0016-cierre-y-anulacion.md)).

![Secuencia del cierre de un ajuste con evidencia.](arquitectura/secuencia-cierre.png)

## Despliegue en Azure

Una VM con Docker Compose, encendida y apagada por dos Logic Apps, con los respaldos copiados a Blob Storage. El procedimiento está en [`instalacion-azure.md`](instalacion-azure.md), y la prueba completa, en [`prueba-azure.md`](prueba-azure.md) (ADR [0029](adr/0029-apagado-programado-con-logic-app.md)).

![Despliegue de la plataforma en Azure.](arquitectura/despliegue-azure.png)
