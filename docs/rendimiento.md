# Rendimiento con 1.000 registros (RNF-01 y RNF-02)

## Objetivo

- **RNF-01**: con 1.000 registros, el panel y el listado de registros cargan en menos de 2 segundos.
- **RNF-02**: con 1.000 registros, un filtro del listado responde en menos de 1 segundo.

La prueba solo mide. Si una meta no se cumple, se informa antes de optimizar.

## Cómo se corre

```sh
npm run test:rendimiento
```

Requiere Docker en ejecución y Chromium de Playwright (`npx playwright install chromium`, una vez). El script es `scripts/prueba-rendimiento.mjs` y sale con código 0 solo si todas las corridas medidas cumplen su meta.

## Método

### Pila

La misma de producción, `infra/compose.yaml`, con imágenes construidas en el momento (`up --build --wait`): Caddy delante con HTTPS y HTTP/2 (certificado de su CA interna para `localhost`), la web servida por su contenedor, la API con `NODE_ENV=production` y PostgreSQL 16. Corre bajo un proyecto Compose propio, `ipss-prueba-rendimiento`, con puertos libres y secretos aleatorios que solo viven en memoria. Al terminar, haya fallado o no, se baja con sus volúmenes y redes.

### Datos

1. La semilla de siempre (`dist/cli/semilla.js` dentro del contenedor de la API): catálogos, usuarios de ejemplo y los 19 registros del prototipo.
2. Un bloque SQL completa hasta 1.000 registros. Se ejecuta con `psql` dentro del contenedor `bd` **con el rol `ipss_api`**, el mismo de la API, así que pasa por sus permisos, los CHECK y todos los triggers: el correlativo lo asigna la base y cada cambio de estado queda en el historial. Ninguna regla se desactiva.
   - **Carrera**: al azar entre las 10, y por eso entre los 4 sectores.
   - **Asignatura**: una de tipo asignatura de esa misma carrera (nivel de impacto `ASIGNATURA`, el que crea el formulario «Nuevo ajuste»).
   - **Procedencia y tipo de modificación**: al azar entre los activos del catálogo (11 de cada uno).
   - **Fecha de solicitud**: 20 % hace dos años, 35 % el año pasado y 45 % este año, nunca posterior a hoy. Fecha comprometida entre 30 y 210 días después.
   - **Estado**: se inserta abierto, como exige el trigger, y luego se cierra o se anula con `UPDATE`, igual que la aplicación. Probabilidad de cierre: 75 % (hace dos años), 55 % (año pasado) y 25 % (este año); un 7 % adicional se anula con motivo.
   - **Cierre**: fecha de aplicación entre 15 y 215 días después de la solicitud (sin pasar de hoy) y una fila de evidencia propia. Para no escribir 1.000 archivos, esa fila apunta al archivo (ruta, tamaño y SHA-256) de un cierre de la semilla, que existe en el volumen.
   - **Autor**: el director de la carrera si tiene uno; si no, el director sectorial de su sector.
   - `setseed(0.2026)` fija la secuencia de `random()`: dos corridas generan la misma distribución.

Distribución que resultó en la corrida del 13-12-2026 (semilla incluida; el año es el de la fecha de solicitud, el mismo que usan el panel y el filtro de año):

| Año de solicitud | Total | Abiertos | Cerrados | Anulados |
| --- | ---: | ---: | ---: | ---: |
| 2024 | 211 | 46 | 151 | 14 |
| 2025 | 343 | 125 | 192 | 26 |
| 2026 | 446 | 299 | 125 | 22 |
| **Total** | **1.000** | **470** | **468** | **62** |

- Por sector: Administración y Comercio 283, Ingeniería 225, Salud 179 y Tecnologías 313.
- 10 carreras, 16 procedencias (las 11 activas más 5 del histórico de la semilla) y 11 tipos de modificación. 1.530 filas en `historial_estado`, escritas por el trigger.
- Todos los correlativos son `R-2026-NNNN`: el trigger usa el año en curso, no el de la solicitud.

