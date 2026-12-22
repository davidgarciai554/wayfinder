---
name: verificar
description: Verifica un cambio ejecutándolo de verdad (arrancar, recorrer el flujo real, inspeccionar) y devuelve evidencia o un bloqueo explícito. Úsala antes de cerrar cualquier cambio de comportamiento.
---

# Verificar ejecutando el cambio

Usa `/verificar [cambio-o-flujo]` antes de cerrar un cambio de comportamiento.

**Objetivo:** demostrar con evidencia observada que el cambio hace lo que se pidió en el sistema real, no solo que el diff parece correcto o que pasan las pruebas unitarias. Una prueba puede pasar y la función estar rota.

**Hecho cuando:** has ejecutado el flujo afectado, has visto el resultado esperado (definido antes de ejecutar) y puedes enseñar la evidencia. Si no puedes, el resultado es un bloqueo explícito, nunca un «debería funcionar».

## Límites

- No instales herramientas, no uses credenciales reales, producción ni datos personales. Usa entornos locales y datos de prueba.
- No modifiques las pruebas, baselines ni scripts que juzgan este cambio para que pasen; si el check es incorrecto, repórtalo y pide decisión.
- No inventes comandos ni resultados. Si no puedes arrancar o inspeccionar algo, di qué falta y cómo comprobarlo.
- No sustituye pruebas, `/revisar-codigo`, seguridad ni accesibilidad.
- Aísla lo que arranques (puerto y directorio de datos propios) y, al terminar, páralo por su PID o sesión (no con `pkill -f`, que puede matar tu propia shell) y borra los datos temporales.

## Cómo

- **Usa el procedimiento del proyecto si existe:** `.claude/skills/verify/`, `.claude/skills/verificar-*/`, README, scripts `dev`/`start`/`test:e2e`, `docker-compose` o Makefile. Si no hay, dedúcelo de manifiestos y documentación.
- **Ve de lo barato a lo caro:** tests, build y lint antes que el flujo e2e, y todo ello antes de abrir un PR. Si las pruebas ya pasaron con este mismo código, cita ese resultado y ve al flujo real, salvo las excepciones de `pruebas-y-validacion.md`. Un smoke test que no arranca se arregla o se reporta antes de ir más lejos.
- **Ejecuta el flujo real** como lo haría un usuario o cliente:
  - Web: navegador real (`/probar-web-playwright`, CDP o la herramienta del entorno).
  - API, servicio o CLI: peticiones o comandos reales; compara respuesta, códigos y efectos.
  - Móvil/escritorio: simulador o herramienta disponible; si no hay, declara el límite.
- **Inspecciona** salida, capturas, logs y consola, no solo el código de salida: un fallo dice *qué* se rompió, no solo «timeout».
- **Tope de 3 rondas** de arreglo sobre el mismo fallo. Si persiste, para con estado `BLOQUEADO` y entrega lo observado.

Para elegir entre e2e, propiedades y diferenciales consulta [tipos-de-prueba.md](Referencias/tipos-de-prueba.md).

## Informe

Escenario, comando o herramienta usada, resultado real y evidencia (rutas de capturas o logs), con estado por área: **verificado**, **no aplicable** o **bloqueado/no verificado**. En una tarea grande, después pasa el entregable al crítico ciego con `/torneo-y-critico` (subagente `critico-ciego`, sin tu razonamiento).

## Persistir

Si descubriste cómo arrancar y recorrer el proyecto y no estaba guardado, propón crear una skill local `verificar-<proyecto>` junto al código con los comandos reales y un smoke test rápido y fiable. No la crees sin que el plan o el usuario lo autorice.
