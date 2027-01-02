---
paths:
  - "**/*.{html,htm,css,scss,sass,less,jsx,tsx,vue,svelte,astro,dart}"
---
# Accesibilidad frontend

Regla preventiva textual: no ejecuta pruebas ni certifica WCAG, tecnologías asistivas o cumplimiento legal. No presupone framework ni herramienta. Prevalecen las instrucciones locales, `docs/design/DESIGN.md` (o `DESIGN.md` en la raíz) y controles más específicos.

Aplica al crear o modificar interfaz, interacción, formulario, componente, contenido, estado, overlay o comportamiento adaptable: conserva un acceso equivalente a la tarea.

## Al implementar

1. Descubre flujo, estados, componentes, tokens y contratos de accesibilidad existentes. No sustituyas por suposición una decisión que altere el acceso.
2. Si una acción depende de puntero, hover, arrastre o gesto, ofrece una alternativa equivalente. No dejes la única vía tras hover, color, icono sin nombre, placeholder, movimiento o gesto complejo.
3. Mantén semántica, nombres, etiquetas, relaciones y mensajes comprensibles. Un control simulado conserva el comportamiento, estado y disponibilidad del nativo.
4. Conserva teclado, foco visible y orden de foco coherente; en overlays, activación, cierre y devolución de foco.
5. Haz perceptibles y operables carga, vacío, error, validación, éxito, selección, deshabilitado y recuperación; no los comuniques solo con color, posición o animación efímera.
6. En adaptación revisa texto largo, zoom, viewport reducido, sobreflujo y controles táctiles. Si añades movimiento, respeta movimiento reducido o da alternativa.

## Comprobación y cierre

- Aplica `frontend-design`, `frontend-tokens-componentes` y `frontend-visual-review` si están instaladas. Reutiliza las capacidades existentes; no impongas herramientas. Si no puedes comprobar una interacción, declara **bloqueado/no verificado** y qué lo permitiría.
- Auditoría independiente de una interfaz existente: `/auditar-accesibilidad-front` (no corrige; los cambios no triviales siguen el proceso de planes).
- Al cerrar indica flujo, estados y contextos realmente comprobados, evidencia y límites; no declares cobertura de lectores de pantalla, dispositivos o normativa sin prueba específica.
