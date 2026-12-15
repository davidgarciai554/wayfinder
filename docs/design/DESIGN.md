# Diseño: web local de Wayfinder (`wayfinder serve`)

> Estado: aprobado
>
> Este documento es la fuente de verdad de diseño para la web local de Wayfinder. Debe leerse antes de modificar su interfaz (`web/`).

## Propósito y alcance
- **Producto o área:** web local de Wayfinder, servida por `wayfinder serve` en `127.0.0.1` o desde la imagen Docker.
- **Objetivo de la interfaz:** ver el estado de los proyectos que Claude Code mantiene. En el incremento 5 se suma crear tareas y aprobar o descartar ideas.
- **Persona, contexto y plataforma:** una sola persona, en Windows 11 con un navegador de escritorio. Sobre todo mira; a veces decide sobre propuestas.
  - Desde el plan `Planes/2026-11-11-instalacion-web-remota-y-alta-guiada.md` (v3), también la consulta y decide desde el móvil u otro equipo de su red o de Tailscale.
  - El móvil y la tablet pasan de "no romperse" a ser plataformas de uso, con objetivos táctiles de 44 px por debajo de 1100 px.
- **Trabajo principal:** saber de un vistazo qué está en curso, qué falta y qué propuestas esperan una decisión.
- **Incluido:**
  - incremento 4: tablero, detalle de tarea, bitácora, capturas y página del proyecto, con autorefresco;
  - incremento 5: crear tarea, aprobar y descartar con confirmación;
  - registro de errores (plan `Planes/2026-10-23-registro-de-errores.md`): pestaña «Errores», sin acciones de escritura sobre errores, con su detalle, y la lista de errores dentro de cada tarea;
  - consumo de tokens (plan `Planes/2026-12-15-panel-de-consumo-de-tokens.md` v1, incremento 2): pestaña «Consumo» de solo lectura con tablas por modelo, por tarea y por día, sin dinero; v1.1 añade color: una barra proporcional por fila, una marca por modelo y un gráfico de barras por día apilado por modelo, solo con CSS y HTML nativos, sin librería de gráficos;
  - tipos de error (plan `Planes/2026-11-13-tipos-y-descarte-de-errores-y-reapertura-de-tareas.md` v1): cada estado de la pestaña «Errores» se divide en secciones por tipo, y los errores descartados tienen su propio grupo;
  - web por sesión (plan `Planes/2026-11-11-instalacion-web-remota-y-alta-guiada.md` v3):
    - página de acceso cuando falta la clave, ha caducado o es incorrecta;
    - panel «Abrir en otro dispositivo», solo en este PC;
    - enlace «Activar la escritura en este PC»;
    - mensajes que distinguen «sin conexión» de «sin acceso».
- **Excluido:** edición libre de tareas, búsqueda (la memoria se consulta con `wf_search` desde Claude; plan `Planes/2026-10-22-bitacora-enlazada-e-historial.md`), arrastrar como única vía, varios usuarios, selector manual de tema.
- **Señal observable de éxito:** abrir la web y, sin desplazarse en una pantalla de 1440 px, ver las propuestas sin aprobar y las tareas en curso. Todo el flujo se puede completar con teclado.

## Entrada y referencias
### Petición original
- **Resumen fiel:** web local con kanban por proyecto, vista de tarea renderizada, bitácora, galería de capturas, aprobación o descarte de ideas y creación de tareas, que se refresca sola. Requisitos de accesibilidad del plan `Planes/2026-10-21-wayfinder-mvp.md` (v3). Más tarde, el usuario pidió "una paleta de colores parecida a la de la web de Claude".

### Referencias examinadas
| Fuente | Tipo | Observado | Inferido | Decisión adoptada o descartada | Limitación |
| --- | --- | --- | --- | --- | --- |
| Paleta de marca de Claude, referencia `brand-colors.md` del tipo de lienzo Design | Documento de colores | Marfil `#FAF9F5`, pizarra `#141413`, arcilla `#D97757`, escala de grises cálidos de 21 pasos, azul de acción `#2A78D6`, bordes derivados de la pizarra | Calidez y un único acento sostienen la identidad | **Adoptado:** marfil, pizarra, grises cálidos y arcilla como único acento; serifa en los títulos. **Descartado:** logotipo, fuentes propias de Anthropic y cualquier marca o texto de Claude | Las fuentes de Anthropic no están instaladas; se usan Georgia y Segoe UI |
| Plan v3 | Requisitos | Criterios de accesibilidad, estados, CSP estricta, sin build | — | Adoptados como restricciones | — |

### Exploración visual
| Artifact, enlace o versión | Dirección evaluada | Decisión extraída | Estado |
| --- | --- | --- | --- |
| https://claude.ai/artifact/1REgJeY3TUesVRvp2iJoWe, v7 | "Instrumental y tranquila", papel gris y acento azul tinta | Estructura, estados y componentes | Sustituida por v8 |
| Mismo lienzo, v8 ("Paleta inspirada en Claude") | Marfil, pizarra y arcilla; serifa en títulos; seis tableros (paleta, tablero claro y oscuro, detalle, móvil, diálogos) | Dirección completa | **Aprobada** por el usuario el 2026-10-21 |

## Dirección de diseño aprobada
- **Idea rectora:** una herramienta de consulta cálida y tranquila. Los datos mandan, la decoración no.
- **Personalidad y tono:** sereno, legible y preciso. Textos breves en el idioma configurado.
- **Densidad de información:** media-alta. Tarjetas compactas con el ID, la prioridad y la fecha en monoespaciada.
- **Principio de composición:** columnas de estado como listas; el detalle de la tarea se abre en un modal sobre el tablero (decisión del usuario, 2026-10-22).
- **Dirección que se evita:** bento, gradientes, cristal, sombras decorativas, hero, métricas inventadas y emojis.
- **Riesgo visual deliberado:** la serifa en los títulos dentro de una herramienta. Da carácter y separa jerarquías sin añadir color.

## Arquitectura e interacción
- **Navegación y orientación:**
  - barra superior con «Wayfinder», selector de proyecto (`<select>`) y pestañas **Tablero · Bitácora · Errores · Consumo · Capturas · Proyecto** (`<nav>`, con `aria-current`);
  - rutas por hash, con segmentos fijos en inglés que no dependen del idioma configurado: `#/<slug>/board`, `#/<slug>/task/<ID>`, `#/<slug>/log`, `#/<slug>/errors`, `#/<slug>/errors/<ERR-n>`, `#/<slug>/usage`, `#/<slug>/assets`, `#/<slug>/project`;
  - el botón de atrás funciona.
