# Antes de abrir una web al público

Referencia de `/auditar-seguridad-datos`. Úsala solo cuando una web o app va a abrirse al público o acaba de hacerlo. Concreta las categorías generales; no las sustituye.

- Sigue siendo de solo lectura: informa, no corrige. Compruébalo en el código y, si hace falta ejecutar, en local con cuentas y datos de prueba, nunca contra producción.
- Da a cada punto un estado de la skill: verificado, observación o hipótesis, no aplicable o bloqueado. Un fallo demostrado se registra como `SEC-<número>`.
- Los números remiten a [OWASP ASVS 5.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en); son de nivel 1 salvo indicación. Si citas uno, comprueba su texto.

| Punto | Qué se comprueba | ASVS |
| --- | --- | --- |
| **Contraseñas** | Se guardan con una función lenta para contraseñas (Argon2, bcrypt o similar), nunca en claro ni con un hash rápido. No se exigen mayúsculas, números o símbolos: importa la longitud, mínimo 8 y recomendado 15. | 11.4.2 (nivel 2), 6.2.1, 6.2.5 |
| **Datos de cada usuario** | Con dos cuentas de prueba, cambiar el identificador en la dirección o en la petición no permite ver ni modificar lo de la otra. | 8.2.2 |
| **HTTPS** | Todo el tráfico va cifrado y no hay alternativa por HTTP. | 12.2.1 |
| **Formularios** | El servidor valida y rechaza por sí mismo, aunque se salte el navegador. | 2.2.2 |
| **Límite de intentos** | El acceso y la recuperación de cuenta frenan los intentos repetidos sin permitir bloquear a otra persona. | 6.1.1, 6.3.1 |
| **Administración** | Las páginas y también sus acciones rechazan en el servidor a quien no es administrador. No quedan cuentas por defecto. | 8.2.1, 8.3.1, 6.3.2 |
| **Precios y pagos** | El importe y el estado del pago los decide el servidor; un valor enviado por el navegador no los cambia. | 2.2.2 |
| **Archivos subidos** | Se limitan el tamaño y el tipo según el contenido, no solo la extensión, y lo subido no se ejecuta. | 5.2.1, 5.2.2, 5.3.1 |
| **Dependencias** | No hay versiones con vulnerabilidades conocidas fuera del plazo de corrección del proyecto. Si no hay plazo, dilo. | 15.1.1, 15.2.1 |
| **Claves filtradas** | No hay claves en el código, en lo que recibe el navegador ni en el historial de Git, y `.git` no se sirve. Lista solo los commits (`git log --all --oneline -G '<patrón>'`), sin mostrar el contenido. | 13.3.1 (nivel 2), 13.4.1 |

Una clave que haya llegado al historial se da por comprometida: recomienda revocarla y cambiarla. Borrarla del código no basta.

## Límite

Pasar los diez puntos no certifica la web ni el cumplimiento de ASVS, ISO 27001 u otra norma. Si guarda datos delicados o cobra, recomienda además la revisión de una persona especialista.
