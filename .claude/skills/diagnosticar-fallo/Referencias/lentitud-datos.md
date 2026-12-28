# Lentitud causada por datos

Referencia de `/diagnosticar-fallo`. Úsala cuando la espera viene de consultas, API o listas grandes. No es una lista de mejoras para aplicar entera: mide, corrige primero la causa que más tiempo consume, vuelve a medir y repite con las que queden en esa misma pantalla. Termina cuando el número de consultas no crece con las filas y ninguna recorre una tabla grande para devolver pocas.

## Antes de medir

- Usa un entorno local con datos de prueba en un volumen parecido al real. Con 20 filas todo parece rápido.
- Anota, para la misma pantalla o petición, el tiempo total, el número de consultas y el tiempo de la más lenta.
- Activa el registro de consultas solo en local y sin mostrar datos personales ni parámetros sensibles.

## Causas y arreglos

| Causa | Cómo se comprueba | Arreglo mínimo | Cuidado con |
| --- | --- | --- | --- |
| **Consultas repetidas (N+1)** | El número de consultas crece con el número de filas: compáralo con 5 y con 50. | Traer los datos relacionados en una consulta o en un lote. | Una unión que multiplica filas o rompe la paginación. |
| **Falta un índice** | El plan de la consulta lenta (`EXPLAIN` o equivalente) recorre la tabla entera para devolver pocas filas. | El índice que necesita esa consulta. | Cada índice frena las escrituras y ocupa espacio: no indexes todas las columnas por las que se busca u ordena. Añádelo al esquema o a la migración del proyecto como parte del arreglo; aplicarlo en producción se autoriza aparte. |
| **Se pide de más** | La respuesta trae filas o campos que la pantalla no usa. | Paginar y pedir solo lo necesario. | Contratos con otros consumidores. |
| **Se recalcula lo que apenas cambia** | La misma consulta, con el mismo resultado, se repite entre peticiones. | Caché con caducidad o invalidación definida. | Nunca guardes datos de un usuario en una caché compartida. Sin una regla de caducidad, no la añadas. |
| **Imágenes fuera de pantalla** | Se descargan al abrir imágenes que aún no se ven. | Carga diferida con ancho y alto reservados. | No difieras la imagen principal de la primera pantalla. |

## Si ya es rápido pero lo parece poco

Actualiza la pantalla antes de que responda el servidor solo si la acción casi nunca falla y se puede deshacer. Si falla, vuelve al estado anterior y dilo. No lo uses en pagos, borrados definitivos ni acciones irreversibles.

## Cierre

Da el tiempo y el número de consultas antes y después, en el mismo escenario y con el mismo volumen. Si el proyecto lo permite, deja una prueba que falle cuando el número de consultas vuelva a crecer con las filas.