- **Inicio:** con un proyecto se abre su tablero; con varios, una lista de proyectos con contadores por estado.
- **Jerarquía de contenidos:**
  - el nombre del proyecto es el `h1` de la página;
  - las columnas son `h2` con recuento;
  - en el detalle, el título de la tarea es el encabezado principal del modal (`h1`), con «Descripción», «Historial» y «Errores (n)» como `h2`;
  - en «Errores», el `h1` es «Errores» y «Abiertos», «Resueltos» y «Descartados» son `h2` con recuento (y «Otros estados» solo si un error tiene un estado que esta versión no conoce); dentro de cada uno, un `h3` por tipo de error con recuento (Compilación, Pruebas, Análisis, Ejecución, Comportamiento, Entorno, en ese orden, y «Sin clasificar» al final), solo para los tipos con errores; en el detalle de un error, su título es el `h1` y cada campo es un `h2`;
  - en «Consumo», el `h1` es «Consumo» y «Por modelo», «Por tarea» y «Por día» son `h2`, cada uno con su tabla. El título del gráfico es un `<p>`, no un `h2`.
- **Flujo principal:** abrir el tablero → ver las columnas → abrir una tarea → volver.
- **Flujo de errores:** el detalle de un error es una página, no un modal (no se apilan dos diálogos y el registro puede ser largo). Desde la tarea se abre el error (el modal se cierra) y «Atrás» vuelve a la tarea con el foco en el enlace del error. Desde el error se abre su tarea como modal; Esc o «Cerrar» vuelven al error con el foco en el enlace de la tarea.
- **Acciones:**
  - incremento 4: el enlace a la tarea, «Mostrar descartadas» y «Ver todas las hechas»;
  - incremento 5: «Nueva tarea» como acción principal, y «Aprobar» y «Descartar» en las propuestas;
  - WAY-12: «Reabrir» en las tareas hechas y descartadas (tarjeta y detalle), solo con la escritura activada. Vuelven a «Por hacer», o a «Propuestas» si nadie las aprobó.
- **Dependencias (WAY-15, plan `Planes/2026-11-13-varios-ids-dependencias-y-varias-tareas.md` v1):** solo lectura; las escribe Claude con `wf_update`.
  - En la tarjeta y en la cabecera del detalle, la etiqueta «Bloqueada por WAY-n» («WAY-n +k» si hay varias), con icono de candado y texto, y los tokens `--wf-flag-outside-*`. Solo una dependencia hecha libera; una que no existe no bloquea.
  - En los datos del detalle, la fila «Depende de»: cada tarea como enlace «WAY-n · título» con su estado en texto (píldora `s-<estado>`). Una descartada añade «descartada: revisa la dependencia»; una que no existe se muestra sin enlace, con «(tarea no encontrada)».
- **Bloqueo con motivo (WAY-13, plan `Planes/2026-11-16-bloqueo-de-tareas-con-motivo.md` v1):** solo lectura; lo escribe Claude con `wf_log`. La web no bloquea ni desbloquea.
  - En la tarjeta y en la cabecera del detalle, la etiqueta «Bloqueada», con icono de candado y texto, y los tokens `--wf-flag-risk-*`. Va antes de «Bloqueada por WAY-n», que sigue con su estilo neutro: una tarea puede llevar las dos.
  - En la tarjeta, bajo las etiquetas, el motivo en texto suave (`--wf-muted`, 13 px), con dos líneas como máximo. El texto completo sigue en el DOM y se lee entero en el detalle.
- **Formato de los datos (WAY-24, plan `Planes/2026-11-16-version-del-formato-de-datos.md` v2):**
  - Aviso de formato: la región `#format-notice` (`role="status"`), bajo el aviso de conexión y separada de él, siempre en la página y vacía mientras no hay nada que decir, para que el texto se anuncie al aparecer. Dentro, un aviso con el aspecto del de conexión (`.banner`, tokens `--wf-flag-risk-*`), persistente, sin botones ni enlaces y sin robar el foco. El texto lo da el servidor en `/api/projects` y dice qué pasa, qué no se guarda y qué hacer; con una marca ilegible, el texto propio de ese caso. Se repinta en cada refresco o navegación, no al instante.
  - Con datos de un formato más nuevo, la web queda en solo lectura aunque tenga la clave: «Nueva tarea», «Aprobar», «Descartar» y «Reabrir» desaparecen, y la línea de solo lectura dice el motivo, sin el enlace «Activar la escritura en este PC».
  - Una tarea con un estado que esta versión no conoce no va a ninguna columna: va a la sección «Otros estados» (`h2` con recuento, el aspecto de una columna con franja neutra `--wf-border-strong`), al final del tablero. Su estado se muestra en texto, «Estado desconocido: <estado>», en una etiqueta neutra sin color y nunca como clase; el detalle añade una línea que explica que se puede leer, pero no cambiar, y no ofrece acciones.
  - En los datos del detalle, la fila «Motivo del bloqueo» con el texto completo, antes de «Depende de».
  - El motivo se inserta siempre como texto, nunca como HTML.
- **Etiquetas (WAY-14, plan `Planes/2026-11-13-etiquetas-en-las-tareas.md` v1):** las escribe Claude con `wf_create` y `wf_update`; la web no las edita.
  - En la tarjeta (bajo el título) y en la cabecera del detalle, una lista con nombre «Etiquetas»: cada etiqueta como texto monoespaciado en una etiqueta neutra (`.t-label`: `--wf-muted`, `--wf-column`, `--wf-border`). El texto lleva el significado, nunca el color.
  - En la barra del tablero, solo si alguna tarea tiene etiquetas, el `<select>` nativo «Etiqueta» (con `<label for>`): «Todas» y las etiquetas del proyecto, por orden alfabético. Con un filtro activo, las columnas y «Saltar a» cuentan solo lo filtrado, y un aviso `role=status` dice «Filtrando por la etiqueta «x»: N tareas.» con el botón «Quitar filtro», que devuelve el foco al selector. La elección se guarda por proyecto en el navegador; un valor que ya no es una etiqueta vuelve a «Todas».
- **Patrones seleccionados:** app shell mínimo, tablero como lista de columnas, detalle en modal, vacío orientado a acción, error recuperable, confirmación proporcional (descartar pide confirmación; reabrir pide el motivo) y feedback inmediato.
- **Patrones descartados:**
  - arrastrar y soltar, porque no aporta a un uso sobre todo de lectura y exige una alternativa de todos modos;
  - el panel lateral para el detalle: sustituido el 2026-10-22 por un modal a petición del usuario, para ver toda la información de la tarea bien estructurada. El riesgo de leer tareas largas se mitiga con un modal ancho (hasta 1000 px), desplazamiento dentro del modal y pantalla completa en compacto;
  - confirmar la aprobación, porque es reversible.

