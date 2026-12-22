# Compatibilidad y contratos

Regla textual: no descubre consumidores, no ejecuta pruebas ni autoriza migraciones o cambios incompatibles. Las instrucciones locales y los contratos versionados prevalecen.

Aplica cuando un cambio pueda alterar un contrato consumido fuera de su unidad: API, evento, CLI, biblioteca, componente reutilizado, formato de archivo, configuración pública, esquema, dato persistido o comportamiento documentado. Preserva la compatibilidad por defecto.

## Antes de cambiar

1. Identifica contrato, comportamiento actual, productores, consumidores, versiones y documentación disponibles; distingue lo comprobado de lo no verificado.
2. Descubre las garantías existentes (nombres, tipos, estructura, valores por defecto, errores, orden, idempotencia, persistencia, deprecaciones). No reduzcas una garantía solo porque ninguna prueba local la cubra.
3. Prefiere una evolución compatible, adaptación localizada o transición explícita antes que romper consumidores.
4. No infieras que un consumidor está actualizado, que un dato histórico es migrable o que un valor por defecto es seguro. Si falta una decisión material, pídela.

## Cambio incompatible

Requiere decisión explícita y debe delimitar: contrato anterior y nuevo con consumidores conocidos; compatibilidad temporal, versión, deprecación o migración; datos, configuración, documentación y pruebas a evolucionar; reversión disponible; y lo que queda sin comprobar.

Migración, eliminación, publicación, cambio de versión, despliegue o modificación de datos persistentes no son consecuencia automática: siguen `git-y-operaciones-sensibles.md`.

## Validación y cierre

- Valida el contrato afectado según `pruebas-y-validacion.md`, incluyendo compatibilidad anterior/nueva y consumidores de mayor riesgo. Una prueba unitaria no demuestra un consumidor externo.
- Si hay datos persistidos, permisos o límites de confianza, aplica también `seguridad-y-datos.md`.
- Actualiza la documentación pública cuando el contrato cambie; no documentes como hecho lo no comprobado.
- Al cerrar declara contrato y consumidores revisados, estrategia de transición, validaciones, estado (**verificado**, **no aplicable**, **bloqueado/no verificado**) y límites.
