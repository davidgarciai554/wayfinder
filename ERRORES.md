# Registro de errores

## 2026-10-21 · El bundle ESM falla con «Dynamic require of "process" is not supported»

- **Contexto:** incremento 2 del plan `Planes/2026-10-21-wayfinder-mvp.md` (servidor MCP). Windows 11, Node 24.12.0, esbuild 0.28.2.
- **Reproducción:** `npm run build` y después `node plugin/dist/wayfinder.mjs mcp`. Los tests de integración MCP fallan con `SdkError: Connection closed`.
- **Salida observada:** `Error: Dynamic require of "process" is not supported` en `node_modules/yaml/dist/compose/composer.js` dentro del bundle.
- **Causa confirmada:** `yaml` se publica como CommonJS y hace `require('process')` en tiempo de ejecución. En un bundle con `format: 'esm'`, esbuild no puede resolver esos `require` dinámicos si no existe una función `require`. En el incremento 1 no apareció porque `init` no carga `yaml`.
- **Solución:** `scripts/build.mjs` añade en el banner `createRequire(import.meta.url)` para definir `require` dentro del bundle.
- **Archivos modificados:** `scripts/build.mjs`.
- **Validación:** `npm run build` y `node --test test/mcp.integration.test.ts` → 5/5. El servidor arranca y responde al cliente MCP real.

## 2026-10-21 · Tests de integración MCP colgados y `EPERM` al borrar la carpeta temporal

- **Contexto:** incremento 2, mismos tests.
- **Reproducción:** `node --test test/mcp.integration.test.ts` con la limpieza registrada antes que el cierre del cliente.
- **Salida observada:** `EPERM, Permission denied: \\?\C:\Users\...\Temp\wf-mcp-…` en `rmSync`. Además, el proceso de tests no terminaba porque los servidores hijos seguían vivos.
- **Causa confirmada:** el servidor MCP hijo tenía la carpeta temporal como directorio de trabajo y seguía vivo cuando se intentaba borrarla; en Windows no se puede borrar el directorio de trabajo de otro proceso.
- **Solución:** un único `t.after` que primero cierra los clientes (y con ellos los servidores) y después borra con `maxRetries`.
- **Archivos modificados:** `test/mcp.integration.test.ts`.
- **Validación:** la suite termina en ~4 s con 5/5.

## 2026-10-21 · El hook SessionStart no inyecta contexto: los valores por defecto de `userConfig` no llegan a los hooks

- **Contexto:** incremento 3, validación en una sesión real de Claude Code 2.1.306 con `claude -p --plugin-dir <copia del plugin>` en Windows 11.
- **Reproducción:** cargar el plugin sin valores de `userConfig` guardados y preguntar por el contexto de inicio. El hook `session-start` termina con estado 0 pero sin salida.
- **Salida observada:** con un hook de diagnóstico, las variables `CLAUDE_PLUGIN_OPTION_*` no existen (solo `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA` y `CLAUDE_PROJECT_DIR`), y `${user_config.home}` en los `args` de un hook falla con `Plugin option "home" isn't set`. En cambio, el MCP sí recibe el `default` a través de `${user_config.home}` en `.mcp.json`.
- **Causa confirmada:** Claude Code solo exporta y sustituye para los hooks las opciones que la persona ha guardado; los `default` del manifiesto no se aplican. El hook buscaba entonces `~/.wayfinder`, donde no estaba el proyecto.
- **Solución:** `hookEnv` (`src/hook.ts`), cuando no hay ni `WAYFINDER_*` ni `CLAUDE_PLUGIN_OPTION_*`, usa los `default` de `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json`, igual que el MCP.
- **Archivos modificados:** `src/hook.ts`, `test/hook.test.ts`, `plugin/dist/wayfinder.mjs`.
- **Validación:** test unitario de la caída a los valores del manifiesto; sesión real repetida: el contexto llega con las tareas y `language: es`, y con el valor por defecto `en` llega `language: en`. `npm test` con 54/54 en Node 22 y 24.

## 2026-10-21 · El banner de desconexión de la web estaba siempre visible

- **Contexto:** incremento 4, interfaz web (`web/styles.css`), pruebas e2e con Playwright.
- **Reproducción:** abrir `wayfinder serve` con conexión normal: el banner «Sin conexión con Wayfinder…» aparecía igualmente.
- **Salida observada:** el test «empty project…» falló con `strict mode violation: getByRole('alert') resolved to 2 elements`, uno de ellos `<div hidden="" id="banner" …>`. El test del banner pasaba sin probar nada, porque el banner ya estaba visible.
- **Causa confirmada:** `.banner { display: flex }` tiene más especificidad que la regla del navegador `[hidden] { display: none }`, así que el atributo `hidden` no ocultaba el elemento.
- **Solución:** regla global `[hidden] { display: none !important; }`. Los tests comprueban ahora que el banner está oculto con conexión y que aparece al abortar `/api/events`.
- **Archivos modificados:** `web/styles.css`, `e2e/read.spec.ts`.
- **Validación:** `npm run test:e2e` → 11/11.

## 2026-10-22 · El test e2e de la bitácora dependía de la fecha del día

- **Contexto:** incremento 5, al volver a ejecutar `npm run test:e2e` un día después del incremento 4.
- **Reproducción:** ejecutar la suite e2e en un día distinto de 2026-10-21.
- **Salida observada:** `log, screenshots (with viewer) and project pages` falla: el primer día de la bitácora es `2026-10-22` con «08:38 · WF-6» en lugar de la entrada «Implementado el filtro».
- **Causa confirmada:** `e2e/fixture-server.ts` pasaba un reloj fijo a `createTask` y `appendLog`, pero no a `setStatus` ni a `updateTask`; esos cambios de estado escriben marcas en la bitácora con la hora real, así que aparecía un día nuevo cada día. El 2026-10-21 coincidía por casualidad con el reloj fijo. No es un defecto del producto.
- **Solución:** el fixture pasa el mismo reloj fijo a todas las escrituras.
- **Archivos modificados:** `e2e/fixture-server.ts`.
- **Validación:** `npm run test:e2e` → 20/20.

## 2026-10-22 · La web no abre en http://127.0.0.1:4321: el puerto lo tenía otra aplicación (Astro)

- **Contexto:** prueba manual tuya tras el incremento 5, en Windows 11.
- **Reproducción:** con el servidor de desarrollo de Astro de otro proyecto escuchando en `0.0.0.0:4321` (es el puerto por defecto de Astro), abrir `http://127.0.0.1:4321/index.html?k=…`.
- **Salida observada:** sin Wayfinder arrancado, contesta la página de la otra aplicación. Con Wayfinder arrancado en 4321, Windows le deja abrir `127.0.0.1:4321` sin error, de modo que dos programas comparten el puerto y la misma dirección muestra uno u otro según cuál esté vivo. Además, `/index.html` daba 404 en Wayfinder (solo se servía `/`), y `~/.wayfinder` no existía, por lo que `serve` habría salido pidiendo `init`.
- **Causa confirmada:** el puerto por defecto de Wayfinder (4321) coincidía con el de Astro, y en Windows enlazar `127.0.0.1:<P>` no falla aunque otro proceso tenga `0.0.0.0:<P>`.
- **Solución:** puerto por defecto 4747; antes de escuchar, `serve` comprueba si algo ya responde en `127.0.0.1:<P>` y, si es así, sale con código 1 y el mensaje «El puerto <P> ya lo usa otra aplicación…» (también ante `EADDRINUSE`), parando watchers y temporizadores. `/index.html` se sirve igual que `/`, también con `?k=`.
- **Archivos modificados:** `src/server.ts`, `src/cli.ts`, `src/i18n/es.json`, `src/i18n/en.json`, `test/server.test.ts`, `dist/`, `plugin/dist/`.
- **Validación:** test unitario con un servidor ocupando `0.0.0.0:<P>` → `serve.portInUse`; `/index.html` → 200 y la clave por `/index.html?k=` → cookie. Bundle real: `serve --port 4321` con Astro activo → mensaje y código 1; `serve` sin opciones → `http://127.0.0.1:4747/?k=…` y `/index.html` → 200. `npm test` 71/71, `npm run test:e2e` 20/20 y `check:dist` correcto.

## 2026-10-22 · El hook Stop no pedía la bitácora si ese día había habido una aprobación o una pausa

- **Contexto:** incremento 7, prueba extremo a extremo con el plugin instalado (Claude Code 2.1.308, `claude -p` en un repositorio de demostración).
- **Reproducción:** aprobar por chat «aprueba DEM-1», pasar la tarea a `in-progress` y terminar la sesión sin `wf_log`.
- **Salida observada:** la sesión termina sin que el hook Stop bloquee. La bitácora del día solo contiene el registro automático `status: proposed -> todo` / `approved-via: chat`.
- **Causa confirmada:** `hasLogFor` solo comprobaba que existiera el archivo del día, y las transiciones con nota o marcas (aprobación por chat, pausas, descartes, `trivial`) escriben registros automáticos en ese archivo. El test existente esquivaba el caso: evaluaba «mañana» porque la nota ya había creado la bitácora de hoy.
- **Solución:** `hasLogFor` cuenta solo las entradas cuyo cuerpo no empieza por `status: <a> -> <b>`, es decir, las escritas con `wf_log`. Límite documentado en el código: una entrada de `wf_log` que empiece así se tomaría por automática.
- **Archivos modificados:** `src/store/log.ts`, `test/hook.test.ts`, `plugin/dist/`.
- **Validación:** test nuevo del mismo día (falla sin el cambio y pasa con él); `npm test` 74/74. En sesión real con el plugin instalado, el hook bloquea una vez y Claude escribe `wf_log`; si la persona pidió expresamente no escribir la bitácora, Claude lo respeta y no hay bucle.

## 2026-10-22 · El contexto de SessionStart podía pasar del tope de 4000 caracteres al truncar la lista

