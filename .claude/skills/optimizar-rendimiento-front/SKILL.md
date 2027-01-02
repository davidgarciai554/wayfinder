---
name: optimizar-rendimiento-front
description: Audita en solo lectura el rendimiento de una interfaz existente, con evidencia contextual, prioridades y límites explícitos. Úsala cuando una web cargue o responda lento, empeoren las Core Web Vitals o pidan optimizar el rendimiento del front.
---

# Optimizar rendimiento frontend

Aunque el nombre usa «optimizar», esta skill **no optimiza automáticamente**. Audita una ruta, flujo, pantalla, estado o conjunto acotado de componentes frontend existentes para convertir degradaciones observables en hallazgos trazables y priorizados. Úsala para legado, incidentes o preparación de prioridades; no como checklist tras cada cambio. Se instala en `.claude/skills/optimizar-rendimiento-front/` y se invoca como `/optimizar-rendimiento-front`.

Es **estrictamente de solo lectura**: no edita código, estilos, recursos, contenido, `DESIGN.md`, pruebas, snapshots, tickets, baselines, instrumentación ni configuración. No instala ni impone herramientas, comandos, métricas, umbrales, perfiles, dependencias, CI o presupuestos (Lighthouse, DevTools, RUM, Core Web Vitals, Playwright incluidos). No mide producción, no solicita credenciales ni navega una superficie restringida sin vía expresamente habilitada.

Carga `Referencias/categorias-y-hallazgos.md` para los estados de evidencia, las categorías, el contrato `PERF-<número>` y la prioridad P0–P3.

## Delimita la auditoría

1. Lee instrucciones aplicables, `ERRORES.md` si existe, revisiones previas, `docs/design/DESIGN.md` (o `DESIGN.md` en la raíz) si existe y los mecanismos locales de ejecución, pruebas y observabilidad.
2. Identifica superficie y tarea: ruta, flujo, componente, estados, tamaños, datos permitidos y prioridad. Si piden «toda la aplicación», propone un conjunto representativo y declara exclusiones; no afirmes rendimiento global.
3. Descubre la vía real de observación (entorno ejecutable, URL, sesión permitida, datos, navegador, métricas, trazas, pruebas o evidencia existente). No presupongas framework, red, navegador ni herramienta.
4. Registra el contexto que realmente podrás revisar: escenario, entorno, estado, tamaños, datos, evidencia y límites.

Según el contexto:

- **Aplicación accesible:** revisa solo rutas públicas o habilitadas y conserva el contexto de observación.
- **Sin vía ejecutable o de medición:** solo **observaciones** o **hipótesis** estáticas, nunca rendimiento medido.
- **Autenticación, permisos, datos sensibles o servicio externo no disponible:** no pidas credenciales; marca lo afectado como **bloqueado** con la condición mínima para retomarlo.
- **Petición de arreglar, instrumentar o automatizar:** entrega el diagnóstico y deriva; la auditoría no autoriza ni realiza cambios.

## Entrega

Presenta: **cobertura y contexto** (rutas, flujos, estados, tamaños, datos, entorno, exclusiones); **resumen priorizado** (conteo coherente P0–P3 y de estados de evidencia, bloqueos y hasta cinco correcciones de mayor valor); **hallazgos confirmados** agrupados por causa raíz; **observaciones e hipótesis** con qué las confirmaría; **no aplicable y bloqueado**; **siguiente paso** (decisiones de producto/diseño, dependencia externa, correcciones que requieren plan; si la causa principal son consultas o API propias, `/diagnosticar-fallo`, si está instalada).

No declares una aplicación «rápida», compatible con una métrica, libre de problemas o adecuada para todos los dispositivos fuera de la cobertura real.

## Transición sin optimizar

- Tras un cambio recién implementado, remite primero a `frontend-visual-review.md`: es la revisión post-cambio aplicable.
- Corregir un hallazgo aprobado: proceso de planes y `/implementar-front`.
- Con automatización o regresión ya aprobadas, `/probar-web-playwright` puede reproducir escenarios; no lo instales ni lo confundas con medición de experiencia.
- Barrera de teclado, foco, semántica, contraste, táctil o movimiento: `/auditar-accesibilidad-front`.
- Contradicción de dirección, tokens o composición sin impacto de rendimiento demostrable: `/auditar-deuda-visual`.
- La evidencia de rendimiento prevista en `DESIGN.md` es intención de validación, no resultado demostrado.

## Límites

- No fija ni certifica métricas, presupuestos, niveles de servicio, compatibilidad universal ni rendimiento futuro.
- No sustituye revisión visual manual, pruebas funcionales, auditorías de accesibilidad o deuda visual, ni análisis de backend, red, infraestructura o hardware real.
- No atribuye al frontend una causa de terceros sin evidencia.
- No fuerza una auditoría ceremonial sobre una superficie estática: revisa lo aplicable y marca el resto como no aplicable.
- No declara cobertura completa si quedan rutas, estados, tamaños, datos o contextos materiales fuera de alcance.
