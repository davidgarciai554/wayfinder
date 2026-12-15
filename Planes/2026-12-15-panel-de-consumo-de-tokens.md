# Plan: panel de consumo de tokens por modelo y por tarea

> Estado: aprobado
> Versión: v1.1
> Aprobación: Chidev (2026-12-15 13:31): «apruebo». El plan v1 queda aprobado con D1 A, D2 A, D3 sin dinero, D4 Codex aparte y D5 sin importar el consumo anterior.
> Clasificación: sensible + interfaz (plan breve, sin mesa redonda; revisión ciega con 2 revisores)
> Fecha: 2026-12-15 · Base: `main` en 2959bda · Autor: WAYF-20

## Contexto y objetivo

- **Petición literal (Chidev):** «me gustaria añadir un panel donde se pueda seguir un poco el consumo de tokens por modelo y en que tarea se ha ido».
- **Resultado esperado:** una vista nueva de la web local, por proyecto, que muestre los tokens gastados por modelo (entrada, salida, caché leída y caché escrita), su reparto por tarea WAY-n y su evolución por día, para un periodo elegido.
- **Evidencia del sistema actual:**
  - Wayfinder no registra hoy ningún consumo. Los hooks (`plugin/hooks/hooks.json`) son SessionStart, UserPromptSubmit, PreToolUse, PostToolUseFailure y Stop; ninguno lee el transcript. El propio Stop lo dice: «Without the transcript the hook cannot tell which task was worked on» (`src/hook.ts:421`).
  - Todos los hooks de Claude Code reciben `session_id`, `transcript_path` y `cwd` (docs oficiales, «Common input fields», https://code.claude.com/docs/en/hooks). SubagentStop añade `agent_transcript_path`, guardado «in a nested `subagents/` folder».
  - Los transcripts se borran a los 30 días por defecto (`cleanupPeriodDays`, https://code.claude.com/docs/en/claude-directory): si Wayfinder no guarda su propio resumen, el historial de consumo se pierde.
  - El proyecto de un hook ya se resuelve con `projectFor()` (`src/hook.ts:70`) y los hooks nunca rompen la sesión (`runHook`, `src/hook.ts:322-435`, todo en `try` que devuelve 0).
  - La web tiene pestañas fijas `board, log, errors, assets, project` (`web/app.js:166`, `web/app.js:190-194`); las lecturas pasan por `handleApi` (`src/server.ts:207`) y el autorrefresco vigila solo `projects/` (`src/server.ts:523`).

## Investigación

### 1. Fuente de datos

Comprobado en este PC solo con estructura y nombres de campos (scripts fuera del repo que imprimen claves, tipos, nombres de modelo y recuentos; nunca contenido).

| Fuente | Qué da | Veredicto |
| --- | --- | --- |
| **Transcript de Claude Code** (`transcript_path`, JSONL) | Cada línea `type: "assistant"` lleva `message.model`, `message.id`, `requestId`, `timestamp`, `sessionId`, `isSidechain` y `message.usage` con `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens` (y `cache_creation.ephemeral_5m/1h_input_tokens`, `output_tokens_details.thinking_tokens`). Claude Code 2.1.332. | **Elegida.** Está en disco, por mensaje, con modelo, y llega a los hooks que ya tenemos. |
| Transcripts de subagentes | `<proyecto>/<sesión>/subagents/agent-*.jsonl` (también anidados, p. ej. `subagents/workflows/wf_*/agent-*.jsonl`), «in the same format as the session transcript» (docs claude-directory). Llevan `isSidechain: true` y `agentId`; en la sesión muestreada usan otro modelo (Sonnet) que la principal (Opus). **No** están en el transcript principal. | Se leen junto al principal; sin ellos se pierde parte del gasto y de los modelos. |
| Statusline | `cost.total_cost_usd` (estimado a precio de lista), `context_window.total_input_tokens/total_output_tokens` = lo que hay ahora en contexto, no acumulado (docs statusline). Un solo comando por usuario. | Descartada: no da tokens acumulados por modelo y quitaría la statusline del usuario. |
| OpenTelemetry | `claude_code.token.usage` con atributos `model` y `type` (`input`, `output`, `cacheRead`, `cacheCreation`), y `claude_code.cost.usage` (docs monitoring-usage). Documentado y estable. | Descartada para v1: exige que el usuario configure variables `OTEL_*` y que Wayfinder sea un receptor OTLP. Queda como evolución si el transcript cambia. |
| `/usage` y `/cost` | Interactivos, sin salida para máquinas. | Solo para comparar a mano en la verificación. |
| **Codex** (WAY-7, ya en main) | Sus hooks también reciben `transcript_path` (fixture `test/fixtures/hooks/codex/stop.json`). El rollout tiene `turn_context.payload.model` y `token_usage_record.payload.usage` con `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens` (codex-cli 0.172.0). `cached_input_tokens` ≤ `input_tokens` (es un subconjunto, al revés que en Claude). En este PC los 58 rollouts guardados están comprimidos (`.jsonl.zst`). La doc de OpenAI dice: «the transcript format isn't a stable interface for hooks and may change over time» (https://developers.openai.com/codex/hooks). | Viable, pero con un formato distinto, inestable por documentación y sin comprobar en una sesión viva (¿`.jsonl` o `.zst`?). Incremento aparte (D4). |

**Hechos del transcript que condicionan el diseño (medidos):**
- **Duplicados:** un mismo mensaje se escribe en varias líneas (una por bloque de contenido). En una sesión: 828 líneas `assistant`, 328 mensajes únicos por `message.id` + `requestId`, y en los 245 grupos repetidos el `usage` es idéntico. Hay que contar una vez por clave.
- **`<synthetic>`:** existe un modelo `<synthetic>` (mensajes generados por Claude Code). Se ignora.
- **Escritura asíncrona:** «The transcript file is written asynchronously and may lag» (docs hooks, `transcript_path`). En Stop puede faltar el último mensaje; se recoge en la siguiente lectura.
- **Formato no documentado:** `message.usage` sigue el objeto `usage` de la API de Anthropic, pero la estructura del transcript no es un contrato público. Se mitiga con un lector tolerante y pruebas con fixtures.
- **Tamaño:** los transcripts llegan a 14 MB. Se lee solo lo nuevo desde un desplazamiento guardado.
- Modelos vistos en 60 transcripts recientes: `claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5-5`, `claude-sonnet-5`, `claude-haiku-4-5-20251001`, `<synthetic>`.

### 2. Atribución a tareas

- Una sesión no declara en qué tarea trabaja. Hay dos señales fiables sin leer texto:
  1. **Instantánea:** las tareas `in-progress` del proyecto al terminar el turno (lo que ya hace Stop, `src/hook.ts:423`).
  2. **Foco de la sesión:** las llamadas de Claude a las herramientas de Wayfinder que nombran una tarea. En el transcript son bloques `tool_use` con nombre `mcp__<servidor>__wf_set_status` (parámetros `id`, `status`; `src/mcp.ts:440-450`) y `mcp__<servidor>__wf_log` (parámetro `task_id`; `src/mcp.ts:508-517`); el prefijo depende de la instalación (`mcp__plugin_wayfinder_wayfinder__…` con el plugin, visto en transcripts reales). De esos bloques solo se extrae el ID, validado con el prefijo del proyecto (`ID_RE`, `src/store/paths.ts:7`) y la existencia de la tarea, y el estado de la lista cerrada `STATUSES`.
- **El caso «varias en curso» es real:** hoy `batordenador` tiene 2 tareas en curso a la vez. Con solo la instantánea, todo su gasto quedaría como «compartido».
- **Subagentes:** sus mensajes se atribuyen como los de la sesión padre en el mismo turno (mismo foco o instantánea). Su modelo propio queda registrado.
- **Sin tarea:** sesiones de consulta, planes antes de `in-progress` o proyectos sin tareas en curso van a «Sin tarea». No se inventa un reparto.

### 3. Almacenamiento

- La carpeta de datos es un repositorio git sin remoto; `.state/` está fuera de git y se describe como «datos de poca duración» (`src/store/init.ts:9`, `src/store/state.ts:5`, README.es «Copia de seguridad y restauración»).
- El formato 1.x admite cambios aditivos sin subir `FORMAT` («claves o campos opcionales nuevos… tipos de entrada nuevos»; obliga a subir «mover la estructura de carpetas», README.es:356-357). Una carpeta nueva dentro del proyecto es aditiva: las versiones anteriores no la leen ni la tocan.
- Escribir con commit en cada turno llenaría el historial del repo de datos (cientos de commits al día) y lo haría crecer sin necesidad.
- **Tamaño estimado:** una línea JSON de ~200 bytes por día × tarea × modelo y por turno; con 300 turnos al día en un proyecto muy activo, ~60 KB/día, ~2 MB/mes. Suposición: depende del uso; se comprueba en la verificación.
- **Privacidad:** se guardan solo día, agente, modelo validado, ID de tarea, tipo de atribución y enteros. Nunca texto, rutas, IDs de sesión ni nombres de herramientas en el almacén de consumo. El desplazamiento de cada transcript (con su ruta) va en `.state/`, que ya es local y efímero.

### 4. Panel web y dinero

- No hay tablas ni gráficos en la web hoy (`web/app.js` no crea `<table>`); DESIGN.md exige «sin scroll horizontal a 320 px ni con zoom al 200 %» y objetivos de 44 px por debajo de 1100 px (`docs/design/DESIGN.md:173-181`), y WAY-28 dejó pruebas A11Y-1…8 en `e2e/a11y.spec.ts`.
- **Dinero:** Claude Code calcula su coste «locally from token counts at list price» y advierte que en Pro/Max/Ultra «the session cost figure isn't relevant for billing» (https://code.claude.com/docs/en/costs). Los precios de lista están en https://platform.claude.com/docs/en/about-claude/pricing (con multiplicadores distintos por modelo para caché) y los de OpenAI en su página. Mostrar dinero obliga a mantener una tabla de precios en el código que caduca, y con suscripción da una cifra que no es lo que se paga.

## Alcance

- **Incluido:**
  - Recogida del consumo de Claude Code (sesión principal y subagentes) en los hooks Stop y SessionEnd.
  - Atribución por foco de sesión con reserva a la instantánea de tareas en curso (D1).
  - Almacén aditivo `projects/<slug>/usage/AAAA-MM.jsonl`, fuera de git (D2).
  - Lectura agregada `GET /api/projects/<slug>/usage?from=AAAA-MM-DD&to=AAAA-MM-DD`.
  - Pestaña «Consumo» / «Usage» en la web, ruta `#/<slug>/usage`, con tablas por modelo, por tarea y por día, selector de periodo, estados vacío y de error, y nota de cómo se cuenta.
  - DESIGN.md, README (es/en) y CHANGELOG actualizados; `plugin/dist` reconstruido.
- **Excluido (v1):**
  - Coste en dinero (D3).
  - Codex (D4; incremento aparte si se aprueba).
  - Importar transcripts anteriores a la instalación (D5).
  - Vista global de todos los proyectos, gráficos, exportar CSV, presupuestos y alertas.
  - OpenTelemetry, statusline, `/usage`.
  - Consumo de otros agentes (Copilot, Gemini, Cursor) y de Claude Code fuera de un proyecto registrado.
  - Herramienta MCP para que Claude consulte el consumo.
- **Supuestos y restricciones:**
  - El formato del transcript se mantiene como en 2.1.332; si cambia, el lector ignora lo que no entiende y el panel puede quedarse corto, nunca rompe la sesión.
  - Las cifras son una estimación de lo que Claude Code escribe en el transcript; peticiones internas que no deje ahí (si las hay) no se cuentan. Se dice en el panel.

## Decisiones (propuestas)

| Decisión | Evidencia y motivo | Alternativas descartadas | Riesgo o consecuencia |
| --- | --- | --- | --- |
| Fuente: transcript leído desde los hooks | Único origen local, por mensaje y con modelo que ya llega a los hooks (docs hooks; muestreo de campos). Los transcripts caducan a 30 días, así que se resume al momento. | OpenTelemetry (configuración del usuario y receptor OTLP); statusline (no acumula y es del usuario); `/usage` (interactivo). | Formato no contractual: lector tolerante, fixtures y versión de Claude Code anotada en las pruebas. |
| Lectura incremental con desplazamiento por transcript en `.state/usage-cursors.json` | Transcripts de hasta 14 MB; Stop corre en cada turno. Solo se consumen líneas completas (hasta el último `\n`), como mucho 16 MB por ejecución. | Releer todo en cada turno (lento y duplica). | Si un transcript encoge (reescrito, `.superseded`), se salta hasta su final: se prefiere contar de menos a contar dos veces. |
| Deduplicar por `message.id` + `requestId` | 828 líneas → 328 mensajes; usage idéntico en los repetidos (medido). Se guardan las últimas claves vistas por transcript en el cursor para cubrir el corte entre lecturas. | Contar líneas (multiplica ×2,5). | — |
| Recoger en Stop y SessionEnd | Stop cubre cada turno; SessionEnd (timeout de 1,5 s, docs hooks) recoge la cola que el transcript aún no tenía. Ambas lecturas son incrementales. Codex también tiene SessionEnd (1 s por defecto, hasta 3 s; https://developers.openai.com/codex/hooks), pero no se registra hasta el incremento 3. | Solo Stop (pierde la cola del último turno); UserPromptSubmit (bloquea el envío del mensaje). | Si la sesión muere sin SessionEnd, el último tramo se recoge si la sesión se reanuda; si no, se pierde. |
| Subagentes por carpeta `<dir>/<session_id>/subagents/**/*.jsonl` en el mismo Stop | Ruta documentada (docs claude-directory); evita añadir un hook SubagentStop. Profundidad máxima 3. | Hook SubagentStop con `agent_transcript_path` (un hook más y misma información). | Si Claude Code mueve la carpeta, el gasto de subagentes deja de verse; la prueba con fixtures lo fija. |
| Día = día local del `timestamp` del mensaje | Igual que la bitácora (`localDay`, `src/store/time.ts`). | Día del hook. | — |
| Registro por línea, solo enteros y lista blanca de claves | Privacidad («solo conteos y modelo, nunca texto»). Modelo validado con `^[A-Za-z0-9._:\[\]/-]{1,80}$`; si no encaja, `unknown`. | Guardar sesión, rutas o texto. | Prueba con un «canario» en el contenido del fixture que nunca debe aparecer en el almacén. |
| Escritura bajo `withLock` y sin escribir con formato más nuevo | Mismo patrón que el resto del almacén (`src/store/sync.ts:50`, `assertFormatWritable`). | — | Con datos de una versión más nueva, la recogida no escribe (coherente con WAY-24). |
| Sin dinero en v1 (D3) | Docs costs: estimado a precio de lista, irrelevante con suscripción; precios cambian. | Tabla de precios fechada en el código. | Si Chidev lo quiere, incremento aparte con la tabla, su fecha y fuente, y la etiqueta «estimación a precio de lista». |
| Tablas accesibles, sin gráficos | Una tabla con `<caption>` y `<th scope>` es su propia alternativa textual; un gráfico exigiría otra. | Gráficos SVG o una dependencia de gráficos. | Menos visual; se puede añadir después. |

## Preguntas que requieren decisión del usuario

- **D1. Atribución cuando hay varias tareas en curso.**
  - A (recomendada): foco de sesión. Cada mensaje va a la última tarea que Claude puso en curso (`wf_set_status` → `in-progress`) o anotó (`wf_log` con `task_id`) en esa sesión, si sigue en curso; un `wf_set_status` a otro estado sobre la tarea del foco lo borra. Sin foco (incluido el gasto de una sesión antes de su primera llamada, como la planificación): a la única tarea en curso al terminar el turno; con varias, a «Compartido entre WAY-a, WAY-b»; con ninguna, a «Sin tarea». Para ello el hook lee de los bloques `tool_use` de Wayfinder solo el ID y el estado.
  - B: solo la instantánea al terminar el turno (sin leer llamadas a herramientas). Más simple, pero con dos tareas en curso todo queda «compartido» (hoy pasa en `batordenador`): **no responde del todo a «en qué tarea se ha ido»**.
- **D2. Dónde se guarda.**
  - A (recomendada): `projects/<slug>/usage/AAAA-MM.jsonl`, solo añadir líneas, fuera de git con un `.gitignore` propio de esa carpeta (`*`). Va con el proyecto, entra en la copia de la carpeta entera, el autorrefresco ya lo ve, no hay commits por turno y no cambia `FORMAT`. A cambio, no hay historial git de esos datos.
  - B: el mismo archivo versionado en git, con un commit por turno: historial y tamaño del repo de datos crecen mucho.
  - C: `.state/usage/`: contradice «datos de poca duración» y no se autorrefresca.
- **D3. Coste en dinero.** A (recomendada): no en v1. B: estimación a precio de lista con una tabla fechada en el código.
- **D4. Codex.** A (recomendada): incremento 3 aparte, después de comprobar en una sesión viva de Codex si `transcript_path` es `.jsonl` o `.zst` y cómo cuenta la caché. B: dentro del incremento 1. C: fuera.
- **D5. Consumo anterior a la instalación.** A (recomendada): no se importa; se cuenta desde la versión que lo incluya. B: un comando `wayfinder usage import` que lea los transcripts aún disponibles (30 días), atribuido a «Sin tarea» o al foco que se pueda deducir.

## Plan de implementación

Un incremento por PR, contra `main`. Si se aprueban A en D1–D5, son dos PR obligatorios y uno opcional.

### Incremento 1: recogida (sin interfaz)

1. `src/store/usage.ts` (nuevo):
   - `collectUsage(home, project, { transcript_path, session_id }, clock)`: lee de `transcript_path` (debe ser absoluto, terminar en `.jsonl` y ser un archivo normal) y, si hay `session_id` válido, de `<dirname>/<session_id>/subagents/**/*.jsonl` (profundidad máxima 3) las líneas completas nuevas desde el desplazamiento guardado, como mucho 16 MB por ejecución (lo que quede se lee en la siguiente); sin `session_id`, solo el transcript principal. Filtra `type: "assistant"` con `message.usage`, deduplica por `message.id` + `requestId`, ignora `<synthetic>` y `usage` a cero; actualiza el foco con los `tool_use` `mcp__*__wf_set_status` y `mcp__*__wf_log` (D1-A); agrupa por día local × modelo × tarea.
   - **Orden frente al lock** (`withLock` da el lock por huérfano a los 10 s, `src/store/sync.ts:34`): la lectura y el agregado se hacen **fuera** del lock. Dentro solo se relee el cursor: si otro proceso ya lo movió, esta ejecución no escribe nada; si no, se guarda primero el cursor nuevo y después se añaden las líneas al mes. Un corte entre ambos pierde ese tramo, nunca lo cuenta dos veces.
   - **Cursores** en `.state/usage-cursors.json`: `{ "<ruta absoluta del transcript>": { "offset": n, "keys": ["<message.id>|<requestId>", …las 50 últimas], "focus": "WAY-5" | null, "seen": <ms> } }`, podados a los 45 días. Si el archivo existe pero no se puede leer, no se reinicia a 0 (contaría dos veces): cada transcript empieza en su tamaño actual. Un transcript nunca visto empieza en 0.
   - Línea del almacén (v1): `{"v":1,"day":"2026-12-15","agent":"claude","model":"claude-opus-5-5","task":"WAY-5","via":"focus","shared":[],"in":0,"out":0,"cacheRead":0,"cacheWrite":0,"messages":0}`, con `via` en `focus | single | shared | none` y `task` nulo en `shared` y `none`.
   - `readUsage(home, slug, from, to)`: lee los meses del rango, salta líneas ilegibles o con `v` desconocida y agrega por modelo, tarea y día.
   - Crea `projects/<slug>/usage/.gitignore` con `*` al crear la carpeta.
   - Validación: `node --test test/usage.test.ts` (nuevo).
2. `src/hook.ts`: añadir `session-end` a `HOOK_EVENTS` (`src/hook.ts:19`; el CLI rechaza eventos fuera de esa lista). La llamada a `collectUsage` va después de resolver `project` (`src/hook.ts:354`; sin proyecto registrado no se recoge nada) y, en `stop`, como primera línea de la rama, **antes** del `return` de `stop_hook_active` (`src/hook.ts:418`) y del de formato `newer` (`src/hook.ts:420`; `withLock` ya impide escribir). En `session-end`, solo recoge y devuelve 0. Siempre en su propio `try`; nunca cambia la salida del hook.
   - Validación: `test/hook.test.ts` (Stop con transcript de fixture escribe el consumo y su salida de bloqueo no cambia, también con `stop_hook_active`; SessionEnd recoge; transcript ausente, ilegible o fuera de formato: sale 0 sin escribir).
3. `plugin/hooks/hooks.json`: registrar `SessionEnd` → `hook session-end`. `plugin/hooks/codex-hooks.json` no cambia en este incremento, así que la prueba de paridad `test/codex.test.ts:120-128` se cambia **a propósito** para excluir también `SessionEnd` (Codex no recoge consumo hasta el incremento 3, que la devuelve a su forma actual).
4. `test/fixtures/usage/`: transcripts sintéticos (no copiados de los reales) con duplicados, `<synthetic>`, línea final a medias, subagente anidado, llamadas `wf_set_status`/`wf_log` y un texto canario.
5. `README.md`, `README.es.md`: sección «Consumo de tokens» (qué se cuenta, de dónde, qué no se guarda, límites); «Copia de seguridad» menciona `usage/` fuera de git. `CHANGELOG.md`.
6. `npm run build` para `plugin/dist`.
   - Validación del incremento: `npm run typecheck`, `npm test`, `npm run check:dist`; y una sesión real de Claude Code con el plugin local y `WAYFINDER_HOME` temporal: dos turnos, uno con un subagente, comprobando las líneas escritas y comparando el orden de magnitud con `/usage`.

### Incremento 2: API y panel

1. `src/server.ts`: `GET /api/projects/<slug>/usage?from&to` dentro de `handleApi`. Fechas `AAAA-MM-DD` validadas; por defecto, los últimos 30 días; rango máximo 366 días; 400 con mensaje traducido si no son válidas; 404 si el proyecto no existe. Devuelve totales, filas por modelo, por tarea (ID, título y estado actuales de la tarea, o «tarea no encontrada»), compartido, sin tarea y por día.
   - Validación: `test/server.test.ts` (agregación, validación de fechas, proyecto inexistente).
2. `web/app.js`: `usage` en `PAGES` y en las pestañas (después de «Errores»); `renderUsage()`:
   - `h1` «Consumo»; selector nativo «Periodo» (Últimos 7 días, 30 días, 90 días, Todo) con `<label for>`, recordado por proyecto en el navegador como el filtro de etiquetas;
   - nota corta «Estimación a partir de lo que Claude Code guarda en sus transcripts; puede diferir de /usage. Cuenta desde la versión X. No incluye Codex ni otros agentes.»;
   - el autorrefresco (el servidor vigila `projects/`, `src/server.ts:523`, y cada Stop escribe en `usage/`) vuelve a pedir los datos conservando el periodo y el foco;
   - `h2` «Por modelo»: Modelo | Entrada | Salida | Caché leída | Caché escrita | Total;
   - `h2` «Por tarea»: un `<tbody>` por tarea con su fila de cabecera (enlace «WAY-n · título» al detalle) y una fila por modelo; al final «Compartido entre …» y «Sin tarea»; orden por total descendente;
   - `h2` «Por día»: Día | Entrada | Salida | Caché leída | Caché escrita | Total;
   - números con `Intl.NumberFormat` del idioma, alineados a la derecha con cifras tabulares;
   - vacío: «Aún no hay consumo registrado en este periodo.»; error: aviso con «Reintentar» (patrón `failure()`); cargando: `role=status`.
   - Validación: `e2e/usage.spec.ts` (nuevo).
3. `web/styles.css`: estilo de tabla con tokens existentes (`--wf-surface`, `--wf-border`, `--wf-font-mono` para números y fechas, `--wf-space-*`). Cada tabla en un contenedor `role="region"` con nombre y `tabindex="0"` que se desplaza en horizontal solo si no cabe: la página nunca se desplaza en horizontal (excepción de tablas de WCAG 1.4.10).
4. `src/i18n/es.json`, `src/i18n/en.json`: claves `web.tab.usage`, `web.usage.*`.
5. `docs/design/DESIGN.md`: pestaña y ruta nuevas en «Arquitectura e interacción», fila «Consumo» en «Componentes y estados», tabla en el inventario y comportamiento compacto.
6. `README*`, `CHANGELOG.md`, `npm run build`.
   - Validación del incremento: `npm run typecheck`, `npm test`, `npm run check:dist`, `npm run test:e2e` (con el candado de CREW.md); capturas en claro, oscuro, 320 px y zoom 200 %; recorrido con teclado.

### Incremento 3 (opcional, D4-B o D4-A aprobada): Codex

1. Condiciones previas: comprobar en una sesión viva de Codex el `transcript_path` (extensión y si crece durante la sesión) y la semántica de `cached_input_tokens`; y, si hace falta `.zst`, que `zlib.zstdDecompressSync` existe en el Node mínimo del paquete (`engines >=22`, `package.json`) o subir ese mínimo con decisión del usuario.
2. `src/store/usage.ts`: rama `agent: "codex"` que lee `turn_context.payload.model` y `token_usage_record.payload.usage` (entrada = `input_tokens − cached_input_tokens`, caché leída = `cached_input_tokens`, caché escrita = `cache_write_input_tokens`, salida = `output_tokens`), deduplica por `payload.response_id`, y foco por las llamadas a `wf_set_status`/`wf_log` de Codex. Si el archivo es `.zst`, `zlib.zstdDecompressSync` (disponible en Node 24 de este PC; falta confirmar el mínimo `>=22` del paquete).
3. `plugin/hooks/codex-hooks.json`: registrar `SessionEnd` y devolver `test/codex.test.ts` a la paridad completa.
   - Validación: fixtures de Codex sintéticos y una sesión real de Codex con `WAYFINDER_HOME` temporal.

## Criterios de aceptación

- [ ] Tras un turno de Claude Code en un proyecto registrado, `projects/<slug>/usage/AAAA-MM.jsonl` tiene líneas con modelo, día, tarea o tipo de atribución y los cuatro contadores; el turno siguiente añade solo lo nuevo.
- [ ] Un mensaje repartido en varias líneas del transcript se cuenta una vez; `<synthetic>` no aparece.
- [ ] El consumo de subagentes aparece con su modelo.
- [ ] Con D1-A: dos sesiones en tareas distintas en curso a la vez atribuyen cada una a su tarea; sin foco y con varias en curso, «Compartido entre …»; sin ninguna en curso, «Sin tarea».
- [ ] Ningún texto de los mensajes, ruta ni ID de sesión aparece en `usage/` (prueba del canario).
- [ ] `git status --porcelain --untracked-files=all` en la carpeta de datos sale vacío tras escribir `usage/` (los commits ya van por rutas concretas, `src/store/git.ts:97-117`) y no se crea ningún commit por turno.
- [ ] Dos sesiones con dos tareas en curso y focos distintos, y Stop seguido de SessionEnd sobre el mismo transcript, no cuentan nada dos veces.
- [ ] Un transcript ausente, ilegible o con formato inesperado no cambia la salida de ningún hook ni lo hace fallar.
- [ ] Con `FORMAT` más nuevo, la recogida no escribe nada.
- [ ] Tiempo añadido medido en este PC y anotado en el PR: en un turno normal, ≤ 200 ms en Stop; con un transcript de 14 MB visto por primera vez, ≤ 1 s por ejecución (si no, se baja el tope de bytes); en SessionEnd, ≤ 1 s (su límite es 1,5 s).
- [ ] La pestaña «Consumo» muestra por modelo, por tarea y por día para el periodo elegido, con totales coherentes entre las tres tablas.
- [ ] Sin datos, el panel muestra el vacío; con error de lectura, el aviso con «Reintentar».
- [ ] La página no se desplaza en horizontal a 320 px ni con zoom al 200 %; las tablas se recorren con teclado; los títulos van de `h1` a `h2`; el cambio de periodo se anuncia en `role=status`; el contraste de cifras y cabeceras cumple AA en claro y oscuro (`test/contrast.test.ts` si usa tokens nuevos); las pruebas A11Y-1…8 siguen pasando.
- [ ] Un autorrefresco con la vista abierta no pierde el periodo elegido ni el foco.
- [ ] El total de tokens de una sesión de prueba queda a ±10 % del que muestra `/usage` para esa sesión; si no, la diferencia y su causa se anotan en el PR y se elevan antes de cerrar.

## Estrategia de validación

- **Pruebas específicas:** `test/usage.test.ts` (lector, deduplicación, cursores, línea a medias, archivo que encoge, subagentes, foco, compartido, sin tarea, canario, modelo no válido, formato nuevo); `test/hook.test.ts` (Stop y SessionEnd); `test/server.test.ts` (API); `e2e/usage.spec.ts` (vista, periodo, vacío, error, teclado, `lang="en"` en textos generados en inglés).
- **Validaciones amplias:** `npm run typecheck`, `npm test`, `npm run check:dist`, `npm run test:e2e`. `test/server.test.ts:139` falla en este PC por la IP de Tailscale (conocido, CREW.md).
- **Verificación funcional (skill `verificar`):** sesión real de Claude Code con el plugin local y `WAYFINDER_HOME` temporal (nunca `~/.wayfinder`), con un subagente y dos tareas en curso; web levantada en un puerto libre distinto de 4747; capturas.
- **Formato real:** antes de cerrar el incremento 1, `collectUsage` sobre copias temporales de 3 transcripts reales recientes (solo lectura de `~/.claude`; sin versionar nada de ellos) debe dar más de 0 mensajes y ninguna línea `assistant` sin `usage`; se anota la versión de Claude Code.
- **Seguridad y datos:** revisión con `auditar-seguridad-datos` del incremento 1 (lectura de transcripts, lista blanca, validación de `transcript_path`, límites de tamaño).
- **Accesibilidad:** `auditar-accesibilidad-front` del incremento 2 sobre la vista nueva.

## Riesgos y reversión

- **Formato del transcript cambia** (no es contrato; en Codex, explícitamente inestable). Mitigación: lector tolerante, fixtures, nota de estimación en el panel. Recuperación: el panel deja de crecer; arreglo en una versión nueva.
- **Latencia del hook Stop.** Mitigación: lectura incremental, prefiltro por texto antes de `JSON.parse`, tope de 16 MB por ejecución. Se mide antes de cerrar el incremento 1.
- **Doble conteo** (reescritura del transcript, carreras entre Stop y SessionEnd). Mitigación: cursores bajo `withLock`, claves recientes, saltar si el archivo encoge.
- **Atribución equivocada** (tokens de planificación antes de poner la tarea en curso; foco viejo). Mitigación: el panel muestra cómo se atribuyó (`via`) y separa «Compartido» y «Sin tarea».
- **Privacidad:** el hook lee un archivo que contiene la conversación. Mitigación: solo extrae campos de una lista blanca y el ID de las llamadas a Wayfinder; nada más se guarda; prueba del canario.
- **Pérdida del almacén** (fuera de git). Mitigación: entra en la copia de la carpeta entera (README); las líneas ilegibles se saltan, nunca se reescribe el archivo.
- **Reversión:** quitar la llamada de los hooks y la pestaña (revertir los PR). La carpeta `usage/` puede borrarse sin afectar a nada; las versiones anteriores la ignoran.

## Desacuerdos residuales

- Ninguno de mesa redonda (plan breve). La única tensión es D1: A es más útil con varias tareas en curso; B es más simple y no mira las llamadas a herramientas.

## Revisión ciega

- **Encargo literal:** a cada revisor, por separado, el cuerpo de `Subagentes/Revisor-ciego-plan.md` de `chino-base` y exactamente tres datos: (1) la ruta `Planes/2026-12-15-panel-de-consumo-de-tokens.md`; (2) la solicitud literal «me gustaria añadir un panel donde se pueda seguir un poco el consumo de tokens por modelo y en que tarea se ha ido»; (3) el foco. Además, la orden de trabajar en solo lectura y no abrir `~/.wayfinder`, `~/.claude` ni `~/.codex`. Modelo: Sonnet 5.5, en la máquina compartida. Una ronda.
- **Veredictos por ronda y foco:** v1 (a) «aguanta con cambios»; v1 (b) «aguanta con cambios». Ninguna P0 ni P1 queda sin incorporar, así que no hubo segunda ronda. Los cambios precisan el plan sin cambiar alcance ni comportamiento, por eso la versión sigue siendo v1.

| Ronda (versión) | Foco | Prioridad | Hallazgo | Resolución |
| --- | --- | --- | --- | --- |
| 1 (v1) | a | P0 | Añadir `SessionEnd` solo a `hooks.json` rompe la prueba de paridad `test/codex.test.ts:120-128`. | Incorporado. Incremento 1, paso 3: la prueba se cambia a propósito para excluir `SessionEnd`, y el incremento 3 la devuelve a la paridad. |
| 1 (v1) | a | P1 | No se decía si la lectura iba dentro del lock, cuyo TTL es de 10 s. | Incorporado. Se lee y agrega fuera del lock; dentro solo se relee el cursor, se guarda y se añade. El tope baja a 16 MB por ejecución. |
| 1 (v1) | a | P1 | No estaba claro dónde iba la llamada en `stop` respecto a `stop_hook_active` y `newer`, ni qué hacía `session-end` con `project`. | Incorporado (paso 2, con líneas). |
| 1 (v1) | a | P1 | No estaban definidas la firma de `collectUsage` ni el caso sin `session_id`. | Incorporado. |
| 1 (v1) | a | P1 | Los nombres y parámetros de `wf_set_status` y `wf_log` no estaban citados. | Incorporado (`src/mcp.ts:440-450`, `src/mcp.ts:508-517`). |
| 1 (v1) | a | P2 | Faltaban el esquema de los cursores y qué hacer si se corrompen. | Incorporado: esquema y política de no reiniciar a 0. |
| 1 (v1) | a | P2 | Un `.gitignore` con `*` se ignora a sí mismo. | Descartado como problema: es lo que se busca, que nada de `usage/` esté en git. Se añade el criterio `git status --untracked-files=all`. |
| 1 (v1) | a | P2 | No se decía cómo se comporta el autorrefresco con la vista nueva. | Incorporado (incremento 2 y un criterio). |
| 1 (v1) | a | P3 | `zstd` frente a `engines >=22`. | Incorporado como condición previa del incremento 3. |
| 1 (v1) | b | P1 | Faltaban pruebas de dos sesiones concurrentes y de Stop seguido de SessionEnd. | Incorporado (criterio y `test/usage.test.ts`). |
| 1 (v1) | b | P1 | D1-B no responde del todo a la petición, y no estaba claro adónde va el gasto anterior al primer foco. | Incorporado en D1. |
| 1 (v1) | b | P2 | Los umbrales de latencia y de diferencia con `/usage` no eran observables. | Incorporado: ≤ 200 ms, ≤ 1 s, ±10 %. |
| 1 (v1) | b | P2 | Un corte entre «añadir» y «guardar cursor» puede contar dos veces. | Incorporado: primero el cursor, dentro del lock; se prefiere perder un tramo. |
| 1 (v1) | b | P2 | No había ninguna comprobación con transcripts reales. | Incorporado en «Estrategia de validación», sobre copias temporales que no se versionan. |
| 1 (v1) | b | P2 | Faltaba una prueba de que `usage/` queda fuera de git. | Incorporado (criterio de `git status`). |
| 1 (v1) | b | P2 | El autorrefresco en cada Stop podía perder el estado de la vista. | Incorporado (criterio y e2e). |
| 1 (v1) | b | P3 | Faltaban el contraste y el anuncio del cambio de periodo. | Incorporado en los criterios. |
| 1 (v1) | b | P3 | La nota del panel debe decir que no cuenta Codex ni otros agentes. | Incorporado. |

## Nota v1.1 (ajuste visual no material, pedido por Chidev)

- **Petición (Chidev, 2026-12-15 14:37):** «Haz que se vea por colores para verlo visualmente más fácil».
- **Qué cambia:** la pestaña «Consumo» (incremento 2) añade una barra proporcional por fila con segmentos para entrada, salida, caché leída y caché escrita, una marca de color y forma por modelo y una leyenda visible. Solo CSS y HTML nativos; las tablas accesibles y las cifras no cambian y las barras son decorativas (`aria-hidden`). No cambia la API, los datos recogidos ni el alcance funcional.
- **Por qué no es material:** es presentación sobre los mismos datos. Matiza la decisión «tablas accesibles, sin gráficos» y la exclusión de gráficos del alcance: siguen sin librería de gráficos ni SVG, y el color nunca es la única vía (número en la celda, patrón en cada segmento, forma en cada marca). El plan sigue aprobado.
- **Dónde queda:** tokens `--wf-usage-*` y su justificación en `docs/design/DESIGN.md`; contraste ≥ 3:1 en los dos temas y orden de luminosidad en `test/contrast.test.ts`; comprobaciones en `e2e/usage.spec.ts`; línea en `CHANGELOG.md`.
- **Ampliación (Chidev, 2026-12-15 14:39): «Y barras de consumo».** Encima de las tablas, un gráfico de barras del consumo por día del periodo elegido, con cada barra apilada por modelo y los mismos colores, marcas y leyenda de modelo; la marca de modelo pasa también a «Por día». Para ello `GET /api/projects/<slug>/usage` añade `byDay[].models` (el desglose día × modelo, con la forma de `byTask[].models`); es un campo nuevo y los existentes no cambian. Sigue siendo solo CSS y HTML nativos, sin librería de gráficos ni SVG: el gráfico es `aria-hidden`, un resumen visible en texto (total, días con consumo y día de más consumo) lo describe y las cifras siguen en la tabla «Por día», donde cada día lista ahora sus modelos con marca, nombre y total. Con muchos días el gráfico se desplaza dentro de su propia región (con Tab y nombre solo cuando desborda) y la página no desborda a 320 px. Sin cambios en la recogida ni en el alcance funcional: sigue sin dinero ni Codex. Matiza de nuevo la exclusión de gráficos del alcance, ahora con barras apiladas hechas con `div`; el plan sigue aprobado.
