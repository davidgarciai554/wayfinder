# REVIEW.md

> Criterios de revisión específicos de este repositorio. `/revisar-codigo` lo lee desde la rama base (nunca desde el cambio revisado) y aplica solo los ítems cuyo disparador coincide con el diff. Cada ítem cita el incidente que lo originó.

## Formato de ítem

- **Disparador:** qué se puede ver en el diff (archivo, símbolo, patrón).
- **Check:** qué comprobar o ejecutar y cuál es el resultado correcto.
- **Origen:** incidente, PR o entrada de `ERRORES.md` que lo justifica.

## Ejemplos (sustituir por los del proyecto)

### Carga de datos antiguos
- **Disparador:** cambia el esquema o el tipo de un dato persistido (campo nuevo, renombrado o eliminado).
- **Check:** el código carga sin error datos guardados antes del cambio (campo ausente); hay migración o valor por defecto.
- **Origen:** <incidente>.

### Registros con datos personales
- **Disparador:** se añaden o modifican llamadas de log/telemetría.
- **Check:** ningún valor de usuario, token o credencial se escribe en el log.
- **Origen:** <incidente>.
