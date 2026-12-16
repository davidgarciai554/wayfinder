# Plan: filtro «lista para empezar» en `wf_list` y en el tablero web (WAY-42)

> Estado: aprobado
> Versión: v1
> Aprobación: Chidev (2026-12-16 13:37): «Apruebo (A, A, A)». Plan v1 aprobado con D1 A, D2 A y D3 A.
> Clasificación: breve (cambio pequeño de solo lectura que toca la interfaz; sin mesa redonda de roles, por encargo del Captain)
> Tarea: WAY-42 · Base: `main` (d50a7dc)

## Contexto y objetivo

- Problema u oportunidad: al empezar una sesión, Claude (o Chidev en la web) tiene que revisar a mano qué tareas `todo` tienen dependencias abiertas o están bloqueadas. Es la idea 1 de WAYF-32 (equivalente al `next_task` de Task Master y al filtro «Ready» de Backlog.md), pero como filtro y no como herramienta nueva.
- Resultado esperado: un filtro que muestra solo las tareas listas para empezar, ordenadas por prioridad, en `wf_list` y en el tablero.
- Evidencia del sistema actual:
  - `dependencyStates` e `isBlocking` en `src/store/tasks.ts:338-345`: solo `done` libera una dependencia; una tarea que no existe se muestra y no bloquea (WAY-15); un estado desconocido bloquea (WAY-24). `discarded` también bloquea (no es `done`).
  - `listTasks` (`src/store/tasks.ts:137-150`) separa `tasks` y `unreadable`; un `Unreadable` solo tiene `file` y `reason`, sin ID. Hoy una dependencia cuyo archivo es ilegible no está en `byId`, así que `dependencyStates` la da como «no encontrada» (`status: null`) y **no bloquea**. Es el hallazgo citado en `Planes/2026-11-16-version-del-formato-de-datos.md:280`, que quedó fuera de alcance.
  - El nombre del archivo de tarea empieza por su ID: `${id}-${slugify(title)}.md` (`src/store/tasks.ts`, `createTask`); `ID_RE = /^[A-Z]{2,6}-[1-9]\d{0,8}$/` (`src/store/paths.ts:7`).
  - `task.blocked` (WAY-13) solo se lee en `todo` e `in-progress` (`canBeBlocked`).
  - `wf_list` (`src/mcp.ts:351-393`): filtros combinados `status`, `priority`, `tag`, `query` (WAY-16, WAY-14), por defecto `todo`, `in-progress` y `proposed`, orden por número de ID, hasta 200 líneas; las tareas con estado desconocido se listan siempre.
  - Tablero (`web/app.js:536-632`): columnas por estado, filtro de etiqueta con `<select>` nativo guardado por proyecto (`tagFilter.<slug>`) y nota `role="status"` con «Quitar filtro». `taskMeta` (`src/server.ts:133-160`) ya envía `dependsOn` con estados y `blocked`.

## Alcance

- Incluido:
  - Una función de dominio `isReady` en `src/store/tasks.ts` que reutiliza `dependencyStates` e `isBlocking`.
  - Parámetro opcional `ready` en `wf_list`.
  - Campo calculado `ready` en cada tarea de `GET /api/projects/:slug/tasks` y una casilla «Solo listas para empezar» en el tablero.
  - Textos en `src/i18n/es.json` y `en.json`; README (es/en, sección «Listar tareas») y `plugin/skills/wayfinder/SKILL.md`; `CHANGELOG.md`; bundle `plugin/dist` regenerado con `npm run build`.
- Excluido:
  - Herramienta MCP nueva (`wf_next` o similar): el filtro basta.
  - Cambiar qué bloquea en las marcas existentes («bloqueada por ID» en `wf_list`, la tarjeta y el detalle): una dependencia ilegible sigue mostrándose como hoy fuera de este filtro.
  - Cambiar el orden por defecto de `wf_list` o de las columnas del tablero sin el filtro.
  - El contexto de SessionStart (`src/hook.ts`) y cualquier escritura de datos: el cambio solo lee.
  - Considerar `in-progress` como «lista».
- Supuestos y restricciones:
  - «Lista para empezar» se define en el glosario de abajo; las decisiones abiertas pueden cambiar dos casos límite.
  - Los datos reales de `~/.wayfinder` no se tocan; pruebas con `WAYFINDER_HOME` temporal.

### Definición («lista para empezar»)

Una tarea está lista si, y solo si:

1. su estado es exactamente `todo` (no `proposed`, no `in-progress`, no un estado desconocido);
2. no tiene bloqueo manual (`task.blocked` vacío);
3. ninguna dependencia bloquea según `isBlocking` (es decir, toda dependencia existente está en `done`);
4. ninguna dependencia es ilegible (recomendación de la decisión D1). Una dependencia que no existe no impide estar lista (coherente con WAY-15), pero se sigue mostrando como «no encontrada» en el detalle.

