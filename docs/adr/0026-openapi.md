# 0026. Documento OpenAPI de la API

- Estado: Aceptada
- Fecha: 2026-12-13

## Contexto

RNF-12 pide la API documentada con OpenAPI. Hasta ahora el contrato vivía en los DTO, en los tipos de `@ipss/shared` y en las pruebas, sin un documento que un tercero pudiera leer. El plan aprobado: `@nestjs/swagger` en versión 11, un archivo versionado que se genera con un comando, una prueba que falle si queda desactualizado y ninguna Swagger UI en producción, para no exponer el mapa de la API a internet.

## Decisión

- **Dependencia:** `@nestjs/swagger` 11.4.8, exacta (ADR 0008), publicada el 04-11-2026 y compatible con NestJS 11. Es dependencia de producción porque los controladores importan sus decoradores.
- **Script de instalación denegado:** `@nestjs/swagger` depende sí o sí de `swagger-ui-dist`, que trae `@scarf/scarf`. Su `postinstall` (`node ./report.js`) envía telemetría de instalación a Scarf, y con `strict-allow-scripts` la instalación se detiene. El 13-12-2026 el usuario decidió negarlo: `"@scarf/scarf": false` en `allowScripts`. No se pierde nada: el script solo reporta.
- **Documento versionado:** `npm run openapi` compila la API y escribe `docs/openapi.json` (OpenAPI 3.0) con las claves ordenadas, así que generarlo dos veces no deja diferencias. Las rutas van sin `/api`, que se declara como servidor. El comando y `test/openapi.e2e-spec.ts` arman el documento con la misma función (`generarDocumentoOpenApi`: AppModule y `configurarApp`, como `main.ts`), y la prueba falla si el archivo no coincide con el código y dice cómo regenerarlo. Además comprueba que cada ruta del enrutador de Nest esté en el documento con su método, y que cada cuerpo tenga el esquema de su DTO con los campos obligatorios que exige class-validator.
- **Decoradores explícitos:** la API compila con `tsc` y no con `nest build`, así que el plugin de compilación de `@nestjs/swagger` no corre ni en el build ni en ts-jest. Los DTO llevan `@ApiProperty` escrito a mano, con los mismos largos y formatos que sus validaciones. Las subidas multipart, cuyo campo `datos` es un texto JSON que el servicio valida con su DTO, se describen con `@CuerpoMultipart`.
- **Seguridad derivada:** la cookie de acceso (`__Host-ipss_acceso`) es el esquema de seguridad. Qué rutas lo exigen, los roles admitidos y el 403 `CAMBIO_DE_CLAVE_PENDIENTE` salen de los mismos metadatos que leen los guards (`@Publica`, `@Roles`, `@AdmiteClaveTemporal`), así que el documento no puede contradecirlos.
- **Sin Swagger UI:** la API no publica ninguna interfaz ni sirve el documento. `docs/openapi.json` se abre con cualquier visor.

## Consecuencias

- Agregar o cambiar una ruta o un DTO obliga a correr `npm run openapi` y a versionar el resultado; la CI lo exige con la prueba.
- Un campo nuevo sin `@ApiProperty`, o con su obligatoriedad distinta de la validación, hace fallar la prueba. Un largo o un formato distinto, no: esos se mantienen a mano.
- Las respuestas exitosas se describen con su código y el nombre del tipo de `@ipss/shared`, sin esquema, porque ese paquete solo exporta tipos (ADR 0001) y no hay metadatos en tiempo de ejecución. Los errores sí tienen esquema (400 por campo, 401, 403, 404, 409, 413, 429): son clases que implementan los tipos compartidos.
- La imagen de producción incluye `swagger-ui-dist` (12 MB medidos en `node_modules`) aunque no lo sirve.