- **Contexto:** plan de bitácora e historial, incremento 4, al añadir la prueba de que el historial nunca desplaza la lista de tareas.
- **Reproducción:** un proyecto con unas 60 tareas pendientes de título largo y el hook `session-start` en inglés.
- **Salida observada:** `assert.ok(ctx.length <= 4000)` falla: el contexto mide 4009 caracteres.
- **Causa confirmada:** `sessionContext` cortaba en `MAX_CONTEXT - 40` y añadía el aviso «(list truncated; use wf_list for the full list)», que con el salto de línea mide 49 caracteres. Defecto previo al plan; la prueba antigua no tenía tantas tareas.
- **Solución:** se reserva exactamente la longitud del aviso traducido.
- **Archivos modificados:** `src/hook.ts`, `test/hook.test.ts`.
- **Validación:** la prueba nueva falla antes del cambio y pasa después; `node --test test/hook.test.ts` 12/12.

## 2026-10-22 · La página de bitácora mostraba el texto «null» al final

- **Contexto:** plan de bitácora e historial, incremento 5, revisión visual con capturas.
- **Reproducción:** abrir `#/<slug>/log` en un proyecto con 7 días de bitácora o menos (sin botón «Cargar días anteriores»).
- **Salida observada:** debajo del último día aparece la palabra «null».
- **Causa confirmada:** `renderLog` llamaba a `main.replaceChildren(head, list, more ? … : null)`, y `replaceChildren` convierte un `null` en un nodo de texto. Defecto previo al plan (presente en el incremento 4).
- **Solución:** solo se pasa el botón cuando existe.
- **Archivos modificados:** `web/app.js`, `e2e/history.spec.ts`.
- **Validación:** prueba e2e nueva (`main` no contiene «null»); `npm run test:e2e` 27/27; captura revisada.

## 2026-10-22 · Al abrir o cerrar una tarea la web parecía recargarse, y la URL podía quedarse en la tarea

- **Contexto:** detalle de tarea en modal (commit `f011764`), aviso del usuario en Chrome.
- **Reproducción:** en el tablero, abrir una tarea y cerrarla con Esc o con «×».
- **Salida observada:** el tablero se sustituía por «Cargando…» y se volvía a pintar entero al abrir y al cerrar. En la pestaña de automatización de Chrome (en segundo plano, `visibilityState: hidden`), el modal se cerraba pero la URL seguía en `#/<slug>/task/<ID>`.
- **Causa confirmada:** cada cambio de ruta entre tablero y tarea volvía a pintar la página completa. Además, la vuelta atrás dependía del evento `close` del `<dialog>`, que Chrome entregó tarde en la pestaña oculta. La bandera `closingByRoute` tampoco servía, porque ese evento es asíncrono.
- **Solución:** entre tablero y tarea del mismo proyecto se conserva el tablero y solo se abre o cierra el modal y se marca la tarjeta. Esc (evento `cancel`, inmediato) y «×» cambian de ruta directamente; el router cierra el modal; `close` queda como respaldo, con una guarda contra doble navegación.
- **Archivos modificados:** `web/app.js`, `e2e/history.spec.ts`.
- **Validación:** Chrome real (pestaña de automatización) con clic y teclas reales: tablero intacto (mismo nodo), URL de vuelta a `board`, foco en la tarjeta, con Esc y con «×». E2E nueva «no reload»; `npm run test:e2e` 29/29.

## 2026-10-22 · `EPERM` intermitente al crear el bloqueo con 20 procesos concurrentes

- **Contexto:** `npm test` tras el cambio anterior, Windows 11, Node 24.
- **Reproducción:** intermitente; `test/concurrency.test.ts` «20 concurrent processes create 20 distinct IDs».
- **Salida observada:** `Error: EPERM: operation not permitted, mkdir '…\home\.wayfinder.lock'` en `withLock` (`src/store/sync.ts`).
- **Causa (hipótesis muy probable, coherente con el comportamiento documentado de Windows):** un `mkdir` sobre un directorio que otro proceso está borrando devuelve `EPERM`; `withLock` solo trataba `EEXIST` como contención y abortaba la escritura.
- **Solución:** `withLock` trata `EPERM`, `EBUSY` y `EACCES` como contención (espera y reintenta hasta el tiempo límite), igual que ya hacía `writeFileAtomic`.
- **Archivos modificados:** `src/store/sync.ts`.
- **Validación:** `node --test test/concurrency.test.ts` 5 veces seguidas en verde; `npm test` completo. Al ser intermitente, no hay una reproducción determinista que demuestre la corrección.

## 2026-10-23 · E2E «create a task…» falla de forma intermitente: el mensaje de éxito ya se ha borrado

- **Contexto:** incremento 4 del plan `Planes/2026-10-23-registro-de-errores.md` (WAY-4). `npm run test:e2e` en Windows 11, Node 24.12.0.
- **Reproducción:** `npx playwright test e2e/write.spec.ts` varias veces. Falla en algunas ejecuciones, no en todas.
- **Salida observada:** `e2e/write.spec.ts:101` → `expect(locator('#flash')).toHaveText('Creada ESC-5 en «Por hacer».')` recibe `""`.
- **Causa (hipótesis muy probable, sin corregir):** carrera de tiempos en el propio test. El mensaje de éxito se borra a los 6 s (`flash` en `web/app.js`). El test, después de verlo, ejecuta tres llamadas síncronas a git y a disco (`commits()`, `lastSubject()`, `read()`) y luego espera 5,2 s más. Si esas llamadas tardan más de ~0,8 s, el mensaje ya no está.
- **Preexistente, no introducido por WAY-4:** en un worktree limpio de `HEAD` (7f9f6ec, sin los cambios de WAY-4) el mismo test falló 4 de 4 veces. Con los cambios de WAY-4 falló 2 de 4 ejecuciones.
- **Solución (2026-10-23, después de WAY-4):** el test mide el tiempo desde que aparece el mensaje y comprueba que sigue visible a los 5 s exactos (el requisito de `DESIGN.md` es «≥ 5 s»), con una espera máxima de 200 ms en esa comprobación. Antes contaba después de las llamadas a git. No cambia el producto.
- **Archivos modificados:** `e2e/write.spec.ts`.
- **Validación:** `npx playwright test e2e/write.spec.ts` 5 de 5 en verde (antes fallaba 2 de 4); `npm run test:e2e` completo 37/37 dos veces seguidas.

## 2026-10-23 · Regresión de WAY-4: al reabrir una tarea justo después de cerrarla, el modal se cierra solo

- **Contexto:** al intentar estabilizar la suite e2e tras WAY-4 (commit fdaa554). Windows 11, Chromium headless.
- **Reproducción:** `npx playwright test e2e/read.spec.ts -g "keyboard only: open a task" --repeat-each 10`. Abre la tarea con Enter, la cierra con el botón y vuelve a pulsar Enter enseguida.
- **Salida observada:** 5 de 10 fallan en `read.spec.ts:77` (`dialog` no visible). En el commit anterior a WAY-4 (7f9f6ec) pasan 10 de 10.
- **Causa confirmada (con un test de diagnóstico que registraba los eventos):** al cerrar, el router cierra el `<dialog>`, pero su evento `close` llega a veces después de que Enter haya vuelto a abrir la tarea (`hash board → foco en la tarjeta → hash task → close`). El respaldo de ese evento (`leaveTask`) veía la ruta de tarea y navegaba atrás, cerrando el modal recién abierto. La carrera existía en el diseño; los cambios de WAY-4 en el render alteraron los tiempos y la hicieron frecuente.
- **Solución:** `hideTask` marca los cierres hechos por el router (`closedByRouter`) y el respaldo `onTaskDialogClose` ignora el evento `close` que corresponde a esos cierres; solo navega cuando el diálogo lo ha cerrado el navegador por su cuenta. A diferencia del intento anterior (`closingByRoute`), la marca se consume en el propio evento, no de forma síncrona.
- **Archivos modificados:** `web/app.js`, `plugin/dist/web/app.js`.
- **Validación:** el mismo test con `--repeat-each 20`: 20/20. `npm run test:e2e` completo 37/37 dos veces seguidas; `npm test` 116/116; `npm run check:dist` en verde.

## 2026-11-11 · La aprobación por chat rechaza «apruebo way-5»: ID en minúsculas y verbo no reconocido

- **Contexto:** aprobación de WAY-5 desde el chat con el plugin instalado. Windows 11.
- **Reproducción:** escribir «apruebo way-5», llamar a `wf_review` y después a `wf_set_status` con `status: "todo"`, `user_requested: true` y la frase literal en `user_quote`.
- **Salida observada:** `chat.invalidQuote` («La cita de la petición debe contener WAY-5…»).
- **Causa confirmada:** `approveByChat` comprobaba la cita con `quote.includes(id)`, que distingue mayúsculas y además aceptaba «WAY-50» como si nombrara WAY-5. `extractOrders` (hook `UserPromptSubmit`) buscaba el ID con una expresión regular que también distinguía mayúsculas, y «apruebo» no estaba entre los verbos de aprobación, así que la orden tampoco se habría registrado.
- **Solución:** `extractOrders` busca el ID sin distinguir mayúsculas y lo guarda en forma canónica (`PREFIJO-N`) y reconoce «apruebo». `approveByChat` exige el ID completo en cualquier combinación de mayúsculas y minúsculas. Las protecciones de negación, pregunta, código y citas no cambian.
- **Archivos modificados:** `src/store/mentions.ts`, `src/store/approve.ts`, `test/chat.test.ts`, `plugin/dist/wayfinder.mjs`.
- **Validación:** `npm run typecheck` sin errores; `node --test test/chat.test.ts` 11/11 con casos nuevos («apruebo wf-12», «Aprueba Wf-12», cita «haz WF-10» rechazada para WF-1, aprobación completa en minúsculas); `npm test` 117/117; `npm run check:dist` coincide con un build limpio.
- **Resultado:** corregido en el repositorio. El plugin instalado mantiene la versión anterior hasta que se actualice. Registro en Wayfinder vinculado a WAY-5.

## 2026-11-11 · `test:docker` desfasado: espera 11 herramientas MCP desde que se añadió `wf_error`

