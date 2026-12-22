# Seguridad y datos

Regla preventiva textual: no ejecuta controles, no certifica seguridad ni autoriza acciones. Las instrucciones locales, políticas y controles deterministas más específicos prevalecen.

Aplica cuando un cambio afecte identidad, permisos, entradas externas, APIs o red, secretos, datos personales, archivos o persistencia, dependencias, pagos u operaciones destructivas.

## Superficie y controles

1. Identifica activo o dato, actores, entradas/salidas y límite de confianza. Si no hay superficie sensible, declara la cobertura limitada.
2. Antes de añadir, relajar o retirar un control, descubre los existentes (permisos, validación, errores, registro, protección de datos, recuperación) y conserva el mínimo aplicable. Simplicidad, compatibilidad aparente, pruebas verdes o urgencia no justifican degradarlos.
3. Una decisión que altere permisos, exposición, retención, irreversibilidad o aceptación de riesgo la toma el usuario; no la supongas.
4. No inventes amenazas, requisitos regulatorios, cuentas ni comportamiento de producción.

## Secretos, datos y acceso

- No solicites, copies, muestres, registres ni versiones secretos, credenciales, tokens, claves, sesiones o datos personales. Ante una exposición, describe tipo, ubicación y alcance sin reproducir valores; sanea toda evidencia.
- No eludas autenticación, autorización, red ni controles de producción. Si falta acceso permitido, declara qué no se comprobó.

## Derivación y cierre

- Validación según `pruebas-y-validacion.md`; un resultado verde no demuestra seguridad.
- Propuesta con superficie sensible: `Subagentes/Seguridad-datos.md` en planificación. Superficie existente que requiera revisión independiente: `/auditar-seguridad-datos`.
- Un hallazgo no autoriza corrección, despliegue, migración ni aceptación de riesgo.

Al cerrar declara superficie y controles revisados, validaciones saneadas, estado (**verificado**, **no aplicable**, **bloqueado/no verificado**) y decisiones o riesgos pendientes.
