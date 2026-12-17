# Prueba del manual de instalación en Azure

El 17-12-2026 se ejecutó [`instalacion-azure.md`](instalacion-azure.md) en Azure, con los servicios oficiales de Azure, y la plataforma quedó funcionando en <https://ipss-prueba-egreso.newzealandnorth.cloudapp.azure.com>. Ese es un ambiente de prueba temporal: el enlace deja de funcionar cuando se borra el grupo de recursos.

La prueba encontró un error grave en el manual: el apagado automático de Azure no existe en Chile Central. El manual ya trae la corrección (paso 7.1 y [ADR 0029](adr/0029-apagado-programado-con-logic-app.md)).

## Resultado por paso

| Paso del manual | Resultado |
| --- | --- |
| 2. Requisitos | Funcionó, con un agregado: registrar los proveedores de recursos (nuevo 2.7) |
| 3. Recursos en Azure | Funcionó sin cambios: grupo, VM con Trusted Launch, reglas de red, IP fija y SSH |
| 4. DNS | Se usó el nombre DNS de Azure en vez de un dominio propio (ver «Ambiente») |
| 5. Preparar la VM | Funcionó sin cambios |
| 6. Instalar la plataforma | Funcionó sin cambios: certificado de Let's Encrypt, catálogos y cuentas |
| 7.1 Apagado a las 20:00 | **Falló.** Se reemplazó por la Logic App `apagado-automatico-ipss`, que funcionó |
| 7.2 Encendido a las 08:00 | Funcionó sin cambios |
| 7.3 Prueba del horario | Funcionó a mano. Las primeras ejecuciones programadas quedaron por confirmar |
| 8. Respaldos en Blob Storage | Funcionó sin cambios; los documentos subidos en la plataforma llegan a Blob |
| 9.2 Restaurar desde Blob | Funcionó sin cambios |
| 9.3 Ver registros | Funcionó sin cambios |
| 9.1 Actualizar y 9.4 Presupuesto | No se ejecutaron (ver «Lo que no se probó») |

## Ambiente

- **Suscripción Azure for Students**, del directorio del IPSS. Solo permite desplegar en cinco regiones: Canada Central, West US, North Central US, New Zealand North y South Africa North. **Chile Central no está entre ellas, por eso la plataforma no se pudo desplegar en Chile.**
- **Región New Zealand North.** El tamaño del manual, `Standard_B2ls_v2`, solo estaba disponible para la suscripción en New Zealand North y South Africa North.
- **Nombre DNS de Azure.** En lugar de un registro A en un dominio propio, la IP pública recibió la etiqueta `ipss-prueba-egreso`. Caddy obtuvo con ese nombre un certificado real de Let's Encrypt.
- **Azure CLI 2.94.1**, desde un equipo con macOS. Los caminos por el Portal no se recorrieron.
- **Plataforma `v1.3.1`**, con las imágenes publicadas en GHCR.

Nombres usados en la prueba:

| En el manual | En la prueba |
| --- | --- |
| Región `chilecentral` | `newzealandnorth` |
| `<GRUPO>` | `rg-ipss-prueba` |
| `<VM>` | `vm-ipss` |
| `<DOMINIO>` | `ipss-prueba-egreso.newzealandnorth.cloudapp.azure.com` |
| `<CUENTA_ALMACENAMIENTO>` | `ipssrespaldosprueba` |
| `encendido-automatico-ipss` | `la-encendido-ipss`, creada antes de adoptar nombres sin siglas; Azure no permite renombrarla |
| `apagado-automatico-ipss` | `apagado-automatico-ipss` |

## Qué se comprobó

### Recursos, VM y plataforma (pasos 2 a 6)

```text
Proveedores    Microsoft.Compute, Network, Storage y Logic: NotRegistered → Registered
VM             securityType TrustedLaunch · secureBoot true · vTPM true · 32 GiB StandardSSD_LRS
               Ubuntu 24.04.5 LTS x86_64 · passwordauthentication no
Reglas         permitir-web 80,443 desde Internet · permitir-ssh-ti 22 solo desde la IP de TI
Docker         29.10.2 · Compose v5.8.1 · docker y containerd: enabled
up -d --wait   29 s · migrar Exited (0) · api, bd, proxy, respaldo y web: healthy
Certificado    "certificate obtained successfully", emisor Let's Encrypt
/api/salud     {"estado":"ok","baseDeDatos":"ok"} · http responde 308 hacia https
Catálogos      4 sectores, 10 carreras, 52 asignaturas y módulos, 6 canales
               una segunda validación da todo «sin cambios»
```

### Administradora inicial (paso 6.5)

La cuenta administradora se creó por línea de comandos, como dice el manual. Desde la plataforma, esa administradora creó una cuenta nueva con rol, y cada persona eligió su clave en el primer ingreso:

```text
$ usuarios.js listar
CORREO                  ROL                    ADMIN  ESTADO  CLAVE
ana.perez@instituto.cl  DIRECTOR_SECTORIAL     no     activa  propia
bea.soto@instituto.cl   —                      sí     activa  propia
prueba@instituto.cl     ASEGURAMIENTO_CALIDAD  no     activa  propia   ← creada por la administradora
```

**1. Pantalla de ingreso**, servida por la VM de Azure.

