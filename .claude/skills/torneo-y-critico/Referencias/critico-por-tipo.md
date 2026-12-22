# Criterios del crítico por tipo de entregable

Elige el bloque que corresponde y conviértelo en 4-8 criterios observables antes de construir. Cada criterio debe poder comprobarse leyendo o ejecutando algo.

## Interfaz

- Coincide con la referencia en jerarquía, espaciado, tipografía y estados (vacío, carga, error).
- Se puede usar solo con teclado y con lector de pantalla en el flujo principal.
- No hay regresión visual frente a la referencia en los anchos que usa el producto.
- Los textos y mensajes de error dicen qué pasó y qué hacer.

## API o servicio

- Contrato: rutas, códigos, formatos y errores coinciden con la referencia o el contrato publicado.
- Entradas inválidas se rechazan con un error claro; no se filtran datos ni trazas.
- Las pruebas del comportamiento nuevo pasan y cubren al menos un caso límite y uno de error.
- No hay regresión en los consumidores conocidos.

## Datos y migraciones

- El resultado se comprueba con una consulta antes/después reproducible.
- Hay vuelta atrás probada o una copia previa.
- No se pierden ni duplican registros; los totales cuadran.

## Documentación o proceso

- Una persona sin contexto puede seguirla sin preguntar.
- No contradice otros documentos del repositorio.
- Cada afirmación sobre el sistema remite a un archivo, comando o prueba real.

## Código interno o refactorización

- El comportamiento observable no cambia (pruebas existentes en verde, sin editarlas para que pasen).
- Hay menos complejidad que antes: menos ramas, duplicación o dependencias, con alternativa mínima.
- Los nombres y la estructura siguen las convenciones del repositorio.
