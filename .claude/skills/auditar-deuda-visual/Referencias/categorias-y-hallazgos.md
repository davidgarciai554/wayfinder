# Categorías, severidad y contrato de hallazgos (deuda visual)

Referencia de `/auditar-deuda-visual`. Se carga bajo demanda al buscar divergencias o registrar hallazgos.

## Categorías aplicables

Consulta las reglas de diseño, tokens/componentes y revisión visual existentes y selecciona solo las aplicables.

- **Diseño y jerarquía:** contradicción con una decisión aprobada, acciones sin prioridad clara, agrupación, densidad o composición que impidan comprender o completar la tarea.
- **Sistema visual:** roles semánticos, tipografía, espacio, forma, profundidad, capas o movimiento aplicados de manera inconsistente; valores locales que duplican decisiones reutilizables.
- **Componentes y variantes:** componentes equivalentes divergentes, variantes sin propósito, consumidores que contradicen el contrato, estados omitidos en una capacidad compartida.
- **Estados y contenido:** carga, vacío, error/recuperación, éxito, deshabilitado, permisos, contenido largo, sobreflujo o datos densos que rompan jerarquía, orientación o continuidad.
- **Responsive e interacción:** composición, navegación, acciones, filtros, overlays y prioridades inconsistentes o inoperables entre tamaños y contextos.
- **Acceso equivalente con impacto visual sistémico:** si la barrera principal es teclado, foco, semántica, contraste o movimiento, remite a `/auditar-accesibilidad-front`; no dupliques su auditoría.

En una superficie estática revisa solo composición, contenido, responsive y estados existentes; marca el resto como no aplicable con motivo.

Una diferencia es deuda confirmada solo si hay divergencia respecto a un contrato aplicable, inconsistencia observable entre casos equivalentes o impacto demostrable en comprensión, confianza, acceso, tarea o mantenibilidad. Separa:

- **Hallazgo confirmado:** evidencia reproducible y criterio o impacto claro.
- **Observación/hipótesis:** confianza media o baja que necesita decisión de producto/diseño.
- **No aplicable:** categoría/estado inexistente en el alcance, con motivo.
- **Bloqueado/no verificable:** faltan ruta, datos, entorno, estado o evidencia; especifica cómo verificarlo.

## Contrato de hallazgo confirmado

```md
### DV-<número> — S<0-3> — <resumen breve>
- Categoría y causa probable: diseño | token | componente | implementación local | contenido/estado | responsive.
- Ubicación: ruta, pantalla, componente, estado y tamaños afectados.
- Pasos: secuencia reproducible.
- Evidencia: observación en ejecución, captura, revisión de token/componente, comparación o baseline ya existente.
- Contrato o inconsistencia: decisión de `DESIGN.md`, regla, token/componente o casos equivalentes observados.
- Impacto: tarea, comprensión, confianza, acceso o mantenimiento afectado.
- Alcance y confianza: consumidores/muestras conocidos; alta, media o baja, con motivo.
- Recomendación mínima: resultado que debe lograrse, sin imponer un rediseño por defecto.
- Verificación de cierre: escenario observable que confirmará la corrección.
- Límite: contexto, estado o evidencia no comprobados.
```

## Severidad

| Severidad | Uso |
| --- | --- |
| S0 | Bloquea una tarea principal, información crítica o acceso equivalente. |
| S1 | Provoca error, exclusión o pérdida de confianza relevante en una tarea frecuente/importante. |
| S2 | Introduce fricción, inconsistencia o riesgo moderado con alternativa disponible. |
| S3 | Deuda localizada no bloqueante, con riesgo de propagación o coste futuro. |

Considera severidad × frecuencia × superficie afectada × reutilización × facilidad/riesgo de corrección. Un defecto repetido de token o componente es **un hallazgo raíz** con muestras y consumidores conocidos, no una lista de píxeles. Recomienda primero una corrección local; un cambio de contrato compartido exige consumidores demostrados y planificación aprobada.