## Sistema visual
### Color y superficies
- **Superficie y fondo:**

  | Elemento | Claro | Oscuro |
  | --- | --- | --- |
  | Fondo | marfil `#FAF9F5` | `#1F1E1D` |
  | Superficie (tarjetas, paneles) | `#FFFFFF` | `#262624` |
  | Columna | `#F0EEE6` | `#1A1918` |
  | Borde | `#DEDCD1` | `#3D3D3A` |
  | Borde de control | `#87867F` | `#73726C` |

- **Texto:** pizarra `#141413` y texto suave `#5E5D59` en claro; `#F0EEE6` y `#B0AEA5` en oscuro.
- **Acción y énfasis:**
  - en claro, arcilla oscura `#A04E31` para texto, pestaña activa, foco y botón principal (texto blanco); el estado *hover* es `#7F3D26`;
  - la arcilla `#D97757` solo como decoración (franja de «En curso», punto de estado);
  - en oscuro, arcilla `#D97757` con texto pizarra en el botón principal;
  - fondo suave del acento: `#F5E6DF` en claro y `#33241E` en oscuro.
- **Estados semánticos** (texto / fondo / borde, claro → oscuro):

  | Estado o aviso | Claro | Oscuro |
  | --- | --- | --- |
  | Sin aprobar | `#6B5410` / `#F7EFD2` / borde discontinuo `#C9A82D` | `#E5C76B` / `#3A3218` |
  | Por hacer (azul pizarra desde el 2026-10-22, antes gris neutro; más apagado que el azul de «Aprobada por chat») | `#3F5A7A` / `#E6ECF2` / borde `#A9BBCF` | `#A9BFD8` / `#232B33` / borde `#3F4F61` |
  | En curso | `#A04E31` / `#F5E6DF` | `#E89A7E` / `#33241E` |
  | Hecha | `#4E5E39` / `#E9EEE1` | `#A9BE8A` / `#2A3222` |
  | Descartada (tachada) | `#5E5D59` / `#F0EEE6` (ajustado de `#73726C`, que daba 4,15:1) | `#B0AEA5` / `#262624` |
  | Aprobada por chat (azul para no confundirse con el acento) | `#1F5FAE` / `#FFFFFF` / borde `#B9D0EE` | `#8BB6EC` / borde `#35507A` |
  | Aprobada pese a aviso (con icono de advertencia) | `#A63D2E` / `#F8E1DC` / borde `#E4B5AB` | `#F0A08F` / `#3E2420` |
  | Bloqueada (WAY-13; con icono de candado) | los mismos que «Aprobada pese a aviso» | los mismos |
  | Modificada fuera de Wayfinder | `#5E5D59` / `#FFFFFF` / borde `#87867F` | — |
  | Aviso de formato (WAY-24; persistente, `role=status`) | los mismos que «Aprobada pese a aviso» | los mismos |
  | Estado desconocido (WAY-24) | sin color: texto y borde heredados | los mismos |
  | Peligro (descartar) | `#B43A2B` | `#F09383` |
- **Color por columna** (petición del usuario, 2026-10-22): cada columna de estado lleva una franja superior de 4 px y el contador como píldora de su estado. Franjas, ≥ 3:1 sobre el fondo de página y de columna: Propuestas `#A87B00` / `#E2B93B`, Por hacer `#3E6EA8` / `#86AEE0`, En curso `#C0573A` / `#E8876A`, Hechas `#4A7D32` / `#93C46F` (claro / oscuro); Descartadas usa su color de texto. El nombre de la columna sigue siendo el que da el significado.

- **Contraste objetivo:** texto ≥ 4,5:1; bordes de control, foco e iconos ≥ 3:1, en los dos temas. Se mide al implementar.

### Tipografía y espaciado
- **Familias:**
  - títulos: `Georgia, 'Times New Roman', serif`;
  - texto: `'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`;
  - IDs y fechas: `'Cascadia Mono', Consolas, monospace`.

  Son fuentes del sistema: la CSP no permite fuentes externas.
- **Escala:** serifa 26 (título de tarea), 24 (h1 del proyecto) y 21 (columnas y secciones); sans 16 (lectura), 14 (interfaz y tarjetas, 500 en títulos de tarjeta) y 13 (etiquetas); mono 12–13. Peso de la serifa 400.
- **Espaciado:** base de 4 px. Huecos de 8, 12, 16, 24 y 32 px; márgenes de página de 32 px (16 en compacto). Ancho máximo del contenido: 1440 px.
- **Forma:** radios de 6 px (controles y etiquetas), 8 px (tarjetas), 10 px (columnas) y 12 px (diálogos); las etiquetas de estado son píldoras. Bordes de 1 px, y discontinuos en las propuestas. La única sombra es la de los diálogos.
- **Iconografía:** SVG en línea con trazo de 2 px y `aria-hidden` cuando acompaña a un texto. Sin emojis ni fuentes de iconos.

### Contrato de tokens semánticos
- **Convención técnica:** propiedades CSS personalizadas en `web/styles.css`, sobre `:root`, con el tema oscuro en `@media (prefers-color-scheme: dark)`. No hay ningún sistema previo en el repositorio.
- **Roles:**
  - `--wf-bg`, `--wf-surface`, `--wf-column`, `--wf-border`, `--wf-border-strong`;
  - `--wf-text`, `--wf-muted`, `--wf-accent`, `--wf-accent-hover`, `--wf-accent-soft`, `--wf-on-accent`, `--wf-clay`;
  - `--wf-focus`, `--wf-danger`;
  - `--wf-status-<estado>-{fg,bg,border}`, `--wf-flag-<aviso>-{fg,bg,border}`, `--wf-stripe-<estado>`;
  - `--wf-font-display`, `--wf-font-body`, `--wf-font-mono`;
  - `--wf-space-1…8`, `--wf-radius-sm|md|lg|xl`.