### Navegador y sesión

Chromium sin interfaz de Playwright, perfil «Desktop Chrome» (1280 × 720), `es-CL` y hora de Santiago. Se ingresa con Paula Henríquez (Aseguramiento de la Calidad), que ve todos los registros. El ingreso va directo a la API para que ninguna pantalla se cargue antes de la medición en frío; la clave sale de la misma fuente que usa la semilla y no se imprime.

### Qué se mide

Cada medición se toma dentro de la página: un `MutationObserver` marca el momento en que la pantalla muestra los datos esperados y la cifra se toma un cuadro después (`requestAnimationFrame` y una tarea), cuando ese cuadro ya se pintó. Los valores esperados se calculan antes en la base, no en la pantalla medida.

| Medición | Empieza | Termina |
| --- | --- | --- |
| Carga del panel (`/`) | Inicio de la navegación en una pestaña nueva | Se ven «N ajustes en AAAA» con el total del año en curso, la lista de últimos ajustes y al menos una barra del gráfico |
| Carga del listado (`/registros`) | Inicio de la navegación en una pestaña nueva | Se ve «1000 registros en total» y las 10 filas de la primera página |
| Filtro por sector | Evento `input` o `change` del selector «Sector» al elegir «Tecnologías», con el listado ya cargado en una pestaña nueva | Se ve «N registros con los filtros aplicados» con el total del sector y las 10 filas |

Se eligió el filtro de sector porque obliga a la API a cruzar registro con carrera, a diferencia del de estado, que filtra por una columna propia del registro. La búsqueda de texto libre no se midió.

### Repeticiones y criterio

- Cada medición: una corrida de calentamiento que se descarta y luego 5 corridas, cada una con una navegación nueva.
- La primera carga del panel, con la caché del navegador vacía, se informa aparte y no entra en el criterio.
- **Cumple** solo si cada una de las 5 corridas está bajo su meta: panel y listado < 2.000 ms, filtro < 1.000 ms.

## Resultados

Corrida del 13-12-2026. **Todas las corridas cumplen sus metas** (código de salida 0).

| Medición | Meta | Corrida 1 | Corrida 2 | Corrida 3 | Corrida 4 | Corrida 5 | Mediana | Máximo | Resultado |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Carga del panel | < 2.000 ms | 107 ms | 103 ms | 106 ms | 105 ms | 103 ms | 105 ms | 107 ms | cumple |
| Carga del listado | < 2.000 ms | 92 ms | 92 ms | 92 ms | 92 ms | 92 ms | 92 ms | 92 ms | cumple |
| Filtro por sector (Tecnologías) | < 1.000 ms | 25 ms | 23 ms | 23 ms | 22 ms | 24 ms | 23 ms | 25 ms | cumple |

- El panel mostró 446 ajustes en 2026 y el filtro por Tecnologías, 313 registros.
- Carga en frío del panel (caché del navegador vacía y conexión TLS nueva, informativa): 207 ms.
- Calentamiento descartado: panel 104 ms, listado 95 ms y filtro 36 ms.

Equipo de la corrida:

- Apple M5 Max, 18 núcleos, 36 GiB de RAM, macOS 27.0.1 (Darwin 27.0.0).
- Docker 29.8.2 (Docker Desktop), con 18 CPU y 16 GiB asignados a su máquina virtual. Otros proyectos de Compose de la máquina seguían corriendo durante la medición.
- Chromium 159.0.8154.6 de Playwright 1.65.1, sin interfaz.

## Advertencia

Las cifras son de un equipo de desarrollo con la pila en Docker Desktop, navegador y servidor en la misma máquina y sin latencia de red real. En el servidor del IPSS pueden cambiar: otro procesador, otra memoria, la red entre el usuario y el servidor, y la carga de otros servicios. Para comprobarlo allí basta correr la misma prueba en una máquina equivalente.
