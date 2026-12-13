# Cambio de contraseña obligatorio

Ubicación: `odd/tasks/cambio-de-clave.md` · Espejo en Engram: `odd/cambio-de-clave/tasks`
Rama: `feat/cambio-de-clave` · Entrega: **dos PR seguidos**, y `main` queda desplegable después de cada uno (aprobado por el usuario el 13-12-2026)
Pruebas: `npm test` (BD + API + web), `npm run lint`, `npm run typecheck`; la CI agrega `npm run e2e`

## Specs

Viene del punto 5 de la auditoría de seguridad del 13-12-2026: «Las claves temporales que genera la línea de comandos no vencen nunca.» El usuario eligió la opción A, el cambio obligatorio, y aprobó el diseño tal como se cita abajo.

**S1. Cambio de contraseña en la API.** `POST /api/acceso/cambiar-clave`, disponible para todos los roles con sesión.
- Diseño aprobado: «Al menos **15 caracteres**, sin exigir mayúsculas ni símbolos. Es lo que pide la norma NIST SP 800-63B-4 cuando la contraseña es el único factor. Una frase de varias palabras cumple y se recuerda fácil.»
- «Máximo 256 caracteres, y tiene que ser distinta de la actual.»
- «Exige la contraseña actual. Si la persona se equivoca, cuenta como intento fallido igual que en el ingreso: al quinto, bloqueo de 15 minutos.»
- «Al cambiarla se cierran las demás sesiones abiertas de esa cuenta. La sesión desde donde se hizo el cambio sigue activa.»
- Errores por campo con el formato 400 que ya usa la API, para que el formulario los muestre junto a cada campo.
- Criterios: se guarda el hash nuevo con argon2id, mediante `ContrasenasService`; se puede volver a ingresar con la contraseña nueva y ya no con la anterior; las demás sesiones (refresh tokens) quedan revocadas; los intentos fallidos se limpian cuando el cambio sale bien.

**S2. Pantalla de cambio en la web.** Ruta `/cambiar-clave`.
- Diseño aprobado: «Va fuera del menú lateral, con el mismo estilo que la de ingreso. Si el cambio es voluntario, se llega desde el menú de usuario («Cambiar contraseña»).»
- Maqueta aprobada:

```
┌─────────────────────────────────────────────┐
│ Cambia tu contraseña                        │
│ Tu cuenta tiene una contraseña temporal.    │ ← solo si es obligatorio
│ Elige una propia para continuar.            │
│                                             │
│ Contraseña actual           [••••••]  👁    │
│ Contraseña nueva            [••••••]  👁    │
│   Al menos 15 caracteres. Una frase de      │
│   varias palabras es fácil de recordar.     │
│ Repite la contraseña nueva  [••••••]  👁    │
│                                             │
│ [ Guardar contraseña ]                      │
│ Cerrar sesión       ← o «Volver» si es voluntario │
└─────────────────────────────────────────────┘
```

- Criterios:
  - react-hook-form con zod, y los errores 400 de la API se muestran en cada campo.
  - Mostrar y ocultar la contraseña funciona igual que en el ingreso.
  - Al guardar, aparece un aviso de éxito y la persona vuelve a la aplicación.
  - Se cumplen el contraste, las etiquetas y la navegación por teclado que pide CLAUDE.md.

**S3. Cambio obligatorio.**
- Diseño aprobado: «`npm run usuarios -- crear` y `restablecer-clave` marcan la cuenta con «debe cambiar la clave».»
- «La migración marca **todas las cuentas existentes**, porque ninguna contraseña actual la eligió su dueño: todas las entregó un operador. En producción, las 3 cuentas tendrán que cambiarla al próximo ingreso. La semilla deja sin marcar a los usuarios de ejemplo, para que desarrollo y las pruebas e2e sigan igual.»
- «Mientras la cuenta está marcada, la API responde 403 a todo, salvo `/yo`, el cambio de clave, renovar, salir y `/salud`.»
- La web lleva a la pantalla de cambio, en modo obligatorio, a toda cuenta marcada. Cambiar la clave quita la marca.

**S4. Documentación.**
- Un ADR nuevo, el 0025, con la decisión.
- El ADR 0018 deja de mencionar la brecha «por decidir».
- `docs/contexto-proyecto.md` y `docs/instalacion.md` explican el cambio obligatorio.

## Tasks

| ID | Specs | Ruta | Estado | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S4 (ADR 0025 y 0018) | delegada: respaldo de contexto, porque la sesión principal es larga | pendiente | — |
| T2 | S3, S4 (contexto y guía de instalación) | delegada: respaldo de contexto | pendiente | — |

T1 va en el PR 1 (cambio voluntario) y T2 en el PR 2 (cambio obligatorio).

## Log

- **L1 (13-12-2026, usuario):** «seguimos con ese». Responde a la propuesta de seguir con el punto 5 de la auditoría: «ruta para cambiar la contraseña».
- **L2 (13-12-2026, usuario):** «si por favor, con el que tu recomientes». Elige la opción A, el cambio obligatorio.
- **L3 (13-12-2026, usuario):** «apruebo». Aprueba el diseño y el plan de dos PR.
- **L4:** Se crea la rama `feat/cambio-de-clave` desde `main` (`a93c979`). Siguiente paso: T1.