- **Colores del consumo (plan `Planes/2026-12-15-panel-de-consumo-de-tokens.md` v1.1, petición de Chidev):** tokens nuevos `--wf-usage-*`, porque ningún token existente sirve (las franjas `--wf-stripe-*` significan estado de tarea y mezclarlas con tokens de contador confundiría).
  - **Contadores (segmentos de la barra):** `--wf-usage-in`, `--wf-usage-out`, `--wf-usage-cache-read`, `--wf-usage-cache-write`, de azul a ocre pasando por arcilla y verde azulado. Suben de luminosidad en ese orden en los dos temas (claro: 0,05 → 0,25; oscuro: 0,20 → 0,65), así que dos vecinos también se distinguen en escala de grises; además cada uno lleva un patrón (entrada lisa, salida en diagonal, caché leída en puntos, caché escrita en rayas verticales) para el daltonismo.
  - **Modelos (marca junto al nombre):** `--wf-usage-model-opus` (violeta, cuadrado), `-sonnet` (rosa, círculo), `-haiku` (verde oliva, rombo) y `-other` (gris, triángulo). Cada familia mantiene su color y su forma siempre; las versiones de una familia comparten marca y las distingue el nombre.
  - **Trazo del patrón:** `--wf-usage-pattern` (blanco translúcido en claro, pizarra translúcida en oscuro).
  - **Contraste:** todos los colores ≥ 3:1 sobre `--wf-surface` y `--wf-column` en los dos temas (`test/contrast.test.ts`, que además comprueba el orden de luminosidad de los segmentos).
- **Valores locales excepcionales:** el recorte a dos líneas del motivo del bloqueo en la tarjeta (`.card-reason`, WAY-13). No es un token: solo lo usa ese texto.

## Componentes mínimos y estados
- **Inventario:** barra superior, aviso de conexión, columna, tarjeta de tarea, etiqueta de estado o aviso, panel de detalle, lista de bitácora por día, rejilla de capturas con visor (`<dialog>`), página de proyecto, aviso de tareas ilegibles; en el incremento 5, diálogo de nueva tarea, diálogo de confirmación de descarte y mensaje de estado; con WAY-12, diálogo de reapertura con motivo; con el registro de errores, lista de errores (reutiliza el aspecto de la tarjeta), página de error y bloque de salida observada (`<pre>` desplazable); con WAY-14, lista de etiquetas de la tarea y selector «Etiqueta» del tablero con su aviso de filtro activo; con WAY-13, motivo del bloqueo en la tarjeta (la etiqueta «Bloqueada» reutiliza la etiqueta de aviso); con WAY-24, aviso de formato (reutiliza el aspecto del aviso de conexión) y sección «Otros estados» (reutiliza la columna); con el consumo de tokens, tablas de datos (`<table>` con `<caption>` oculto, `<th scope>` y fila «Total» en `<tfoot>`) dentro de una región desplazable con nombre (`role=region`, `tabindex=0`) y selector «Periodo» (reutiliza el `<select>` nativo); con la v1.1, barra proporcional dentro de la celda del encabezado de cada fila (`.usage-bar`, `aria-hidden`), marca de modelo (`.usage-mark`, `aria-hidden`) y leyenda visible de los cuatro contadores sobre cada tabla (`.usage-legend`, `aria-hidden`: el mismo texto ya está en los encabezados de la tabla).
- **Descartados:** librería de componentes, framework, arrastrar y soltar, *skeletons* animados.

