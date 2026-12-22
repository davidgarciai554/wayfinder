# Categorías, estados, prioridades y contrato de hallazgos (rendimiento frontend)

Referencia de `/optimizar-rendimiento-front`. Se carga bajo demanda al revisar categorías o registrar hallazgos.

## Estado de cada afirmación

No conviertas una impresión, captura, inspección de código, prueba automatizada o documentación en rendimiento medido por sí sola.

| Estado | Uso |
| --- | --- |
| **Rendimiento medido** | Resultado cuantificado y reproducible de una experiencia accesible, con escenario y contexto declarados. No lo extrapoles a rutas, redes, equipos, datos o usuarios no revisados. |
| **Observación** | Comportamiento visible o hecho verificable en la aplicación, código, configuración o documentación. Puede describir impacto, no una causa técnica no demostrada. |
| **Hipótesis** | Explicación plausible sin confirmar. Indica qué evidencia permitiría comprobarla; no la presentes como defecto confirmado. |
| **No aplicable** | Categoría, estado o flujo inexistente o irrelevante en el alcance, con motivo breve. |
| **Bloqueado** | Falta de acceso, runtime, datos, dependencia, estado o alcance. Declara qué no puede concluirse y la condición para verificarlo. |

## Categorías aplicables

Selecciona solo las aplicables a la superficie y evidencia disponibles.

- **Disponibilidad e inicio percibido:** contenido útil, orientación, acciones críticas y espera comprensible desde que se abre una ruta o se solicita una tarea.
- **Continuidad de interacción:** respuesta, bloqueo, repetición accidental, cancelación, recuperación y continuidad de una tarea durante acciones relevantes.
- **Estabilidad visual y espacial:** desplazamientos inesperados, controles que aparecen tarde, reordenamientos, cambios de tamaño o pérdida de contexto durante carga y transición.
- **Renderizado y carga de interfaz:** trabajo observable que retrasa contenido o interacción, vistas extensas, actualizaciones repetidas, composición costosa o carga diferida que afecten a una tarea. No atribuyas una causa interna sin evidencia.
- **Recursos de contenido:** imágenes, vídeo, tipografía, iconografía, contenido de terceros y otros recursos solo cuando se observe su impacto en carga, lectura o continuidad.
- **Movimiento y efectos:** transiciones, animación, capas o materiales que añadan espera, consumo, desorientación o que no preserven una alternativa con movimiento reducido.
- **Estados y recuperación:** carga, vacío, error, reintento, éxito, deshabilitado y contenido progresivo; orientación, foco, lectura y posibilidad de recuperar la tarea.
- **Adaptación y acceso equivalente:** diferencias entre tamaños o interacciones que cambien prioridad, densidad, controles o continuidad. Si la barrera principal es teclado, foco, semántica, contraste o movimiento, deriva a `/auditar-accesibilidad-front`.
- **Fronteras externas:** espera, fallo o variabilidad de API, red, terceros o plataforma como observación de frontera; no afirmes que la causa está en frontend sin evidencia.

Un hallazgo confirmado exige una degradación reproducible o un rendimiento medido con impacto observable. Una estética compleja, una cantidad de código o una puntuación aislada no bastan.

## Contrato de hallazgo confirmado

```md
### PERF-<número> — P<0-3> — <resumen breve>
- Categoría: inicio | interacción | estabilidad | renderizado/carga | recurso | movimiento | estado/recuperación | adaptación | frontera externa.
- Ubicación: ruta, flujo, pantalla, componente, estado y tamaños/contextos afectados.
- Pasos: secuencia reproducible y precondiciones.
- Estado de evidencia: rendimiento medido | observación.
- Evidencia y contexto: medición u observación realmente obtenida; entorno, datos y límite de repetición.
- Impacto: tarea, comprensión, confianza, acceso o continuidad afectados.
- Alcance y confianza: muestras, consumidores o contextos conocidos; alta, media o baja, con motivo.
- Causa: hecho comprobado o hipótesis claramente etiquetada; cómo confirmarla si sigue abierta.
- Recomendación mínima: resultado que debe lograrse, sin imponer una herramienta, técnica o rediseño por defecto.
- Verificación de cierre: escenario y evidencia necesarios para confirmar la mejora.
- Límite: lo no revisado, no medido o no atribuible.
```

## Prioridad

Prioriza el daño a la persona usuaria antes que una preferencia técnica.

| Prioridad | Uso |
| --- | --- |
| P0 | Impide iniciar, completar o recuperar una tarea principal; deja una experiencia esencial sin respuesta o sin acceso equivalente razonable. |
| P1 | Degrada gravemente una tarea frecuente o importante mediante espera, repetición, pérdida de contexto o interrupción persistente. |
| P2 | Añade fricción apreciable, variabilidad o riesgo de abandono en una parte acotada del flujo con alternativa funcional. |
| P3 | Deuda localizada de eficiencia o continuidad sin bloqueo actual, con riesgo de propagación o coste futuro. |

Considera impacto × criticidad de tarea × frecuencia × superficie afectada × reutilización × confianza. Agrupa síntomas repetidos bajo un hallazgo raíz con muestras y alcance; una hipótesis no sube de prioridad por intuición ni sustituye un hallazgo confirmado.
