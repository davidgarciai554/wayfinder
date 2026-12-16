# Registro de cambios

Los cambios de Wayfinder que nota quien lo usa, agrupados por tema. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

La 1.0.0 es la primera versión publicada y etiquetada; las copias anteriores se distribuyeron con el número `0.1.0`. Entre paréntesis va la tarea de Wayfinder de cada cambio.

## [Sin publicar]

### Añadido

- Filtro «lista para empezar»: `wf_list` con `ready: true` y la casilla «Solo listas para empezar» del tablero muestran solo las tareas en `todo`, sin bloqueo manual y con todas sus dependencias hechas, ordenadas por prioridad y antigüedad. Una dependencia ilegible la impide; una inexistente no. Solo lee, sin cambios de formato (WAY-42).

## [1.2.0] - 2026-12-16

### Añadido

- Consumo de Capy en la pestaña «Consumo»: `wayfinder usage sync-capy --project <proyecto> --capy-project <código>` descarga el uso de modelos de un proyecto de Capy (API de uso, solo lectura, clave en `CAPY_API_KEY`) y lo guarda por modelo, día y tarea en `usage/capy/`; la tarea sale de los WAY-n del título del hilo. Es el único comando que usa la red. Ver «Consumo de Capy» en el [README en español](README.es.md). Verificado con una clave real de Capy; la clave solo se lee del entorno, nunca se guarda (CHI-102, #20).
- La pestaña «Consumo» gana un selector «Origen» (Todos, Claude Code, Capy) y, en «Todos», una etiqueta de texto por fila. `GET /api/projects/<proyecto>/usage` acepta `agent=all|claude|capy`; `byModel`, `byTask[].models` y `byDay[].models` añaden `agent` (con «Todos» un mismo modelo puede salir en dos filas, una por origen) y la respuesta añade `capySync`.

### Seguridad

- El detector de secretos reconoce las claves de la API de Capy (`capy_…`) (CHI-102).

### Documentación

- Guía de prueba de Codex en [docs/prueba-codex.md](docs/prueba-codex.md) y los README apuntan a la versión instalable (#19).

## [1.1.0] - 2026-12-15

### Añadido

- Plugin para Codex CLI, en versión preliminar: los hooks y el servidor MCP usan el comando global `wayfinder`. Ver «Uso desde Codex» en el [README en español](README.es.md) (WAY-7).
- Registro del consumo de tokens de Claude Code y sus subagentes por modelo, día y tarea, en los hooks Stop y SessionEnd. Solo guarda números, modelo, día e ID de tarea, fuera de git. Ver «Consumo de tokens» en el [README en español](README.es.md).

- Pestaña «Consumo» en la web, con tablas accesibles de tokens por modelo (entrada, salida, caché leída y caché escrita), por tarea y por día, y selector de periodo (7, 30, 90 días o todo). Nueva ruta de lectura `GET /api/projects/<proyecto>/usage?from&to`.
- La pestaña «Consumo» se lee por colores: una barra proporcional por fila con segmentos para entrada, salida, caché leída y caché escrita, una marca de color y forma por modelo y una leyenda. El número sigue en cada celda y los segmentos llevan además un patrón, para que se distingan en escala de grises y con daltonismo (v1.1 del plan, pedido por Chidev).
- La pestaña «Consumo» abre con un gráfico de barras del consumo por día, cada barra apilada por modelo con los colores y marcas de la leyenda; se desplaza dentro de su propia región si hay muchos días y un resumen en texto lo acompaña. «Por día» lista ahora los modelos de cada día con su marca. `GET /api/projects/<proyecto>/usage` añade `byDay[].models` (compatible: los campos actuales no cambian) (v1.1 del plan, pedido por Chidev).

### Cambiado

- El motivo del hook Stop empieza por `[wayfinder-stop]`. Si un agente lo reenvía como mensaje de la persona, ese turno no da órdenes ni borra las pendientes (WAY-7).

### Seguridad

- Ahora se deniega editar la carpeta de datos con `apply_patch` de Codex, como ya pasaba con Edit/Write (WAY-7).
- Una carpeta de datos configurada con un `${…}` sin expandir ya no crea una carpeta con ese nombre literal; se usa `~/.wayfinder` (WAY-7).

## [1.0.0] - 2026-11-26

### Si vienes de una copia anterior

- **Cómo actualizar:** sección «Actualizar el plugin» del [README en español](README.es.md) («Updating the plugin» en el [README en inglés](README.md)). La carpeta de datos (`~/.wayfinder`) no se toca.
- **Marca de formato:** las copias 0.1.0 instaladas antes de la marca `FORMAT` no la leen. Una sesión con una de esas copias puede seguir escribiendo en una carpeta de formato más nuevo; el aviso y el modo de solo lectura solo protegen desde la 1.0.0 (ver «Formato de los datos y actualizaciones» en el [README en español](README.es.md)).
- **Errores descartados:** un plugin anterior, sobre la misma carpeta de datos, los muestra como «ilegibles», sin borrarlos ni cambiarlos, hasta que lo actualices.
- **Bloqueos:** un plugin anterior conserva la clave `blocked` de una tarea, pero no muestra el bloqueo.
- **Historial:** las tareas creadas antes del historial no se migran; lo muestran vacío hasta su primer avance.
- **Tipos de error:** los errores sin tipo, incluidos los anteriores, aparecen como «Sin clasificar».

### Añadido

- Gestor de tareas en Markdown sobre un repositorio git sin remoto: línea de comandos, servidor MCP, hooks, web local, plugin de Claude Code, imagen Docker (WAY-1) y mensajes en español e inglés.
- Historial por tarea y bitácora del día enlazada, con `wf_log`, `wf_history` y `wf_search`.
- Registro de errores ligado a las tareas (`wf_error`), con detector de secretos.
- Instalación del plugin desde GitHub, y de la línea de comandos desde npm como `@chinorris/wayfinder` (WAY-31).
- Web desde otros dispositivos de tu red y alta guiada de un repositorio con «registra este proyecto» (WAY-6).
- Tipos de error, errores descartados y reapertura de tareas desde la web (WAY-8, WAY-9, WAY-12).
- Listado de errores con filtros, `wf_errors` (WAY-10), y cambio de la tarea de un error (WAY-11).
- Filtros de prioridad y texto en `wf_list` (WAY-16) y etiquetas en las tareas (WAY-14).
- Aprobación de varios IDs en una orden, dependencias entre tareas y varias tareas por mensaje (WAY-18, WAY-15, WAY-19).
- Aviso a Claude cuando falla un comando de compilación, pruebas o análisis (WAY-17).
- Bloqueo de una tarea con su motivo (WAY-13).
- Versión del formato de los datos (`FORMAT`) y modo de solo lectura ante datos más nuevos que el plugin (WAY-24).
- Este registro de cambios y la sección «Actualizar el plugin» del README (WAY-25).

### Cambiado

- Los listados de tareas usan dos procesos git en total, en lugar de dos por tarea (WAY-23).
- Un solo número de versión para el paquete y el plugin: `npm test` y `npm run check:dist` fallan si `package.json`, `package-lock.json` y `plugin.json` no coinciden (WAY-25).
- Las barreras de la clave de la web y de la carpeta de datos miran también las herramientas del navegador y de la terminal que llevan una dirección, código o un comando, y bloquean la clave escrita en `k=`. Siguen siendo de mejor esfuerzo (WAY-36).
- Los avisos de tareas y subagentes en segundo plano ya no cuentan como órdenes del chat ni borran la última orden; los mensajes de otra sesión sí cuentan. Una tarea programada todavía no se distingue de un mensaje tuyo (WAY-33).
- Para aprobar por chat basta «apruebo», sin ID, justo después de que Claude presente una única propuesta (WAY-33).
- El README pasa a estar en inglés (`README.md`) y en español (`README.es.md`), con secciones nuevas para desinstalar, hacer copia de seguridad y restaurar la carpeta de datos, y la lista de las 14 herramientas MCP. La línea de comandos se instala desde npm (WAY-31); `npm install -g github:…` sigue sin servir con npm 11.17 (WAY-29).

### Corregido

- La aprobación por chat acepta el ID en minúsculas y el verbo «apruebo».
- El aviso de dependencias abiertas sale con un único prefijo «Aviso:» (WAY-15).
