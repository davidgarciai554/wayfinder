# Git y operaciones sensibles

Regla textual: no ejecuta comandos ni concede permisos. Una autorización explícita cubre solo la operación, alcance, destino y datos que identifica.

## Antes de una operación con efectos

1. Distingue **inspección**, **cambio local**, **publicación o modificación remota** y **operación sensible** (despliegue, migración, infraestructura, permisos, datos, recursos con coste).
2. Antes de actuar identifica sistema, estado, alcance, cambios existentes, destino, impacto y reversión realmente disponible.
3. Mantén el cambio mínimo. No limpies, reformatees, descartes, restaures, ocultes ni publiques trabajo ajeno o no relacionado.
4. No asumas titularidad de cambios, autorización de rama/remoto/entorno ni reversibilidad. Si falta evidencia o autorización, preserva el estado y declara el bloqueo.

Leer, inspeccionar y proponer no autorizan cambios. No expongas secretos ni uses una credencial disponible como autorización.

## Requieren autorización explícita, previa y delimitada

- Commit, modificar historia, etiquetar, publicar o enviar a un remoto. Excepción: con los hooks del preset activos y validaciones en verde, la skill `entregar` hace commit, push de la rama de tarea y PR a `developer`; nunca en `developer` ni `main`/`master`, sin merge ni forzado.
- Crear, modificar o borrar estado remoto, compartido o persistente.
- Desplegar, migrar, alterar infraestructura, servicios, permisos, configuración, dependencias o recursos con coste.
- Usar cuentas, APIs, red, entornos compartidos o producción para causar un efecto.

Autorizar un commit no autoriza un push; autorizar un push no autoriza contenido, historia, destino ni despliegue adicionales.

## Forzado y conflictos

- **Nunca uses `--force`**, aunque el usuario lo pida; tampoco `--force-with-lease`, `--force-if-includes`, refspecs con `+`, alias o configuración equivalente. Tampoco `reset --hard`, `branch -D`, `clean -f`, `checkout`/`restore` que descarten cambios, `--no-verify` ni `gh pr merge`. Si un push normal es rechazado, conserva el estado y pide una alternativa no destructiva.
- Ante un conflicto de **merge**, **rebase**, **cherry-pick** o similar, detén la operación: no edites, elijas, continúes, omitas, abortes ni reinicies. Informa el ámbito y espera a que **el usuario lo resuelva exclusivamente**.
- No descartes, sobrescribas ni borres cambios ajenos para limpiar el árbol o completar una operación.

## Reversión y cierre

Revertir, restaurar o recuperar también tiene efectos: requiere autorización, alcance claro y comprobación; no es inocua.

Declara cada operación sensible como **no aplicable**, **preparada/pendiente de autorización**, **bloqueada**, **ejecutada y comprobada** o **ejecutada con límite** (indica qué no pudo comprobarse). No declares publicación, persistencia o reversión sin evidencia real.
