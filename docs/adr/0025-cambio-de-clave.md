# 0025. Cambio de contraseña desde la aplicación

- Estado: Aceptada
- Fecha: 2026-12-13

## Contexto

Las cuentas se crean y se restablecen por línea de comandos (ADR 0018), con una clave temporal que entrega un operador. La aplicación no tenía cómo cambiarla, así que esa clave seguía vigente indefinidamente. La auditoría de seguridad del 13-12-2026 lo marcó: «Las claves temporales que genera la línea de comandos no vencen nunca.»

## Decisión

- **Ruta** `POST /api/acceso/cambiar-clave` con `{ claveActual, claveNueva }`, para todos los roles con sesión. Responde 204 sin cuerpo. Los errores van por campo en el formato 400 de siempre, para que el formulario los muestre junto a cada campo.
- **Política:** al menos 15 caracteres y como máximo 256, sin exigir mayúsculas, números ni símbolos. Es lo que pide NIST SP 800-63B-4 cuando la contraseña es el único factor: el largo protege más que la composición, y una frase de varias palabras cumple y se recuerda. No se recortan espacios. La nueva tiene que ser distinta de la actual. Se guarda con argon2id mediante `ContrasenasService`.
- **Intentos:** equivocarse en la contraseña actual cuenta como un ingreso fallido y comparte su contador (ADR 0010). Al quinto, la cuenta queda bloqueada 15 minutos, y mientras dure se responde igual que `/ingresar`: 429 con `bloqueadoHasta` y `Retry-After`. El servicio reutiliza la misma reserva atómica del ingreso. La ruta también tiene el mismo límite por IP que `/ingresar` (20 cada 15 minutos). Un error de forma (largo, vacía, igual a la actual) no cuenta como intento.
- **Sesiones:** si el cambio sale bien, en una transacción se guarda el hash nuevo, se limpian los intentos fallidos y el bloqueo, y se revocan los refresh tokens de las demás sesiones de la cuenta. La sesión desde donde se hizo el cambio sigue activa. El guard ya consulta la base en cada petición, así que las otras sesiones caen de inmediato.
- **Pantalla** `/cambiar-clave`: va fuera del menú lateral, con el mismo marco que la de ingreso, y exige sesión. Se llega desde «Cambiar contraseña» en el menú de usuario. Tiene tres campos con el botón para mostrar u ocultar, y la repetición solo se valida en la web. Al guardar muestra «Tu contraseña quedó cambiada.» y vuelve a la aplicación.

## Consecuencias

- Una sesión robada no basta para quedarse con la cuenta, porque hace falta la contraseña actual. Probarla tiene el mismo tope de cinco intentos que el ingreso.
- Quien tenga una sesión abierta puede bloquear su propia cuenta equivocándose cinco veces. La sesión sigue activa, pero no puede volver a ingresar hasta que pasen los 15 minutos.
- El cambio obligatorio para las claves que entrega un operador llega en el cambio siguiente y ampliará este ADR.