- **Contexto:** incremento 4 de WAY-6 (plan `Planes/2026-11-11-instalacion-web-remota-y-alta-guiada.md` v3). Windows 11, Docker 29.9.2, imagen `wayfinder:dev` recién construida.
- **Reproducción:** `docker build -t wayfinder:dev .` y `npm run test:docker`.
- **Salida observada:** falla «MCP over stdio in a container…» con `AssertionError`: se esperaban 11 herramientas y hay 13.
- **Causa confirmada:** la prueba solo comprobaba el número de herramientas. Se quedó desfasada en `fdaa554` (`wf_error`, 12 herramientas): la última edición del archivo es anterior a ese commit y desde entonces no se había ejecutado `test:docker`. `wf_web` sube el total a 13. Es un fallo previo a WAY-6, que además añade una herramienta.
- **Solución:** la prueba compara la lista ordenada de nombres, como `test/mcp.integration.test.ts`, en lugar del número.
- **Archivos modificados:** `test/docker/image.docker.ts`.
- **Validación:** `npm run test:docker` → 5/5. También se adaptó la prueba al cambio de WAY-6: dentro del contenedor la web escucha en `0.0.0.0` y exige la clave también para leer, y la clave tiene el formato `<gen>.<secreto>`.
- **Resultado:** resuelto. Registrado en Wayfinder como error de WAY-6.
- **Recurrencia 2026-11-13 (WAY-1):** al revalidar la imagen con Docker 29.9.3, `test:docker` da 4/5: espera 13 herramientas y hay 14, porque `wf_errors` (WAY-10) se añadió solo a `test/mcp.integration.test.ts`. Causa de fondo: la lista estaba copiada en dos pruebas y `test:docker` no corre con `npm test`. Solución: una única lista `MCP_TOOLS` en `test/helpers.ts`, usada por las dos pruebas. Archivos: `test/helpers.ts`, `test/mcp.integration.test.ts`, `test/docker/image.docker.ts`. Validación: `npm run typecheck`, `npm run test:docker` 5/5 y `node --test test/mcp.integration.test.ts` 18/18.

## 2026-11-11 · El enlace para otros dispositivos pide la clave si se abre desde otra web (cookie `SameSite=Strict`)

- **Contexto:** incremento 5 de WAY-6 (plan `Planes/2026-11-11-instalacion-web-remota-y-alta-guiada.md` v3), revisión visual en el navegador integrado (Chromium). Windows 11. Servidor de vista previa con los datos e2e en `127.0.0.1` y en una IPv4 de la LAN.
- **Reproducción:** desde la página del PC (`127.0.0.1`), navegar con `location.href` al enlace remoto `http://<ip>:<puerto>/?k=<clave>`.
- **Salida observada:** página «Acceso a Wayfinder» con HTTP 401 y el aviso «Esta web necesita la clave de su enlace», aunque la clave era la vigente.
- **Causa confirmada:** la respuesta a `?k=` ponía la cookie con `SameSite=Strict` y redirigía (303) a `/`. Como la navegación empezaba en otro sitio, el navegador no enviaba la cookie en la redirección y el listener remoto respondía 401. Desde la barra de direcciones funcionaba; desde un chat o un correo, no.
- **Solución:** la cookie pasa a `SameSite=Lax`, que se envía en las navegaciones de nivel superior. Las escrituras siguen protegidas por la comprobación de Origin, el cuerpo solo JSON y la clave. Nueva prueba e2e que abre el enlace desde otra web.
- **Archivos modificados:** `src/server.ts`, `test/server.test.ts`, `e2e/access.spec.ts`.
- **Validación:** `npx playwright test e2e/access.spec.ts` (caso «abrir el enlace desde otra web»); `node --test test/server.test.ts` 18/18. En el navegador integrado, el móvil (390 px) muestra los proyectos. Suite completa: `npm test` 133/133, `npm run test:e2e` 41/41, `npm run test:docker` 5/5, `npm run check:dist` OK.
- **Resultado:** resuelto antes de publicar. Registrado en Wayfinder como error de WAY-6.

## 2026-11-12 · El enlace del móvil da «connection refused» cuando la web cae en un puerto distinto de 4747

- **Contexto:** WAY-6 (ERR-4 en Wayfinder). Sesión nueva de Claude Code con `webHost` en la IP de la LAN y perfil de red privado. Windows 11 con el cortafuegos activo y la regla del README «Wayfinder (Node) - red privada» (`-LocalPort 4747`).
- **Reproducción:** con otra sesión de Claude que ya tiene la web en red en el puerto 4747, decir «abre Wayfinder» en una segunda sesión y abrir en el móvil, en la misma wifi, el enlace para otros dispositivos.
- **Salida observada:** el móvil muestra «connection refused». El servidor escucha en la IP de la LAN y en `127.0.0.1` en el puerto 61772; la regla del cortafuegos solo cubre el 4747 y la acción de entrada por defecto es Block.
- **Causa confirmada:** la sesión anterior mantiene su web en el 4747. Por diseño (README: «se abre en otro puerto libre»), la segunda sesión escucha en un puerto aleatorio que la regla documentada no cubre, y `wf_web` no avisa de ello.
- **Solución:** cuando la web se abre en red en un puerto distinto de 4747, `wf_web` añade junto al enlace para otros dispositivos un aviso con los dos puertos. El aviso dice que la regla del cortafuegos del README solo abre el 4747, y cómo liberarlo: cerrar la otra web y volver a escribir «abre Wayfinder», o permitir también ese puerto. `status` repite el aviso. El README explica el caso. Se descartó una regla del cortafuegos sin puerto fijo porque abre más de lo necesario. Para salir del paso en esta ocasión se cerró la sesión que ocupaba el 4747.
- **Archivos modificados:** `src/mcp.ts`, `src/i18n/es.json`, `src/i18n/en.json`, `test/mcp.integration.test.ts`, `README.md`, `plugin/dist/wayfinder.mjs`.
- **Validación:** solución temporal comprobada. El 4747 lo tenía la sesión interactiva de prueba abierta con `wf-interactive.ps1`, y su proceso no se podía cerrar desde otra sesión («Acceso denegado»). Con esa sesión cerrada por la persona, la web se reabrió en el 4747 y el móvil carga el tablero. Corrección: nuevo test de integración con el 4747 ocupado (aviso en `start` y `status`, con el puerto real); `npm run typecheck` correcto, `npm test` 138/138 y `check:dist` correcto. Sin comprobar todavía en una sesión real con el plugin instalado, que sigue en la versión del commit `00ce54e`.

## 2026-11-13 · La aprobación por chat no reconoce varios IDs tras un solo verbo

- **Contexto:** aprobación por chat de tres propuestas en un único mensaje, con el plugin instalado. Windows 11, Claude Code 2.1.322. ERR-5 en Wayfinder, ligado a WAY-8.
- **Reproducción:** escribir «apruebo las tres tareas WAY-8, WAY-9 y WAY-12», llamar a `wf_review` de cada ID y después a `wf_set_status` con `status: "todo"` y `user_requested: true`. También falla el tercer ID de «aprueba WAY-8, WAY-9 y WAY-12».
- **Salida observada:** «No hay una orden explícita reciente para WAY-8 en el último mensaje» (igual para WAY-9 y WAY-12).
- **Causa confirmada:** `extractOrders` (`src/store/mentions.ts`) solo acepta un ID si un verbo de aprobación aparece como mucho `WINDOW = 3` palabras antes. «las tres tareas» deja el verbo a 4 palabras de WAY-8, y cada ID anterior de la lista («way» + número) consume palabras de la ventana del siguiente.
- **Solución:** (WAY-18, plan `Planes/2026-11-13-varios-ids-dependencias-y-varias-tareas.md` v1) `extractOrders` acepta una lista. El primer ID necesita un verbo de aprobación como mucho 3 palabras antes, contadas desde el ID anterior para que los IDs previos no llenen la ventana, y sin negación. Los IDs unidos solo por una coma, «y», «e» o «and» heredan su veredicto, y cualquier otra cosa corta la lista («pero», «luego», otro prefijo, un rango, un espacio). Con más de 10 IDs en un mensaje no se registra ninguna orden.
- **Archivos modificados:** `src/store/mentions.ts`, `test/chat.test.ts`, `README.md`, `plugin/skills/wayfinder/SKILL.md`, `plugin/dist/wayfinder.mjs`.
- **Validación:** `node --test test/chat.test.ts` 21/21, con las frases de ERR-5, los casos de no-orden de la lista, el tope y tres aprobaciones extremo a extremo; `npm test` 153/153; `npm run check:dist` correcto.
- **Resultado:** resuelto. El hook `prompt` usa el bundle nuevo desde el siguiente mensaje.

## 2026-11-13 · La ruta web de reapertura aprobaba una tarea que no estaba terminada ni descartada

- **Contexto:** implementación de WAY-12 (plan `Planes/2026-11-13-tipos-y-descarte-de-errores-y-reapertura-de-tareas.md` v1, incremento 3), antes de publicar nada. ERR-6 en Wayfinder.
- **Reproducción:** reabrir desde la web una propuesta descartada (pasa a `proposed`) y volver a llamar a `POST /api/projects/:slug/tasks/:id/reopen` sobre ella con su `expectedUpdated` y una nota.
- **Salida observada:** 200 en lugar de 409; la tarea pasaba de `proposed` a `todo`, es decir, quedaba aprobada.
- **Causa confirmada:** la ruta calculaba el destino con `reopenTarget(task) ?? 'todo'`. Para una tarea que no está `done` ni `discarded`, `reopenTarget` devuelve `null` y el valor por defecto convertía la reapertura en una aprobación web.
- **Solución:** sin valor por defecto: si no hay destino, la ruta responde 409 (`store.invalidTransition`) sin escribir. `setStatus` comprueba además, bajo el bloqueo, que el destino de una reapertura es exactamente `reopenTarget(task)`.
- **Archivos modificados:** `src/server.ts`, `src/store/tasks.ts`, `test/server.test.ts`.
- **Validación:** `node --test test/server.test.ts` (caso «an open task cannot be reopened» → 409) y `test/store.test.ts`; `npm run typecheck`.
- **Resultado:** resuelto antes de cerrar el incremento; nunca llegó al plugin instalado.