## Componentes y estados
| Elemento o flujo | Estado base | Carga/progreso | Vacío | Error y recuperación | Éxito | Deshabilitado | Foco, activo y sobreflujo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tablero | 4 columnas: Propuestas, Por hacer, En curso, Hechas (10 últimas); al final, «Otros estados» solo si una tarea tiene un estado que esta versión no conoce (WAY-24) | «Cargando…» con `role=status` y la estructura de columnas | Por columna: «(ninguna)»; sin tareas, un texto que invita a pedir ideas a Claude | Aviso con «Reintentar»; las tareas ilegibles se listan arriba con su motivo; con datos de un formato más nuevo o una marca ilegible, el aviso de formato bajo la barra superior | — | — | Títulos largos que se parten; «Ver todas las hechas» |
| Tarjeta | ID · prioridad · fecha relativa; título como enlace; etiquetas de aviso (también «Bloqueada por WAY-n», sin enlace propio, y «Bloqueada» con su motivo debajo, en dos líneas como máximo) | — | — | — | — | — | Foco visible en el enlace y en los botones; la seleccionada lleva un borde de 2 px con el acento |
| Detalle | Título, etiquetas, metadatos (`<dl>`, con la fila «Motivo del bloqueo» si la tarea está bloqueada), Markdown renderizado y sección «Historial» (`h2`): una entrada por avance (`article` con `h3` y `<time>`), de la más antigua a la más reciente, cada una con enlace «Ver en la bitácora del <día>»; la de creación sin enlace | «Cargando…» | Sin descripción: «Sin descripción». Sin entradas: «Esta tarea aún no tiene entradas en su historial.» | Tarea inexistente → mensaje y enlace al tablero | — | — | Cerrar (44 px) o Esc cierran el modal y vuelven a donde estaba la persona (la bitácora, si vino de ella; si no, el tablero con el foco en la tarjeta); el contenido se desplaza dentro del modal y se refresca solo sin perder la posición. `#/<slug>/task/<ID>/<n>` abre la tarea con el foco en la entrada `n` (si no existe, en el título) |
| Autorefresco | Aviso discreto «Actualizado · N cambios» (`aria-live=polite`) | — | — | Banner persistente «Sin conexión…» con «Reintentar»; explica que la sesión de Claude puede haber terminado o el PC estar en otra red | Aviso único al reconectar | — | Nunca mueve el foco ni pisa formularios ni diálogos abiertos; al volver a primer plano (móvil) reconecta si hace falta y refresca |
| Página de acceso (plan 2026-11-11) | Página estática del servidor, sin JS: `h1` «Acceso a Wayfinder» y un mensaje con `role=alert` (falta la clave, enlace de una sesión anterior o clave incorrecta) con la acción a seguir | — | — | Es en sí el estado de error; si una petición de la app recibe 401, la página se recarga y la muestra | — | — | Estilos `--wf-flag-risk-*`, la misma tipografía que la app; sin scroll horizontal a 320 px |
| Abrir en otro dispositivo (plan 2026-11-11) | `<details>` bajo la barra superior, solo en este PC: texto, enlace en un campo de solo lectura (monoespaciada), «Copiar enlace» y nota sobre el tráfico sin cifrar | — | Sin `webHost`: explica cómo configurarlo | No se puede copiar → el enlace queda seleccionado y se pide Ctrl+C | «Enlace copiado.» (`role=status`) | — | `summary` y botón de 44 px por debajo de 1100 px; el campo selecciona el enlace al recibir el foco |
| Activar escritura (plan 2026-11-11) | En solo lectura en este PC, el aviso «Solo lectura…» incluye el enlace «Activar la escritura en este PC»; con datos de un formato más nuevo (WAY-24) dice ese motivo y no ofrece el enlace | — | — | — | Tras abrirlo aparecen «Nueva tarea», «Aprobar» y «Descartar» | — | Enlace normal con foco visible |
| Bitácora | Días en orden inverso con `h2` y entradas; cada avance es una línea «[ID · título] — resumen» que enlaza a su entrada del historial, y los registros automáticos llevan el enlace a la tarea en su propio párrafo. `#/<slug>/log/<día>` muestra solo ese día con «Ver toda la bitácora» | «Cargando…» | «Aún no hay bitácora.» Día sin bitácora: «No hay bitácora del <día>.» | Aviso con «Reintentar» | — | — | «Cargar días anteriores» |
| Capturas | Rejilla con el texto alternativo como pie | «Cargando…» | «Aún no hay capturas.» | Imagen rota → texto alternativo visible | — | — | El visor `<dialog>` se cierra con Esc y devuelve el foco |
| Nueva tarea (incremento 5) | Diálogo con título, descripción y prioridad | Botón deshabilitado y «Creando…» | — | Errores junto al campo, resumen enlazado y foco al primer error; el borrador se conserva | Mensaje durante ≥ 5 s | Enviar sin título → error | — |
| Descartar (incremento 5) | `alertdialog` con la consecuencia | — | — | Error → mensaje en el diálogo | Mensaje | — | Foco inicial en «Cancelar»; Esc cancela |
| Reabrir (WAY-12) | `dialog` no destructivo con el título, la columna a la que vuelve y «Motivo (obligatorio)» (`textarea` con pista: queda en el historial y en la bitácora) | Botón deshabilitado y «Reabriendo…»; Esc no cancela mientras se envía | — | Motivo vacío → error junto al campo, `aria-invalid` y foco en él; motivo rechazado por el servidor → igual; conflicto (409) o inexistente → mensaje en el diálogo sin perder el motivo | Mensaje «reabierta: vuelve a …» y el detalle o la columna se actualizan | — | Foco inicial en el motivo; Esc y «Cancelar» devuelven el foco al botón |
| Errores (lista) | `h2` «Abiertos», «Resueltos» y «Descartados» con recuento y, dentro, un `h3` por tipo con recuento («Sin clasificar» al final), los más recientes primero; cada error con ID, fecha relativa, título como único enlace, estado en texto («Abierto» con icono de aviso y `--wf-flag-risk-*`; «Resuelto» con `--wf-status-done-*`; «Descartado» con `s-discarded`, tachado; un estado desconocido, en texto sin color) y su tarea | «Cargando…» | Sin errores: texto que explica que Claude los registra con `wf_error`; grupo vacío: «(ninguno)» | Aviso con «Reintentar»; archivos ilegibles listados arriba con su motivo | — | — | Resueltos y descartados: 10 últimos y «Ver los N resueltos» / «Ver los N descartados»; el motivo del descarte se lee en «Notas y recurrencias» |
| Consumo (pestaña) | `h1` «Consumo»; selector «Periodo» (Últimos 7, 30 o 90 días, Todo; 30 por defecto; se recuerda por proyecto en el navegador); nota «Estimación… no incluye Codex»; `h2` «Por modelo», «Por tarea» y «Por día», cada uno con una tabla: Modelo/Tarea/Día · Entrada · Salida · Caché leída · Caché escrita · Total, con fila «Total». «Por tarea» agrupa un `<tbody>` por tarea (fila de cabecera `th scope=rowgroup` con enlace «ID · título» y estado en texto, y una fila por modelo), al final «Compartido entre …» y «Sin tarea», por total descendente. Números con el formato del idioma, alineados a la derecha, monoespaciados y con cifras tabulares. Color (v1.1): bajo el nombre de cada fila, una barra cuyo largo es el total de la fila frente al mayor de su tabla (en «Por tarea», las filas de modelo usan la escala de las tareas) y cuyos segmentos reparten entrada, salida, caché leída y caché escrita en proporción; una marca de color y forma por modelo antes de su nombre (tabla de modelo y filas de modelo de la tabla de tarea; «Por día» lista bajo cada fecha los modelos del día con marca, nombre y total). Sobre las tablas, un gráfico de barras por día del periodo (una columna por día, con los días sin consumo vacíos), cada barra apilada por modelo con los colores de las marcas (opus abajo, luego sonnet, haiku y otros), título en `<p>` (no `h2`: los `h2` siguen siendo las tres tablas), resumen visible en texto (total, días con consumo, día de más consumo y remisión a la tabla «Por día») y leyenda de modelos con marca; el gráfico es `aria-hidden`, y solo cuando no cabe se convierte en región con nombre, descrita por el resumen y con Tab, desplazada a los días más recientes. Las barras y marcas son decorativas y las cifras siguen en las celdas y en el resumen; sin dinero | «Cargando…» con `role=status` | «Aún no hay consumo registrado en este periodo.» y sin tablas | Aviso con «Reintentar» | Al cambiar el periodo se anuncia «Periodo: …. N tokens en total.» en `role=status` | — | El autorrefresco conserva el periodo y el foco; cada tabla es una región con nombre que se enfoca con Tab y se desplaza en horizontal solo si no cabe; la página no desborda a 320 px ni al 200 % |
| Error (página) | «← Volver a Errores», ID, título (`h1`), estado, datos (`<dl>`: tarea enlazada, tipo en texto, archivos, fechas), un `h2` por campo con etiqueta traducida (la causa indica «hipótesis» o «confirmada») y «Notas y recurrencias» (`article` con `h3` y `<time>`) | «Cargando…» | Campo vacío: «Sin dato» | Error inexistente → `h1` «Error no encontrado» y alerta; tarea inexistente → ID con «(tarea no encontrada)», sin enlace | — | — | Foco en el `h1` al entrar; la salida observada es un `<pre>` enfocable con desplazamiento horizontal propio; la página no desborda a 320 px |
| Errores en la tarea | `h2` «Errores (n)» tras el historial; cada error como enlace «ERR-n · título» con su tipo y su estado en texto | — | «Esta tarea no tiene errores registrados.» | — | — | — | Abrir un error cierra el modal; «Atrás» vuelve con el foco en ese enlace |

## Diseño adaptable y acceso equivalente
- **Compacto (< 720 px):**
  - columnas apiladas con enlaces de salto «Propuestas (2) · …»;
  - el detalle de la tarea como modal a pantalla completa, con su botón de cerrar;
  - pestañas que pasan a otra línea y objetivos táctiles de 44 px, también en los enlaces de salto;
  - la tarjeta entera abre la tarea (por debajo de 1100 px), sin tapar sus botones (WAY-28, A11Y-7);
  - sin scroll horizontal a 320 px ni con zoom al 200 %; las tablas y el gráfico por día de «Consumo» se desplazan en horizontal dentro de su región cuando no caben.
