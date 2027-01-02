---
name: diagnosticar-fallo
description: Diagnostica un bug difícil o una regresión de rendimiento construyendo primero una señal pasa/falla rápida y fiable, y solo después buscando la causa raíz. Úsala cuando algo falla, lanza errores, va lento o «a veces» da un resultado incorrecto y la causa no es evidente.
---

# Diagnosticar un fallo

Usa `/diagnosticar-fallo [síntoma]` ante un fallo cuya causa no se ve leyendo el código. La idea central: **si tienes una señal que se pone roja con este bug y verde sin él, encontrarás la causa**; bisección, hipótesis e instrumentación solo consumen esa señal. Sin ella, cualquier arreglo es una suposición.

## Límites

- Sin credenciales reales, producción ni datos personales: entornos locales y datos de prueba. Si reproducir lo exige, para y dilo.
- **Oculta secretos** en todo lo que muestres (comandos, salidas, trazas): escribe `<REDACTED>`. Monta el bucle leyendo credenciales de variables de entorno, no pegándolas.
- No modifiques ni desactives los tests o checks que juzgan el fallo para que pasen.
- Una incidencia previa en `ERRORES.md` es contexto, no prueba.

## Flujo

1. **Fija el síntoma.** Entrada, resultado esperado, resultado real, mensaje exacto y desde cuándo ocurre (versión, commit, dato o entorno en que empezó).
2. **Construye el bucle de realimentación.** Es la fase que más esfuerzo merece: sé creativo y no te rindas pronto. Elige la primera opción viable de [bucles-de-realimentacion.md](Referencias/bucles-de-realimentacion.md) (test que falla, script HTTP, CLI con fixture, navegador headless, traza capturada, arnés mínimo, fuzz, bisección, diferencial).
3. **Ajústalo.** Trata el bucle como un producto: más rápido (acota el alcance, evita arranques innecesarios), más nítido (comprueba el síntoma concreto, no «no peta») y más determinista (fija reloj, semilla, sistema de archivos y red). Un bucle intermitente se convierte primero en uno que falla siempre, aunque sea amplificando (repetir N veces, forzar concurrencia).
4. **Confirma que el bucle detecta este bug.** Debe fallar ahora por el motivo del síntoma, no por otro. Si no consigues ningún bucle, dilo y sigue con evidencia estática marcada como hipótesis.
5. **Busca la causa con el bucle.** Formula hipótesis falsables (si hay varias fuentes de evidencia, como logs, código y datos, al menos una por fuente) y descártalas una a una con el bucle; con un estado bueno y uno malo conocidos, biseca (`git bisect run`, datos, configuración); instrumenta en el punto donde el estado empieza a desviarse. Para varias hipótesis independientes, delega una por subagente `depurador`.
6. **Separa causa raíz de síntoma.** Si el arreglo solo ocultaría el síntoma, sigue buscando. Revisa otros llamadores con el mismo defecto.
7. **Arregla y deja el bucle como prueba.** Corrección mínima en la causa raíz; convierte el bucle en una prueba de regresión del proyecto cuando sea viable, y comprueba que falla sin el arreglo y pasa con él. Máximo 3 rondas de arreglo sobre el mismo fallo; después, `BLOQUEADO` con lo observado.
8. **Limpia** lo que arrancaste o instrumentaste (por PID o sesión, no `pkill -f`), y **confirma** con `/verificar` si el cambio afecta a comportamiento visible.

## Si el problema es lentitud

Mide antes de tocar nada y fija qué debe seguir igual. Ataca la causa que más tiempo consume, no la más fácil. Conserva un cambio solo si la mejora supera claramente la variación entre repeticiones y las pruebas siguen en verde; si no, deshaz ese cambio tuyo. Informa de los tiempos antes y después en el mismo escenario. Si la espera viene de consultas, API o listas grandes, sigue [lentitud-datos.md](Referencias/lentitud-datos.md).

## Informe

Síntoma, bucle usado (comando y tiempo por iteración), hipótesis descartadas, causa raíz con `ruta:línea`, arreglo, prueba de regresión y su resultado antes/después, y qué no se pudo comprobar. Distingue lo comprobado de lo supuesto.

Si el fallo es recurrente o su causa no era obvia, propón registrarlo en `ERRORES.md` según `AGENTS.md`.
