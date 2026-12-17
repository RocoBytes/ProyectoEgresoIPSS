# Instalación en Azure

Manual para que TI instale la plataforma en Azure con herramientas oficiales: el Portal de Azure, Azure CLI, Docker Engine y AzCopy. Cubre la versión `v1.3.1`. Quien la usa día a día tiene su propia guía: [`manual-usuario.md`](manual-usuario.md). Para la instalación genérica en cualquier servidor Linux, ver [`instalacion.md`](instalacion.md).

> **Estado de este manual: probado en Azure.** El 17-12-2026 se levantó y se probó en Azure, desde la creación de los recursos hasta la restauración de un respaldo desde Blob Storage, con los servicios oficiales de Azure: máquina virtual, IP pública, grupo de seguridad de red, cuenta de almacenamiento, Logic Apps e identidades administradas. La plataforma quedó funcionando en <https://ipss-prueba-egreso.newzealandnorth.cloudapp.azure.com>, un ambiente de prueba temporal. El apagado y el encendido se probaron ejecutándolos a mano.
>
> La prueba se hizo con una suscripción **Azure for Students**, que solo permite cinco regiones y no incluye Chile Central. **Por eso no se pudo desplegar en Chile Central, la región de Azure en Chile**, y se usó New Zealand North, con el mismo tamaño de VM. En vez de un dominio propio se usó el nombre DNS que Azure da a la IP pública, y los comandos se ejecutaron por CLI, sin recorrer el Portal.
>
> La prueba encontró que el apagado automático que trae la VM (*Auto-shutdown*) no está disponible en New Zealand North y, según los metadatos de Azure, tampoco en Chile Central; este manual ya trae la corrección (paso 7.1). El detalle, la evidencia y lo que quedó sin probar están en [`prueba-azure.md`](prueba-azure.md).

## Pasos de un vistazo

La instalación tiene diez etapas. Con las seis primeras la plataforma queda funcionando. La 7 y la 8 la dejan económica y con respaldos fuera del servidor. La 9 y la 10 son para el día a día.