## 2026-11-13 · El aviso de dependencias abiertas sale con el prefijo «Aviso:» repetido

- **Contexto:** prueba de aceptación de los últimos cambios (WAY-8 a WAY-19) sobre un proyecto de demostración con una carpeta de datos temporal, usando `plugin/dist/wayfinder.mjs` por MCP. Windows 11, Node 24.12.0. ERR-8 en Wayfinder, ligado a WAY-15.
- **Reproducción:** `wf_update` de una tarea con `depends_on` apuntando a otra que está en `todo`, y después `wf_set_status` de la primera a `in-progress` (con plan, o con `trivial` y nota).
- **Salida observada:** `TIE-2 ahora está en in-progress.` seguido de `Aviso: Aviso: TIE-2 depende de tareas que aún no están hechas: TIE-1 [todo].` En inglés, `Warning: Warning: …`.
- **Causa confirmada:** el texto `store.dependenciesOpen` (`src/i18n/es.json` y `en.json`) ya empieza por «Aviso:» / «Warning:», y el MCP envuelve todos los avisos con `cli.warning` («Aviso: {message}») en `ok()` de `src/mcp.ts`. Los demás avisos no llevan prefijo propio. `test/store.test.ts` solo comprueba la clave del aviso, no el texto final.
- **Solución:** el texto `store.dependenciesOpen` ya no lleva prefijo propio en ninguno de los dos idiomas; el prefijo lo pone quien muestra el aviso (`cli.warning` en el MCP), como en el resto de avisos. Era un defecto de texto: el estado cambiaba bien y los datos no se veían afectados.
- **Archivos modificados:** `src/i18n/es.json`, `src/i18n/en.json`, `test/mcp.integration.test.ts`, `plugin/dist/wayfinder.mjs`.
- **Validación:** la prueba «WAY-15: wf_update sets and clears depends_on…» comprueba ahora el texto completo que devuelve `wf_set_status`; fallaba con el bundle anterior (`Warning: Warning: …`) y pasa con el nuevo. `npm run typecheck`, `npm test` (173/173) y `npm run check:dist` en verde. Repetida la demo en español contra el bundle reconstruido: `Aviso: TIE-2 depende de tareas que aún no están hechas: TIE-1 [todo].`, con 370 comprobaciones correctas y ninguna fallida. `npm run test:e2e` y `npm run test:docker` no se repitieron tras el cambio: la web no recibe este texto.
- **Resultado:** resuelto. El servidor MCP de una sesión ya abierta sigue con el texto antiguo hasta que se reinicie.

## 2026-11-16 · Desde una sesión en worktree, `wf_update` rechaza un plan que existe en el worktree

- **Contexto:** planificación de WAY-13 en una sesión de Claude Code Desktop que trabaja en un worktree del repositorio. El borrador del plan se escribió en `Planes/` dentro del worktree, sin commit. Windows 11. ERR-10 en Wayfinder, ligado a WAY-13.
- **Reproducción:** abrir una sesión en un worktree del repositorio registrado, crear `Planes/AAAA-MM-DD-nombre.md` solo en el worktree y llamar a `wf_update` con ese `plan`. `wf_project` con `action: "get"` muestra como `consumerRoot` el checkout principal.
- **Salida observada:** «El plan «Planes/2026-11-16-bloqueo-de-tareas-con-motivo.md» no existe en el proyecto.»
- **Causa (hipótesis):** el servidor MCP del plugin arranca con `CLAUDE_PROJECT_DIR` (o el directorio de trabajo) en la carpeta del proyecto, no en el worktree de la sesión. `resolveProject` toma `consumerRoot` de ahí y `makePlanExists` comprueba el archivo en esa carpeta (`src/store/resolve.ts`). No se ha podido ver el entorno real del proceso MCP. La misma comprobación se usa al pasar de `todo` a `in-progress`.
- **Investigación:** leído `src/store/resolve.ts`. `findRepoRoot` devolvería la raíz del worktree si recibiera su carpeta, así que el valor de partida es el que apunta al checkout principal.
- **Archivos modificados:** ninguno. Queda fuera del plan de WAY-13.
- **Validación:** ninguna: sin corregir.
- **Resultado:** abierto. Salida usada, por orden de la persona: copiar el plan al checkout principal como archivo sin seguimiento. Deja dos copias que pueden divergir, y hay que quitar la del checkout principal antes de integrar una rama que confirme ese mismo archivo.

## 2026-11-16 · `check:dist` falla tras integrar un bundle construido en un worktree

- **Contexto:** implementación de WAY-23 en un worktree de Claude Code Desktop (`.claude/worktrees/…`) sin `node_modules` propio: las dependencias se resuelven en el `node_modules` del checkout principal, tres carpetas más arriba. `npm test` y `npm run check:dist` pasaron en el worktree. Windows 11, Node 24.12. ERR-11 en Wayfinder, ligado a WAY-23.
- **Reproducción:** en un worktree sin `node_modules` propio, ejecutar `npm run build` y confirmar `plugin/dist/wayfinder.mjs`; llevar ese commit al checkout principal y ejecutar allí `npm run check:dist`.
- **Salida observada:** `plugin/dist/wayfinder.mjs: content differs from a fresh build`. El commit `dea4e73` cambiaba 580 líneas del bundle; 382 eran comentarios de ruta, de `// node_modules/yaml/…` a `// ../../../node_modules/yaml/…`.
- **Causa confirmada:** esbuild escribe en el bundle la ruta de cada módulo relativa a la carpeta desde la que se construye. Desde el worktree esa ruta sube tres niveles, así que el bundle sale distinto del que se obtiene en el checkout principal. `check:dist` compara con un build hecho en el mismo sitio: por eso pasa en el worktree y falla fuera.
- **Solución:** reconstruir con `npm run build` desde el checkout principal y confirmar ese `plugin/dist/wayfinder.mjs`. No se ha tocado `scripts/build.mjs`: un bundle que no dependa de la carpeta de construcción queda como mejora aparte.
- **Archivos modificados:** `plugin/dist/wayfinder.mjs`.
- **Validación:** en el checkout principal, `npm run check:dist` coincide con un build limpio y `npm test` pasa 191/191 con el bundle reconstruido. Frente a `2a8dbdf`, el bundle cambia 52 líneas y ningún comentario de ruta.
- **Resultado:** corregido. Mientras el build dependa de la carpeta, el bundle que se confirma hay que construirlo desde un checkout con su propio `node_modules`; desde un worktree, `check:dist` no detecta la diferencia.
- **Actualización 2026-11-25 (WAY-32):** corregido en `scripts/build.mjs`. El build fija `absWorkingDir` en la raíz del paquete y quita el prefijo `../` delante de `node_modules/` antes de escribir el bundle. La ruta salía en los comentarios y también en las claves de `__commonJS`, que solo identifican el módulo. Validación: una copia del repositorio en una carpeta anidada sin `node_modules` propio genera `dist/` y `plugin/dist/` idénticos byte a byte al build del worktree y al bundle confirmado. El mismo build con el `build.mjs` anterior difería (264 rutas con `../` delante de `node_modules/`). Construido desde `scripts/` como directorio de trabajo, sale igual. `npm run check:dist` pasa en los dos sitios. Ya no hace falta construir el bundle desde el checkout principal.

## 2026-11-17 · Dos specs e2e fallan si la web espera `/api/projects` antes de pintar al navegar

- **Contexto:** implementación de WAY-24 en un worktree, sin commit. Para refrescar el aviso de formato al navegar, el manejador de `hashchange` de `web/app.js` pasó a esperar `loadProjects()` antes de `render()`. Windows 11, Node 24.12, Playwright con un worker. ERR-12 en Wayfinder, ligado a WAY-24.
- **Reproducción:** con ese manejador (`await loadProjects(); await render();`), ejecutar `npm run test:e2e`.
- **Salida observada:** 2 fallos y 50 correctas. En `errors.spec.ts:10`, la pestaña «Errores» aún no tenía `aria-current` y el locator encontraba también una tarjeta del tablero anterior (`strict mode violation`). En `write.spec.ts:222`, tras Esc en el diálogo de reapertura, el botón «Reabrir» no recuperaba el foco.
- **Causa confirmada:** esperar la petición retrasaba el pintado de la navegación. La vista anterior seguía más tiempo en pantalla, y dos navegaciones seguidas pintaban dos veces el diálogo de la tarea, lo que reemplazaba el botón que tenía el foco. Además, con dos navegaciones muy seguidas, `keepBoard` conservaba el tablero con la escritura activada aunque la carpeta hubiera pasado a solo lectura.
- **Solución:** `hashchange` vuelve a pintar en el acto, como antes. `/api/projects` se pide en segundo plano y solo se repinta (con `keepFocus` y nunca sobre un formulario abierto) si cambia el modo de escritura. `paintFormat` marca `writeModeChanged` y `doRender` no conserva el tablero mientras esa marca esté activa.
- **Archivos modificados:** `web/app.js`.
- **Validación:** `npm run test:e2e` 52/52, incluidas `errors.spec.ts:10`, `write.spec.ts:222` y las cinco de `e2e/format.spec.ts`. `npm test` 205/205 y `npm run typecheck` en verde.
- **Resultado:** corregido antes de confirmar nada. La navegación de la web no debe esperar peticiones adicionales para pintar.

## 2026-11-25 · En el CI de Windows, `wf_attach` y el hook pre-tool rechazan rutas de la carpeta temporal

