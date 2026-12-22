# Categorías, prioridades y contrato de hallazgos (seguridad y datos)

Referencia de `/auditar-seguridad-datos`. Se carga bajo demanda al examinar categorías o registrar hallazgos.

## Categorías aplicables

Selecciona solo las que la superficie haga relevantes; no uses una checklist universal ni generes hallazgos por ausencia de una tecnología.

- **Identidad y permisos:** autenticación, autorización, sesiones, roles, propiedad de recursos, elevación de privilegios y acciones sensibles.
- **Entradas y límites de confianza:** validación, normalización, deserialización, redirecciones, integraciones, callbacks, automatización y transiciones entre actores/servicios.
- **Datos y secretos:** minimización, exposición, retención, registros, copias, cifrado cuando exista, datos personales, valores de configuración y gestión de secretos.
- **APIs, red y exposición de información:** contratos externos, errores, cabeceras, CORS u otras políticas existentes, comunicaciones, metadatos y observabilidad.
- **Archivos, recursos y persistencia:** rutas, permisos, carga/descarga, aislamiento, borrado, integridad, migraciones y recuperación.
- **Dependencias y cadena de suministro:** manifiestos, bloqueo de versiones, origen, scripts, permisos de instalación, configuración de publicación y cambios de dependencia observables.
- **Operación y recuperación:** acciones destructivas, idempotencia, reversión, copias, registro, alertas existentes y límites operativos.

Busca cambios introducidos o agravados por el material revisado; separa el riesgo preexistente del nuevo e indica si el cambio lo agrava. Agrupa síntomas cuando una causa común esté demostrada.

## Prioridades

Prioridad relativa P0–P3; explica siempre impacto, condición, alcance y confianza.

| Prioridad | Uso |
| --- | --- |
| **P0** | Exposición demostrada de secreto o datos especialmente sensibles, bypass de autorización, pérdida/corrupción de datos, operación destructiva no recuperable o compromiso de una función esencial. Bloquea el cierre. |
| **P1** | Riesgo reproducible de acceso, revelación, integridad, disponibilidad o recuperación con impacto material sobre un flujo, activo o consumidor importante. |
| **P2** | Debilidad acotada, manejo de fallo incompleto o control insuficiente con condición plausible y mitigación disponible. |
| **P3** | Deuda de seguridad u operación con coste concreto y mejora mínima demostrable; nunca una recomendación genérica o de estilo. |

## Contrato de hallazgo confirmado

```md
### SEC-<número> — P<0-3> — <resumen verificable>
- Ubicación y superficie: <ruta>:<líneas>, símbolo, flujo, configuración o activo.
- Activo, dato o límite de confianza afectado:
- Cambio y contexto: <modificación, consumidor, contrato o control revisado>.
- Condición o escenario: <precondiciones y pasos mínimos, sin incluir secretos>.
- Evidencia: <referencias concretas y salida saneada si existe>.
- Resultado observado y esperado: <actual frente al control, contrato o comportamiento demostrado>.
- Impacto: <confidencialidad, integridad, disponibilidad, permisos, privacidad, operación o recuperación>.
- Alcance y confianza: <actores, consumidores y contextos conocidos; alta/media/baja y motivo>.
- Control mínimo esperado: <resultado que debe lograrse, sin imponer tecnología o rediseño>.
- Verificación de cierre: <escenario o evidencia observable, segura y autorizada>.
- Límite: <lo no revisado o no demostrado>.
- Decisión del usuario: no requerida | aceptación de riesgo/alcance pendiente, con motivo.
```

No eleves una sospecha a hallazgo sin ubicación o superficie, condición, evidencia e impacto. No declares P0 solo porque exista una superficie sensible. Ante una exposición de secretos no copies el valor: señala solo tipo, ubicación y alcance.
