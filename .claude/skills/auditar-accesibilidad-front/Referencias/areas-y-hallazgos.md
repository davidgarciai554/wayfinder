# Áreas, contrato de hallazgos y prioridad (accesibilidad frontend)

Referencia de `/auditar-accesibilidad-front`. Se carga bajo demanda al revisar áreas o registrar hallazgos.

## Áreas

Aplica `frontend-visual-review.md` y la sección **Acceso equivalente** de la ficha de revisión visual cuando estén instaladas. Selecciona las áreas que la interfaz, flujo y estados hagan aplicables. Para cada una registra pasos, lo observado, evidencia y límite.

- **Teclado y foco:** alcance, orden y visibilidad del foco; activación, cierre y devolución de foco en overlays; alternativas ante acciones de puntero, hover o gesto.
- **Semántica y mensajes:** propósito/nombre de controles, etiquetas e instrucciones, estructura de contenido, estados, errores, éxito y recuperación comprensibles.
- **Percepción:** contraste, foco y estados distinguibles; información que no dependa solo de color, icono, placeholder, hover o movimiento.
- **Adaptación y contenido:** reflujo, zoom, viewport reducido, texto largo, tablas, formularios, diálogos, sobreflujo y acciones operables.
- **Táctil y movimiento:** objetivos y separación razonables, alternativa a gestos complejos y comportamiento con movimiento reducido.
- **Estados del flujo:** carga, vacío, error/recuperación, éxito, deshabilitado, selección y validación, cuando existan o puedan reproducirse.

No declares compatibilidad con lectores de pantalla o hardware real sin una prueba documentada con tecnología, navegador, plataforma y flujo concretos. No declares cumplimiento WCAG, certificación ni garantía legal sin el proceso y evidencia específicos.

## Contrato de hallazgo confirmado

Solo es confirmado con evidencia reproducible.

```md
### A11Y-<número> — P<0-3> — <barrera breve>
- Ubicación: ruta, pantalla, componente o estado.
- Pasos: secuencia reproducible.
- Evidencia: observación, captura, DOM/atributo, medición o configuración realmente usada.
- Impacto: tarea o información afectada y por qué.
- Recomendación mínima: cambio que eliminaría la barrera sin rediseñar por defecto.
- Verificación de cierre: escenario observable para confirmar la corrección.
- Límite: lo que no se comprobó.
```

## Prioridad

Por impacto sobre la tarea, frecuencia del flujo y alcance de reutilización.

| Prioridad | Uso |
| --- | --- |
| P0 | Impide completar una tarea principal, acceder a contenido esencial o recuperar una acción. |
| P1 | Dificulta gravemente una tarea frecuente, aunque exista una alternativa costosa. |
| P2 | Degrada comprensión, eficiencia o robustez sin bloquear la tarea principal. |
| P3 | Mejora no bloqueante de claridad, consistencia o prevención de fricción. |

No asignes prioridad por una regla abstracta: explica el impacto observado. Un defecto de componente compartido puede subir de prioridad por su alcance.
