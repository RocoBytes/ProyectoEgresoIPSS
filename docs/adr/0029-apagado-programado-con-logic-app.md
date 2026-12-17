# 0029. Apagado programado de la VM con una Logic App

- Estado: Aceptada
- Fecha: 2026-12-17
- Corrige: el paso 7.1 de `instalacion-azure.md`, que usaba el apagado automático de la VM

## Contexto

El manual de Azure apagaba la VM a las 20:00 con el apagado automático (*Auto-shutdown*), que crea un recurso `Microsoft.DevTestLab/schedules`. En la prueba del 17-12-2026 ([`prueba-azure.md`](../prueba-azure.md)) ese recurso falló de dos maneras:

- En New Zealand North, Azure respondió `LocationNotAvailableForResourceType`.
- Al crearlo en Canada Central para la misma VM, respondió `InvalidScheduleLocation: The schedule should be created in location newzealandnorth`: tiene que estar en la región de la VM.

Según los metadatos del proveedor, ese tipo de recurso tampoco existe en Chile Central, la región de la instalación. El encendido ya usaba una Logic App, y `Microsoft.Logic/workflows` sí existe en Chile Central.

## Decisión

- **El apagado lo hace una segunda Logic App de consumo, `apagado-automatico-ipss`.**
  - Disparador Recurrence diario a las 20:00, en la zona «Pacific SA Standard Time».
  - Una acción HTTP que llama a la operación Deallocate de la VM con la identidad administrada de la Logic App.
  - Su identidad recibe Virtual Machine Contributor solo sobre la VM, igual que la del encendido.
- **Las dos Logic Apps se nombran sin siglas:** `encendido-automatico-ipss` y `apagado-automatico-ipss`.
- **Alternativas descartadas:**
  - Mover la VM a una región con apagado automático, como Brasil Sur: los datos saldrían de Chile, y esa decisión es del IPSS.
  - Apagar desde dentro de la VM: no la desasigna, y Azure sigue cobrando el cómputo.
  - Start/Stop VMs v2: despliega demasiadas piezas para una sola VM, como ya decía el manual.

## Consecuencias

- El horario funciona igual en cualquier región que tenga Logic Apps.
- Se pierde el aviso opcional por correo que *Auto-shutdown* manda 30 minutos antes del apagado.
- Para trabajar hasta tarde hay que deshabilitar la Logic App de apagado. Una Logic App deshabilitada no recupera las ejecuciones perdidas, así que al terminar hay que apagar la VM a mano y volver a habilitarla.
- Las dos Logic Apps suman unas 52 ejecuciones al mes, del orden de 100 operaciones medidas, muy por debajo de las 4.000 gratuitas.
