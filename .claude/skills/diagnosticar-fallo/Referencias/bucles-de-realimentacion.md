# Bucles de realimentación para diagnosticar

Elige la primera opción viable, más o menos en este orden. Usa las herramientas que el proyecto ya tenga; no instales nada sin aprobación.

1. **Test que falla** en la frontera que alcance el bug: unitario, de integración o e2e. Es la opción preferida porque luego se queda como prueba de regresión.
2. **Script HTTP** (`curl` o similar) contra un servidor de desarrollo local, comparando código, cuerpo y efectos.
3. **CLI con fixture**: invoca el programa con una entrada fija y compara la salida con una instantánea buena conocida (`diff`).
4. **Navegador headless** (Playwright o la herramienta del proyecto) que recorre la interfaz y comprueba DOM, consola y red.
5. **Traza capturada**: guarda en disco una petición, payload o registro de eventos real (sin secretos ni datos personales) y reprodúcelo aislado a través del mismo camino de código.
6. **Arnés mínimo desechable**: levanta solo la parte necesaria (un servicio, dependencias simuladas) y ejercita el camino del bug con una sola llamada.
7. **Propiedades o fuzz**: si el fallo es «a veces sale mal», genera cientos o miles de entradas y busca el patrón del fallo (ver `verificar/Referencias/tipos-de-prueba.md`).
8. **Bisección**: si apareció entre dos estados conocidos (commit, versión, dataset, configuración), automatiza «arranca en X, comprueba» para `git bisect run` o una búsqueda binaria equivalente.
9. **Diferencial**: misma entrada por versión vieja y nueva (o dos configuraciones) y compara las salidas normalizando lo irrelevante.
10. **Bucle con persona**, como último recurso: si alguien tiene que pulsar algo, guíale con un script que pida cada paso y recoja la salida en un archivo, para que el bucle siga siendo estructurado y repetible.

## Señal útil

- **Rápida**: segundos mejor que minutos; cuantas más iteraciones, antes aparece la causa.
- **Nítida**: comprueba el síntoma concreto (valor, mensaje, tiempo), no solo que el proceso termine.
- **Determinista**: fija reloj, semilla, zona horaria, orden y red; aísla directorio de datos y puerto.
- **Específica**: debe fallar por *este* bug; un fallo por otra causa es ruido.

## Regresiones de rendimiento

La señal es una medida con umbral: mide varias veces, usa la mediana, fija la carga y el entorno, y compara contra el estado bueno conocido. Un perfil (profiler, trazas, `EXPLAIN`) localiza dónde se va el tiempo antes de cambiar código.

Fuente de inspiración: skill `diagnosing-bugs` de [mattpocock/skills](https://github.com/mattpocock/skills) (MIT), adaptada.