- **Intermedio (720–1099 px):** columnas en una rejilla `auto-fit` (2 por fila) y el detalle como modal. Objetivos táctiles de 44 px en botones, pestañas, selectores y campos (tablet; plan 2026-11-11).
- **Amplio (≥ 1100 px):** cuatro columnas.
- **Detalle de tarea (≥ 720 px):** modal de hasta 1000 px sobre el tablero. Cabecera con ID, título, etiquetas, acciones y cerrar; debajo, dos columnas: descripción e historial a la izquierda y datos (prioridad, origen, plan, fechas) en una columna de 260 px a la derecha. En compacto, a pantalla completa con los datos antes de la descripción.
- **Teclado y foco:**
  - un enlace «Saltar al contenido» y orden de foco igual al orden visual;
  - anillo de 2 px con `--wf-focus` y 2 px de separación;
  - los diálogos nativos atrapan el foco, se cierran con Esc y devuelven el foco al control que los abrió.
- **Semántica y mensajes:**
  - `<html lang>` según el idioma, `<main>` y columnas como listas;
  - botones con nombre que incluye el título («Aprobar «…»»);
  - errores con causa y siguiente paso.
- **No depender solo del color:** estado y avisos siempre en texto; las propuestas además con borde discontinuo y las descartadas tachadas.
- **Movimiento:** solo 120 ms en el foco y en las apariciones, desactivado con `prefers-reduced-motion`.

## Observaciones y aprobación
### Feedback incorporado
- «Quiero que tenga una paleta de colores parecida a la de la web de Claude» → marfil, pizarra, grises cálidos y arcilla, más serifa en los títulos (v8).

### Supuestos y pendientes
- Fechas relativas, con la fecha exacta en `title` y en el detalle.
- Sin selector de tema: se usa `prefers-color-scheme`.
- Los contrastes de la tabla se verificarán con una medición real al implementar; si alguno no cumple, se ajustará el tono, no el rol.

### Aprobación
- **Fecha:** 2026-10-21
- **Persona que aprueba:** el usuario de la sesión («aprobado»)
- **Alcance de la aprobación:** diseño. La implementación está cubierta por el plan aprobado `Planes/2026-10-21-wayfinder-mvp.md` v3, incrementos 4 y 5.
- **Observaciones:** exploración hecha en un lienzo Claude Design (artifact) en lugar de `/design`, que no estaba disponible.

## Validación prevista para la implementación
- **Escenarios funcionales:** tablero con datos, tarea, bitácora, capturas, proyecto; repositorio sin proyectos; tarea ilegible; servidor detenido (banner) y reconexión.
- **Responsive:** capturas a 320, 768 y 1280 px en claro y oscuro, y zoom al 200 %.
- **Teclado, foco y semántica:** recorrido solo con teclado, árbol de accesibilidad (aria snapshot de Playwright) y prueba manual con NVDA documentada como no certificante.
- **Contraste y estados:** medición de los pares texto/fondo de la tabla con el cálculo de contraste WCAG.
- **Movimiento reducido:** emulación con `prefers-reduced-motion: reduce`.
- **Capturas o revisión visual:** capturas de Playwright revisadas contra el lienzo v8.

