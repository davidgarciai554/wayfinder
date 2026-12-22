---
name: torneo-y-critico
description: Somete el entregable de una tarea grande a un crítico ciego frente a una referencia congelada y, opcionalmente, a un torneo de 2-3 variantes construidas en ramas separadas. Úsala al cerrar una tarea grande o cuando haya varias soluciones razonables y convenga compararlas.
---

# Torneo y crítico ciego

Usa `/torneo-y-critico [tarea]` en tareas **grandes** (`clasificacion-y-cierre.md`). El crítico ciego es obligatorio en ellas; el torneo es opcional y solo compensa cuando hay varias soluciones razonables y el coste de elegir mal es alto.

## Límites

- El crítico juzga entregables; los planes los revisa `revisor-ciego-plan` (`Proceso - Creación de planes.md`).
- La evidencia (capturas, salidas, puntuaciones) va al directorio temporal de la sesión, nunca al repositorio.
- Máximo 2 pasadas del crítico por entregable; la comparación del torneo no cuenta. El tope de 3 rondas de `pruebas-y-validacion.md` rige aparte, para arreglar un mismo fallo.
- No sustituye `/verificar` ni `/revisar-codigo`: se ejecuta después de ellos.

## Paso 0: referencia congelada

Antes de construir, fija con qué se va a juzgar y no lo cambies después:

1. **Referencia real:** un ejemplo existente de lo que se pide (otra pantalla del producto, un endpoint hermano, la salida esperada).
2. **Análogo:** si no hay referencia directa, algo comparable y bien resuelto.
3. **Rúbrica:** si no hay ninguno, 4-8 criterios observables derivados de la solicitud y del plan aprobado.

Guárdala en el directorio temporal. Elige el tipo de criterios según [critico-por-tipo.md](Referencias/critico-por-tipo.md).

## Crítico ciego (obligatorio)

1. Lanza el subagente `critico-ciego` con exactamente tres datos: entregable, referencia congelada y solicitud literal del usuario. Nunca le pases el razonamiento, el plan comentado ni los intentos previos.
2. «Aceptable» es suspenso. Si el veredicto es «por debajo», corrige solo los fallos con evidencia y vuelve a juzgar una vez con un **crítico nuevo**. Si sigue «por debajo», para y deja que decida el usuario: `HECHO_CON_RESERVAS` solo si cumple la solicitud y los huecos quedan nombrados; si no, `BLOQUEADO`.
3. Si queda un hueco concreto que el usuario notaría, nómbralo y no cierres como `HECHO`.

## Torneo (opcional)

1. Construye 2-3 variantes **una tras otra**, cada una con un subagente nuevo, el mismo encargo y la misma referencia, sin ver las otras. Con el árbol limpio, crea para cada una una rama `torneo/<variante>` desde el mismo commit y cierra la variante con un commit local antes de pasar a la siguiente; si no tienes autorización para esos commits, pídela antes de empezar.
2. Etiquétalas A, B… en orden aleatorio y quita cualquier pista de autoría.
3. Pásalas juntas al crítico ciego para que las compare criterio por criterio.
4. Integra la ganadora; toma de las otras solo mejoras concretas que el crítico haya señalado. Las ramas `torneo/*` descartadas no se borran a la fuerza: indícalas en el informe.

## Informe

Referencia usada, variantes (si hubo torneo), veredictos por pasada, huecos conocidos nombrados y estado de cierre.