1. [**Resumen y costos**](#1-resumen-y-costos): qué se instala y cuánto cuesta al mes.
2. [**Requisitos**](#2-requisitos): suscripción y permisos, dominio, IP fija de TI, herramientas y registro de los proveedores de recursos.
3. [**Recursos en Azure**](#3-recursos-en-azure), en Cloud Shell:
   1. Crear el grupo de recursos.
   2. Crear la máquina virtual.
   3. Abrir los puertos 80 y 443, y el 22 solo para la IP de TI.
   4. Obtener la IP pública y probar SSH.
4. [**DNS**](#4-dns): apuntar el dominio a la IP de la VM y comprobarlo.
5. [**Preparar la VM**](#5-preparar-la-vm), por SSH: actualizar el sistema e instalar Docker Engine y Compose.
6. [**Instalar la plataforma**](#6-instalar-la-plataforma), por SSH:
   1. Descargar `infra/` de la versión `v1.3.1`.
   2. Generar el archivo de variables con sus claves.
   3. Levantar los servicios y verificar que respondan.
   4. Cargar los catálogos: sectores, carreras y asignaturas.
   5. Crear las cuentas y la primera administradora.
7. [**Horario de encendido**](#7-horario-de-encendido):
   1. Programar el apagado a las 20:00 con la Logic App `apagado-automatico-ipss`.
   2. Programar el encendido a las 08:00, de lunes a viernes, con la Logic App `encendido-automatico-ipss`.
   3. Probar el apagado y el encendido, y verificar los primeros programados.
   4. Encender o apagar fuera de horario cuando haga falta.
8. [**Respaldos fuera del servidor**](#8-respaldos-fuera-del-servidor):
   1. Crear la cuenta de almacenamiento y el contenedor.
   2. Crear la regla que borra los respaldos a los 90 días.
   3. Dar a la VM una identidad administrada con permiso sobre el contenedor.
   4. Instalar AzCopy en la VM.
   5. Instalar el script de subida y su temporizador, de lunes a viernes a las 19:50.
   6. Hacer la primera subida y verificarla.
9. [**Operación**](#9-operación): actualizar a una versión nueva, restaurar un respaldo, ver registros y configurar la alerta de presupuesto.
10. [**Problemas frecuentes**](#10-problemas-frecuentes): síntomas habituales y cómo resolverlos.

## Cómo leer este manual

- Los comandos se copian tal cual, después de reemplazar los marcadores en `<MAYÚSCULAS>`:

  | Marcador | Qué es | Ejemplo |
  | --- | --- | --- |
  | `<SUSCRIPCION>` | Id de la suscripción (`az account show --query id -o tsv`) | `00000000-0000-0000-0000-000000000000` |
  | `<GRUPO>` | Grupo de recursos | `rg-ipss` |
  | `<VM>` | Nombre de la máquina virtual | `vm-ipss` |
  | `<USUARIO_ADMIN>` | Usuario administrador de Linux | `ipssadmin` |
  | `<IP_DE_TI>` | IP pública fija desde la que TI administra | `203.0.113.10` |
  | `<IP_PUBLICA>` | IP pública de la VM (se obtiene en el paso 3.4) | `198.51.100.20` |
  | `<DOMINIO>` | Nombre público de la plataforma | `plataforma.instituto.example` |
  | `<CUENTA_ALMACENAMIENTO>` | Cuenta de almacenamiento: 3 a 24 minúsculas y números, única en Azure | `ipssrespaldos01` |
  | `<CORREO_TI>` | Correo que recibe las alertas | `ti@instituto.example` |

- El nombre de cada recurso empieza con un prefijo que indica su tipo. Estas son las siglas y prefijos del manual:

  | Sigla o prefijo | Qué significa |
  | --- | --- |
  | `rg-` | Grupo de recursos (*resource group*): la carpeta que reúne todo lo de la plataforma. Borrarlo borra todo lo que contiene |
  | `vm-`, VM | Máquina virtual (*virtual machine*): el servidor donde corre la plataforma |
  | `nsg-`, NSG | Grupo de seguridad de red (*network security group*): el cortafuegos de la VM |
  | `ip-`, IP | Dirección IP pública de la VM |
  | Logic App | Flujo automático de Azure. Las dos de este manual se nombran sin sigla: `apagado-automatico-ipss` y `encendido-automatico-ipss` |
  | CLI | Azure CLI, la línea de comandos `az` |
  | SSH | Conexión cifrada por terminal a la VM |
  | DNS | Sistema que traduce el nombre de la plataforma a la IP de la VM |
  | SKU | Variante o tamaño de un servicio, por ejemplo `Standard_B2ls_v2` |
  | LRS | Almacenamiento con redundancia local: tres copias en un mismo centro de datos |
  | IAM | Administración de identidades y accesos (*Identity and Access Management*). En el Portal es la hoja **Access control (IAM)**, donde se asignan los roles |
  | UTC | Hora universal; Chile está tres o cuatro horas atrás |

- La región es siempre Chile Central (`chilecentral` en la CLI). Según los metadatos de Azure, allí están disponibles todos los servicios del manual salvo *Auto-shutdown*, el apagado automático de la VM; por eso el paso 7.1 usa una Logic App. La disponibilidad del tamaño de la VM para la suscripción se confirma en el paso 2.6.
- Los comandos `az` corren en Azure Cloud Shell (Bash) o en un equipo con Azure CLI. Los demás corren en la VM, por SSH.
- Los menús del Portal se nombran en inglés. Si el Portal está en español, o si Microsoft cambió el diseño, los nombres pueden variar.

## 1. Resumen y costos

Este paso explica qué se instala y cuánto cuesta al mes.

```text
 Usuarios (navegador)
        | HTTPS 443 (y 80, para el certificado)
        v
 +---------------------- Azure, Chile Central, grupo <GRUPO> ----------------------+
 |  IP pública estática --> grupo de seguridad de red (80 y 443; 22 solo IP de TI) |
 |        |                                                                        |
 |        v                                                                        |
 |  VM Ubuntu 24.04, Standard_B2ls_v2 (2 vCPU, 4 GiB), disco Standard SSD 32 GiB   |
 |    Docker Compose: proxy (Caddy) -> web y api -> bd (PostgreSQL 16)             |
 |                    respaldo, cada día a las 19:30, al volumen «respaldos»       |
 |    temporizador 19:50, lunes a viernes: azcopy con identidad administrada ---+  |
 |                                                                              |  |
 |  Cuenta de almacenamiento, capa Cool, contenedor «respaldos» (90 días)   <---+  |
 |  Logic App «encendido-automatico-ipss»: enciende la VM, lunes a viernes, 08:00  |
 |  Logic App «apagado-automatico-ipss»: apaga la VM, todos los días, 20:00        |
 +---------------------------------------------------------------------------------+
```

- La plataforma corre completa en una sola VM con Docker Compose, en modo autónomo (sin Traefik). Caddy obtiene y renueva solo el certificado HTTPS.
- La VM funciona de lunes a viernes de 08:00 a 20:00, hora de Chile, y el resto del tiempo queda apagada y desasignada.
- Cada día hábil la plataforma respalda la base y las evidencias a las 19:30, y a las 19:50 la VM sube ese respaldo a una cuenta de almacenamiento.
- La administración es por SSH con clave, abierto solo para la IP de TI. Se descartó Azure Bastion porque el SKU Developer (gratuito) «no es adecuado para cargas de producción» y los SKU dedicados cobran por hora más que esta VM ([comparación de SKU de Bastion](https://learn.microsoft.com/azure/bastion/bastion-sku-comparison)).

### Costos estimados

Precios de lista para Chile Central, en USD y sin impuestos, tomados de la [API de precios minoristas de Azure](https://prices.azure.com/api/retail/prices) el 13-12-2026. Pueden cambiar: antes de contratar, confirmarlos en la [calculadora de precios](https://azure.microsoft.com/pricing/calculator/).

| Recurso | Precio de lista | Siempre encendida (730 h/mes) | Con horario (≈264 h/mes) |
| --- | --- | --- | --- |
| VM `Standard_B2ls_v2`, Linux | 0,0582 USD/h | 42,5 | 15,4 |
| Disco Standard SSD E4 (32 GiB) | 3,36 USD/mes | 3,4 | 3,4 |
| IP pública Standard estática | 0,005 USD/h; se cobra aunque la VM esté apagada | 3,7 | 3,7 |
| Blob Storage, capa Cool, LRS | 0,0213 USD por GB al mes; ejemplo con 30 GB | 0,6 | 0,6 |
| Logic Apps de consumo, acciones integradas | Las primeras 4.000 al mes son gratis; después, 0,000035 USD cada una | 0 | 0 |
| **Total aproximado** | | **≈50** | **≈23** |

- El horario de 264 horas sale de 22 días hábiles de 12 horas. Una VM desasignada no paga cómputo, pero el disco y la IP estática se siguen cobrando ([estados y facturación](https://learn.microsoft.com/azure/virtual-machines/states-billing)).
- Los 30 GB del ejemplo equivalen a unos 60 respaldos de 0,5 GB: los días hábiles de 90 días. El tamaño real depende de cuántas evidencias se suban, porque cada respaldo las incluye todas.
- Las dos Logic Apps hacen unas 52 ejecuciones al mes: 22 de encendido y 30 de apagado. Cada ejecución cuenta al menos dos operaciones, el disparador y la acción HTTP; son del orden de 100 al mes, muy por debajo de las 4.000 gratuitas.
- Una instancia reservada no conviene: se paga las 24 horas y la VM se usa 12 horas en días hábiles.

## 2. Requisitos

Este paso reúne lo necesario antes de crear recursos.

1. **Suscripción y permisos.** Una suscripción de Azure y una cuenta con el rol **Owner** sobre la suscripción o sobre el grupo de recursos. También sirve **Contributor** junto con **Role Based Access Control Administrator**. Hace falta poder asignar roles, porque los pasos 7 y 8 dan permisos a identidades administradas.
2. **Dominio.** Un nombre como `plataforma.instituto.example` y acceso a su zona DNS para crear un registro A.
3. **IP de TI.** La IP pública fija desde la que TI administrará la VM. Si cambia, hay que actualizar la regla SSH (paso 3.3).
4. **Herramientas.** [Azure Cloud Shell](https://learn.microsoft.com/azure/cloud-shell/overview) (Bash), que ya trae Azure CLI, o [Azure CLI instalada](https://learn.microsoft.com/cli/azure/install-azure-cli) en el equipo de TI. Además, un cliente SSH; Windows 10 y 11, macOS y Linux ya lo traen.
5. **Clave SSH.** En el equipo de TI, crear un par de claves Ed25519, que Azure acepta para VMs Linux ([formatos admitidos](https://learn.microsoft.com/azure/virtual-machines/linux/mac-create-ssh-keys)). La clave privada no sale de ese equipo; conviene protegerla con frase de paso.

   ```sh
   ssh-keygen -t ed25519 -C "ti-ipss"
   cat ~/.ssh/id_ed25519.pub   # la clave pública, que se entrega a Azure
   ```

6. **Iniciar sesión en la CLI y revisar el tamaño de VM.** La columna `Restrictions` debe decir `None`. Si aparece una restricción, ver «Problemas frecuentes».

   ```sh
   az login
   az account set --subscription <SUSCRIPCION>
   az vm list-skus --location chilecentral --size Standard_B2ls_v2 --output table
   ```

7. **Registrar los proveedores de recursos.** Una suscripción nueva puede no tenerlos, y sin ellos la creación de la VM, la red, el almacenamiento o las Logic Apps falla con `MissingSubscriptionRegistration`. Registrar uno que ya está registrado no cambia nada. Cada línea debe terminar en `Registered`.

   ```sh
   for p in Microsoft.Compute Microsoft.Network Microsoft.Storage Microsoft.Logic; do
     az provider register --namespace "$p" --wait
     echo "$p: $(az provider show --namespace "$p" --query registrationState --output tsv)"
   done
   ```

   En el Portal: la suscripción > **Settings** > **Resource providers**, seleccionar cada uno y **Register** ([proveedores de recursos](https://learn.microsoft.com/azure/azure-resource-manager/management/resource-providers-and-types)).

## 3. Recursos en Azure

Este paso crea el grupo de recursos, la VM con su IP fija y las reglas de red.

Referencias: [crear una VM Linux en el Portal](https://learn.microsoft.com/azure/virtual-machines/linux/quick-create-portal), [VM con IP pública estática](https://learn.microsoft.com/azure/virtual-network/ip-services/virtual-network-static-public-ip), [`az vm create`](https://learn.microsoft.com/cli/azure/vm#az-vm-create), [Trusted Launch](https://learn.microsoft.com/azure/virtual-machines/trusted-launch).

### 3.1 Grupo de recursos

**Portal:** buscar **Resource groups** > **+ Create**. Elegir la suscripción, escribir `<GRUPO>`, región **Chile Central**, y luego **Review + create** > **Create**.

**CLI:**

```sh
az group create --name <GRUPO> --location chilecentral
```

### 3.2 Máquina virtual

**Portal:** buscar **Virtual machines** > **+ Create** > **Azure virtual machine**.

1. **Basics**:
   - Resource group `<GRUPO>`, nombre `<VM>` y región **Chile Central**.
   - Availability options: **No infrastructure redundancy required**.
   - Security type: **Trusted launch virtual machines**.
   - Image: **Ubuntu Server 24.04 LTS - x64 Gen2**. Size: **Standard_B2ls_v2**, con **See all sizes** si no aparece.
   - Authentication type: **SSH public key**. Username `<USUARIO_ADMIN>`. SSH public key source: **Use existing public key**; pegar el contenido de `id_ed25519.pub`.
   - Public inbound ports: **None**. Las reglas se agregan en 3.3.
2. **Disks**: OS disk size **32 GiB** y OS disk type **Standard SSD (locally-redundant storage)**.
3. **Networking**:
   - Public IP: **Create new**, con nombre `ip-ipss`, SKU **Standard** y asignación **Static**.
   - NIC network security group: **Advanced** > **Create new**, con nombre `nsg-ipss`. Si propone una regla que abre el 22 a cualquier origen, quitarla.
4. **Review + create** > **Create**.

**CLI:** `--nsg-rule NONE` evita la regla por defecto que abre el 22 a todo internet. Si el comando corre en Cloud Shell, subir antes `id_ed25519.pub`, o pasar su contenido entre comillas en `--ssh-key-values`. La imagen `Canonical:ubuntu-24_04-lts:server:latest` es la que la CLI llama `Ubuntu2404` ([alias de imágenes](https://github.com/Azure/azure-rest-api-specs/blob/main/arm-compute/quickstart-templates/aliases.json)).

```sh
az vm create \
  --resource-group <GRUPO> \
  --name <VM> \
  --location chilecentral \
  --image Canonical:ubuntu-24_04-lts:server:latest \
  --size Standard_B2ls_v2 \
  --admin-username <USUARIO_ADMIN> \
  --ssh-key-values ~/.ssh/id_ed25519.pub \
  --security-type TrustedLaunch --enable-secure-boot true --enable-vtpm true \
  --storage-sku StandardSSD_LRS \
  --os-disk-size-gb 32 \
  --public-ip-address ip-ipss \
  --public-ip-sku Standard \
  --public-ip-address-allocation static \
  --nsg nsg-ipss \
  --nsg-rule NONE
```

- Una VM creada con clave SSH tiene deshabilitado el ingreso con contraseña ([claves SSH en Azure](https://learn.microsoft.com/azure/virtual-machines/linux/create-ssh-keys-detailed)).
- El comando puede mostrar `WARNING: Consider upgrading security for your workloads using Azure Trusted Launch VMs`, aunque la VM sí queda con Trusted Launch. Para confirmarlo: `az vm show --resource-group <GRUPO> --name <VM> --query securityProfile.securityType --output tsv` debe decir `TrustedLaunch`.

### 3.3 Reglas del grupo de seguridad de red

Se abren el 80 y el 443 a internet, porque Caddy necesita ambos para obtener el certificado y servir la plataforma. El 22 se abre solo para la IP de TI.

**Portal:** en la VM, **Networking** > **Network settings** > **Create port rule** > **Inbound port rule**. Crear dos reglas:

| Campo | Regla web | Regla SSH |
| --- | --- | --- |
| Source | **Any** (o Service Tag **Internet**) | **IP Addresses**, `<IP_DE_TI>/32` (o **My IP address**, si el Portal la ofrece y TI está en esa red) |
| Destination port ranges | `80,443` | `22` |
| Protocol | **TCP** | **TCP** |
| Action | **Allow** | **Allow** |
| Priority | `100` | `110` |
| Name | `permitir-web` | `permitir-ssh-ti` |

**CLI** ([`az network nsg rule create`](https://learn.microsoft.com/cli/azure/network/nsg/rule#az-network-nsg-rule-create)):

```sh
az network nsg rule create --resource-group <GRUPO> --nsg-name nsg-ipss --name permitir-web \
  --priority 100 --direction Inbound --access Allow --protocol Tcp \
  --source-address-prefixes Internet --source-port-ranges '*' \
  --destination-address-prefixes '*' --destination-port-ranges 80 443

az network nsg rule create --resource-group <GRUPO> --nsg-name nsg-ipss --name permitir-ssh-ti \
  --priority 110 --direction Inbound --access Allow --protocol Tcp \
  --source-address-prefixes <IP_DE_TI>/32 --source-port-ranges '*' \
  --destination-address-prefixes '*' --destination-port-ranges 22
```

En esta VM, el grupo de seguridad de red es el cortafuegos. Docker publica sus puertos saltándose `ufw`, así que no hay que confiar en `ufw` para cerrar puertos.

### 3.4 Obtener la IP y probar SSH

```sh
az network public-ip show --resource-group <GRUPO> --name ip-ipss --query ipAddress --output tsv
ssh <USUARIO_ADMIN>@<IP_PUBLICA>
```

En el Portal, la IP aparece en **Overview** de la VM, como **Public IP address**.

## 4. DNS

Este paso hace que el dominio apunte a la VM; sin eso, Caddy no puede obtener el certificado.

1. En el proveedor DNS del dominio, crear un registro **A** de `<DOMINIO>` a `<IP_PUBLICA>`. Durante la instalación conviene un TTL corto, por ejemplo 300 segundos.
2. Comprobar desde cualquier equipo que la respuesta sea `<IP_PUBLICA>`:

   ```sh
   nslookup <DOMINIO>
   ```

3. No seguir con el paso 6 hasta que el nombre resuelva bien. Si el dominio pasa por Cloudflare, revisar la nota de `trusted_proxies` en [`instalacion.md`](instalacion.md#requisitos).

## 5. Preparar la VM

Este paso instala Docker Engine y Compose desde el repositorio oficial de Docker. Todo corre en la VM, conectado por SSH.

Referencias: [instalar Docker Engine en Ubuntu](https://docs.docker.com/engine/install/ubuntu/), [pasos posteriores a la instalación](https://docs.docker.com/engine/install/linux-postinstall/).

1. Actualizar el sistema. Si el último comando pide reiniciar, usar `sudo reboot` y volver a conectarse.

   ```sh
   sudo apt update && sudo apt upgrade -y
   ```

2. Agregar el repositorio de Docker. Es el bloque oficial, sin cambios:

   ```sh
   sudo apt update
   sudo apt install -y ca-certificates curl
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   sudo chmod a+r /etc/apt/keyrings/docker.asc
   sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
   Types: deb
   URIs: https://download.docker.com/linux/ubuntu
   Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
   Components: stable
   Architectures: $(dpkg --print-architecture)
   Signed-By: /etc/apt/keyrings/docker.asc
   EOF
   sudo apt update
   ```

3. Instalar Docker Engine y el complemento Compose:

   ```sh
   sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```

4. Permitir que `<USUARIO_ADMIN>` use Docker sin `sudo`. El grupo `docker` equivale a tener privilegios de root, así que solo debe incluir a administradores. Después, cerrar la sesión y volver a entrar.

   ```sh
   sudo usermod -aG docker $USER
   exit
   ```

5. Verificar. Los dos servicios deben quedar habilitados al arranque, que es lo normal en Ubuntu. Sin eso, los contenedores no vuelven solos cada mañana (paso 7.3). Si alguno dice `disabled`, corregirlo con `sudo systemctl enable docker.service containerd.service`.

   ```sh
   docker run --rm hello-world
   docker compose version
   systemctl is-enabled docker.service containerd.service   # debe decir enabled dos veces
   ```

6. Opcional: fijar la hora de Chile en la VM. Así `date` y los registros del sistema muestran la hora local. Los horarios de este manual no dependen de esto: cada uno declara su propia zona.

   ```sh
   sudo timedatectl set-timezone America/Santiago
   ```

## 6. Instalar la plataforma

Este paso descarga `infra/` de `v1.3.1`, genera los secretos en la propia VM y levanta los servicios. Las imágenes `ghcr.io/rocobytes/ipss-api:v1.3.1` e `ipss-web:v1.3.1` son públicas en GHCR.

### 6.1 Descargar `infra/` de la versión `v1.3.1`

```sh
umask                    # debe decir 0002 o 0022
mkdir -p ~/ipss && cd ~/ipss
curl -fsSL https://github.com/RocoBytes/ProyectoEgresoIPSS/archive/refs/tags/v1.3.1.tar.gz \
  | tar -xzf - --strip-components=1 ProyectoEgresoIPSS-1.3.1/infra
ls -l infra infra/respaldo
```

Los archivos deben quedar legibles por todos: `644`, o `664` con `umask 0002`, y `755` o `775` en los directorios y scripts. Dentro de los contenedores los leen usuarios que no son sus dueños. Con un `umask` más restrictivo, ver «Archivos» en [`instalacion.md`](instalacion.md#archivos).

### 6.2 Generar el archivo de variables

Las claves se generan en la VM y no pasan por ningún otro equipo. Reemplazar `<DOMINIO>` antes de pegar el bloque. `install -m 600` crea el archivo legible solo por su dueño.

```sh
cd ~/ipss/infra
install -m 600 /dev/null .env
cat >> .env <<EOF
DOMINIO=<DOMINIO>
GHCR_ORG=rocobytes
VERSION=v1.3.1
CLAVE_BD_SUPERUSUARIO=$(openssl rand -hex 24)
CLAVE_BD_MIGRADOR=$(openssl rand -hex 24)
CLAVE_BD_API=$(openssl rand -hex 24)
JWT_SECRETO=$(openssl rand -hex 32)
HORA_RESPALDO=19:30
EOF
ls -l .env                          # debe empezar con -rw-------
docker compose config --quiet && echo "variables completas"
```

- `HORA_RESPALDO=19:30` deja el respaldo diario dentro del horario de encendido. El valor por defecto, 03:00, nunca ocurriría con la VM apagada.
- Si falta una variable obligatoria, `docker compose` se detiene con un mensaje como `required variable JWT_SECRETO is missing a value`.
- Guardar una copia de `.env` en el gestor de contraseñas de TI y nunca enviarla por correo. Las claves de la base se fijan al crearla: cambiarlas después en `.env` no las cambia dentro de PostgreSQL.
- El resto de las variables, con sus valores por defecto, está en «Variables» de [`instalacion.md`](instalacion.md#variables).

### 6.3 Levantar y verificar

```sh
cd ~/ipss/infra
docker compose pull
docker compose up -d --wait
docker compose ps -a
```

- Está bien cuando `migrar` muestra `Exited (0)` y `proxy`, `web`, `api`, `bd` y `respaldo` figuran **healthy**. Sin `-a`, `docker compose ps` no muestra `migrar`, porque ya terminó.
- La primera vez, Caddy pide el certificado a Let's Encrypt; puede tardar uno o dos minutos. Para verlo, `docker compose logs proxy`.
- Después, desde cualquier equipo:

```sh
curl -sS https://<DOMINIO>/api/salud      # estado de la API y de la base
```

Al abrir `https://<DOMINIO>` en el navegador aparece la pantalla de ingreso.

### 6.4 Cargar los catálogos

La plataforma parte vacía. Los catálogos (sectores, carreras, asignaturas, módulos y canales) se cargan desde una planilla Excel, en una sola transacción: si hay errores se informan todos y no se escribe nada. Los comandos corren en el equipo de TI y conversan con la VM por SSH; la planilla nunca queda en el servidor.

```sh
# 1. Descargar la plantilla (trae filas de ejemplo: reemplazarlas por las del IPSS)
ssh <USUARIO_ADMIN>@<IP_PUBLICA> 'cd ~/ipss/infra && docker compose exec -T api node dist/cli/catalogos.js --plantilla -' > catalogos.xlsx

# 2. Validar sin escribir: muestra qué cambiaría
ssh <USUARIO_ADMIN>@<IP_PUBLICA> 'cd ~/ipss/infra && docker compose exec -T api node dist/cli/catalogos.js - --prueba' < catalogos.xlsx

# 3. Cargar de verdad
ssh <USUARIO_ADMIN>@<IP_PUBLICA> 'cd ~/ipss/infra && docker compose exec -T api node dist/cli/catalogos.js -' < catalogos.xlsx
```

### 6.5 Crear las cuentas

En la VM:

```sh
cd ~/ipss/infra
docker compose exec -T api node dist/cli/usuarios.js crear --correo ana.perez@instituto.example --nombre "Ana Pérez" --rol DIRECTOR_SECTORIAL --sector "Tecnologías"
docker compose exec -T api node dist/cli/usuarios.js listar
```

- Roles: `DIRECTOR_SECTORIAL` (con `--sector`, repetible), `DIRECTOR_CARRERA` (con `--carrera`, repetible) y `ASEGURAMIENTO_CALIDAD`.
- El comando imprime la **clave temporal una sola vez**: entregarla por un canal seguro.
- En su primer ingreso, cada persona debe elegir una contraseña propia de al menos 15 caracteres (ADR 0025).
- `restablecer-clave`, `desactivar` y `activar` se explican en «Usuarios» de [`instalacion.md`](instalacion.md#usuarios).
- **Primera administradora.** Para que alguien del IPSS cree y corrija las cuentas desde la aplicación, sin pedírselo a TI, hay que crearle una cuenta con `--administrador`. Sin `--rol`, solo verá la sección «Usuarios» (ADR 0028):

  ```sh
  docker compose exec -T api node dist/cli/usuarios.js crear --correo bea.soto@instituto.example --nombre "Bea Soto" --administrador
  ```

  Después, entregarle la clave temporal y la guía [`manual-usuario.md`](manual-usuario.md), sección 10.

## 7. Horario de encendido

Este paso deja la VM encendida de lunes a viernes de 08:00 a 20:00, hora de Chile, y apagada y desasignada el resto del tiempo. Lo hacen dos Logic Apps de consumo:

| Logic App | Cuándo | Qué hace |
| --- | --- | --- |
| `apagado-automatico-ipss` | Todos los días a las 20:00 | Apaga y desasigna la VM |
| `encendido-automatico-ipss` | De lunes a viernes a las 08:00 | Enciende la VM |

Cada una tiene dos pasos:

- un disparador **Recurrence** con la hora y la zona de Santiago, que sigue el horario de verano cuando la zona y la hora de inicio están definidas ([disparador Recurrence](https://learn.microsoft.com/azure/connectors/connectors-native-recurrence));
- una acción **HTTP** que llama a la operación [Deallocate](https://learn.microsoft.com/rest/api/compute/virtual-machines/deallocate) o [Start](https://learn.microsoft.com/rest/api/compute/virtual-machines/start) de la VM, autenticada con la identidad administrada de la Logic App, sin claves guardadas ([identidades administradas en Logic Apps](https://learn.microsoft.com/azure/logic-apps/authenticate-with-managed-identity)).

**Por qué importa la zona horaria.** Chile continental tiene horario de verano: es UTC-4 en invierno y UTC-3 en verano. Un horario fijado en UTC se corre una hora dos veces al año. Por eso los dos horarios usan la zona de Windows **«Pacific SA Standard Time»**, que el Portal muestra como **Santiago** y que sigue los cambios de hora ([zonas horarias de Windows](https://learn.microsoft.com/windows-hardware/manufacture/desktop/default-time-zones)). La etiqueta puede decir UTC-04:00 o UTC-03:00; lo que importa es que diga «Santiago».

**Por qué Logic Apps.** Las alternativas oficiales no sirven o tienen desventajas:

- **El apagado automático de la VM (*Auto-shutdown*) no funciona en Chile Central.** Crea un recurso `Microsoft.DevTestLab/schedules`, que no existe en esa región y que tiene que estar en la misma región que la VM. En la [prueba en Azure](prueba-azure.md), Azure respondió `LocationNotAvailableForResourceType` y `InvalidScheduleLocation` ([ADR 0029](adr/0029-apagado-programado-con-logic-app.md)).
- Las *automation tasks* del Portal (VM > **Tasks** > **Start Virtual Machine**) son más simples, pero su documentación todavía las presenta como capacidad en versión preliminar. Además, se conectan con las credenciales de la persona que las crea ([automation tasks](https://learn.microsoft.com/azure/logic-apps/create-automation-tasks-azure-resources)).
- *Start/Stop VMs v2* despliega una Function App, almacenamiento, Application Insights y cinco Logic Apps ([Start/Stop VMs v2](https://learn.microsoft.com/azure/azure-functions/start-stop-v2/overview)); son demasiadas piezas para una sola VM.

**La fecha de inicio.** Las dos definiciones usan como inicio el día de hoy a las 00:00, que ya pasó, a propósito: con una fecha pasada y un horario definido, el flujo no corre al guardarlo, y la primera ejecución es la siguiente hora programada. Con una fecha futura, la documentación pide crearlo con un día de anticipación si el horario es diario, y con siete si es semanal ([patrones de fecha de inicio](https://learn.microsoft.com/azure/logic-apps/concepts-schedule-automated-recurring-tasks-workflows#patterns-for-start-date-and-time)).

### 7.1 Apagado programado a las 20:00

Guardar la definición como `apagado.json` después de reemplazar `<SUSCRIPCION>`, `<GRUPO>`, `<VM>` y `<AAAA-MM-DD>` (la fecha de hoy):

```json
{
  "definition": {
    "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
    "contentVersion": "1.0.0.0",
    "triggers": {
      "Todos_los_dias_20": {
        "type": "Recurrence",
        "recurrence": {
          "frequency": "Day",
          "interval": 1,
          "startTime": "<AAAA-MM-DD>T00:00:00",
          "timeZone": "Pacific SA Standard Time",
          "schedule": {
            "hours": [20],
            "minutes": [0]
          }
        }
      }
    },
    "actions": {
      "Apagar_VM": {
        "type": "Http",
        "runAfter": {},
        "inputs": {
          "method": "POST",
          "uri": "https://management.azure.com/subscriptions/<SUSCRIPCION>/resourceGroups/<GRUPO>/providers/Microsoft.Compute/virtualMachines/<VM>/deallocate?api-version=2024-07-01",
          "authentication": {
            "type": "ManagedServiceIdentity",
            "audience": "https://management.azure.com/"
          }
        }
      }
    },
    "outputs": {}
  }
}
```

**Portal:**

1. **Create a resource** > **Logic App**. Plan **Consumption** (multiinquilino; el nombre de la opción puede variar). Grupo `<GRUPO>`, nombre `apagado-automatico-ipss`, región **Chile Central**. **Review + create** > **Create**.
2. En la Logic App, **Settings** > **Identity** > **System assigned**: **On** > **Save**.
3. En la VM, **Access control (IAM)** > **Add** > **Add role assignment**:
   - rol **Virtual Machine Contributor**;
   - **Assign access to**: **Managed identity** > **Logic app** > `apagado-automatico-ipss`;
   - **Review + assign**.

   El rol queda limitado a esta VM; no alcanza a otros recursos.
4. En la Logic App, **Development Tools** > **Logic app code view**. Pegar el contenido de `apagado.json` y **Save**. En el diseñador debe verse el disparador diario a las 20:00.

Quien prefiera el diseñador puede armarlo a mano:

- Disparador **Schedule** > **Recurrence**: Interval 1, Frequency **Day**, Time zone **(UTC-04:00) Santiago**, Start time `<AAAA-MM-DD>T00:00:00`, At these hours 20 y At these minutes 0.
- Acción **HTTP**: Method **POST** y la URI del JSON. En **Advanced parameters** > **Authentication**, **Managed identity**, con **System-assigned managed identity** y Audience `https://management.azure.com/`.

**CLI** ([`az logic workflow create`](https://learn.microsoft.com/cli/azure/logic/workflow#az-logic-workflow-create)). El archivo debe tener la clave `definition` en la raíz, como el de arriba.

```sh
az extension add --name logic --upgrade
az logic workflow create --resource-group <GRUPO> --name apagado-automatico-ipss \
  --location chilecentral --mi-system-assigned true --definition apagado.json

PRINCIPAL_APAGADO=$(az logic workflow show --resource-group <GRUPO> --name apagado-automatico-ipss --query identity.principalId --output tsv)
az role assignment create --assignee-object-id "$PRINCIPAL_APAGADO" --assignee-principal-type ServicePrincipal \
  --role "Virtual Machine Contributor" \
  --scope "$(az vm show --resource-group <GRUPO> --name <VM> --query id --output tsv)"
```

Una asignación de rol puede tardar hasta 10 minutos en hacer efecto ([asignar roles con la CLI](https://learn.microsoft.com/azure/role-based-access-control/role-assignments-cli)).

### 7.2 Encendido programado a las 08:00, de lunes a viernes

Se crea igual que la Logic App de 7.1, con el nombre `encendido-automatico-ipss` y esta definición. Guardarla como `encendido.json` después de reemplazar los mismos marcadores:

```json
{
  "definition": {
    "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
    "contentVersion": "1.0.0.0",
    "triggers": {
      "Lunes_a_viernes_8": {
        "type": "Recurrence",
        "recurrence": {
          "frequency": "Week",
          "interval": 1,
          "startTime": "<AAAA-MM-DD>T00:00:00",
          "timeZone": "Pacific SA Standard Time",
          "schedule": {
            "weekDays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            "hours": [8],
            "minutes": [0]
          }
        }
      }
    },
    "actions": {
      "Encender_VM": {
        "type": "Http",
        "runAfter": {},
        "inputs": {
          "method": "POST",
          "uri": "https://management.azure.com/subscriptions/<SUSCRIPCION>/resourceGroups/<GRUPO>/providers/Microsoft.Compute/virtualMachines/<VM>/start?api-version=2024-07-01",
          "authentication": {
            "type": "ManagedServiceIdentity",
            "audience": "https://management.azure.com/"
          }
        }
      }
    },
    "outputs": {}
  }
}
```

**Portal:** los pasos 1 a 4 de 7.1, con el nombre `encendido-automatico-ipss` y el archivo `encendido.json`. En el diseñador debe verse el disparador con el texto «Runs at 8:00 on Monday, Tuesday, Wednesday, Thursday, Friday». Para armarlo a mano: Interval 1, Frequency **Week**, Time zone **(UTC-04:00) Santiago**, Start time `<AAAA-MM-DD>T00:00:00`, On these days de lunes a viernes, At these hours 8 y At these minutes 0; la acción es la de 7.1, con la URI de `encendido.json`.

**CLI:**

```sh
az logic workflow create --resource-group <GRUPO> --name encendido-automatico-ipss \
  --location chilecentral --mi-system-assigned true --definition encendido.json

PRINCIPAL_ENCENDIDO=$(az logic workflow show --resource-group <GRUPO> --name encendido-automatico-ipss --query identity.principalId --output tsv)
az role assignment create --assignee-object-id "$PRINCIPAL_ENCENDIDO" --assignee-principal-type ServicePrincipal \
  --role "Virtual Machine Contributor" \
  --scope "$(az vm show --resource-group <GRUPO> --name <VM> --query id --output tsv)"
```

### 7.3 Probar el apagado y el encendido, y verificar los primeros programados

Antes de confiar en el horario, probar el ciclo completo con las dos Logic Apps:

1. En `apagado-automatico-ipss`, **Overview** > **Run trigger** > **Run**, o **Run** en el diseñador. En **Runs history**, `Apagar_VM` debe terminar en **Succeeded**; en la prueba tardó menos de un minuto.
2. Comprobar que la VM quedó apagada. El comando debe decir `VM deallocated`:

   ```sh
   az vm get-instance-view --resource-group <GRUPO> --name <VM> \
     --query "instanceView.statuses[?starts_with(code, 'PowerState')].displayStatus" --output tsv
   ```

3. En `encendido-automatico-ipss`, **Run trigger** > **Run**. `Encender_VM` debe terminar en **Succeeded**, y el comando del paso 2 debe decir `VM running`.
4. Uno o dos minutos después, entrar por SSH y revisar los servicios:

   ```sh
   cd ~/ipss/infra && docker compose ps -a
   ```

Por CLI, **Run trigger** equivale a llamar a la operación `run` del disparador. Para el apagado (para el encendido, cambiar el nombre de la Logic App y el disparador `Todos_los_dias_20` por `Lunes_a_viernes_8`):

```sh
az rest --method post --url "https://management.azure.com/subscriptions/<SUSCRIPCION>/resourceGroups/<GRUPO>/providers/Microsoft.Logic/workflows/apagado-automatico-ipss/triggers/Todos_los_dias_20/run?api-version=2016-06-01"
```

Los contenedores vuelven solos porque Docker arranca con la VM y los servicios tienen `restart: unless-stopped`. `migrar` sigue en `Exited (0)`, y es lo esperado: solo corre al levantar con `docker compose up`.

**Una ejecución manual no prueba el horario** ([solución de problemas de Recurrence](https://learn.microsoft.com/troubleshoot/azure/logic-apps/troubleshoot-designer-trigger-recurrence-failures)). El primer día hábil después de instalar, a las 20:05, comprobar que **Runs history** de `apagado-automatico-ipss` muestra una ejecución de las 20:00 y que la VM dice `VM deallocated`. La mañana del día hábil siguiente, hacia las 08:05, repetir los pasos 2 y 4.

**El servicio `respaldo` amanece *unhealthy* los lunes, y es normal.** Su chequeo de salud exige un respaldo de menos de 26 horas. El lunes a las 08:00, el último es del viernes a las 19:30. Vuelve a *healthy* tras el respaldo de las 19:30 del mismo lunes, y lo mismo ocurre después de un feriado con la VM apagada. Si molesta, hacer un respaldo manual (paso 9.1).

### 7.4 Encender o apagar fuera de horario

- **Encender:** en el Portal, VM > **Start**; en la [app móvil de Azure](https://learn.microsoft.com/azure/azure-portal/mobile-app/virtual-machines), **Start**; o por CLI:

  ```sh
  az vm start --resource-group <GRUPO> --name <VM>
  ```

  La plataforma responde uno o dos minutos después. Si se enciende antes de las 20:00, `apagado-automatico-ipss` la apaga a las 20:00. Si se enciende después, queda encendida hasta las 20:00 del día siguiente, salvo que alguien la apague.
- **Apagar:** en el Portal, VM > **Stop**, o por CLI:

  ```sh
  az vm deallocate --resource-group <GRUPO> --name <VM>
  ```

- **Trabajar hasta tarde un día:**
  1. Antes de las 20:00, deshabilitar `apagado-automatico-ipss`: en la Logic App, **Overview** > **Disable**.
  2. Al terminar, apagar la VM (**Stop** o `az vm deallocate`).
  3. Volver a habilitar la Logic App con **Enable**.

  Una Logic App deshabilitada no recupera las ejecuciones que se saltó ([programación en Logic Apps](https://learn.microsoft.com/azure/logic-apps/concepts-schedule-automated-recurring-tasks-workflows#schedule-triggers)). Si nadie apaga la VM, queda encendida hasta las 20:00 del día siguiente. Por CLI:

  ```sh
  az logic workflow update --resource-group <GRUPO> --name apagado-automatico-ipss --state Disabled
  az logic workflow update --resource-group <GRUPO> --name apagado-automatico-ipss --state Enabled
  ```

> **No apagar desde dentro de la VM** (`sudo shutdown`, `poweroff`) ni con `az vm stop`. La VM queda **Stopped** sin desasignar y Azure sigue cobrando el cómputo. Usar siempre **Stop** en el Portal o `az vm deallocate` ([estados y facturación](https://learn.microsoft.com/azure/virtual-machines/states-billing)).

## 8. Respaldos fuera del servidor

Este paso copia cada respaldo a una cuenta de almacenamiento, de modo que una pérdida de la VM o de su disco no se lleve también los respaldos.

- La VM se autentica con su identidad administrada, así que en el servidor no queda ninguna clave guardada.
- La cuenta guarda los respaldos 90 días; en la VM se conservan 14 (`DIAS_RETENCION`).
- Azure cifra en reposo todo lo que guarda la cuenta ([cifrado del almacenamiento](https://learn.microsoft.com/azure/storage/common/storage-service-encryption)). Aun así, los volcados contienen hashes de contraseñas: el acceso al contenedor debe quedar restringido a TI.

### 8.1 Cuenta de almacenamiento y contenedor

**Portal:** **Storage accounts** > **+ Create**.

1. **Basics**: grupo `<GRUPO>`, nombre `<CUENTA_ALMACENAMIENTO>`, región **Chile Central**, Performance **Standard** y Redundancy **Locally-redundant storage (LRS)**.
2. **Advanced**:
   - desmarcar **Allow enabling anonymous access on individual containers**;
   - Minimum TLS version **Version 1.2**;
   - Access tier **Cool**.
3. **Data protection**: dejar marcado **Enable soft delete for blobs**, con 14 días. El Portal lo marca por defecto.
4. **Review + create** > **Create**. Luego, en la cuenta, **Data storage** > **Containers** > **+ Container**, con nombre `respaldos` y acceso **Private**.

**CLI** ([`az storage account create`](https://learn.microsoft.com/cli/azure/storage/account#az-storage-account-create), [eliminación temporal](https://learn.microsoft.com/azure/storage/blobs/soft-delete-blob-enable), [`az storage container-rm create`](https://learn.microsoft.com/cli/azure/storage/container-rm#az-storage-container-rm-create)):

```sh
az storage account create --name <CUENTA_ALMACENAMIENTO> --resource-group <GRUPO> --location chilecentral \
  --sku Standard_LRS --kind StorageV2 --access-tier Cool \
  --allow-blob-public-access false --min-tls-version TLS1_2

az storage account blob-service-properties update --account-name <CUENTA_ALMACENAMIENTO> --resource-group <GRUPO> \
  --enable-delete-retention true --delete-retention-days 14

az storage container-rm create --storage-account <CUENTA_ALMACENAMIENTO> --resource-group <GRUPO> --name respaldos
```

- La CLI, a diferencia del Portal, no activa sola la eliminación temporal: por eso va el segundo comando.
- `container-rm` crea el contenedor por Azure Resource Manager. Así no hace falta que quien instala tenga un rol de datos sobre la cuenta.

### 8.2 Regla de ciclo de vida: borrar a los 90 días

La regla borra los respaldos con más de 90 días ([políticas que borran blobs](https://learn.microsoft.com/azure/storage/blobs/lifecycle-management-policy-delete)).

- La capa Cool cobra un mínimo de 30 días por blob, así que borrar a los 90 no genera recargo ([capas de acceso](https://learn.microsoft.com/azure/storage/blobs/access-tiers-overview)).
- Con la eliminación temporal activa, un blob borrado se conserva 14 días más antes de desaparecer.

**Portal:** en la cuenta, **Data management** > **Lifecycle management** > **Add a rule**.

1. Nombre `borrar-respaldos-90-dias`, Rule scope **Limit blobs with filters** y Blob type **Block blobs**.
2. **Base blobs**: If **Last modified** **More than (days ago)** `90`, Then **Delete the blob**.
3. **Filter set**: Blob prefix `respaldos/`.
4. **Add**.

**CLI** ([configurar una política](https://learn.microsoft.com/azure/storage/blobs/lifecycle-management-policy-configure)):

```sh
cat > ciclo-de-vida.json <<'EOF'
{
  "rules": [
    {
      "name": "borrar-respaldos-90-dias",
      "enabled": true,
      "type": "Lifecycle",
      "definition": {
        "filters": { "blobTypes": ["blockBlob"], "prefixMatch": ["respaldos/"] },
        "actions": { "baseBlob": { "delete": { "daysAfterModificationGreaterThan": 90 } } }
      }
    }
  ]
}
EOF
az storage account management-policy create --account-name <CUENTA_ALMACENAMIENTO> --resource-group <GRUPO> \
  --policy @ciclo-de-vida.json
```

### 8.3 Identidad administrada de la VM y permiso sobre el contenedor

La VM recibe el rol **Storage Blob Data Contributor**, el que la documentación de AzCopy indica para subir. El permiso abarca solo el contenedor `respaldos`, no toda la cuenta ([AzCopy con identidad administrada](https://learn.microsoft.com/azure/storage/common/storage-use-azcopy-authorize-managed-identity), [rol sobre un contenedor](https://learn.microsoft.com/azure/storage/blobs/assign-azure-role-data-access)).

**Portal:**

1. En la VM, **Security** > **Identity** > **System assigned**: **On** > **Save**. Según el diseño del Portal, **Identity** puede aparecer bajo **Settings**.
2. En la cuenta, **Containers** > `respaldos` > **Access Control (IAM)** > **Add role assignment**:
   - rol **Storage Blob Data Contributor**;
   - **Managed identity** > **Virtual machine** > `<VM>`;
   - **Review + assign**.

**CLI:**

```sh
az vm identity assign --resource-group <GRUPO> --name <VM>

PRINCIPAL_VM=$(az vm show --resource-group <GRUPO> --name <VM> --query identity.principalId --output tsv)
ID_CUENTA=$(az storage account show --resource-group <GRUPO> --name <CUENTA_ALMACENAMIENTO> --query id --output tsv)
az role assignment create --assignee-object-id "$PRINCIPAL_VM" --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Contributor" \
  --scope "$ID_CUENTA/blobServices/default/containers/respaldos"
```

### 8.4 Instalar AzCopy en la VM

AzCopy se instala desde el repositorio oficial de Microsoft para Ubuntu 24.04 ([instalar AzCopy en Linux](https://learn.microsoft.com/azure/storage/common/storage-use-azcopy-install-linux-package)). En la VM:

```sh
curl -sSL -O https://packages.microsoft.com/config/ubuntu/24.04/packages-microsoft-prod.deb
sudo dpkg -i packages-microsoft-prod.deb
rm packages-microsoft-prod.deb
sudo apt-get update
sudo apt-get install -y azcopy
azcopy --version
```

### 8.5 Script de subida y temporizador de lunes a viernes a las 19:50

- El script sincroniza el volumen `ipss_respaldos` con el contenedor ([`azcopy sync`](https://learn.microsoft.com/azure/storage/common/storage-ref-azcopy-sync)).
- Por defecto, `azcopy sync` no borra nada en el destino. Solo sube lo nuevo: compara las fechas de modificación.
- Omite los archivos de control del planificador y no corre si hay un respaldo a medio hacer.
- Se autentica con la variable `AZCOPY_AUTO_LOGIN_TYPE=MSI`, que usa la identidad de la VM sin guardar nada. No se usa `azcopy login`, porque necesita un almacén de secretos que el servidor no tiene.

En la VM, reemplazar `<CUENTA_ALMACENAMIENTO>` y pegar:

```sh
sudo tee /usr/local/sbin/subir-respaldos.sh > /dev/null <<'EOF'
#!/bin/sh
# Sube a Azure Blob Storage los respaldos de la plataforma que aún no están allá.
# Lo ejecuta subir-respaldos.timer de lunes a viernes a las 19:50, veinte minutos después del respaldo diario.
set -eu
DESTINO="https://<CUENTA_ALMACENAMIENTO>.blob.core.windows.net/respaldos"
ORIGEN=$(docker volume inspect ipss_respaldos --format '{{ .Mountpoint }}')

# respaldar.sh escribe en .en-curso-* y renombra al terminar: si existe, el respaldo de hoy aún no está completo.
if ls -d "$ORIGEN"/.en-curso-* > /dev/null 2>&1; then
  echo "Hay un respaldo en curso; no se sube nada en esta pasada" >&2
  exit 1
fi

# Identidad administrada de la VM: no hay claves guardadas en el servidor.
export AZCOPY_AUTO_LOGIN_TYPE=MSI
export AZCOPY_LOG_LOCATION=/var/log/azcopy
export AZCOPY_JOB_PLAN_LOCATION=/var/lib/azcopy
mkdir -p "$AZCOPY_LOG_LOCATION" "$AZCOPY_JOB_PLAN_LOCATION"

# Los archivos de control del planificador no son respaldos.
azcopy sync "$ORIGEN" "$DESTINO" --recursive \
  --exclude-pattern '.primer-arranque;.reintento;.ultimo-fallo' \
  --log-level ERROR
EOF
sudo chmod 755 /usr/local/sbin/subir-respaldos.sh
```

El temporizador de systemd declara su propia zona horaria, `America/Santiago`, así que sigue el horario de verano aunque la VM esté en UTC. Con `Persistent=true`, si la VM estaba apagada a las 19:50, la subida corre al próximo encendido.

```sh
sudo tee /etc/systemd/system/subir-respaldos.service > /dev/null <<'EOF'
[Unit]
Description=Sube los respaldos de la plataforma a Azure Blob Storage
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/subir-respaldos.sh
EOF

sudo tee /etc/systemd/system/subir-respaldos.timer > /dev/null <<'EOF'
[Unit]
Description=Subida de respaldos, lunes a viernes a las 19:50 (hora de Chile)

[Timer]
OnCalendar=Mon..Fri *-*-* 19:50:00 America/Santiago
Persistent=true

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now subir-respaldos.timer
systemd-analyze calendar 'Mon..Fri *-*-* 19:50:00 America/Santiago'   # muestra la próxima ejecución
systemctl list-timers subir-respaldos.timer
```

### 8.6 Primera subida y verificación

1. Si todavía no hay respaldos, hacer uno manual:

   ```sh
   cd ~/ipss/infra && docker compose exec respaldo sh /respaldo/respaldar.sh
   ```

2. Subir y revisar el resultado:

   ```sh
   sudo systemctl start subir-respaldos.service
   sudo journalctl -u subir-respaldos.service --since today
   AZCOPY_AUTO_LOGIN_TYPE=MSI azcopy list "https://<CUENTA_ALMACENAMIENTO>.blob.core.windows.net/respaldos"
   ```

La lista debe mostrar, por cada respaldo, la carpeta `AAAA-MM-DD_HHMM/` con `bd.dump`, `evidencias.tar`, `SHA256SUMS` y `manifiesto.txt`. Si da `403`, ver «Problemas frecuentes».

- La primera subida copia todos los respaldos que haya en la VM; las siguientes, solo el del día.
- Si la VM se apaga a las 20:00 a mitad de una subida, la siguiente pasada la completa: un archivo a medio subir no queda guardado.

## 9. Operación

Este paso reúne las tareas habituales: actualizar, restaurar, revisar registros y vigilar el gasto.

### 9.1 Actualizar a una versión nueva

Siempre con un respaldo previo y con una copia de la configuración actual. Hacerlo en horario hábil, con aviso a los usuarios.

1. Respaldo manual, subido a Azure. Anotar el nombre de la carpeta que informa el primer comando. Este respaldo además deja `respaldo` *healthy* al minuto, que es lo que `--wait` exige en el punto 4 de esta lista.

   ```sh
   cd ~/ipss/infra
   docker compose exec respaldo sh /respaldo/respaldar.sh
   sudo systemctl start subir-respaldos.service
   ```

2. Copia de la configuración actual, con su `.env`. `<VERSION_ACTUAL>` es la que figura en `VERSION`; hoy, `v1.3.1`.

   ```sh
   cd ~/ipss && cp -a infra infra-<VERSION_ACTUAL>
   ```

3. Descargar el `infra/` nuevo sobre el actual y cambiar `VERSION`. La carpeta dentro del archivo lleva el número sin la «v»: para `v1.3.0` es `ProyectoEgresoIPSS-1.3.0`. El `.env` no viene en el archivo, así que se conserva. Revisar en las notas de la versión si pide variables nuevas.

   ```sh
   cd ~/ipss
   curl -fsSL https://github.com/RocoBytes/ProyectoEgresoIPSS/archive/refs/tags/<VERSION_NUEVA>.tar.gz \
     | tar -xzf - --strip-components=1 ProyectoEgresoIPSS-<NUMERO_SIN_V>/infra
   sed -i 's/^VERSION=.*/VERSION=<VERSION_NUEVA>/' infra/.env
   ```

4. Actualizar. `migrar` aplica las migraciones antes de que arranque la API:

   ```sh
   cd ~/ipss/infra
   docker compose pull
   docker compose up -d --wait
   docker compose ps -a
   ```

**Si la actualización falla**, por ejemplo si `migrar` no termina en `Exited (0)`, volver a la versión anterior con el respaldo del paso 1. Una migración a medias puede dejar objetos que el respaldo no borra, así que primero se recrea la base vacía y después se restaura. Es la secuencia que valida `npm run test:respaldo`. Borrar `ipss_bd_datos` solo después de confirmar que el respaldo del paso 1 existe; las evidencias y los respaldos están en otros volúmenes y no se tocan.

```sh
cd ~/ipss/infra && docker compose down
docker volume rm ipss_bd_datos
cd ~/ipss && mv infra infra-fallida && mv infra-<VERSION_ACTUAL> infra && cd infra
docker compose up -d --wait            # base nueva, con las migraciones de la versión anterior
docker compose stop api
docker compose --profile restauracion run --rm restaurar <AAAA-MM-DD_HHMM>
docker compose up -d --wait
```

Después de restaurar, todos los usuarios deben iniciar sesión de nuevo.

### 9.2 Restaurar un respaldo

El procedimiento completo está en «Respaldos» de [`instalacion.md`](instalacion.md#respaldos). En resumen, en la VM:

```sh
cd ~/ipss/infra
docker compose exec respaldo ls /respaldos          # elegir la carpeta
docker compose stop api
docker compose --profile restauracion run --rm restaurar <AAAA-MM-DD_HHMM>
docker compose up -d --wait
```

`restaurar` verifica las sumas antes de tocar nada, y si algo falla la base queda como estaba. Se pierde, como máximo, el trabajo hecho desde ese respaldo, y todos los usuarios deben volver a iniciar sesión.

**Si el respaldo solo está en Azure**, por ejemplo en una VM nueva o con uno de más de 14 días, descargarlo primero al volumen y luego restaurar como arriba. Una VM nueva necesita antes los pasos 3 a 6.3, el 8.3, para que su identidad tenga permiso sobre el contenedor, y el 8.4, que instala AzCopy. Los catálogos y las cuentas (6.4 y 6.5) vuelven con el respaldo.

```sh
ORIGEN=$(docker volume inspect ipss_respaldos --format '{{ .Mountpoint }}')
sudo AZCOPY_AUTO_LOGIN_TYPE=MSI azcopy copy \
  "https://<CUENTA_ALMACENAMIENTO>.blob.core.windows.net/respaldos/<AAAA-MM-DD_HHMM>" "$ORIGEN" --recursive
```

### 9.3 Ver registros

| Qué | Dónde |
| --- | --- |
| Estado de los servicios | `cd ~/ipss/infra && docker compose ps -a`; `-a` incluye `migrar`, que no queda en ejecución |
| Registros de la plataforma | `docker compose logs --tail 100 api`; también `proxy`, `web`, `bd`, `respaldo` y `migrar`. Sin datos personales. |
| Error 500 | La respuesta trae un `idPeticion`: buscarlo en `docker compose logs api` |
| Subida de respaldos | `sudo journalctl -u subir-respaldos.service -n 50` y `systemctl list-timers subir-respaldos.timer` |
| Apagado y encendido programados | `apagado-automatico-ipss` o `encendido-automatico-ipss` > **Runs history** |
| Quién encendió o apagó la VM | VM > **Activity log** |

### 9.4 Alerta de presupuesto

Un presupuesto avisa por correo cuando el gasto se acerca al monto fijado. No detiene recursos; los costos se evalúan cada 24 horas ([crear presupuestos](https://learn.microsoft.com/azure/cost-management-billing/costs/tutorial-acm-create-budgets)).

**Portal:**

1. Buscar **Cost Management** > **Budgets** > **+ Add**.
2. Scope: la suscripción o el grupo `<GRUPO>` (**Change scope**).
3. Nombre `presupuesto-ipss`, Reset period **Monthly** y Amount `30`, en la moneda de la cuenta de facturación. Con el horario, el gasto esperado ronda 23 USD. Si la VM queda encendida por error, se acerca a 50 USD y la alerta salta.
4. Alertas:
   - **Actual** al 80 % y al 100 %;
   - **Forecasted** al 100 %;
   - destinatario `<CORREO_TI>`.
5. **Create**. Agregar `azure-noreply@microsoft.com` a los remitentes seguros para que los avisos no caigan en spam.

## 10. Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
| --- | --- | --- |
| `SkuNotAvailable` o un error de cuota al crear la VM | El tamaño no está disponible para la suscripción en Chile Central, o su cuota es 0 | `az vm list-skus --location chilecentral --size Standard_B2ls_v2 --output table`. Pedir un aumento en el Portal > **Quotas** > **Compute** |
| `MissingSubscriptionRegistration` al crear un recurso | La suscripción no tiene registrado el proveedor | Paso 2.7; esperar a que figure `Registered` |
| `LocationNotAvailableForResourceType` o `InvalidScheduleLocation` al configurar **Auto-shutdown** en la VM | *Auto-shutdown* no existe en Chile Central | No usarlo: el apagado lo hace la Logic App de 7.1 |
| SSH queda esperando y no conecta | Cambió la IP de TI, o la VM está apagada | Actualizar el origen de `permitir-ssh-ti` (3.3); comprobar el estado de la VM (7.3) |
| El navegador muestra un error de certificado | El DNS no apunta a la VM o el 80 y el 443 no llegan | `nslookup <DOMINIO>`; revisar las reglas (3.3); `docker compose logs proxy` |
| La plataforma da 502 o 503 justo después de encender | Los contenedores todavía están arrancando | Esperar uno o dos minutos y repetir `docker compose ps` |
| `respaldo` *unhealthy* el lunes en la mañana o tras un feriado | El último respaldo tiene más de 26 horas porque la VM estuvo apagada | Es esperable; se corrige solo con el respaldo de las 19:30, o con uno manual (9.1, paso 1) |
| `docker compose up -d --wait` falla con `respaldo` *unhealthy* | Lo mismo: `--wait` exige que todos los servicios estén sanos | Hacer un respaldo manual, esperar un minuto a que `respaldo` figure *healthy* y repetir |
| No hubo respaldo un día hábil | Falló el de las 19:30. El reintento queda 30 minutos después (`REINTENTO_SEGUNDOS`), cuando la VM ya se apagó | `docker compose logs respaldo` para ver la causa; hacer uno manual a la mañana siguiente |
| La VM no se encendió a las 08:00 | `AuthorizationFailed` (403) en **Runs history** de `encendido-automatico-ipss`: falta el rol o aún no se propaga. `404`: la URI tiene un dato mal. Sin ejecuciones: la fecha de inicio o la zona están mal | Revisar 7.2: el rol sobre la VM, la URI y el disparador |
| La VM no se apagó a las 20:00 | Las mismas causas, en **Runs history** de `apagado-automatico-ipss`. O la Logic App quedó deshabilitada (7.4) | Revisar 7.1. Si figura **Disabled**, **Enable** y apagar la VM a mano |
| La VM se apaga a las 19:00 o a las 21:00 | El disparador de `apagado-automatico-ipss` no tiene la zona de Santiago | `timeZone` debe ser `Pacific SA Standard Time` (7.1) |
| La VM figura **Stopped** y no **Stopped (deallocated)** | Se apagó desde dentro del sistema o con `az vm stop`, y sigue cobrando | `az vm deallocate --resource-group <GRUPO> --name <VM>` |
| La subida falla con `403` o `AuthorizationPermissionMismatch` | La identidad de la VM no tiene el rol sobre el contenedor, o el rol aún no se propaga | Revisar 8.3 y esperar hasta 10 minutos |
| `azcopy: command not found` | Falta instalar AzCopy | Paso 8.4 |
| El disco se llena (`df -h`) | Muchas evidencias multiplicadas por 14 respaldos locales | Bajar `DIAS_RETENCION` en `.env`, por ejemplo a 7, porque Azure guarda 90 días; después `docker compose up -d`. O ampliar el disco |

## Fuentes

Documentación oficial consultada el 13 y el 17-12-2026.

- **Máquina virtual y red:**
  - [Crear una VM Linux en el Portal](https://learn.microsoft.com/azure/virtual-machines/linux/quick-create-portal)
  - [`az vm`](https://learn.microsoft.com/cli/azure/vm)
  - [Alias de imágenes de la CLI](https://github.com/Azure/azure-rest-api-specs/blob/main/arm-compute/quickstart-templates/aliases.json)
  - [Trusted Launch](https://learn.microsoft.com/azure/virtual-machines/trusted-launch)
  - [IP pública estática](https://learn.microsoft.com/azure/virtual-network/ip-services/virtual-network-static-public-ip)
  - [Reglas NSG por CLI](https://learn.microsoft.com/cli/azure/network/nsg/rule)
  - [Claves SSH](https://learn.microsoft.com/azure/virtual-machines/linux/create-ssh-keys-detailed)
  - [Proveedores de recursos](https://learn.microsoft.com/azure/azure-resource-manager/management/resource-providers-and-types)
  - [Estados y facturación](https://learn.microsoft.com/azure/virtual-machines/states-billing)
  - [SKU de Bastion](https://learn.microsoft.com/azure/bastion/bastion-sku-comparison)
- **Horario:**
  - [*Auto-shutdown* de la VM](https://learn.microsoft.com/azure/virtual-machines/auto-shutdown-vm), que no se usa (ADR 0029)
  - [Solución de problemas de Recurrence](https://learn.microsoft.com/troubleshoot/azure/logic-apps/troubleshoot-designer-trigger-recurrence-failures)
  - [Operación Deallocate de la VM](https://learn.microsoft.com/rest/api/compute/virtual-machines/deallocate)
  - [Zonas horarias de Windows](https://learn.microsoft.com/windows-hardware/manufacture/desktop/default-time-zones)
  - [Disparador Recurrence](https://learn.microsoft.com/azure/connectors/connectors-native-recurrence)
  - [Programación en Logic Apps](https://learn.microsoft.com/azure/logic-apps/concepts-schedule-automated-recurring-tasks-workflows)
  - [Identidades administradas en Logic Apps](https://learn.microsoft.com/azure/logic-apps/authenticate-with-managed-identity)
  - [Operación Start de la VM](https://learn.microsoft.com/rest/api/compute/virtual-machines/start)
  - [`az logic workflow`](https://learn.microsoft.com/cli/azure/logic/workflow)
  - [Automation tasks](https://learn.microsoft.com/azure/logic-apps/create-automation-tasks-azure-resources)
  - [Start/Stop VMs v2](https://learn.microsoft.com/azure/azure-functions/start-stop-v2/overview)
  - [App móvil](https://learn.microsoft.com/azure/azure-portal/mobile-app/virtual-machines)
- **Almacenamiento y respaldos:**
  - [`az storage account`](https://learn.microsoft.com/cli/azure/storage/account)
  - [Eliminación temporal de blobs](https://learn.microsoft.com/azure/storage/blobs/soft-delete-blob-enable)
  - [Capas de acceso](https://learn.microsoft.com/azure/storage/blobs/access-tiers-overview)
  - [Ciclo de vida que borra blobs](https://learn.microsoft.com/azure/storage/blobs/lifecycle-management-policy-delete)
  - [Instalar AzCopy en Linux](https://learn.microsoft.com/azure/storage/common/storage-use-azcopy-install-linux-package)
  - [AzCopy con identidad administrada](https://learn.microsoft.com/azure/storage/common/storage-use-azcopy-authorize-managed-identity)
  - [`azcopy sync`](https://learn.microsoft.com/azure/storage/common/storage-ref-azcopy-sync)
  - [Roles sobre datos de blobs](https://learn.microsoft.com/azure/storage/blobs/assign-azure-role-data-access)
  - [Asignar roles con la CLI](https://learn.microsoft.com/azure/role-based-access-control/role-assignments-cli)
- **Docker:**
  - [Docker Engine en Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
  - [Pasos posteriores](https://docs.docker.com/engine/install/linux-postinstall/)
- **Costos:**
  - [API de precios minoristas](https://prices.azure.com/api/retail/prices)
  - [Calculadora de precios](https://azure.microsoft.com/pricing/calculator/)
  - [Presupuestos](https://learn.microsoft.com/azure/cost-management-billing/costs/tutorial-acm-create-budgets)
