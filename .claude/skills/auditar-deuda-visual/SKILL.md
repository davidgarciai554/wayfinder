---
name: auditar-deuda-visual
description: Audita en solo lectura la deuda visual de una interfaz existente, con hallazgos trazables, prioridades y límites explícitos. Úsala cuando una interfaz se vea inconsistente o genérica, o antes de un rediseño, para inventariar tokens, componentes y estilos divergentes.
---

# Auditar deuda visual

Audita una ruta, flujo, estado, pantalla o conjunto acotado de componentes frontend existentes para convertir incoherencias acumuladas en hallazgos visuales reproducibles y priorizados. Úsala para legado, preparación de prioridades o revisión independiente; no como checklist tras cada cambio reciente. Se instala en `.claude/skills/auditar-deuda-visual/` y se invoca como `/auditar-deuda-visual`.

Es **solo lectura**: no edita código, estilos, contenido, `DESIGN.md`, tokens, componentes, pruebas, snapshots, tickets, baselines ni configuración. No instala herramientas, no crea sistemas paralelos ni certifica calidad visual.

Carga `Referencias/categorias-y-hallazgos.md` para las categorías, el contrato `DV-<número>` y la severidad S0–S3.

## Delimita antes de auditar

1. Lee instrucciones aplicables, `ERRORES.md` si existe, reglas locales, revisiones anteriores y el documento de diseño si existe.
2. Identifica alcance: rutas, flujos, pantallas, componentes, estados, tareas y prioridades. Si piden «toda la aplicación», propone un conjunto representativo y declara lo excluido.
3. Descubre la vía real de ejecución, datos permitidos, viewports, modo de color, tokens, tema, componentes, pruebas y baselines existentes. No presupongas framework, comandos, navegador, `DESIGN.md`, Playwright ni catálogo de componentes.
4. Registra qué observarás realmente: entorno, rutas, estados, tamaños, datos y evidencia.

Sin vía real para observar la superficie, márcala como **bloqueada** e indica la vía necesaria; no deduzcas deuda desde código, una captura aislada o preferencia estética. Si falta `DESIGN.md`, contrato de tokens o inventario de componentes, regístralo como **brecha de gobernanza**: puedes comparar incoherencias observables entre superficies equivalentes, pero no inventes una dirección visual.

## Entrega

Presenta: **cobertura y límites** (rutas, flujos, estados, tamaños, datos, entorno, exclusiones, bloqueos); **resumen priorizado** (conteo coherente S0–S3, riesgos para tareas principales, brechas de gobernanza y hasta cinco correcciones de mayor valor); **hallazgos confirmados** agrupados por causa raíz; **observaciones y no hallazgos** con su alcance; **siguiente paso** (correcciones locales, problemas compartidos que requieren plan, decisiones de diseño/producto, pruebas necesarias).

No trates una diferencia de píxeles, una referencia externa o «parece genérico» como conclusión: declara el criterio, impacto o inconsistencia que la eleva a hallazgo.

## Transición sin implementar

- Sobre un cambio recién implementado, remite primero a `frontend-visual-review.md`: es la revisión post-cambio requerida.
- Corregir un hallazgo aprobado: proceso de planes y `/implementar-front`; la auditoría no autoriza modificaciones.
- Con Playwright o regresión visual aprobada, `/probar-web-playwright` puede aportar escenarios estables; no lo instales, configures ni generes baselines con él, ni confundas un snapshot con calidad de experiencia.
- Si el hallazgo es principalmente una barrera de acceso, deriva a `/auditar-accesibilidad-front` y conserva solo el impacto visual sistémico.

## Límites

- No propone por defecto refactorización masiva, tema nuevo, biblioteca de componentes, tokens nuevos ni cambio de identidad.
- No penaliza una variación deliberada entre contextos si está documentada o responde a una necesidad funcional.
- No reemplaza `DESIGN.md`, reglas existentes, auditorías de accesibilidad, pruebas, revisión manual ni hardware real.
- No declara «sin deuda visual» si quedan flujos, estados, tamaños o contextos materiales fuera de cobertura.