- **Contexto:** primer CI en GitHub Actions (WAY-26, PR #2), `windows-latest` con Node 22 y 24. En ChinorrisPC estas pruebas pasan.
- **Reproducción:** `npm test` en el runner con su `TEMP` por defecto (`C:\Users\RUNNER~1\AppData\Local\Temp`, nombre corto 8.3).
- **Salida observada:** 205/210 en los dos Node. Fallan «data from a newer format is read only…», «a task status from a newer version…», «pre-tool denies direct edits of WAYFINDER_HOME…», «wf_attach only copies real images…» y «WAY-24: the live MCP sees the data format change…», con `attach.symlink` («… is or goes through a symbolic link or junction») sobre rutas bajo `RUNNER~1`, o una aserción `false` en el hook pre-tool.
- **Causa (confirmada):** `src/store/attach.ts` comparaba `realpathSync.native(ruta)` con la ruta pedida para detectar enlaces; `realpath` expande los nombres cortos 8.3 (`RUNNER~1` → `runneradmin`), así que un archivo normal daba una ruta distinta y se tomaba por enlace. En `src/store/paths.ts`, `isWithin` canonicalizaba con `realpath` y, si la ruta aún no existía (el archivo que un Edit o Write va a crear), dejaba la ruta tal cual: un lado quedaba expandido y el otro en 8.3, y el hook pre-tool no reconocía rutas dentro de `WAYFINDER_HOME`. Afecta a cualquier usuario cuya ruta llegue en forma 8.3.
- **Reproducción en ChinorrisPC (2026-11-25):** `TEMP`/`TMP` apuntando al nombre corto de una carpeta de nombre largo (`…\Temp\WA42F6~1`) y `npm test`: fallan las mismas 5 pruebas que en el CI, con `attach.symlink` y la aserción del hook pre-tool.
- **Mitigación previa en el CI:** el workflow fijaba `TEMP` y `TMP` a `RUNNER_TEMP` (ruta larga). Se retira con la corrección.
- **Solución:** `attachCapture` ya no compara con la ruta real: recorre la ruta pedida segmento a segmento con `lstat` y rechaza cualquier enlace simbólico o junction (también en directorios intermedios); las comprobaciones de carpetas permitidas y denegadas siguen usando la ruta real. `isWithin` canonicaliza una ruta inexistente con la ruta real de su antecesor existente más cercano más el resto, de modo que los dos lados quedan en forma larga.
- **Archivos modificados:** `src/store/attach.ts`, `src/store/paths.ts`, `plugin/dist/wayfinder.mjs` (reconstruido), `test/store.test.ts` (prueba con ruta 8.3 real, que se salta con motivo si el volumen no tiene nombres 8.3), `.github/workflows/ci.yml` (sin el paso de `TEMP`/`TMP`).
- **Validación:** la prueba nueva falla con el código anterior (`attach.symlink` sobre `…\WA3B4E~1\shot.png`) y pasa con la corrección, incluido el rechazo de una junction real bajo la ruta 8.3. `npm test` con `TEMP` en 8.3 en ChinorrisPC: 209/211; los dos fallos son `test/server.test.ts:139` (169.254 de Tailscale, conocido) y un `ECONNRESET` intermitente en «errors: list and detail…», que pasa al repetir `test/server.test.ts` (25/26, solo falla la de 169.254). CI del PR sin el paso de `TEMP`.
- **Resultado:** resuelto.

## 2026-11-25 · La prueba WAY-23 de `test/server.test.ts` falla a veces con `ECONNRESET`

- **Contexto:** implementación de WAY-34/WAY-35 en un worktree de ChinorrisPC (Windows 11, Node 24.12, git 2.55). Mientras tanto, otros hilos ejecutaban pruebas en el mismo PC (los puertos 4555/4556 del e2e estaban ocupados).
- **Reproducción:** `node --test --test-name-pattern="WAY-23" test/server.test.ts` varias veces seguidas.
- **Salida observada:** `Error: read ECONNRESET` (`errno -4077`) en una de las peticiones `get`, tras 10–20 s. En la base sin cambios (5c5bae6) falló 1 de cada 4 ejecuciones y con el cambio de WAY-34/35 2 de cada 4 (una de ellas dentro de `npm test` completo); las ejecuciones correctas tardan entre 5 y 11 s.
- **Causa:** hipótesis, sin confirmar. La prueba crea 20 tareas (un commit de git cada una) con el PC cargado, y el socket de alguna petición se cierra antes de la respuesta. No depende de WAY-34/35: falla igual en la base.
- **Investigación:** comparación de base y cambio con la misma orden. No se ha investigado más porque queda fuera del alcance de WAY-34/35.
- **Archivos modificados:** ninguno.
- **Validación:** ninguna; queda abierto.
- **Resultado:** sin resolver. Si se repite en CI (WAY-26), hay que reproducirlo con el PC sin carga y revisar los tiempos de espera del servidor y del cliente `get`.
- **Recurrencia (2026-11-25, WAYF-8):** el mismo `ECONNRESET` en «errors: list and detail are read-only…» (otra prueba de `test/server.test.ts`) durante un `npm test` completo con `TEMP` en forma 8.3 y el PC cargado por otros hilos; al repetir `node --test test/server.test.ts` pasó. Sigue sin resolver.
- **Recurrencia (2026-11-25, WAYF-7, rama `fix/way-33-36-ordenes-y-clave`):** la prueba WAY-23 falló con `read ECONNRESET` en un `npm test` completo y en 1 de 2 ejecuciones aisladas, sobre la base 7ed1969, que aún no tenía la corrección de WAY-32 (`agent: false`). Tras rebasar sobre `origin/main` (f26d5c3, con la corrección), `npm test` completo pasó 223/223.
- **Actualización 2026-11-25 (WAYF-4, WAY-32):** causa confirmada y corregida en la entrada siguiente: el agente HTTP reutiliza un socket keep-alive que el servidor ya ha cerrado mientras el git síncrono bloquea el proceso; las peticiones de `test/server.test.ts` pasan a usar `agent: false`.

## 2026-11-25 · `npm test` en rojo en `test/server.test.ts`: segunda dirección en 169.254 y ECONNRESET en sockets reutilizados

- **Contexto:** ChinorrisPC, Windows 11, Node 24.12. Tailscale desconectado deja la interfaz con la IP link-local `169.254.83.107`. Varios hilos ejecutaban pruebas a la vez en el mismo PC, así que la máquina iba cargada. Detectado en la revisión WAYF-2.
- **Reproducción:** `npm test` completo en ese PC. También se reproduce con el archivo `test/server.test.ts` original de `5c5bae6`.
- **Salida observada:** (1) «a second address needs the key…» falla con `Error: timeout` 3 de 3 veces. (2) Con la IP corregida aparece otro fallo intermitente, «WAY-23: the task list flags…» (en una pasada fue la propia prueba de la segunda dirección): `Error: read ECONNRESET` a los 10–12 s. Falló en las 3 pasadas completas con la IP corregida y también en una pasada de la base sin cambios. Ejecutado solo, el archivo pasa 26/26.
- **Causa confirmada:** (1) la prueba tomaba la primera IPv4 no interna, que aquí es la link-local de Tailscale. La primera conexión a esa IP tarda unos 5 s y la prueba corta a 3 s. (2) El agente HTTP de Node 24 reutiliza conexiones keep-alive por defecto. Con trazas temporales (`reusedSocket`), la petición que falla reutiliza un socket que llevaba 20 s inactivo: `createTask` hace llamadas síncronas a git en el mismo proceso y bloquea el bucle de eventos más allá del keep-alive del servidor (5 s), así que el cliente escribe en una conexión que el servidor ya ha cerrado. Un intento aislado con `Atomics.wait` de 5,5 a 8 s no lo reprodujo; la traza de la pasada real sí lo muestra.
- **Solución:** solo en la prueba, sin cambiar el servidor. (1) Se descartan las direcciones 169.254/16 al elegir la segunda dirección; si no queda ninguna, la prueba se salta con el motivo. (2) Todos los `request()` de `test/server.test.ts` usan `agent: false`, con una conexión nueva por petición.
- **Archivos modificados:** `test/server.test.ts`.
- **Validación:** `npm test` completo 210/210, dos pasadas seguidas en ChinorrisPC; la prueba de la segunda dirección se ejecuta (no se salta) contra `192.168.68.50`. `npm run typecheck` en verde.
- **Resultado:** corregido.

## 2026-11-25 · `concurrency.test.ts` falla con `store.lockTimeout` en una pasada completa con el PC cargado

- **Contexto:** validación de WAY-32 (WAYF-4) tras rebasar sobre `main` (d0e21eb) en ChinorrisPC, Windows 11, Node 24.12. Mientras tanto, otros hilos ejecutaban pruebas en el mismo PC.
- **Reproducción:** `npm test` completo con el PC cargado. No se reproduce con el archivo solo.
- **Salida observada:** 211/212. Falla «20 concurrent progress entries and description edits lose nothing» a los 27,8 s con `WayfinderError: store.lockTimeout` (`src/store/sync.ts:70`, desde `logProgress` en `test/fixtures/worker.ts:14`).
- **Causa (hipótesis):** con la máquina cargada, 20 procesos que confirman cada uno con git no terminan de pasar por el candado dentro de `LOCK_TIMEOUT_MS` (20 s). No se ha medido cuánto tiempo pasa cada proceso con el candado tomado.
- **Investigación:** `node --test test/concurrency.test.ts` solo: 6/6 dos veces. La pasada completa siguiente da 212/212. El cambio de WAY-32 no toca `src/store`.
- **Recurrencia (2026-11-25, WAYF-9):** en la validación del PR #7 (WAY-40) tras rebasar sobre `d0e21eb`, con la suite en 230 s, fallan «20 concurrent processes create 20 distinct IDs and 20 commits» y «20 concurrent progress entries…» con `store.lockTimeout` a los 26-29 s. `node --test test/concurrency.test.ts` solo: 7/7 tres veces; la pasada completa siguiente da 214/214. Ninguna prueba ha visto un bloqueo huérfano con el archivo `owner` de WAY-40, aunque no se ha descartado del todo que influya.
- **Archivos modificados:** ninguno.
- **Validación:** ninguna; queda abierto.
- **Resultado:** sin resolver. Si se repite en el CI o sin carga, hay que medir cuánto tiempo se retiene el candado antes de decidir entre subir el tiempo de espera de la prueba o cambiar el candado.

## 2026-11-25 · `withLock` comprobaba el formato de datos antes de esperar el bloqueo, pero no después

- **Contexto:** hallazgo repetido en las revisiones automáticas de los PR #4, #5 y #6 sobre `withLock` (`src/store/sync.ts`, WAY-24). Windows 11, Node 24.
- **Reproducción:** con el bloqueo tomado por otro proceso, ese proceso escribe `FORMAT` = 2 y suelta el bloqueo; `withLock` lo toma y ejecuta la escritura. Prueba «a newer format written while waiting for the lock is refused under the lock, and the lock is released» en `test/format.test.ts`.
- **Salida observada:** antes de la corrección, `AssertionError [ERR_ASSERTION]: Missing expected exception.`: la escritura se hacía sobre datos de un formato más nuevo.
- **Causa (confirmada con la prueba):** `assertFormatWritable` solo se llamaba al entrar, antes del bucle de espera; lo que cambiara durante la espera no se volvía a mirar.
- **Solución:** repetir `assertFormatWritable` justo después de tomar el bloqueo, dentro del `try/finally`, para que el bloqueo se libere también cuando se rechaza. Se mantiene la comprobación de entrada para no esperar en vano.
- **Archivos modificados:** `src/store/sync.ts`, `test/format.test.ts`, `plugin/dist/wayfinder.mjs` (bundle).
- **Validación:** la prueba nueva falla sin el cambio y pasa con él; `node --test test/format.test.ts test/concurrency.test.ts` 14/14; `npm run typecheck`.
- **Resultado:** resuelto.

## 2026-11-25 · Bloqueo del almacén sin dueño: quien lo pierde por antigüedad borra el del nuevo titular (WAY-40)

- **Contexto:** hallazgo S27-8 (P3) de la auditoría WAY-27, tarea WAY-40 aprobada por el usuario. Windows 11, Node 24.
- **Reproducción:** el proceso A toma el bloqueo; su operación dura más que `LOCK_TTL_MS` (10 s, simulado envejeciendo el mtime del directorio); el proceso B lo da por huérfano, lo borra y lo toma; A termina y libera. Prueba «WAY-40: a process whose lock was taken as orphaned does not release the new holder's lock» en `test/concurrency.test.ts` (modo `hold` de `test/fixtures/worker.ts`).
- **Salida observada:** antes de la corrección, `AssertionError [ERR_ASSERTION]: the new holder keeps its lock`: A borraba el bloqueo de B y un tercer proceso podía entrar mientras B escribía.
- **Causa (confirmada con la prueba):** el bloqueo (`.wayfinder.lock`) no guardaba quién lo tomó, y `withLock` lo borraba siempre en su `finally`.
- **Solución:** cada titular deja un token propio (PID y bytes aleatorios) en `.wayfinder.lock/owner` y solo borra el bloqueo si aún lleva su token. Límite documentado en el código: leer el token y borrar son dos pasos, y una toma que caiga justo entre ambos no queda cubierta; cerrarlo exige un bloqueo del sistema operativo. Tampoco evita que A y B escriban a la vez cuando A supera los 10 s; eso queda fuera de esta corrección mínima.
- **Archivos modificados:** `src/store/sync.ts`, `test/concurrency.test.ts`, `test/fixtures/worker.ts`, `plugin/dist/wayfinder.mjs` (bundle).
- **Validación:** la prueba nueva falla sin el cambio y pasa con él; `node --test test/format.test.ts test/concurrency.test.ts` 15/15; `npm run typecheck`; `npm run check:dist`; `npm test` completo (ver PR).
- **Resultado:** resuelto en lo que pide WAY-40 (quien pierde el bloqueo no borra el del nuevo titular).

## 2026-11-25 · Desde un git worktree, `wf_update plan` busca el plan en el checkout principal (ERR-10)

- **Contexto:** ERR-10 del tablero de Wayfinder, registrado el 2026-11-16 en sesiones de WAY-13 y WAY-23 que trabajaban en worktrees de este repositorio. Windows 11, Node 24.
- **Reproducción:** repositorio con remoto `origin`, `git worktree add` de otra rama, `Planes/<plan>.md` solo en el worktree y el proyecto registrado como los reales: con `localPath` = checkout principal y sin `repo`. `resolveProject` con `CLAUDE_PROJECT_DIR` = worktree. Prueba «ERR-10: a session in a linked worktree…» en `test/resolve.test.ts`.
- **Salida observada:** sin `project`, `resolve.notRegistered`; con `project` explícito, `consumerRoot` = `localPath` (el checkout principal) y `makePlanExists` → `false`, es decir, «El plan … no existe en el proyecto», como en ERR-10.
- **Causa (confirmada con la reproducción; la hipótesis original era otra):** `consumerDir` sí resolvía el worktree. El fallo estaba en `matchProject` (`src/store/resolve.ts`): sin `repo` registrado solo compara `localPath` con la carpeta de la sesión, y un worktree vive en otra ruta, así que no casaba. Con `project` explícito, `resolveProject` caía entonces al `localPath` y el plan se buscaba en el checkout principal. Los hooks usan el mismo `matchProject`, así que en un worktree tampoco reconocían el proyecto.
- **Solución:** si ningún proyecto casa exactamente con la carpeta de la sesión, `matchProject` compara `localPath` con el checkout principal del worktree, que se obtiene leyendo `.git` → `gitdir` → `commondir` (sin ejecutar git, como `readOriginUrl`, que ahora comparte esa lectura). La coincidencia exacta va primero: un proyecto registrado para el propio worktree gana al del checkout principal (hallazgo de la revisión del PR #9). La comparación con el checkout principal sigue rutas reales (`isWithin` en los dos sentidos), porque git escribe la ruta larga y la registrada puede ser un nombre corto 8.3. `consumerRoot` sigue siendo la carpeta de la sesión, así que el plan se comprueba en el worktree. Límite documentado en el código: solo se reconoce la disposición habitual (`<principal>/.git`); un repositorio bare con worktrees no tiene checkout principal con el que comparar.
- **Recurrencia en el CI del PR #9:** la primera versión fallaba en `windows-latest` con `resolve.notRegistered`, porque el `TEMP` del runner es 8.3 (`C:\Users\RUNNER~1\…`) y la comparación textual no casaba con la ruta larga que escribe git. Reproducido en ChinorrisPC con `TEMP` en una carpeta 8.3 real (`…\Temp\WAF8E0~1`): falla antes y pasa después.
- **Archivos modificados:** `src/store/resolve.ts`, `test/resolve.test.ts` (nuevo), `plugin/dist/wayfinder.mjs` (bundle).
- **Validación:** `test/resolve.test.ts` usa un worktree real: la prueba principal falla sin el cambio (`resolve.notRegistered`) y pasa con él; la de los dos proyectos (en los dos órdenes de slug) falla con la primera versión y pasa con la final; las dos pasan con `TEMP` en 8.3. `npm run typecheck`; `npm test` 217/217; `npm run check:dist`.
- **Resultado:** resuelto. El registro ERR-10 del tablero del usuario no se ha tocado; cerrarlo es cosa suya.

## 2026-11-25 · La prueba ERR-4 de `mcp.integration` falla de forma intermitente cuando otro proceso usa el 4747 a la vez

- **Contexto:** hilo de WAY-37/38/39 en ChinorrisPC (Windows 11, Node 24.12.0), con otros hilos de la tripulación trabajando en el mismo PC.
- **Reproducción:** `node --test test/mcp.integration.test.ts` mientras otro proceso del mismo equipo toma y suelta `127.0.0.1:4747`. Sin esa coincidencia la prueba pasa.
- **Salida observada:** `✖ ERR-4: when 4747 is taken, the link for other devices comes with a firewall warning naming both ports` con `AssertionError [ERR_ASSERTION]: Wayfinder web opened (on this PC and on the network). Tell the person to open http://127.0.0.1:4747/ …`: la web se abrió en el 4747 aunque la prueba lo creía ocupado. La repetición inmediata pasó (25/25), y el `npm test` completo anterior también (216/216).
- **Causa (hipótesis, sin confirmar):** la prueba da el 4747 por ocupado también cuando su propio `listen` falla («if another Wayfinder already holds it»). Si otro proceso lo tenía en ese instante y lo soltó antes de `wf_web start`, la web obtiene el 4747 y la aserción `port !== '4747'` falla. Es una carrera con otro uso del puerto fijo, no un cambio de comportamiento del producto.
- **Solución o investigación:** ninguna en este cambio (fuera de alcance). Para endurecerla, la prueba podría fallar o saltarse con motivo si no consigue retener el puerto ella misma.
- **Archivos modificados:** ninguno (solo este registro).
- **Validación:** repetición de `node --test test/mcp.integration.test.ts` → 25/25.
- **Resultado:** sin resolver; intermitente y ajeno a WAY-37/38/39.

## 2026-11-25 · «Saltar al contenido» lleva a «No existe el proyecto «main»» (A11Y-1, WAY-28)

- **Contexto:** hallazgo A11Y-1 (P1) de la auditoría de accesibilidad WAY-28 (informe WAYF-12). Web, todas las vistas, es y en. Windows 11, Node 24.12.0, Chromium de Playwright 1.64.1.
- **Reproducción:** abrir `#/wayfinder/board` (o `#/errores/errors/ERR-1`), pulsar Tab (el foco va a «Saltar al contenido») y Enter. Prueba «A11Y-1: the skip link moves focus to the content and keeps the view» en `e2e/a11y.spec.ts`.
- **Salida observada:** `location.hash` pasa a `#main` y `main` muestra «No existe el proyecto «main»» (en: «Project "main" does not exist.»); desaparece la vista. Sin la corrección, la prueba nueva falla con `Expected: "#/wayfinder/board"` / `Received: "#main"`. La prueba anterior (`e2e/read.spec.ts`) solo comprobaba que el enlace recibía el foco.
- **Causa (confirmada):** el enlace es `<a href="#main">` y la web usa un router por hash: `parseHash` (`web/app.js`) toma `#main` como el slug de un proyecto.
- **Solución:** un manejador de `click` en el enlace hace `preventDefault()` y enfoca `main` (que ya tiene `tabindex="-1"`), sin cambiar el hash. El `href` se mantiene para que siga siendo un enlace.
- **Archivos modificados:** `web/app.js`, `e2e/a11y.spec.ts`, `plugin/dist/web/app.js` (bundle).
- **Validación:** la prueba nueva activa el enlace desde el tablero y desde el detalle de un error, en es y en: el hash no cambia, el foco está en `main`, el `h1` sigue en la página y el siguiente Tab va al primer control del contenido. Falla sin el cambio y pasa con él (2/2).
- **Resultado:** resuelto.

## 2026-11-26 · `npm install -g github:davidgarciai554/wayfinder` falla al preparar la dependencia git (WAY-29)

- **Contexto:** recorrido de aceptación de WAY-29 (documentación 1.0) en ChinorrisPC: Windows 11, Node 24.12.0, npm 11.17.0. El README indicaba ese comando para la línea de comandos sin el plugin.
- **Reproducción:** `npm install -g github:davidgarciai554/wayfinder`, con `--prefix` temporal y también sin él (con `APPDATA` temporal, para no tocar el npm global del usuario). `main` en bb0fdb5.
- **Salida observada:** `npm error git dep preparation failed` … `npm run build` … `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'esbuild' imported from …\git-clone…\scripts\build.mjs`.
- **Causa (hipótesis):** con `-g`, la instalación anidada que npm hace para preparar la dependencia git no deja las dependencias de desarrollo en la carpeta clonada antes de `prepare`. Sin `-g` funciona: `npm install github:davidgarciai554/wayfinder` en una carpeta vacía instala la 0.1.0 con `dist/` y `npx wayfinder --version` imprime `0.1.0`.
- **Solución:** solo documentación. README (inglés y español): clonar, `npm ci`, `npm pack` y `npm install -g .\davidgarciai554-wayfinder-0.1.0.tgz`; actualizar repitiendo esos pasos; desinstalar con `npm uninstall -g @davidgarciai554/wayfinder`. No se cambia `package.json`.
- **Archivos modificados:** `README.md`, `README.es.md`, `CHANGELOG.md`.
- **Validación:** con `APPDATA` temporal: `git clone`, `npm ci`, `npm pack` → `davidgarciai554-wayfinder-0.1.0.tgz`; `npm install -g` del archivo → `wayfinder --version` = `0.1.0`; `wayfinder init --lang en` crea la carpeta con `.git`, `FORMAT`, `config.json` y `projects`; `npm uninstall -g @davidgarciai554/wayfinder` → «removed 1 package». El npm global del usuario no cambia.
- **Resultado:** rodeado en la documentación; la instalación directa desde GitHub con `-g` sigue sin funcionar con npm 11.17.

## 2026-11-26 · Restaurar la carpeta de datos con `git clone` de un bundle marca todas las tareas como modificadas fuera de Wayfinder (WAY-29)

- **Contexto:** prueba de la copia de seguridad para el README de WAY-29. Windows 11, git de Git for Windows con `core.autocrlf=true` en la configuración del sistema.
- **Reproducción:** carpeta de datos temporal con un proyecto y una tarea; `git bundle create <archivo> --all`; `git clone <archivo> <carpeta>` y `git remote remove origin`; `wf_list`.
- **Salida observada:** `DEM-1 [proposed] … modified outside Wayfinder`. `git ls-files --eol` en el clon: `i/lf w/crlf`; en la carpeta original: `i/lf w/lf`. `git -c core.autocrlf=false status --porcelain` lista todos los archivos como `M`.
- **Causa (confirmada):** el clon escribe los archivos con CRLF por `core.autocrlf` del sistema, y Wayfinder los compara sin esa conversión. El clon además pierde `.state/` (fuera de git).
- **Solución:** el README solo recomienda copiar la carpeta entera con `Copy-Item -Recurse -Force` y desaconseja `git clone`/`git bundle`. Sin cambios de código.
- **Archivos modificados:** `README.md`, `README.es.md`.
- **Validación:** copia con `Copy-Item`, restauración con `Rename-Item` + `Copy-Item`: `git log` igual que el original, `.state` presente, `wf_list` sin la marca y `wf_create` escribe con normalidad.
- **Resultado:** rodeado en la documentación.

## 2026-11-26 · `npm publish --dry-run` del paquete con scope apunta a GitHub Packages en lugar de npmjs (WAY-31)

- **Contexto:** preparación de la publicación 1.0.0 en ChinorrisPC (Windows 11, npm 11.17.0). `package.json` declara `publishConfig.registry: https://registry.npmjs.org/`.
- **Reproducción:** `npm publish --dry-run` en la raíz del repositorio.
- **Salida observada:** `npm notice Publishing to https://npm.pkg.github.com/ with tag latest and public access (dry-run)`.
- **Causa (confirmada):** el `~/.npmrc` del usuario tiene `@davidgarciai554:registry = "https://npm.pkg.github.com/"`, y para un paquete con scope npm usa el registro del scope antes que `publishConfig.registry` (`npm config list` muestra los dos). El mismo ajuste haría que `npm install -g @davidgarciai554/wayfinder` busque en GitHub Packages en este PC.
- **Solución:** sin cambios de código. Publicar y comprobar con el registro del scope explícito: `npm publish --@davidgarciai554:registry=https://registry.npmjs.org/` (y lo mismo en `npm view`/`npm install` en este PC). Otra persona sin ese ajuste no se ve afectada.
- **Archivos modificados:** ninguno (solo este registro).
- **Validación:** `npm publish --dry-run --@davidgarciai554:registry=https://registry.npmjs.org/` → `Publishing to https://registry.npmjs.org/ … (dry-run)`; `npm view @davidgarciai554/wayfinder` en npmjs → 404 (nombre libre).
- **Resultado:** rodeado en los comandos de publicación; pendiente de que el usuario decida si conserva ese ajuste en su `~/.npmrc`.
- **Recurrencia (2026-11-26, publicación real):** con el registro explícito, `npm publish` respondió 404 «Scope not found»: el usuario de npm es `chinorris` y en npmjs no existe el scope `@davidgarciai554`. Por decisión del usuario (opción B), el paquete pasa a llamarse `@chinorris/wayfinder`. Ese scope no tiene registro propio en el `~/.npmrc`, así que va a registry.npmjs.org por defecto y ya no hace falta ninguna opción de registro. Archivos: `package.json`, `package-lock.json`, los dos README, `CHANGELOG.md`, `docs/aceptacion-1.0.md` y `scripts/acceptance.mjs`. Validación: `npm publish --dry-run --access public` → `Publishing to https://registry.npmjs.org/` y `+ @chinorris/wayfinder@1.0.0`.

## 2026-11-26 · En Codex los hooks del plugin con `args` no se ejecutan y el MCP del plugin no expande `${PLUGIN_ROOT}` (WAY-7)

- **Contexto:** paso 1 del plan `Planes/2026-11-26-wayfinder-en-codex-copilot-gemini-y-cursor.md` v1. Codex CLI 0.172.0 en Windows 11, con `CODEX_HOME` y `WAYFINDER_HOME` temporales y el marketplace local del repositorio (`codex plugin marketplace add <repo>`, `codex plugin add wayfinder@wayfinder`).
- **Reproducción:** con el plugin tal cual, `codex exec --dangerously-bypass-hook-trust "registra este proyecto"` en un repositorio git temporal.
- **Salida observada:** `WAYFINDER_HOME` no llega a crearse; ningún hook de `plugin/hooks/hooks.json` deja efecto. Con un hook de volcado, la entrada `"command": "node", "args": [...]` no se ejecuta, y la misma orden como cadena (`node "${PLUGIN_ROOT}/…" …`) sí. Codex sustituye `${PLUGIN_ROOT}` en los comandos de hooks, que corre con PowerShell (`%VAR%` no se expande). En los servidores MCP del plugin (`.mcp.json`, un `mcp.json` portable con `$schema` o el que apunte `.codex-plugin/plugin.json`), `${PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_ROOT}` y `${user_config.*}` llegan literales en `args` y en `env`. El MCP solo hereda unas pocas variables (hacen falta `env_vars`), y un `cwd` relativo se resuelve desde la raíz del plugin.
- **Causa (confirmada con la prueba):** Codex no admite `args` en hooks de comando, y no expande variables en la configuración MCP de un plugin.
- **Solución:** pendiente de decisión del usuario sobre cómo arranca el MCP en Codex (desviación del plan v1). La alternativa probada usa el binario global `wayfinder` de `npm install -g @chinorris/wayfinder`, tanto para el MCP (`command: "wayfinder"`, con cwd en el repositorio de la sesión) como para los hooks (`commandWindows: "wayfinder.cmd hook <evento>"`). Con ella se registró la orden «registra este proyecto». En el mismo paso, `getHome` ya ignora valores `${…}` sin expandir.
- **Archivos modificados:** `src/store/paths.ts`, `test/codex.test.ts`, `test/fixtures/hooks/codex/`.
- **Validación:** `node --test test/codex.test.ts test/hook.test.ts test/chat.test.ts test/i18n.test.ts` → 68/68.
- **Resultado:** sin resolver hasta la decisión sobre el MCP.
- **Actualización (2026-11-27, plan v2 aprobado, D6 = B):** `plugin/.codex-plugin/plugin.json` apunta a `plugin/hooks/codex-hooks.json` (`wayfinder hook <evento>` / `wayfinder.cmd hook <evento>`) y a `plugin/codex-mcp.json` (`wayfinder mcp` con `env_vars`). Validación con `CODEX_HOME` temporal y el paquete de la rama instalado con `npm install -g --prefix <temporal>`: `codex mcp list` muestra `wayfinder mcp` sin placeholders, la skill aparece en `codex debug prompt-input` y «registra este proyecto» queda registrada. Resultado: resuelto para Codex CLI 0.172.0 en Windows; el flujo completo queda pendiente de la prueba manual (`docs/prueba-codex.md`).


## 2026-12-15 · Una prueba que lanza el bundle falla con `session-end` porque `plugin/dist` estaba sin reconstruir

- **Contexto:** incremento 1 de `Planes/2026-12-15-panel-de-consumo-de-tokens.md` v1 (consumo de tokens), Windows 11, Node 24.12.
- **Reproducción:** añadir un evento a `HOOK_EVENTS` en `src/hook.ts` y ejecutar `node --test test/usage.test.ts` sin `npm run build`.
- **Salida observada:** la prueba «Stop and SessionEnd racing over the same transcript» recibe los códigos `[0, 2, 0]`: el `hook session-end` del bundle sale con 2 (evento desconocido).
- **Causa (confirmada):** `node --test` sobre un archivo no pasa por `pretest`, así que las pruebas que lanzan `plugin/dist/wayfinder.mjs` usan el bundle anterior al cambio.
- **Solución:** `npm run build` antes de ejecutar a mano una prueba que lance el bundle; `npm test` ya lo hace con `pretest`. No requiere cambios de código.
- **Archivos modificados:** ninguno por este error.
- **Validación:** tras `npm run build`, `node --test test/usage.test.ts test/codex.test.ts` → 24/24, y `npm test` → 257/257.
- **Resultado:** resuelto (error de procedimiento).

## 2026-12-15 · Con `claude -p --plugin-dir`, el MCP del plugin usa la carpeta de datos real aunque `WAYFINDER_HOME` sea temporal

- **Contexto:** verificación funcional del incremento 1 del consumo de tokens. Claude Code 2.1.332 en Windows 11, con `claude -p --plugin-dir <repo>/plugin` en un repositorio temporal y `WAYFINDER_HOME` apuntando a una carpeta temporal.
- **Reproducción:** una sesión headless en la que Claude llame a una herramienta `wf_*` (en la prueba, `wf_log` sin que se lo pidieran).
- **Salida observada:** los hooks usan la carpeta temporal (`WAYFINDER_HOME` gana en `hookEnv`), pero `wf_log` respondió «Este repositorio no está registrado en Wayfinder»: el servidor MCP del plugin recibe `WAYFINDER_HOME=${user_config.home}` desde `plugin/.mcp.json`, cuyo valor por defecto es la carpeta real. No se escribió nada en ella: el repositorio temporal no estaba registrado allí, y `git status` de la carpeta real siguió limpio, con su último commit anterior a la prueba.
- **Causa (confirmada por la configuración y la respuesta):** el `env` de `.mcp.json` sustituye a la variable de entorno del proceso; es la misma diferencia entre hooks y MCP que la entrada de 2026-10-21 sobre los valores por defecto de `userConfig`.
- **Solución:** en verificaciones con una sesión real, no pedir ni permitir herramientas `wf_*` salvo que la opción `home` del plugin apunte a la carpeta temporal. El consumo se verificó con turnos sin herramientas de Wayfinder; el foco por `wf_set_status`/`wf_log` se cubre con fixtures y con la forma de las llamadas reales (nombres e IDs) en transcripts existentes.
- **Archivos modificados:** ninguno.
- **Validación:** `git -C ~/.wayfinder status --porcelain` vacío y último commit a las 14:14, anterior a la sesión de prueba (14:45).
- **Resultado:** sin cambio de código; riesgo de procedimiento documentado.

## 2026-12-15 · Una captura contra `e2e/fixture-server.ts` arrancado a mano falla con `ERR_CONNECTION_REFUSED` (consumo de Capy, CHI-102)

- **Contexto:** hilo WAYF-29, Windows 11, Node 24.12. Para sacar capturas de la pestaña «Consumo» se arrancó `WAYFINDER_LANG=es node e2e/fixture-server.ts` (primero con `&` de bash, después como proceso desacoplado) y a los 3-6 s se lanzó un script de Playwright contra `http://127.0.0.1:4555`.
- **Reproducción:** arrancar el servidor de pruebas y navegar a la página antes de que termine de sembrar los datos.
- **Salida observada:** `page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:4555/#/consumo-capy/usage`. Con `&` de bash en esta shell, además, el proceso ni llegó a vivir (el log quedó vacío).
- **Causa (confirmada):** el servidor solo escucha después de sembrar el proyecto de pruebas (muchos `git commit` de la fixture), y eso tarda bastante más que unos segundos; no es un fallo del código.
- **Solución:** arrancarlo como proceso desacoplado (`execution: detached`) y sondear `GET /api/projects` hasta que responda 200 antes de abrir el navegador; `npx playwright test` ya lo espera con `webServer.url`. Pararlo por su operación, no con `pkill`, y soltar el candado de e2e.
- **Archivos modificados:** ninguno por este error.
- **Validación:** con el sondeo, las tres capturas se generaron (`usage-todos-1280`, `usage-capy-1280`, `usage-todos-320`).
- **Resultado:** resuelto (error de procedimiento).

## 2026-12-16 · `sync-capy` contaba la caché dos veces: `inputTokens` de la API ya la incluye (consumo de Capy, CHI-102)

- **Contexto:** prueba D5 real del Captain (2026-12-16, clave `read_only` de WAYF, commit b7ae313), WAYF-28, día 2026-12-15. #20.
- **Reproducción:** `usage sync-capy` con clave real y leer el día con `readUsage`.
- **Salida observada:** el día dio `in` 101.144.892 con caché leída 98.767.737 y escrita 2.189.950. La API devolvió `inputTokens` 3.474.448, `cacheReadTokens` 3.299.285, `cacheWriteTokens` 175.083 y `outputTokens` 49.443; la interfaz de Capy dice uncached 80, cache_read 3.299.285, cache_write 175.083, output 49.443, reasoning 13.727.
- **Causa (confirmada):** el plan v1 suponía (hipótesis V1) que `inputTokens` era la entrada sin caché y se guardaba tal cual; 80 + 3.299.285 + 175.083 = 3.474.448 exacto. `outputTokens` no incluye el razonamiento y la API no lo da.
- **Solución:** `in = max(0, inputTokens - cacheReadTokens - cacheWriteTokens)` por fila en `src/store/capy-usage.ts`; `out`, `cacheRead` y `cacheWrite` sin cambios. Pruebas con las cifras reales (80 / 49.443 / 3.299.285 / 175.083) y con resta negativa; las fixtures de la API ahora incluyen la caché en `inputTokens`.
- **Archivos modificados:** `src/store/capy-usage.ts`, `test/capy-usage.test.ts`, `test/fixtures/capy/stub-fetch.mjs`, `plugin/dist/wayfinder.mjs`, `Planes/2026-12-15-consumo-de-capy.md` (v1.1), `README.md`, `README.es.md`.
- **Validación:** `npm test` 280/280, `npm run typecheck` y `npm run check:dist` correctos. Pendiente: repetir la sincronización con clave real (la hace el Captain).
- **Resultado:** corregido en código; verificación con clave pendiente.

## 2026-12-16 · E2E intermitentes bajo carga: total de `usage.spec.ts:255`, captura de `format.spec.ts:127` y el fixture que no arranca en 60 s (WAY-41, ERR-13)

- **Contexto:** WAY-41 en ChinorrisPC (Windows, Node 24, un worker). `usage.spec.ts` falló una vez en el CI de #21 con Node 24 (ERR-13).
- **Reproducción:** (1) saturando todos los núcleos con bucles de Node, `npx playwright test e2e/usage.spec.ts -g "source: both sources" --repeat-each=30` falló 1 de 60 en la línea 255. (2) Con la misma carga, `--repeat-each=20` de `usage`, `format` y `read` falló 1 de 980, en `format.spec.ts:127`. Sin carga no falló nada en 20 repeticiones (salvo el punto 4).
- **Salida observada:** (1) `Expected: "1.000"  Received: "500"` en `expect(await totalOf(page, 'model')).toBe(nf.format(1000))`. (2) `getByRole('heading', { name: /^Otros estados/ })` no encontrado en 5 s; la instantánea muestra `main` con «Cargando…» y el aviso ya pintado; en la traza `/api/projects/formato/tasks` quedó sin respuesta, y `/api/projects` tardaba ~700 ms por petición.
- **Causa confirmada:** (1) `totalOf` devolvía `innerText()` en el acto: tras `selectOption` el cambio se repinta de forma asíncrona y se leía el total anterior; las otras comprobaciones del test sí esperaban, esta no. (2) con la CPU saturada la petición de tareas tarda más de los 5 s por defecto de `expect`; no es un fallo de la web (la petición responde en 2,8 s como mucho en las demás pasadas). (3) Aparte: el último test de `usage.spec.ts` («a refresh with the page open…») añade `claude-live-test` al fixture y no lo deshacía; con `--repeat-each` contaminaba las repeticiones siguientes (190 fallos de 980; en una pasada normal es el último test y no se nota). (4) El fixture tarda ~50 s en arrancar en este PC y `playwright.config.ts` da 60 s de margen: con `webServer` lento falla con «Timed out waiting 60000ms from config.webServer». No se ha tocado la configuración; se usó una copia local sin versionar con 240 s.
- **Solución:** `totalOf` devuelve el locator y todas las comprobaciones usan `toHaveText` (con espera); el test de refresco restaura el archivo de uso en un `finally`; en la captura de `format.spec.ts` la espera del encabezado «Otros estados» tiene 20 s y el test 120 s. No se debilita ninguna comprobación ni se toca la web.
- **No reproducido:** `read.spec.ts:180` (`html lang`): 0 fallos en 40+ repeticiones (con y sin carga). Ya usa `toHaveAttribute`, que reintenta; no se ha cambiado.
- **Archivos modificados:** `e2e/usage.spec.ts`, `e2e/format.spec.ts`, `ERRORES.md`.
- **Validación:** con los arreglos y la CPU saturada: `usage` 20/20 (con `format`/`read` en la misma pasada, 979/980 antes del arreglo de `format`), y después `format` + `read` 380/380 con 20 repeticiones. Sin carga: `npm test` 280/280, `npm run typecheck` correcto y `npm run test:e2e` completo 98/98.