Una dependencia se considera **ilegible** cuando no está en `byId` y hay un archivo ilegible del proyecto cuyo nombre empieza por `<ID>-` o es `<ID>.md`. Límite conocido: si alguien renombró el archivo a mano, la dependencia ilegible se tomará por inexistente; se deja un comentario breve con esa condición.

Orden: prioridad `high` → `medium` → `low`; a igual prioridad, número de ID ascendente (la más antigua primero).

## Decisiones

| Decisión | Evidencia y motivo | Alternativas descartadas | Riesgo o consecuencia |
| --- | --- | --- | --- |
| Filtro en `wf_list`, no herramienta nueva | Encargo y WAYF-32; WAY-16 ya da filtros combinados | `wf_next` que devuelva una sola tarea | Ninguno; menos superficie MCP |
| La regla vive en `isReady` del store y el servidor la envía como `ready` | Una sola fuente para MCP y web; la web no sabe qué dependencias son ilegibles | Calcularla en `web/app.js` desde `dependsOn` | Un campo más en la respuesta (aditivo) |
| El orden por prioridad solo se aplica con el filtro activo | Compatibilidad: el orden por ID de `wf_list` y del tablero no cambia | Ordenar siempre por prioridad | Ninguno |
| Con el filtro, las tareas de estado desconocido no se listan | Son de solo lectura y no son `todo`; la regla «se listan siempre» de WAY-24 protege de esconderlas al filtrar por estado, no aplica a «listas» | Listarlas también | Se documenta la excepción en la descripción |

## Preguntas que requieren decisión del usuario

1. **D1. Dependencia ilegible o inexistente.**
   - A (recomendada): inexistente no impide estar lista (como WAY-15); ilegible sí lo impide (fallar cerrado: no sabemos si está en `done`).
   - B: ninguna de las dos lo impide (comportamiento actual de `isBlocking`, el más simple; riesgo de proponer empezar algo cuya dependencia en realidad sigue abierta).
   - C: las dos lo impiden (más estricto; una dependencia borrada dejaría la tarea fuera para siempre hasta editar `depends_on`).
2. **D2. Cómo se activa en la web.**
   - A (recomendada): casilla nativa «Solo listas para empezar» en la barra, junto a «Etiqueta». Activa, el tablero muestra solo la columna «Por hacer» con las tareas listas ordenadas por prioridad; se combina con la etiqueta; se guarda por proyecto como el filtro de etiqueta.
   - B: mismo filtro, pero sin ocultar las otras columnas (se vacían «Propuestas» y «En curso»; más ruido y columnas vacías confusas).
   - C: vista o pestaña propia «Siguiente» (más código y una ruta nueva).
3. **D3. `ready` junto con `status` en `wf_list`.**
   - A (recomendada): `ready: true` con `status` es un error claro («ready ya implica status todo; quita status»); con `priority`, `tag` y `query` se combina.
   - B: se combinan siempre; `status` sin `todo` devuelve «No hay tareas» sin explicar por qué.

## Contrato del MCP

- Parámetro nuevo en `wf_list`: `ready: z.boolean().optional()`.
- `ready` omitido o `false`: salida idéntica a la actual (filtros, orden, límite y textos).
- `ready: true`: aplica la definición de arriba, ordena por prioridad e ID, mantiene el límite de 200 y «… y N tareas más», las marcas de cada línea y el bloque de archivos ilegibles. Se combina con `priority`, `tag` y `query`; con `status`, según D3. Sin resultados: texto propio «No hay tareas listas para empezar».
- Descripción de la herramienta ampliada en una frase: qué es «lista» y el orden.
- Compatibilidad: cambio aditivo; clientes que no envían `ready` no notan nada. No cambia el formato de datos.

## Web: cómo se ve y cómo se usa

- Casilla `<input type="checkbox">` nativa con `<label>` «Solo listas para empezar» en `.toolbar`, antes de «Mostrar descartadas» (D2-A). Teclado: Tab llega a ella y Espacio la cambia, sin código propio; tras volver a pintar, el foco vuelve a la casilla (`data-focus`, como el filtro de etiqueta).
- Activa: se ocultan las columnas distintas de «Por hacer», la de estados desconocidos y los enlaces «Saltar a» de las ocultas; la columna muestra solo las tareas con `ready`, ordenadas por prioridad e ID.
- Lector de pantalla y estado visible: una nota de texto `role="status"` (la misma `.filter-note` del filtro de etiqueta, unificada si ambos están activos) dice «Filtro activo: listas para empezar. Tareas visibles: N.» y ofrece «Quitar filtro». No se comunica solo con color ni con la casilla.
- Sin tareas listas: la columna muestra su estado vacío y la nota dice N = 0.
- Se guarda por proyecto en `localStorage` (`readyFilter.<slug>`) con `readPref`/`writePref`, igual que la etiqueta.
- Sin estilos nuevos salvo que la revisión visual lo pida: se reutilizan `.checkbox`, `.toolbar` y `.filter-note`.

