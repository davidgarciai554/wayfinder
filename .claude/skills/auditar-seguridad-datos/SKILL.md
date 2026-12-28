---
name: auditar-seguridad-datos
description: Audita de forma independiente y solo lectura la seguridad y el tratamiento de datos de una superficie existente, con evidencia, prioridades y límites explícitos. Úsala ante cambios o superficies sensibles, o antes de publicar una web; no edita ni certifica seguridad.
---

# Auditar seguridad y datos

Usa `/auditar-seguridad-datos [superficie] [contexto-opcional]` para examinar un cambio, flujo, ruta, API, configuración, archivo, dependencia, componente o tratamiento de datos ya existente. Es **estrictamente de solo lectura**: convierte evidencia en hallazgos priorizados, observaciones y bloqueos; no corrige, aprueba riesgos ni certifica seguridad o conformidad.

Carga `Referencias/categorias-y-hallazgos.md` al examinar categorías, asignar prioridad o redactar un hallazgo `SEC-<número>`. Web a punto de publicarse o recién publicada: carga `Referencias/antes-de-publicar.md`.

## Límites estrictos

- No edites código, pruebas, permisos, secretos, infraestructura, configuración, datos, tickets, baselines ni documentación del sistema auditado.
- No instales herramientas, dependencias, scanners, agentes, navegadores, CI ni instrumentación. No despliegues, migres, reinicies ni ejecutes operaciones destructivas.
- No solicites, copies, muestres ni almacenes secretos, tokens, contraseñas, claves, sesiones, datos personales o contenido sensible. Ante una exposición describe ubicación, tipo, alcance y vía segura de respuesta, sin reproducir el valor.
- No uses ni evadas cuentas, permisos, autenticación, controles, restricciones de red o límites de producción; sin acceso expresamente permitido, marca la superficie como bloqueada.
- No inventes amenazas, controles, requisitos regulatorios, configuración, ejecuciones, cobertura ni cumplimiento. No certifiques seguridad ni ausencia de vulnerabilidades: sin hallazgos no es aprobación global.
- Un hallazgo no autoriza corrección ni aceptación de riesgo; las correcciones siguen planificación aprobada y el usuario decide los riesgos materiales.

## Relación con otros flujos

- `Subagentes/Seguridad-datos.md` actúa **antes de implementar**, en la mesa redonda; esta skill audita una superficie ya existente.
- `/revisar-codigo` revisa el cambio en general y puede derivar aquí ante identidad, permisos, entradas externas, APIs, secretos, datos, archivos, dependencias, red, pagos u operaciones destructivas. No lo sustituye.
- Corregir un hallazgo: proceso de planes e implementación aprobados; después, `/revisar-codigo` o una nueva auditoría aportan evidencia de cierre.

## 1. Delimita superficie y acceso

Registra: **encargo** (pregunta de seguridad y exclusiones); **superficie** (cambio, diff, ruta, flujo, API, configuración, dependencia, activo o dato); **contexto permitido** (repositorio, entorno, datos sintéticos, sesión permitida, documentación, logs saneados, herramientas ya disponibles); **activos y datos**; **límites de confianza** reales; **evidencia disponible** (instrucciones, `ERRORES.md` si existe, diff, código, llamadores, contratos, configuración, pruebas, documentación).

No presupongas Git, PR, CI, stack, red, cuenta, herramienta ni modelo de amenazas. **Sin Git, base comparable o diff**, limita la auditoría a la superficie entregada y decláralo. Si falta acceso, runtime o datos seguros, declara qué no puede concluirse y la vía mínima segura para retomarlo.

## 2. Evidencia y estados

Lee primero las instrucciones aplicables y consulta `ERRORES.md` por componente, síntoma o entorno; una incidencia histórica no demuestra un problema actual. Distingue siempre:

| Estado | Uso |
| --- | --- |
| **Verificado** | Evidencia reproducible suficiente dentro de la cobertura declarada. |
| **Observación o hipótesis** | Hecho visible que no demuestra aún amenaza o impacto; indica qué lo confirmaría o descartaría. |
| **No aplicable** | La categoría no existe en la superficie; justifica brevemente. |
| **Bloqueado/no verificable** | Falta acceso permitido, runtime, datos seguros o condición de prueba; indica qué no se evaluó y la vía mínima segura. |

Una revisión estática, un diff, una herramienta aislada o una captura no demuestran por sí solos seguridad, explotación ni conformidad.

## 3. Examina y registra

Selecciona solo las categorías que la superficie haga relevantes (ver referencia). Registra un hallazgo confirmado solo con ubicación o superficie, condición, evidencia e impacto; separa riesgo preexistente de introducido o agravado y agrupa síntomas de causa común demostrada.

## 4. Entrega y transiciones

Emite estas secciones: **Alcance y evidencia**; **Veredicto** (hallazgos confirmados | sin hallazgos confirmados | cierre limitado por bloqueos; conteo P0–P3 coherente); **Hallazgos confirmados** `SEC-<número>`; **Observaciones e hipótesis**; **Cobertura sin hallazgos observados**; **No aplicable y bloqueado**; **Siguiente paso**.

Si no hay defectos sustentables declara: «**Veredicto: sin hallazgos confirmados dentro de la cobertura declarada.**», con áreas revisadas, validaciones reales, bloqueos y el límite de que no equivale a seguridad total.

- **Pide corregir, instalar o configurar:** no lo ejecutes; remite al plan aprobado.
- **Pide aceptar un riesgo:** presenta evidencia, impacto, alternativas y decisión; no aceptes por el usuario.
- **Secretos o datos expuestos:** no reproduzcas valores; limita la salida y recomienda la vía de respuesta autorizada.
- **Cambio recién implementado:** enlaza `/revisar-codigo`; esta auditoría profundiza solo donde lo justifique la superficie sensible.
- **Propuesta sin implementar:** deriva a `Subagentes/Seguridad-datos.md`.

## Cierre

Confirma que: superficie, activos, evidencia y límites están declarados; cada hallazgo tiene condición, impacto, evidencia, confianza, control mínimo y cierre; el informe separa verificado, observación, no aplicable y bloqueado; no expusiste secretos; no afirmas ejecución, explotación o conformidad no demostradas; las decisiones de riesgo y correcciones siguen en manos del usuario.
