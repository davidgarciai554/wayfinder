# Plan: consumo de Capy en la pestaña «Consumo»

> Estado: aprobado
> Versión: v1.1 (D5 resuelta con clave real; no es una desviación material)
> Aprobación: Chidev (2026-12-15 17:10): «apruebo». El plan v1 queda aprobado con D1 A, D2 A, D3 A, D4 A y D5 A.
> Clasificación: sensible + interfaz (credencial y primera llamada de red saliente de Wayfinder; cambia la pestaña). Plan breve, sin mesa redonda; revisión ciega con 1 revisor.
> Fecha: 2026-12-15 · Base: `main` en 60b7d30 (1.1.0) · Autor: WAYF-28
> Depende de: plan aprobado `Planes/2026-12-15-panel-de-consumo-de-tokens.md` v1.1 (almacén y pestaña, #16 y #17).

## Contexto y objetivo

- **Petición (Chidev, 2026-12-15, vía Captain):** ver en la pestaña «Consumo» de Wayfinder también el consumo de Capy, el agente en la nube donde trabajan sus Captains y crews.
- **Resultado esperado:** los tokens que gastan los hilos de Capy de un proyecto aparecen en la misma pestaña, por modelo, por tarea WAY-n y por día, distinguidos de los de Claude Code, sin romper el almacén actual ni la accesibilidad revisada en WAY-28.
- **Fuera de este plan:** la recogida de Claude Code en los hooks (`collectUsage`), que está arreglando WAYF-27. Este plan no la toca.

## Investigación (evidencia)

### API de Capy (documentación local de capy-docs)

| Hecho | Fuente |
|---|---|
| `GET /api/v1/usage/series`, Bearer, `granularity=day|hour` en UTC, `groupBy` repetible (`user`, `thread`, `item`), filtros `projectIds`, `threadIds`, `models`, `from`, `to`, `limit`, `cursor`. Errores: 400, 401, 403, 429, 503. | `api-reference/usage/get-usage-series.md` |
| Cada fila: `start`, `end`, `dimensions`, dólares (`llmDollars`, `billedDollars`…), `tokens` = `{inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens}`. Los números pueden llegar como `"Infinity"`, `"-Infinity"` o `"NaN"`. | `schemas/UsageSeriesItemEncoded.md`, `UsageTokenTotalsEncoded.md` |
| «Rows ordered by bucket start… A row is omitted when every money and token field is zero. **Recent buckets can still change while usage settles… re-read them and upsert by `start` and `dimensions`.**» `cursor` opaco, se reenvía con la misma ventana y filtros; `null` en la última página. | `schemas/UsageSeriesPageEncoded.md` |
| `dimensions.threadId`: id del hilo («subagent spend counts toward its thread»), `private` si la clave no puede leerlo, o null fuera de hilo. Con `groupBy=item`: `itemType` (`llm`, `review`, `machine`, `image`) y `model` solo para `llm`. | `schemas/UsageDimensionsEncoded.md` |
| 429 trae `retryAfterSeconds` (entero). 503 es `{"_tag":"capy/UsageUnavailable"}`. | `schemas/capy_RateLimitedEncoded.md`, `capy_UsageUnavailableEncoded.md` |
| `GET /api/v1/threads?projectId=…` paginado, con `title` (nullable) y `projectId`; `GET /threads/{id}` para uno. `ThreadEncoded` no trae el código (WAYF-n) ni issues de Capy; solo `linearIssue` (Linear). | `threads/list-threads.md`, `schemas/ThreadEncoded.md` |
| `GET /api/v1/projects`: `id`, `code`, `name`, `repos[].repoFullName`. | `projects/list-projects.md`, `schemas/ProjectEncoded.md` |
| Claves: `capy_` + 43 caracteres, por organización, sin scopes; los «service users» pueden ser `read_only` y limitarse a proyectos concretos. | `api-reference/authentication.md` |

### Lo que se ve hoy en Capy (sin clave, desde este hilo)

- Un hilo con modelo por suscripción (`route: "subscription"`, `charged_dollars: $0.00`) sí cuenta tokens: `uncached_input 20, cache_read 503688, cache_write 68720, output 8843, reasoning 5124` (este hilo, WAYF-28). Es decir, la entrada sin caché va **aparte** de la caché, como en Claude Code, y existe un tipo `reasoning` que la serie no expone. **Hipótesis inicial (V1), refutada en parte por la prueba real (ver D5 v1.1):** `inputTokens` incluye la caché y `outputTokens` no incluye el razonamiento.
- El id de modelo de Capy lleva proveedor: `anthropic/claude-opus-5-5`; Claude Code guarda `claude-opus-5-5`.
- De 28 hilos del proyecto WAYF, 11 llevan un `WAY-n` en el título (p. ej. «Plan WAY-7: …», «Aceptación y publicación 1.0.0 (WAY-30, WAY-31)»); los del panel de consumo (WAYF-20…28) no llevan ninguno, y el del Captain se llama «Wayfinder».

### Repositorio

- Línea del almacén: `{"v":1,"day","agent":"claude","model","task","via","shared","in","out","cacheRead","cacheWrite","messages"}` (`src/store/usage.ts:39-48`). **El campo de origen ya existe: `agent`**, pensado para `codex` en el incremento 3 de ese plan.
- `validLine` descarta todo lo que no sea `v:1` y `agent:"claude"` (`src/store/usage.ts:293-301`), y `readUsage` solo lee `usage/AAAA-MM.jsonl` (`:327`). Una 1.1.0 que encuentre datos de Capy los ignora sin fallar.
- Los hooks **añaden** líneas a `usage/AAAA-MM.jsonl` dentro de `withLock` (`:276-290`), que crea `usage/.gitignore` con `*`. `readUsage` suma líneas: no hay upsert.
- No hay ningún `fetch(` en `src/`: sería la primera llamada de red saliente. `engines.node >=22` trae `fetch` y `AbortSignal.timeout`.
- `PROJECT.md` del proyecto `wayfinder` del usuario no tiene `repo` (sí `idPrefix: WAY`): no se puede emparejar con Capy por repositorio en el caso principal.
- `src/store/secrets.ts` detecta tokens de GitHub, npm, etc., pero no `capy_…`.
- Codex aún no se registra (incremento 3 del plan anterior, pendiente): hoy solo hay `agent:"claude"`.
- Web: el modelo se marca por familia (`modelFamily`, `web/app.js:1003`) con color y forma, y el nombre en texto; el gráfico es `aria-hidden` con resumen en texto (`:1042-1087`); la nota `web.usage.note` dice «No incluye Codex ni otros agentes» (`src/i18n/es.json:259`).

## Decisiones (propuestas)

### 1. Fuente y forma

- **Llamada:** `GET /usage/series?granularity=hour&groupBy=thread&groupBy=item&projectIds=<id>&from=<ISO>&to=<ISO>`, siguiendo `cursor` hasta `null`.
  - `hour` y no `day`: los días de la API son UTC y los de Wayfinder son locales (`localDay`). Con horas, cada fila se asigna al día local de su `start`. Límite conocido: en zonas con desfase de media hora, esa media hora cae en el día contiguo.
  - Solo filas `itemType === "llm"` con `model`. `review`, `machine` e `image` quedan fuera (no tienen modelo o no son tokens).
- **Conversión (v1.1, verificada con clave real):** `in = max(0, inputTokens − cacheReadTokens − cacheWriteTokens)` (la API incluye la caché en `inputTokens`), `out = outputTokens` (sin razonamiento: la API no lo da), `cacheRead = cacheReadTokens`, `cacheWrite = cacheWriteTokens`, `messages = 0` (la API no da mensajes; la web no muestra esa columna). Una fila con algún valor no finito, negativo o no entero se descarta y se cuenta en el resumen del comando. El modelo se guarda sin el prefijo de proveedor (`anthropic/claude-opus-5-5` → `claude-opus-5-5`) para que el mismo modelo se agrupe igual en ambos orígenes; el origen lo dice `agent`.
- **Línea (misma v1):** `{"v":1,"day":"2026-12-15","agent":"capy","model":"claude-opus-5-5","task":"WAY-7","via":"title","shared":[],"in":…,"out":…,"cacheRead":…,"cacheWrite":…,"messages":0}`. Se reutiliza `agent` como el `source` que pide el encargo; `via` gana el valor `title` (solo válido con `agent:"capy"`). Agregada por día local × modelo × tarea: no se guardan ids de hilo, títulos ni dinero.
- **Dónde:** `projects/<slug>/usage/capy/AAAA-MM.jsonl`, un archivo aparte del de los hooks porque se **reescribe** (ver 4). Queda bajo el `usage/.gitignore` existente. La 1.1.0 no lo lee (otra carpeta y otro `agent`): compatible hacia atrás.
- **Descartado:** escribir en `usage/AAAA-MM.jsonl` (habría que reescribir el archivo que alimentan los hooks; riesgo de perder datos de Claude Code); `granularity=day` (días UTC); guardar `threadId` para hacer upsert fila a fila (no hace falta si se reescribe la ventana, y el almacén evita ids de sesión por diseño); `GET /usage/report` (totales, sin serie por hilo).

### 2. Atribución

- **Hilo → tarea (D1):** por el título del hilo. Se buscan los `<idPrefix>-n` del proyecto (`ID_RE`) en el título y se quedan los que existen en el tablero:
  - uno → `task` = ese id, `via: "title"`;
  - varios → `task: null`, `via: "shared"`, `shared` = esos ids (se pinta como «Compartido entre …», igual que hoy);
  - ninguno, título nulo, `threadId` `private` o null → `via: "none"` («Sin tarea»).
  - Títulos: `GET /threads?projectId=…` paginado una vez por sincronización; si falta algún hilo de la serie, `GET /threads/{id}` para él (máximo 50 por ejecución; el resto, «Sin tarea»). Como cada sincronización reescribe su ventana, si el Captain renombra un hilo con su WAY-n, la siguiente sincronización corrige la atribución.
  - Consecuencia práctica: hoy 11 de 28 hilos llevarían tarea. Para que el resto se atribuya basta con que el Captain ponga «(WAY-n)» en el título de cada crew; es una convención, no código.
- **Proyecto de Capy ↔ proyecto de Wayfinder (D2):** explícito, 1:1. Se guarda en el frontmatter de `PROJECT.md` como `capyProject: <código o id>` (p. ej. `WAYF`); el código se resuelve a id con `GET /projects`. No es secreto. Se fija una vez con `--capy-project`; después se reutiliza.
- **Descartado:** mapeo explícito hilo → tarea en un archivo (más superficie para v1; queda como evolución si los títulos no bastan); issues de Capy (WAYF-n/CHI-n son otro sistema que WAY-n y `ThreadEncoded` no las trae); `linearIssue` (Linear, no Wayfinder); emparejar por repositorio (el proyecto `wayfinder` no tiene `repo`).

### 3. Credenciales

- Solo variable de entorno `CAPY_API_KEY`, leída por el proceso en el momento de sincronizar. Nunca se escribe en el almacén, en `state/`, en `PROJECT.md`, en registros ni en la salida; los errores muestran solo el estado HTTP y el `_tag`, nunca cabeceras ni cuerpo crudo.
- Se comprueba la forma documentada (`^capy_[A-Za-z0-9]{43}$`) antes de enviarla. Host fijo `https://api.capy.ai` (sin URL configurable, para que la clave no pueda salir a otro sitio); las pruebas inyectan `fetch`.
- **Si falta o no tiene la forma:** el comando termina con código 1 y un mensaje que explica cómo definirla (en Windows, `setx CAPY_API_KEY …` y abrir otra terminal) y que recomienda un service user `read_only` limitado al proyecto. No se escribe nada. La pestaña no cambia salvo la nota (ver 5).
- 401/403 → mensaje de clave inválida o sin acceso al proyecto; nada escrito.
- Los mensajes de error salen de una lista cerrada de textos (i18n) elegidos por estado HTTP, `_tag` o tipo de fallo; nunca se imprime `err.message` ni `err.cause` de `fetch`, que podrían arrastrar URL o cabeceras.
- `src/store/secrets.ts` gana el patrón `capy-api-key` (`\bcapy_[A-Za-z0-9]{43}\b`) para que `wf_log`, las tareas y la bitácora avisen si alguien pega una clave.
- **Descartado:** archivo de configuración local con la clave (otra ruta que proteger y que alguien acabe versionando); guardarla en el almacén (`~/.wayfinder` es un repo git).

### 4. Sincronización

- **Comando (D3):** `wayfinder usage sync-capy --project <slug> [--capy-project <código|id>] [--from AAAA-MM-DD]`. Sin `--from`, los últimos 35 días locales hasta hoy (cubre el periodo de 30 días de la pestaña y los cubos recientes que aún cambian).
- **Idempotencia por reescritura de ventana:** se descarga toda la ventana `[from 00:00 local, ahora]`, se agrega y, dentro de `withLock`, para cada mes tocado se conservan las líneas de días fuera de la ventana y se sustituyen las de dentro (`writeFileAtomic`). Las líneas se escriben ordenadas por (día, modelo, tarea, `shared`), con `shared` ordenado, para que el resultado no dependa del orden de la API. Un cubo que Capy corrige a cero desaparece de la respuesta (la API omite las filas a cero) y, al reescribir la ventana, su línea desaparece también. Los meses se escriben en orden ascendente, cada uno atómico; si el proceso muere entre dos, la siguiente sincronización lo deja coherente porque reescribe la misma ventana. Si no se consigue el lock, código 1 sin escribir nada. Repetir la sincronización con los mismos datos deja los archivos byte a byte iguales; si Capy corrige un cubo reciente, se sustituye, nunca se suma dos veces. La red y la agregación van fuera del lock (TTL 10 s); dentro solo la escritura.
- **Todo o nada:** solo se escribe si todas las páginas y títulos llegan bien.
- **Paginación:** `cursor` hasta `null` con la misma ventana y filtros; ventanas de como mucho 31 días por petición (si `--from` es más antiguo, se trocea por meses); tope de 500 páginas por ejecución → aborta sin escribir.
- **Límites:** 429 → espera `retryAfterSeconds` (tope 60 s) y reintenta, hasta 3 veces por petición; luego aborta. 503 `UsageUnavailable` → aborta con «uso de Capy no disponible ahora; reintenta más tarde», sin reintentar. Errores de red o 30 s sin respuesta (`AbortSignal.timeout`) → aborta. 400 → aborta mostrando el `_tag`.
- **Estado:** `state/capy-sync.json` guarda por proyecto la fecha de la última sincronización correcta y su ventana (sin clave). La pestaña la muestra.
- **Descartado para v1:** sincronización periódica dentro de `serve` (tráfico saliente sin acción del usuario y una clave en un proceso de larga vida que también escucha en red); sincronizar desde los hooks (red en un hook con 1,5 s de margen).

### 5. Interfaz

- **API local:** `GET /api/projects/<slug>/usage` acepta `agent=all|claude|capy` (por defecto `all`); cada entrada de `byModel`, `byTask[].models` y `byDay[].models` añade `agent`, y el agrupamiento pasa a ser agente × modelo; se añade `capySync: { at, from, to } | null`. Los campos existentes conservan su tipo, pero con «Todos» `byModel` y los `models[]` pueden tener dos filas del mismo modelo (una por origen); la web es el único cliente y se adapta en este mismo cambio.
- **Pestaña (D4):**
  - un segundo `<select>` nativo «Origen» (Todos / Claude Code / Capy) junto al de «Periodo», con su `<label>`, misma preferencia por proyecto y mismo anuncio en la región viva que el periodo;
  - en «Todos», cada fila de modelo lleva tras el nombre una etiqueta en **texto** («Claude Code» o «Capy»); el color y la forma siguen indicando solo la familia del modelo, así que no se añade ningún significado por color;
  - el gráfico no cambia (familia por color y forma, `aria-hidden`); con un origen elegido, muestra solo ese origen y su resumen en texto lo dice;
  - la nota pasa a decir de dónde sale cada origen y, si hay datos de Capy, «Capy: sincronizado el <fecha>. Para actualizar: `wayfinder usage sync-capy --project <slug>`»; deja de decir «No incluye … otros agentes».
  - sin datos de Capy en el periodo, la nota explica cómo sincronizar y el selector sigue visible; los textos van en `src/i18n/es.json` y `src/i18n/en.json`;
  - Codex queda fuera: se añadirá cuando exista su incremento.
- Accesibilidad (WAY-28): el origen nunca va solo por color; controles nativos con nombre; los encabezados y el orden de foco no cambian; sin desbordamiento a 320 px. Se comprueba con las pruebas e2e existentes de la pestaña ampliadas.
- **Descartado:** textura rayada para Capy en el gráfico (otra codificación visual que mantener y explicar); sección «Por origen» aparte (el filtro ya da los totales por origen y la etiqueta los distingue en «Todos»).

### 6. Solución mínima y exclusiones

- Mínimo: un módulo `src/store/capy-usage.ts` (descarga, conversión, atribución, escritura), el subcomando en `src/cli.ts`, `readUsage` que lee también `usage/capy/` y acepta `agent:"capy"`, el parámetro `agent` en el servidor, el `<select>` y la etiqueta en `web/app.js`, textos en `src/i18n/{es,en}.json`, el patrón en `secrets.ts`, documentación (README es/en y CHANGELOG). Sin dependencias nuevas.
- **Fuera:** dinero y créditos de Capy (coherente con D3 del plan anterior: sin dinero); `review`, `machine` e `image`; botón en la web y sincronización periódica (D3); mapeo manual hilo → tarea; importar más allá de lo que pida `--from`; consumo por usuario; varios proyectos de Capy por proyecto de Wayfinder; Codex; cualquier cambio en `collectUsage` o en los hooks (WAYF-27).

## Preguntas que requieren decisión del usuario

- **D1. Atribución.** A (recomendada): por los `WAY-n` del título del hilo, con «Compartido» si hay varios y «Sin tarea» si ninguno; el Captain pone «(WAY-n)» en los títulos de sus crews. B: además, un archivo de mapeo manual hilo → tarea. C: todo Capy a «Sin tarea» (solo por modelo y día).
- **D2. Emparejar proyectos.** A (recomendada): `capyProject` en el frontmatter de `PROJECT.md`, fijado con `--capy-project WAYF` la primera vez. B: pasar `--capy-project` en cada ejecución, sin guardar nada.
- **D3. Cómo se sincroniza.** A (recomendada): solo el comando `wayfinder usage sync-capy`; quien lo quiera periódico lo programa en el Programador de tareas. B: A + botón «Sincronizar Capy» en la pestaña (POST protegido por la clave de la web; la clave de Capy tiene que estar en el entorno de `wayfinder serve`). C: A + sincronización automática cada hora mientras `serve` corre.
- **D4. Distinguir orígenes.** A (recomendada): selector «Origen» y etiqueta de texto por fila. B: solo etiqueta de texto (sin filtro). C: A + textura en el gráfico.
- **D5. Verificación real.** Para confirmar `inputTokens` y `outputTokens` (V1) hace falta **una** llamada con una clave real. A (recomendada): durante la implementación, Chidev crea un service user `read_only` limitado al proyecto WAYF, define `CAPY_API_KEY` en su máquina y ejecuta él el comando con `WAYFINDER_HOME` temporal; el agente solo ve los totales que imprime y los compara con el coste del hilo en Capy. Es **puerta de fusión**: para un hilo cerrado, la suma de la serie por tipo debe coincidir en ±1 % con `token_kinds` del hilo en Capy (`uncached_input`, `cache_read`, `cache_write`, `output` con o sin `reasoning`); si no cuadra, se corrige el mapeo y se repite antes de fusionar. B: no verificar con datos reales; el mapeo queda como hipótesis y la nota de la pestaña lo dice.

## Plan de implementación (un incremento; WAYF-27 no tenía PR, así que no hay nada que esperar)

1. `src/store/capy-usage.ts`: `syncCapyUsage(home, project, { from, now, env, fetch, sleep })` con lo descrito en 1-4. `fetch` y `sleep` inyectables para las pruebas.
2. `src/store/usage.ts`: `validLine` acepta `agent` en `claude|capy` y `via:"title"` solo con `capy`; `readUsage(home, slug, from, to, agent?)` lee también `usage/capy/AAAA-MM.jsonl` y agrupa por agente × modelo. `collectUsage` no se toca.
3. `src/store/secrets.ts`: patrón `capy-api-key`.
4. `src/cli.ts` y `src/i18n/*.json`: subcomando `usage sync-capy`, ayuda y mensajes (sin la clave).
5. `src/server.ts`: parámetro `agent` validado contra la lista cerrada y `capySync` en la respuesta.
6. `web/app.js`, `web/styles.css`: `<select>` «Origen», etiqueta de texto, nota.
7. `README.md`, `README.es.md`, `CHANGELOG.md`: cómo crear la clave (service user `read_only`), definir `CAPY_API_KEY` y sincronizar.

## Criterios de aceptación

- [ ] Con un `fetch` falso de 3 páginas, `sync-capy` escribe en `usage/capy/AAAA-MM.jsonl` las líneas esperadas por día local × modelo × tarea, y la pestaña las muestra con la etiqueta «Capy».
- [ ] Ejecutarlo dos veces con los mismos datos deja los archivos idénticos; si cambia un cubo de la ventana, se sustituye; si un cubo desaparece de la respuesta, su línea desaparece; los días fuera de la ventana no cambian; con `--from` de varios meses, una fila en la frontera entre trozos no se duplica ni se pierde.
- [ ] Título con un WAY-n existente → esa tarea; con varios → «Compartido entre …»; sin ninguno, con uno inexistente, `private` o null → «Sin tarea».
- [ ] 429 espera `retryAfterSeconds` y reintenta; tras 3 reintentos, 503, 401, error de red o tope de páginas → código 1 y **ningún** archivo cambia.
- [ ] Sin `CAPY_API_KEY` o con forma incorrecta → mensaje claro, código 1, sin red.
- [ ] La clave de prueba no aparece en ningún archivo bajo `WAYFINDER_HOME` (incluidos `PROJECT.md`, `state/` y `usage/`) ni en stdout/stderr del comando, en ningún caso de prueba, incluido un `fetch` que lanza un error con la clave en su mensaje y en `cause` (búsqueda literal).
- [ ] `usage/AAAA-MM.jsonl` (Claude Code) no cambia por sincronizar, y los totales de Claude Code con «Origen: Claude Code» son los de la 1.1.0.
- [ ] Compatibilidad: el `readUsage` de la base 60b7d30 (copia congelada en la prueba o `git show 60b7d30:src/store/usage.ts`) sobre un almacén con `usage/capy/` da los mismos totales que sin esa carpeta.
- [ ] Con «Todos», `totals` = Claude Code + Capy; `byModel` tiene una fila por agente × modelo; el gráfico y su resumen suman lo mismo que `totals` y no duplican ni pierden ningún modelo.
- [ ] Sin lock disponible → código 1 y ningún archivo cambia.
- [ ] Selector «Origen» con teclado, anuncio en la región viva, etiqueta de texto en «Todos», sin desbordamiento a 320 px y sin hallazgos nuevos de axe en la pestaña.
- [ ] `wf_log` con un texto que contiene una clave `capy_…` falsa avisa como con otros secretos.

## Resolución de D5 (v1.1, verificado con clave real)

Prueba del Captain, 2026-12-16, clave `read_only` de WAYF, sobre el commit b7ae313, WAYF-28 y el día 2026-12-15. Lectura directa de la API: `inputTokens` 3.474.448, `outputTokens` 49.443, `cacheReadTokens` 3.299.285, `cacheWriteTokens` 175.083, cursor vacío; la serie solo trae esas cuatro claves de tokens (no hay `reasoningTokens`). Referencia de la interfaz de Capy: uncached 80, cache_read 3.299.285, cache_write 175.083, output 49.443, reasoning 13.727.

- `inputTokens` **incluye** la caché: 80 + 3.299.285 + 175.083 = 3.474.448, exacto. La v1 lo guardaba tal cual y contaba la caché dos veces (el día completo dio `in` 101.144.892 con caché leída 98.767.737 y escrita 2.189.950).
- `outputTokens` **no incluye** el razonamiento (49.443 = output de la interfaz). La API no da el razonamiento, así que la pestaña no lo muestra ni lo estima.
- `cacheRead` y `cacheWrite` cuadran exactos.
- Corrección: `in = max(0, inputTokens − cacheReadTokens − cacheWriteTokens)` por fila, como el `input_tokens` sin caché de los registros de Claude Code. `out`, `cacheRead` y `cacheWrite` no cambian. El `max(0, …)` protege de una fila con la caché mayor que la entrada.
- No es una desviación material: el comportamiento aprobado («tokens de Capy con el mismo significado que los de Claude Code») no cambia, solo se corrige el mapeo. Pendiente: repetir la sincronización con clave tras el arreglo (la hace el Captain).

## Estrategia de validación

- Unitarias (`node --test`): conversión, atribución, paginación, 429/503/401/red, idempotencia, ventana por meses, no-filtrado de la clave, `readUsage` con ambos orígenes y filtro, `secrets.ts`.
- e2e (Playwright, con el candado de CREW.md): selector, etiqueta y nota con un `usage/capy/` sembrado.
- `npm test`, comprobación de tipos y `npm run check:dist` (o lo que fije `package.json` en ese momento).
- Real (D5-A): una sincronización con la clave de Chidev sobre `WAYFINDER_HOME` temporal, comparando los totales de un hilo con su coste en Capy (V1: `inputTokens` sin caché; ¿`outputTokens` incluye `reasoning`?). El resultado se anota en el plan; si no cuadra, se corrige el mapeo antes de fusionar.

## Riesgos y reversión

- **Semántica de tokens distinta de la supuesta (V1).** Se materializó y se corrigió: ver «Resolución de D5 (v1.1)». Mitigación vigente: nota de «estimación».
- **Atribución pobre** (títulos sin WAY-n). Mitigación: «Sin tarea» explícito y la convención del Captain; D1-B como evolución.
- **Fuga de la clave.** Mitigación: solo entorno, host fijo, mensajes sin cuerpo crudo, prueba de búsqueda literal, patrón en `secrets.ts`, recomendación de service user `read_only` con proyecto limitado.
- **Cambios de la API** (campos, límites, días UTC). Mitigación: lector tolerante que descarta filas raras y las cuenta; todo o nada.
- **Choque con WAYF-27** en `src/store/usage.ts`. Mitigación: implementar después de fusionarlo; no tocar `collectUsage`.
- **Reversión:** borrar `usage/capy/` y `state/capy-sync.json` deja el almacén como en la 1.1.0; revertir el PR no afecta a los datos de Claude Code.

## Revisión ciega

- **Encargo:** cuerpo de `Subagentes/Revisor-ciego-plan.md` de `chino-base`, ruta del plan, solicitud literal y foco (b) con atención a la clave, la compatibilidad y la idempotencia. Solo lectura, sin red, sin claves y sin abrir `~/.wayfinder`, `~/.claude` ni `~/.codex`. Sonnet 5.5, máquina compartida, una ronda. Veredicto: «aguanta con cambios».

| Ronda | Foco | Prioridad | Hallazgo | Resolución |
|---|---|---|---|---|
| 1 (v1) | b | P1 | La compatibilidad se probaba con el `readUsage` nuevo. | Incorporado: criterio con el `readUsage` de 60b7d30. |
| 1 (v1) | b | P1 | Agente × modelo cambia filas; faltaba criterio para «Todos». | Incorporado: criterio de totales, `byModel` y gráfico. |
| 1 (v1) | b | P1 | V1 sin puerta ni margen. | Incorporado: D5-A es puerta de fusión con ±1 %. |
| 1 (v1) | b | P2 | `err.message`/`cause` de `fetch` podrían filtrar la clave. | Incorporado: mensajes de lista cerrada y prueba con la clave en el error. |
| 1 (v1) | b | P2 | Búsqueda de la clave en todo `WAYFINDER_HOME` y en la salida. | Incorporado. |
| 1 (v1) | b | P2 | Cubos que pasan a cero y frontera entre trozos. | Incorporado en 4 y en criterios. |
| 1 (v1) | b | P2 | Orden estable para «byte a byte». | Incorporado. |
| 1 (v1) | b | P2 | Lock no obtenido y escritura de varios meses. | Incorporado: código 1 sin escribir; meses en orden, cada uno atómico. |
| 1 (v1) | b | P3 | `en.json` y caso sin datos de Capy. | Incorporado. |
| 1 (v1) | b | P3 | Línea especulativa sobre Codex. | Incorporado: Codex fuera, sin preparar código. |

## Desacuerdos residuales

Ninguno. Queda como no verificable sin ejecutar: semántica real de los tokens (V1, D5), límites de ventana y de `limit` de la API, y el comportamiento real ante 429.