![Pantalla de ingreso](prueba-azure/01-ingreso.png)

**2. La administradora, sin rol, ve solo la sección «Usuarios».**

![La administradora ve solo «Usuarios»](prueba-azure/02-usuarios-administradora.png)

**3. La administradora crea una cuenta y elige su rol.**

![La administradora crea una cuenta y elige su rol](prueba-azure/03-nueva-cuenta-con-rol.png)

**4. Una cuenta con rol Dirección Sectorial entra a su panel.**

![Panel de una cuenta con rol Dirección Sectorial](prueba-azure/04-panel-direccion-sectorial.png)

### Documentos en Blob Storage (paso 8)

En la plataforma se subieron un acta de reunión y una malla, ambas en PDF. Después del respaldo y la subida, el respaldo se descargó **desde Blob** y se comparó con lo que guardó la plataforma:

```text
Subida          4 archivos completados, 0 fallidos · una segunda pasada no copia nada
Desde Blob      sha256sum -c SHA256SUMS → bd.dump: OK · evidencias.tar: OK
Dentro del tar  los dos PDF, con el mismo SHA-256 que la plataforma registró al subirlos
```

### Encendido y apagado (paso 7)

```text
apagado-automatico-ipss  Run trigger → Apagar_VM: Succeeded (43 s) → "VM deallocated"
la-encendido-ipss        Run trigger → Encender_VM: Succeeded (11 s) → "VM running"
57 s después             los cinco servicios healthy · /api/salud ok
Próximas ejecuciones     apagado 17-12 23:00 UTC = 20:00 en Chile · encendido 18-12 11:00 UTC = 08:00 en Chile
```

Ninguna de las dos Logic Apps se ejecutó al crearla. El registro de actividad de la VM muestra quién la encendió o la apagó: cada Logic App aparece con su identidad.

La documentación de Logic Apps advierte que una ejecución manual no prueba el horario automático. Este informe se entregó el 17-12-2026, antes de las primeras ejecuciones programadas, que quedaron por confirmar:

| Hora (Chile) | Qué debe pasar | Resultado |
| --- | --- | --- |
| 17-12 19:30 | Respaldo diario | Por confirmar |
| 17-12 19:50 | Subida a Blob | Por confirmar |
| 17-12 20:00 | Apagado por `apagado-automatico-ipss` | Por confirmar |
| 18-12 08:00 | Encendido por `la-encendido-ipss` y servicios sanos | Por confirmar |

### Restaurar desde Blob (paso 9.2)

Se simuló una VM perdida: el respaldo existía solo en Azure.

1. Después del respaldo se creó una cuenta de marca.
2. La copia local del respaldo se sacó del volumen.
3. Se descargó desde Blob con el comando del manual y se restauró.

```text
azcopy copy     4 archivos, 0 fallidos
restaurar       bd.dump: OK · evidencias.tar: OK · sesiones revocadas
up -d --wait    todos los servicios healthy · /api/salud ok
listar          la cuenta de marca ya no existe · los dos PDF conservan su SHA-256
```

## Lo que no se probó

- **Las ejecuciones programadas** del respaldo, la subida, el apagado y el encendido: el informe se entregó antes de la primera. A mano funcionaron todas.
- **Chile Central.** La suscripción no lo permite. Según los metadatos de Azure, Logic Apps sí está disponible en Chile Central y el apagado automático de Azure no. La disponibilidad de `Standard_B2ls_v2`, la cuota y los precios se revisan con el paso 2.6.
- **El Portal.** Los nombres de los menús no se comprobaron; todo se hizo por CLI.
- **Un dominio propio**, con su registro A.
- **9.1, actualizar a una versión nueva.** No existe una versión posterior a `v1.3.1`.
- **9.4, la alerta de presupuesto.** Se dejó documentada sin ejecutar. Azure for Students admite presupuestos.
- **El cambio de horario de verano.** No ocurre durante la prueba; los dos horarios usan la zona «Pacific SA Standard Time».

## Hallazgos y correcciones

| # | Hallazgo | Corrección |
| --- | --- | --- |
| 1 | **El apagado automático de Azure (`Microsoft.DevTestLab/schedules`) no existe en Chile Central ni en New Zealand North**, y debe estar en la misma región que la VM (`InvalidScheduleLocation`) | 7.1 usa la Logic App `apagado-automatico-ipss`; se ajustaron 7.3, 7.4, 9.3, los costos y «Problemas frecuentes». [ADR 0029](adr/0029-apagado-programado-con-logic-app.md) |
| 2 | Una suscripción nueva no trae registrados los proveedores Compute, Network, Storage ni Logic | Nuevo paso 2.7 |
| 3 | `az vm create` muestra `WARNING: Consider upgrading security ... Trusted Launch` aunque la VM queda con Trusted Launch | Nota en 3.2 |
| 4 | Con `umask 0002`, los archivos quedan en `664` y los directorios en `775`, no en `644` y `755` | Frase de 6.1 |
| 5 | Las siglas de los nombres (`rg-`, `vm-`, `nsg-`, `ip-`) no se explicaban | Tabla en «Cómo leer este manual»; las Logic Apps usan nombres completos |

## Evidencia

Las salidas completas de cada comando se guardaron fuera del repositorio, porque incluyen identificadores de la suscripción y claves temporales. Este informe trae los extractos.
