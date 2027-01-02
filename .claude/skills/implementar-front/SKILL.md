---
name: implementar-front
description: Implementa un cambio frontend acotado desde un diseño y plan aprobados, reutilizando el sistema existente y verificando el resultado real. Úsala para construir o cambiar pantallas o componentes con diseño aprobado.
---

# Implementar front

Usa `/implementar-front` para implementar o modificar una interfaz cuando el cambio ya tiene alcance y decisiones de diseño definidos.

**Objetivo:** llevar una dirección de diseño aprobada a una implementación real, pequeña y verificable, reutilizando lo que el proyecto ya tiene.

**Hecho cuando:** la interfaz ejecutándose muestra el comportamiento aprobado en sus estados, tamaños y acceso equivalente, con evidencia revisada, y cada desviación o bloqueo está declarado.

## Antes de editar

Lee las instrucciones aplicables, el estado del repositorio, `ERRORES.md` si existe, el documento de diseño (`docs/design/DESIGN.md` o `DESIGN.md` en la raíz), el boceto o captura anotada del usuario, las reglas frontend instaladas y el código, tokens, tema, componentes y pruebas del área. Identifica flujo, llamadores, datos y estados, stack y mecanismo real de ejecución. No presupongas framework, estructura CSS, gestor de paquetes, navegador ni comando.

Clasifica el cambio con las instrucciones del repositorio:

- **No trivial:** altera dirección visual, navegación, interacción, estados, responsive, accesibilidad, arquitectura de componentes o comportamiento observable. Identifica el plan Markdown aprobado y confirma que el alcance lo cubre.
- **Claramente trivial y reversible:** conserva estrictamente los patrones y tokens existentes. No fuerces un `DESIGN.md` o plan nuevo si las instrucciones locales no lo exigen.

No empieces a editar y explica el bloqueo si: el cambio no trivial no tiene dirección de diseño aprobada o el documento es insuficiente/contradictorio; falta el plan aprobado o el alcance queda fuera de él; una decisión requerida (jerarquía, navegación, composición, color, tipografía, espaciado, iconografía, movimiento, responsive o acceso equivalente) no está aprobada; o no puedes determinar la validación real del repositorio. Deriva a `/iniciar-front`, al proceso de planes o a la decisión concreta necesaria. No rellenes el hueco con una interfaz genérica ni actualices un `DESIGN.md` materialmente por tu cuenta.

## Incrementos

Empieza con un plan breve: resultado observable; decisiones, tokens y componentes que consume; estados aplicables (carga, vacío, error/recuperación, éxito, deshabilitado, foco, activo, sobreflujo); tamaños compacto, intermedio y amplio; acceso equivalente (teclado, foco, semántica, mensajes, contraste, movimiento reducido); y validación. Después, avisa solo al empezar una parte importante o si el plan cambia. Un incremento es un cambio revisable; no avances dejando una desviación material, una regresión conocida o una comprobación necesaria sin declarar.

## Criterios de implementación

- Reutiliza primero el patrón, componente, token, dependencia y mecanismo presentes que cubran el caso sin deformar su propósito.
- Implementa solo lo trazable al diseño, al plan aprobado y al comportamiento pedido, con las convenciones técnicas del repositorio.
- Crea un token, componente o variante solo ante una necesidad reutilizable demostrable, y documenta propósito, consumidores y límites con el mecanismo del proyecto.
- No crees una biblioteca preventiva, abstracciones genéricas, configuraciones, dependencias, design system paralelo, valores visuales arbitrarios ni variantes para necesidades hipotéticas.
- Si una decisión aprobada no funciona o debe cambiar materialmente, detente: describe la desviación, su impacto y la actualización de diseño o plan que requiere aprobación.

Aplica las reglas locales de diseño, tokens/componentes y revisión visual cuando existan: son los contratos detallados del proyecto y esta skill no los redefine.

## Validación

- Primero la validación más específica del cambio y después las comprobaciones existentes proporcionales al riesgo. No inventes comandos ni desactives controles para obtener un resultado aparente.
- Cuando haya vía real, revisa la interfaz ejecutándose frente al diseño con contenido y estados representativos, con la ficha de revisión visual o equivalente si es proporcional.
- Compara el resultado con el boceto, mockup o captura anotada del usuario, corrige las diferencias y declara las que queden; en la captura, lo no marcado no cambia. Si contradice el diseño aprobado, para y pregunta.
- Interfaz nueva o importante: trata la primera versión como borrador, corrige lo peor que veas dentro del diseño aprobado y da una segunda pasada. Máximo dos; declara lo que quede.
- Usa `/probar-web-playwright` solo si el flujo requiere pruebas web o regresión visual y Playwright ya existe o su incorporación está aprobada. No instales, configures ni generes baselines como atajo.
- Ante un fallo, conserva la evidencia, consulta `ERRORES.md` y registra el error según la convención del repositorio.

Una prueba, captura o snapshot no sustituyen la revisión funcional, visual y de acceso equivalente que el cambio requiera.

## Informe

Diseño y plan consultados y alcance implementado; archivos o componentes afectados; tokens y componentes reutilizados, creados o descartados (y valores locales excepcionales); estados, tamaños y acceso equivalente comprobados o no aplicables; comandos, escenarios y evidencia revisados; desviaciones aprobadas, bloqueos y validaciones no ejecutadas. Distingue **verificado**, **no aplicable** y **bloqueado**.

## Límites

- No explora referencias, propone direcciones visuales, crea artboards ni aprueba `DESIGN.md`: eso es `/iniciar-front`.
- No crea ni aprueba planes; una aprobación de diseño no autoriza por sí sola un cambio no trivial.
- No sustituye las reglas frontend, la revisión de la aplicación ejecutándose ni la estrategia de Playwright del proyecto.
- No afirma conformidad WCAG, compatibilidad total con tecnologías asistivas ni comportamiento en hardware real sin evidencia específica.
