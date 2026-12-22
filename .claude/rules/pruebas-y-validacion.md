# Pruebas y validación

Regla textual: no ejecuta comandos.

## Selección

1. Identifica qué comportamiento, contrato, dato o flujo puede cambiar.
2. Descubre las validaciones realmente disponibles.
3. Ejecuta primero la más específica, luego amplía:
   - **Trivial/editorial:** revisa el diff.
   - **Comportamiento:** valida flujo o contrato, con límites y errores.
   - **Datos, integración, permisos, archivos, dependencias:** añade comprobaciones y deriva a `seguridad-y-datos.md`.
   - **Ejecución real:** antes de cerrar, ejecuta el cambio real con `/verificar` (propiedades/diferenciales: ahí).
   - **Interfaz:** reglas frontend y `/probar-web-playwright` si el repositorio ya las usa; una captura no sustituye la verificación funcional.
4. **Una vez basta:** pasa las pruebas de lo cambiado al cambiarlo y la suite completa una vez al final. Lo verde se cita, no se repite, si el contenido probado no ha cambiado. Excepto: bugs difíciles de reproducir, migraciones, superficies sensibles, juicio de `critico-ciego` o si medir es la tarea.

## Fallos y bloqueos

- Prueba comportamiento, no detalles accidentales. Un cambio no modifica, relaja ni desactiva los checks que lo juzgan sin aprobación explícita; no relances tests inestables, arréglalos.
- Máximo 3 rondas de arreglo sobre el mismo fallo: después, para, informa y pide intervención. Un fallo repetido entre tareas: propón regla o hook.
- Ante un fallo consulta `ERRORES.md`; distingue **preexistente**, **introducido** y **no atribuible** con evidencia.
- Si una validación relevante falla, no declares cierre pleno: resume salida (sin secretos), impacto y siguiente paso. Si no puede ejecutarse, di qué no se comprobó y por qué.

## Cierre

Da el estado por área: **verificado**, **no aplicable** o **bloqueado/no verificado**. Un comando exitoso no prueba toda la experiencia, accesibilidad o seguridad.
