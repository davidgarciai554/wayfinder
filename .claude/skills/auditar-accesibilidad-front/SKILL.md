---
name: auditar-accesibilidad-front
description: Audita en solo lectura la accesibilidad de una interfaz existente, con evidencia reproducible, prioridades y límites explícitos. Úsala cuando pidan revisar teclado, lectores de pantalla, contraste, foco o WCAG de una pantalla o flujo ya construido.
---

# Auditar accesibilidad front

Audita una ruta, flujo, estado o componente frontend ya existente para encontrar barreras de acceso y producir hallazgos priorizados. Úsala para una auditoría puntual e independiente, no para sustituir la planificación o el cierre de un cambio de interfaz. Se instala en `.claude/skills/auditar-accesibilidad-front/` y se invoca como `/auditar-accesibilidad-front`.

Es **solo lectura**: no edita código, estilos, contenido, configuración, pruebas, tickets ni baselines. No instala herramientas ni certifica. Las herramientas automáticas aportan evidencia, pero no determinan por sí solas la accesibilidad; aplica revisión humana y contextual conforme a la guía de evaluación de W3C.

Carga `Referencias/areas-y-hallazgos.md` para las áreas a revisar, el contrato `A11Y-<número>` y la prioridad P0–P3.

## Delimita antes de auditar

1. Lee instrucciones aplicables, `ERRORES.md` si existe, reglas locales, el documento de diseño si existe y revisiones anteriores.
2. Identifica el alcance o pide una delimitación mínima: rutas, flujos, componente, estados, persona/tarea y prioridad.
3. Descubre la vía real de ejecución, datos, cuenta o estado de prueba permitido, tamaños, navegador, zoom, modos de interacción y herramientas disponibles. No presupongas framework, comandos, lector de pantalla, `DESIGN.md`, automatización ni estándares de conformidad.
4. Declara qué comprobarás realmente: ruta, viewport, zoom, interacción, estados y evidencia.

Sin vía real para observar el flujo, no infieras accesibilidad desde el código, capturas aisladas o intención de diseño: marca el alcance como **bloqueado**, qué no se comprobó y la vía necesaria.

## Entrega

Presenta: **cobertura** (rutas, flujos, estados, tamaños, zoom, interacción, entorno); **resumen** (hallazgos por prioridad, riesgos para tareas principales, correcciones de mayor valor); **hallazgos confirmados**; **áreas verificadas sin hallazgos** solo dentro del escenario probado; **no aplicable y bloqueado**; **siguiente paso** (correcciones pequeñas, componentes compartidos, decisiones de producto/diseño).

La suma del resumen debe coincidir con los hallazgos enumerados. Distingue siempre **verificado**, **no aplicable** y **bloqueado/no verificable**.

## Transición sin implementar

- Un cambio frontend derivado: `/implementar-front` y el proceso de planes; la auditoría no autoriza ni realiza la corrección.
- Durante la planificación de un cambio no trivial, remite también al rol `Accesibilidad-experiencia`; no lo sustituye.
- Con Playwright ya usado o aprobado, `/probar-web-playwright` puede comprobar escenarios repetibles; no lo instales ni trates sus snapshots como evidencia suficiente de acceso equivalente.
- Tras una corrección, la revisión post-cambio corresponde a `frontend-visual-review.md`.

## Límites

- No fuerces comprobaciones ceremoniales en una superficie no interactiva: marca con motivo lo que no aplique.
- No inventes rutas, cuentas, datos, comandos, herramientas, resultados ni capacidades de tecnologías asistivas.
- No modifiques `DESIGN.md` ni conviertas una decisión visual en prueba automática de accesibilidad.
- No declares la auditoría completa si hay flujos, estados o contextos materiales sin comprobar.