## Plan de implementación

1. `src/store/tasks.ts`: `isReady(task, byId, unreadable)` y `compareReady` (prioridad, luego ID), reutilizando `dependencyStates` e `isBlocking`; detecta dependencias ilegibles por el prefijo del nombre de archivo (D1).
   - Validación: `test/store.test.ts`, prueba «WAY-42: isReady» con todos los casos de la definición.
2. `src/mcp.ts` (`wf_list`): parámetro `ready`, filtro, orden, mensaje vacío y regla de D3; descripción ampliada. Textos en `src/i18n/*.json`.
   - Validación: `test/mcp.integration.test.ts`, prueba «WAY-42: wf_list ready…».
3. `src/server.ts` (`taskMeta` en la lista): campo `ready` calculado con el mismo `byId` y los `unreadable` ya leídos; en el detalle de una tarea también, leyendo la lista si hace falta.
   - Validación: `test/server.test.ts`, prueba «WAY-42: tasks carry ready».
4. `web/app.js` e i18n: casilla, filtrado, orden, columnas ocultas y nota de estado (D2).
   - Validación: `e2e/read.spec.ts`, prueba «WAY-42» con un proyecto propio en `e2e/fixture-server.ts` para no cambiar los recuentos de otras specs.
5. Documentación: README.es.md/README.md («Listar tareas» y tablero), `plugin/skills/wayfinder/SKILL.md` (sugerir `wf_list` con `ready: true` al elegir la siguiente tarea), `CHANGELOG.md`; `npm run build` y `npm run check:dist`.

## Criterios de aceptación

- [ ] `wf_list` sin `ready` devuelve exactamente lo mismo que antes (prueba de no regresión).
- [ ] `wf_list` con `ready: true` lista solo tareas `todo` sin bloqueo manual ni dependencias abiertas, ordenadas `high`→`medium`→`low` y luego por ID.
- [ ] Una dependencia en `proposed`, `todo`, `in-progress`, `discarded` o en un estado desconocido deja la tarea fuera; en `done` la deja entrar.
- [ ] Dependencia inexistente e ilegible se comportan según la opción aprobada en D1.
- [ ] `ready` se combina con `priority`, `tag` y `query`; con `status`, según D3.
- [ ] En la web, la casilla se usa solo con teclado, su estado se anuncia en texto (`role="status"`) con el número de tareas visibles y «Quitar filtro», persiste por proyecto y se combina con la etiqueta.
- [ ] Ningún archivo de datos cambia al usar el filtro.

## Estrategia de validación

- Pruebas específicas: unitarias en `test/store.test.ts` (matriz de `isReady` y orden), integración MCP real en `test/mcp.integration.test.ts`, API en `test/server.test.ts`.
- Validaciones amplias: `npm run typecheck`, `npm test` (`test/server.test.ts:139` falla en ChinorrisPC por Tailscale y no es regresión), `npm run check:dist`.
- e2e: `npm run test:e2e` con el candado `~/.capy/work/e2e.lock` de CREW.md; `e2e/read.spec.ts` (filtro por teclado, nota de estado, orden, persistencia) y `e2e/a11y.spec.ts` sin infracciones nuevas con la casilla activa.
- Verificación funcional: skill `verificar` con un `WAYFINDER_HOME` temporal: arrancar la web en un puerto libre, activar el filtro y llamar a `wf_list` con `ready: true`.
- Seguridad/accesibilidad: solo lectura; los títulos siguen pasando por `neutralize` y se insertan como texto; nombre accesible, foco y anuncio comprobados en e2e.

## Riesgos y reversión

- Riesgo: la detección de dependencias ilegibles por nombre de archivo falla si el archivo se renombró a mano. Mitigación: comentario con el límite; el caso es raro y el resultado es el comportamiento de hoy.
- Riesgo: que los agentes confundan «lista» con «aprobada para empezar sin plan». Mitigación: la descripción dice que `in-progress` sigue necesitando plan o `trivial`.
- Riesgo: dos filtros en la nota de estado se vuelven confusos. Mitigación: una sola nota con ambos y un único «Quitar filtros».
- Reversión: revertir el commit; no hay migración ni datos nuevos (solo una clave de `localStorage` que se ignora).

## Vocabulario

- **Lista para empezar** (`ready`): ver la definición de arriba. Evitar «desbloqueada», que en el proyecto se refiere solo al bloqueo manual de WAY-13. Si se aprueba, se propone añadirla a la documentación del README.

## Desacuerdos residuales

- Ninguno: plan breve sin mesa redonda. Las alternativas están en D1-D3.

## Revisión ciega

- No aplica a la clasificación `breve`.
