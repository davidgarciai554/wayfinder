# Tipos de prueba que merecen inversión

Úsalos solo cuando haya invariante u oráculo claro; no los impongas por defecto. Usa la biblioteca que el proyecto ya tenga (p. ej. fast-check, Hypothesis, proptest).

## Extremo a extremo
Si solo puedes elegir uno, este: describe un flujo real de usuario y es difícil de engañar (o funciona todo o no). Un buen fallo e2e dice *qué* se rompió (captura, descripción), no solo «timeout».

## Propiedades
Declara algo que no puede fallar y genera miles de entradas para refutarlo. Detecta casos límite sin el sesgo de quien escribió el código.
- Round-trip: codificar y decodificar devuelve el original (parsers, serialización).
- Invariantes: el saldo nunca es negativo.
- Idempotencia: aplicar dos veces (migración, normalización, reintento) = aplicar una.
- Equivalencia: la versión optimizada da lo mismo que la ingenua y correcta.

## Diferenciales
Migraciones y rewrites: ejecuta sistema viejo y nuevo con las mismas entradas (aleatorias o muestreadas de producción) y compara. Normaliza diferencias irrelevantes (espacios, orden) y mantén una lista de cambios aprobados.

## Higiene
Un test inestable enseña al agente a relanzar en vez de arreglar; uno lento reduce las pruebas que se ejecutan. Las pruebas pesadas, antes del commit.
