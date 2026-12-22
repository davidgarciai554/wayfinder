# Desarrollo y evidencia

Regla textual: no ejecuta comandos ni autoriza acciones. Las instrucciones locales y los controles automatizados más específicos prevalecen.

## Antes de cambiar

1. Lee instrucciones, documentación y configuración del área afectada; delimita resultado, superficie y requisitos explícitos.
2. Separa **hechos comprobados**, **supuestos**, **decisiones pendientes** y **bloqueos**. Descubre patrones y capacidades existentes antes de crear nada.
   APIs de framework o biblioteca: consulta la documentación oficial de la versión del manifiesto; cítala o márcalo como supuesto.
3. Si falta una decisión que cambie comportamiento, alcance, datos, seguridad o experiencia, pídela; no la sustituyas por una suposición.

## Solución mínima

Detente en la primera opción que cubra los requisitos: (1) no cambiar si la necesidad es especulativa; (2) reutilizar lo existente; (3) capacidad nativa o biblioteca estándar; (4) dependencia ya instalada; (5) implementación nueva mínima.

Limita el cambio al objetivo, respeta arquitectura e interfaces y corrige la causa raíz. No añadas dependencias, capas ni flexibilidad hipotéticas. Si dejas un límite conocido, documéntalo con la condición para evolucionarlo. La simplicidad nunca justifica quitar validación, seguridad, accesibilidad o integridad.

Toda dependencia nueva exige la alternativa descartada, evidencia de mantenimiento, adopción y licencia, y decisión del usuario.

## Protocolo de confusión

Si los requisitos se contradicen, el código no encaja con lo descrito, dos intentos fallan sin explicación o una decisión de arquitectura no se deduce: para, expón 2-3 opciones reales con su coste y recomienda una. No adivines.

## Evidencia y cierre

- Descubre la comprobación más específica disponible y amplíala según el riesgo. No inventes comandos, resultados ni cobertura.
- Si no puedes comprobar algo, declara qué falta, qué lo bloquea y cómo verificarlo; la ausencia de evidencia contraria no es éxito.