## Evidencia de revisión en ejecución
| Fecha | Cambio o flujo | Entorno y ruta | Evidencia | Resultado | Desviación aprobada o seguimiento |
| --- | --- | --- | --- | --- | --- |
| 2026-10-21 | Incremento 4: tablero, detalle, bitácora, capturas, proyecto (es/en) | `wayfinder serve` con datos de prueba; Chromium headless (Playwright 1.64.1); Windows 11 | `npm run test:e2e` 11/11; capturas `test-results/review/` a 320, 768 y 1280 px en claro y oscuro; `test/contrast.test.ts` | Coincide con el lienzo v8. Contraste medido: todos los textos ≥ 4,5:1 y foco, bordes y arcilla ≥ 3:1 en los dos temas | «Descartada» en claro ajustada de `#73726C` a `#5E5D59` (4,15 → 5,67:1). Sin verificar: prueba manual con NVDA y zoom real al 200 % del navegador (aproximado con un viewport de 640 px) |
| 2026-10-22 | Plan de bitácora e historial, incremento 5: sección Historial, enlaces bitácora ↔ entrada, vista de un día (es/en) | Fixture e2e (`historial`); Chromium headless; Windows 11 | `npm run test:e2e` 27/27 (`e2e/history.spec.ts`: foco en la entrada, «Atrás», teclado, estados vacíos, 320 px sin scroll horizontal, árbol de accesibilidad); capturas a 320 y 1280 px en claro y oscuro | Coherente con el lienzo v8: tokens existentes (`--wf-border-strong`, `--wf-focus`, tipografía mono para fechas), sin colores nuevos | Corregido de paso: la bitácora mostraba un texto «null» al final (defecto previo). Sin verificar: NVDA y zoom real al 200 % |
| 2026-10-22 | Detalle de tarea en modal (dos columnas; pantalla completa en compacto) | Fixture e2e; Chromium headless; Windows 11 | `npm run test:e2e` 28/28 (foco en el título o en la entrada enlazada, Esc y «Cerrar» vuelven al origen y devuelven el foco a la tarjeta, 640 px sin scroll horizontal); capturas a 320 y 1280 px en claro y oscuro | Coherente con el lienzo v8: mismos tokens, superficie y sombra que los diálogos existentes | Cambia una decisión aprobada (panel lateral) por petición expresa del usuario. Sin verificar: NVDA y zoom real al 200 % |
| 2026-10-23 | Registro de errores: pestaña «Errores», página de error y «Errores (n)» en la tarea (es/en) | Fixture e2e (`errores`); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 37/37 (`e2e/errors.spec.ts`: grupos y «Ver los N resueltos», campos y notas, texto hostil inerte, error → tarea → cerrar y tarea → error → Atrás con el foco en el enlace de origen, estados vacío e inexistente, 320 px sin scroll horizontal salvo el `<pre>`, árbol de accesibilidad, inglés); capturas de lista, error y tarea a 320, 768 y 1280 px en claro y oscuro | Coherente con el lienzo v8: tokens existentes (`--wf-flag-risk-*` para abierto, con icono y texto; `--wf-status-done-*` para resuelto), aspecto de tarjeta reutilizado, sin colores nuevos | Añade una pestaña a la navegación aprobada, con el plan `Planes/2026-10-23-registro-de-errores.md` v1 aprobado. Sin verificar: NVDA y zoom real al 200 % |
| 2026-11-11 | Plan WAY-6, incremento 5: página de acceso, «Abrir en otro dispositivo», «Activar la escritura en este PC», mensajes 401/403/sin conexión, 44 px en tablet | Servidor de vista previa con los datos e2e en 127.0.0.1 y en una IPv4 de la LAN del equipo; Chromium (navegador integrado de Claude) y Playwright headless; Windows 11 | `npm run test:e2e` 41/41 (`e2e/access.spec.ts`: enlace para activar la escritura, página de acceso caducada e incorrecta con árbol de accesibilidad, 44 px a 768 px, sin scroll horizontal a 320 y 390 px, copiar con teclado y portapapeles, móvil por la LAN sin panel, abrir el enlace desde otra web, banner al cerrar la sesión y caducado tras una sesión nueva); revisión visual a 1280 px en claro y oscuro y a 390 px | Conforme: solo tokens existentes (`--wf-flag-risk-*` en la página de acceso, superficie y borde en el panel, monoespaciada en el enlace) y patrón de formulario y aviso del sistema | Desviación encontrada y corregida en la revisión: con `SameSite=Strict`, abrir el enlace desde otra web daba «Esta web necesita la clave»; la cookie pasa a `Lax` (anotado en el plan). Sin verificar: móvil real, NVDA y zoom real al 200 % |
| 2026-11-12 | Plan WAY-6 v4: la web en un móvil real y el enlace pulsable que da Claude | Móvil real de la persona en su wifi doméstica → IP de la LAN del PC, puerto 4747, regla del cortafuegos para Node.js en perfil privado; servidor de vista previa con datos e2e y sesión interactiva de Claude con el plugin de desarrollo; Windows 11 | La persona confirma «Sí, carga» (enlace del panel) y «Sí, se abre» (enlace pulsable de «abre Wayfinder»). Desde la LAN: sin clave → 401, la cookie del mismo navegador → 200, una cookie de la sesión anterior → 401 «expired» | Conforme: carga el tablero, sin pasar por un archivo, y el acceso se mantiene en ese navegador hasta que cambia la clave | La persona no confirmó la escritura desde el móvil. No se verificaron NVDA ni el zoom real al 200 %. En el PC de la persona hizo falta poner su IP en la allowlist de secret-redactor |
| 2026-11-13 | WAY-8: secciones por tipo de error (`h3` con recuento dentro de cada estado), «Tipo» en el detalle y tipo en «Errores (n)» (es/en) | Fixture e2e (`errores`, con tipos en ERR-1, ERR-12 y ERR-13); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 42/42 (`e2e/errors.spec.ts`: secciones y recuentos, «Sin clasificar» al final, «Ver los N resueltos», árbol de accesibilidad con `h2`/`h3`, inglés); capturas de lista a 1280 px en claro y 390 px en oscuro, detalle a 390 px y tarea a 1280 px en oscuro, sin scroll horizontal | Conforme: solo tokens existentes (`--wf-muted` y monoespaciada en el recuento), estado y tipo en texto | Sin verificar: NVDA y zoom real al 200 % |
| 2026-11-13 | WAY-9: grupo «Descartados» con píldora `s-discarded` tachada y en texto, «Ver los N descartados», motivo en «Notas y recurrencias» (es/en) | Fixture e2e (`errores`, ERR-14 descartado en FAL-3); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 43/43 (`e2e/errors.spec.ts`: grupo propio, `text-decoration-line: line-through`, fuera de Abiertos y Resueltos, motivo en el detalle, inglés); capturas de lista a 1280 px en oscuro y 390 px en claro y detalle a 1280 px en claro, sin scroll horizontal | Conforme: reutiliza la píldora `s-discarded` del tablero (contraste ya medido), sin colores nuevos | Sin verificar: NVDA y zoom real al 200 % |
| 2026-11-13 | WAY-12: «Reabrir» en tareas hechas y descartadas (tarjeta y detalle) y diálogo con motivo obligatorio (es) | Fixture e2e (`reapertura`: REA-1 hecha, REA-2 propuesta descartada); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 44/44 (`e2e/write.spec.ts`: foco inicial en el motivo, motivo vacío con error junto al campo y `aria-invalid`, Esc devuelve el foco al botón, éxito con mensaje, historial y un commit, destino «Propuestas» para una propuesta nunca aprobada); capturas del diálogo con el error a 1280 px en claro y 320 px en oscuro, sin scroll horizontal y botones de 44 px en compacto | Conforme: `dialog` y campos con el patrón de «Nueva tarea», botón principal existente, sin tokens nuevos | Sin verificar: el 409 dentro del diálogo en la web (cubierto en `test/server.test.ts`), NVDA y zoom real al 200 % |
| 2026-11-13 | WAY-15: etiqueta «Bloqueada por WAY-n» en la tarjeta y fila «Depende de» en el detalle (es/en) | Fixture e2e (`dependencias`: DEP-2 bloqueada por DEP-1, DEP-4 con su dependencia hecha); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 45/45 (`e2e/read.spec.ts`: etiqueta solo en la bloqueada, enlace a la dependencia con su estado, 320 px sin scroll horizontal, inglés); capturas del tablero a 1280 px en claro y del detalle a 390 px en oscuro | Conforme: tokens existentes (`--wf-flag-outside-*`, píldoras `s-<estado>`), icono y texto, sin colores nuevos | Sin verificar: NVDA y zoom real al 200 % |
| 2026-11-13 | WAY-14: etiquetas en la tarjeta y en el detalle, selector «Etiqueta» y aviso de filtro activo con «Quitar filtro» (es/en) | Fixture e2e (`etiquetas`: ETI-1 `web`, ETI-2 `hooks`+`mcp`, ETI-3 sin etiquetas); Chromium headless (Playwright) y navegador integrado de Claude; Windows 11 | `npm run test:e2e` 46/46 (`e2e/read.spec.ts`: lista «Etiquetas», opciones ordenadas, filtro por teclado con el foco en el selector, recuentos filtrados, preferencia tras recargar, valor guardado inválido → «Todas», sin selector en un proyecto sin etiquetas, 320 px sin scroll horizontal, selector y botón de 44 px, inglés); revisión en ejecución a 1280 px y 1100 px en oscuro (tablero filtrado y detalle) y a 390 px en claro | Conforme: tokens existentes (`--wf-muted`, `--wf-column`, `--wf-border`; contraste ya medido en `test/contrast.test.ts`), `<select>` nativo y botón del sistema | Desviaciones encontradas y corregidas en la revisión: «Quitar filtro» heredaba `width: 100%` de `button-quiet` (ahora botón normal en un aviso en fila) y el texto decía «1 tareas» (reformulado sin plural). Sin verificar: NVDA y zoom real al 200 % |
| 2026-11-16 | WAY-13: etiqueta «Bloqueada» con el motivo en la tarjeta (dos líneas) y fila «Motivo del bloqueo» en el detalle (es/en) | Fixture e2e (`bloqueos`: BLO-1 con motivo largo, BLO-3 bloqueada y con dependencia, BLO-2 libre, BLO-4 con HTML como motivo, BLO-5 con un valor escrito a mano que no es texto); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 47/47 (`e2e/read.spec.ts`: etiqueta con icono `aria-hidden` y texto, recorte a dos líneas con el texto completo en el DOM, dos etiquetas distintas y en orden, HTML mostrado como texto, sin controles de escritura, fila del detalle antes de «Depende de», 320 px sin scroll horizontal, inglés); capturas del tablero y de dos detalles a 320 y 1280 px en claro y oscuro; orden de tabulación y árbol de accesibilidad de la columna comprobados con un script temporal | Conforme: tokens existentes (`--wf-flag-risk-*` y `--wf-muted`, contraste ya medido en `test/contrast.test.ts`), icono de candado existente, sin colores nuevos. El motivo no añade paradas de tabulación | Valor local nuevo: el recorte a dos líneas (`.card-reason`). Sin verificar: NVDA, zoom real al 200 % y el foco tras un autorefresco con una tarea bloqueada (la lógica de foco no cambia) |
| 2026-12-15 | Consumo de tokens, incremento 2: pestaña «Consumo» con tablas por modelo, por tarea y por día, selector de periodo y `GET /api/projects/<slug>/usage` (es/en) | Fixture e2e (`consumo`, datos sintéticos fechados desde hoy); Chromium headless (Playwright); Windows 11 | `npm run test:e2e` 88/88 (`e2e/usage.spec.ts`: pestaña tras «Errores», `h1`/`h2`, tablas con `<caption>` y `<th scope>`, totales iguales en las tres tablas, formato numérico del idioma, filas de tarea con modelos, compartido, tarea no encontrada y sin tarea, texto hostil inerte, periodo anunciado y recordado, vacío, error con «Reintentar», Tab por selector y regiones, 320 y 640 px sin scroll horizontal de página, autorrefresco con el periodo y el foco intactos; las pruebas A11Y-1…8 siguen pasando); `npm test` 260/260; capturas a 1280, 640, 390 y 320 px en claro y oscuro, en es y en (renders/WAYF-22 del Drive del Captain) | Conforme: solo tokens existentes, estado en texto, sin gráficos ni dinero; una nota explica que es una estimación | Aclaración al plan: «Todo» se pide con `from=all` (sin tope de 366 días, que sigue valiendo para el resto de rangos). Sin verificar: NVDA y zoom real al 200 % (se probó con 640 px de ancho) |
| 2026-12-15 | Consumo v1.1 (petición de Chidev: «Haz que se vea por colores para verlo visualmente más fácil»): barras proporcionales con segmentos por contador, marcas de modelo y leyenda (es/en) | Fixture e2e (`consumo`, datos sintéticos); Chromium headless (Playwright); Windows 11 | Ver WAYF-23 en el PR davidgarciai554/wayfinder#17: `test/contrast.test.ts` (nuevos pares `--wf-usage-*` ≥ 3:1 y orden de luminosidad), `e2e/usage.spec.ts` (barras y marcas `aria-hidden`, proporcionalidad, patrones distintos, sin scroll horizontal a 320 y 640 px) y capturas en claro y oscuro, escritorio y móvil, con simulación de escala de grises y de deuteranopia y protanopia | Conforme: tokens nuevos justificados arriba, número siempre en la celda y patrón además del color | Amplía la paleta aprobada (tokens `--wf-usage-*`) por petición expresa de Chidev. Sin verificar: NVDA, modo de alto contraste de Windows y zoom real al 200 % |
| 2026-12-15 | Consumo v1.1 (ampliación, petición de Chidev: «Y barras de consumo»): gráfico de barras por día apilado por modelo sobre las tablas, `byDay[].models` en la API y modelos de cada día en «Por día» (es/en) | Fixture e2e (`consumo`, datos sintéticos) y un proyecto sintético de 78 días en un `WAYFINDER_HOME` temporal; Chromium headless (Playwright); Windows 11 | `test/server.test.ts` (desglose día × modelo, suma por día, forma compatible), `e2e/usage.spec.ts` (columna por día incl. vacíos, apilado y orden por modelo, colores iguales a los de las marcas, alturas proporcionales, resumen en texto, modelos de cada día en la tabla, región con Tab y descripción solo cuando desborda, 121 días en 1280 y 320 px sin scroll horizontal de página), A11Y-1…8 y el resto de `usage.spec.ts` en verde; capturas en claro y oscuro, escritorio, móvil y 320 px, con más de 60 días (renders/WAYF-24 del Drive del Captain) | Conforme: mismos tokens `--wf-usage-model-*` (≥ 3:1 sobre superficie y columna, ya comprobado en `test/contrast.test.ts`), sin librería ni SVG, gráfico `aria-hidden` con resumen y tabla | Amplía de nuevo el matiz sobre gráficos del plan (barras con `div`). Dentro de la barra los modelos se distinguen por color y por el orden fijo de apilado, no por forma (la forma está en la leyenda y en la tabla). Sin verificar: NVDA, modo de alto contraste de Windows y zoom real al 200 % |
| 2026-10-22 | Color por columna (franja y contador) y «Por hacer» en azul pizarra | Fixture e2e; Chromium headless; Windows 11 | `test/contrast.test.ts` (franjas ≥ 3:1 sobre página y columna; textos de estado ≥ 4,5:1); capturas a 320 y 1280 px en claro y oscuro | Las cuatro columnas se distinguen sin depender solo del color (encabezado con nombre) | Amplía la paleta aprobada (nuevo color de «Por hacer» y tokens de franja) por petición expresa del usuario |

## Regresión visual automatizada
- **Herramienta:** Playwright, prevista en el plan (incremento 4) como devDependency.
- **Escenarios y baselines:** tablero vacío y tablero con datos, en claro y oscuro. La baseline solo se fija tras revisarla.
- **Entorno:** datos de prueba deterministas y reloj fijo para las fechas relativas.
