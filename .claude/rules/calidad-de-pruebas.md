---
paths:
  - "**/*.{test,spec}.*"
  - "**/*_test.*"
  - "**/test_*.py"
  - "**/{test,tests,__tests__,spec}/**"
  - "**/src/test/**"
---
# Calidad de las pruebas

Regla textual: orienta cómo escribir pruebas que merezca la pena conservar. Prevalecen las convenciones de pruebas del repositorio y `pruebas-y-validacion.md`.

## Dónde se prueba

- Prueba comportamiento a través de interfaces públicas (las «costuras»: API, función exportada, endpoint, componente), no detalles internos. El código puede reescribirse entero sin que el test cambie.
- Antes de escribir pruebas para algo nuevo, decide qué costuras se prueban y qué detecta o deja fuera cada una; si cambia el alcance acordado, confírmalo con el usuario.
- El nombre del test describe el comportamiento en el vocabulario del dominio (`GLOSSARY.md` si existe).

## Antipatrones

- **Acoplado a la implementación**: simula colaboradores internos, prueba métodos privados o verifica por un canal lateral (consultar la base de datos en vez de usar la interfaz). Señal: se rompe al refactorizar sin cambiar el comportamiento.
- **Tautológico**: el valor esperado se calcula igual que en el código (`expect(sumar(a, b)).toBe(a + b)`), o una instantánea se acepta sin revisarla. Usa valores literales o un oráculo independiente.
- **Mock que se desvía**: el doble devuelve o lanza algo que la dependencia real nunca haría. Toma su comportamiento de una fuente independiente (documentación, contrato, respuesta real grabada sin secretos).
- **En horizontal**: escribir todas las pruebas y después todo el código. Avanza en vertical: una costura, una prueba, la implementación mínima que la pasa.

## Al corregir un bug

Primero una prueba que falle por ese bug y pase con el arreglo; compruébalo en ambos sentidos. Si el bug es difícil de reproducir, usa `/diagnosticar-fallo`.
