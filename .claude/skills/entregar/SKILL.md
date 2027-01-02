---
name: entregar
description: Entrega automática al cerrar una tarea con validaciones en verde. Hace commit, push de la rama de tarea y abre un PR contra developer, nunca en developer ni main/master, sin merge ni forzado. Úsala al terminar una tarea en un proyecto con los hooks del preset BatClaude activos.
---

# Entregar

Usa `/entregar` al cerrar una tarea cuyas validaciones han pasado. Cubre únicamente commit, push de la rama de tarea y PR. Migraciones, infraestructura, etiquetas, releases y merge siguen requiriendo autorización explícita; el visto bueno al merge incluye el despliegue habitual (`git-y-operaciones-sensibles.md`).

## Ramas

`developer` es la rama de trabajo y `main` (o `master`), la versión de producción. Cada tarea va en su rama, creada desde `developer`, y su PR va contra `developer`. Pasar de `developer` a `main` es publicar: solo con autorización explícita.

La **base** es `developer` si existe en el remoto (`git ls-remote --heads origin developer`). Si no existe, no la crees: usa la rama por defecto del remoto e indícalo en el informe.

## Precondiciones

Comprueba las cinco. Si alguna falla, no entregues: pide autorización explícita o cierra con `BLOQUEADO`.

1. **Hooks del preset activos.** `git ls-files .claude/settings.json .claude/hooks` muestra `settings.json`, `bloquear-git-destructivo.mjs` y `guardia-worktree.mjs`, y existe `.claude/settings.json` en el árbol. Sin ellos no hay bloqueo determinista y esta skill no aplica.
2. **Rama de tarea.** `git rev-parse --abbrev-ref HEAD` no es `developer`, `main`, `master` ni `HEAD` (estado separado). Si estás en `developer` con los cambios sin commit, crea la rama con `git switch -c <tipo>/<tarea>`: se los lleva. Si ya hay commits locales en `developer`, no los muevas: pregunta.
3. **Validaciones en verde.** Tienes la salida real de las validaciones relevantes de esta tarea, sin fallos. Si algo falló, aplica «Validaciones fallidas».
4. **Dependencias sin fallos críticos.** Por cada `package-lock.json` versionado (`git ls-files '*package-lock.json'`), ejecuta `npm audit` en su carpeta. Una vulnerabilidad crítica con arreglo compatible (`npm audit fix`, nunca `--force`) detiene la entrega hasta corregirla o hasta que el usuario decida; las demás se cuentan en el informe. Sin red, dilo y sigue. En otros ecosistemas usa su comando equivalente solo si ya está instalado.
5. **Árbol comprendido.** `git status --short` solo contiene cambios de esta tarea. No incluyas cambios ajenos ni archivos que no entiendas.

## Procedimiento

1. Prepara solo los archivos de la tarea: `git add <rutas>`. Nunca `git add -A` sobre un árbol con cambios ajenos.
2. Revisa lo preparado antes del commit:
   - `git diff --cached --name-only`: sin `.env*`, claves (`*.pem`, `*.key`, `id_rsa*`), credenciales, volcados de datos personales ni artefactos de build.
   - `git diff --cached --numstat`: una línea con `-` en lugar de números es un binario; quítalo salvo que la tarea lo exija y esté justificado.
   - `git diff --cached`: busca tokens, contraseñas o URLs con credenciales. Ante la duda, no publiques y pregunta.
3. `git commit` con un mensaje que describa el cambio y su motivo, siguiendo la convención del repositorio. Sin `--no-verify`.
4. `git push -u origin HEAD`. Si se rechaza por historia divergente: `git fetch origin` y `git merge origin/<rama>`; ante un conflicto, **detente** y deja que el usuario lo resuelva. Nunca rebase de una rama publicada ni forzado.
5. Si no hay PR abierto para la rama: `gh pr create --base <base>` con título y cuerpo (qué cambia, por qué, validaciones y su resultado, qué queda sin verificar). Si ya existe, el push lo actualiza. Si `gh` no está disponible o falla, informa de la rama publicada y del comando pendiente.
6. Nunca `gh pr merge`, auto-merge ni cierre del PR.

## Validaciones fallidas

No hay push ni PR. Como mucho, un commit local en la rama de la tarea (si ayuda a no perder trabajo) y cierre `BLOQUEADO` con la salida relevante, sin secretos.

## Informe

Cierra con el estado (`clasificacion-y-cierre.md`), el commit, la rama publicada, el enlace del PR y lo que quede sin verificar.
