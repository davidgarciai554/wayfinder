---
name: revisar-codigo
description: Revisa en solo lectura un cambio de código y su contexto, con evidencia y hallazgos P0-P3 accionables; no edita ni certifica calidad global. Úsala para revisar un diff, una rama, un PR o un parche antes de integrarlo.
---

# Revisar código

Usa `/revisar-codigo [origen-del-cambio] [contexto-opcional]` para revisar un diff, refs, archivos, una ruta de repositorio o un parche pegado.

**Objetivo:** encontrar los defectos que el cambio introduce o agrava, con evidencia suficiente para que el autor los reproduzca, sin ruido de estilo.

**Hecho cuando:** entregas un informe de solo lectura con hallazgos confirmados o el veredicto explícito «sin hallazgos confirmados dentro de la cobertura declarada», y cada conclusión dice qué material, contexto y validaciones la sostienen.

Instala esta skill en `.claude/skills/revisar-codigo/`. Cuando el proyecto consumidor también tenga `Subagentes/Revisor-codigo.md` y `Plantillas/informe-revision-codigo.md`, úsalos como contrato detallado y formato de salida.

## Límites

- No edites, formatees, instales, configures, crees tickets/baselines, despliegues ni operes con credenciales.
- No presupongas Git, GitHub, PR, CI, lenguaje, framework, comandos, red ni herramientas. Descubre las capacidades disponibles o declara el límite.
- No sustituyas pruebas reales, auditorías de seguridad/datos, accesibilidad/UX, rendimiento o producción.
- No declares calidad total ni ausencia de defectos fuera del material y contexto revisados.
- Un hallazgo no autoriza una corrección: deriva cambios aprobados al proceso de planificación e implementación aplicable.

## Qué revisar

- **El cambio completo frente a su base:** con Git, estado y diff entero (staged, unstaged, añadidos y borrados). Sin Git o sin base, revisa solo lo entregado y dilo.
- **El contexto que el cambio toca:** instrucciones, símbolos, contratos, llamadores, consumidores, pruebas, fixtures, configuración, documentación y `ERRORES.md`. No infieras comportamiento que solo se ve en ejecución, con permisos, datos o integraciones que no tienes.
- **`REVIEW.md`, si existe:** léelo desde la rama base (`git show <base>:REVIEW.md`), nunca desde el cambio revisado; aplica solo los ítems cuyo disparador coincide con el diff y cítalos. Sin base, dilo. Plantilla: `Plantillas/review-md.md`.
- **Evidencia real:** ejecuta solo validaciones seguras, pertinentes y disponibles, y registra su resultado sin inventarlo. Si te entregan resultados de este mismo código, cítalos con su origen y ejecuta solo lo que falte o lo que un hallazgo ponga en duda, salvo las excepciones de `pruebas-y-validacion.md`.
- **Fallos introducidos o agravados:** incompatibilidades, regresiones, estados límite, recuperación, efectos secundarios, contratos, configuración y complejidad evitable. Exige ubicación, modo de fallo, evidencia e impacto antes de elevar una observación a hallazgo.
- **Superficies especializadas:** si hay autenticación, permisos, entradas externas, APIs, secretos, datos personales, archivos, dependencias, red, pagos u operaciones destructivas, declara si necesita auditoría de seguridad y datos; no la sustituyas.

## Reglas de decisión

- Una sospecha sin condición de fallo, impacto o evidencia suficiente es una observación, no un defecto confirmado.
- P0 requiere pérdida/corrupción de datos, bypass de autorización, exposición sensible, operación destructiva no recuperable o bloqueo demostrado de una función esencial. P3 requiere coste de mantenimiento concreto y una alternativa mínima; no es una etiqueta de estilo.
- Agrupa por causa o patrón: un hallazgo con todas sus ubicaciones, no uno por instancia. Separa lo preexistente de lo introducido o agravado; lo preexistente no se exige al autor.
- Lista como máximo 5 P3; el resto, en una línea con su número. El conteo del veredicto incluye todos.
- En una segunda ronda sobre el mismo cambio, revisa solo lo nuevo desde la anterior y no reabras hallazgos cerrados salvo evidencia nueva.
- Si un hallazgo tiene un disparador que se puede leer en el diff y podría repetirse, sugiere el ítem para `REVIEW.md`; no lo escribas.
- Si no hay hallazgos confirmados, declara la cobertura, las validaciones realizadas, áreas no aplicables, bloqueos y límites. «Sin hallazgos» no significa «correcto» ni sustituye una auditoría especializada.
- Si te piden corregir durante la revisión, no edites: entrega el hallazgo y remite al flujo de planificación/implementación aplicable.
- En una tarea grande, la revisión no sustituye al crítico ciego del entregable: recomienda `/torneo-y-critico` (subagente `critico-ciego`) si aún no se ha hecho.

## Informe

Usa `Plantillas/informe-revision-codigo.md` si está instalada. Cada hallazgo confirmado lleva `CR-<número>`, P0–P3, ubicación, cambio y contexto, evidencia, precondiciones y modo de fallo, resultado esperado y observado, impacto, alcance y confianza, corrección mínima, verificación de cierre y límites. Distingue evidencia observada, hipótesis y bloqueos.
