# Selección y aviso de skills

Regla textual: orienta, pero no garantiza que una skill se cargue. No instala, crea ni encadena skills. Considera solo las instaladas, según su `name`, `description`, límites y la petición del usuario.

Precedencia: instrucciones directas del usuario, políticas y reglas del repositorio > invocación explícita de una skill > skill específica del proyecto > skill general.

## Antes de usar una skill

1. Si el usuario invoca una skill disponible, respétalo. La skill conserva sus límites y precondiciones; invocarla no los elude.
2. Si una skill específica del proyecto cubre la petición, no la sustituyas por una general.
3. Si detectas automáticamente una skill claramente aplicable, avisa **antes de seguir su procedimiento** y espera confirmación. El aviso dice skill, motivo, precondición relevante y qué se iniciaría. La confirmación no aprueba diseño, plan, datos ni efectos que la skill o las reglas exijan autorizar aparte.
4. Si una regla o el plan aprobado exige la skill (p. ej. `/verificar` antes de cerrar) y solo actúa en local, avisa y sigue sin esperar. Commit, push y otros efectos externos siguen `git-y-operaciones-sensibles.md`.

## Casos

- **Varias compatibles sin diferencia material:** propone orden y pide confirmación solo para la siguiente; reevalúa después.
- **Ambigüedad material** (cambia alcance, solo lectura, efectos, datos o resultado): presenta candidatas y diferencias con la pregunta mínima; no elijas en silencio.
- **Ninguna aplicable:** sigue con las reglas generales; no fuerces una.
- **Skill pedida pero ausente:** indícalo; no simules su carga ni sus resultados.
