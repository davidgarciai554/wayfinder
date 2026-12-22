---
name: sesiones-paralelas
description: Trabaja una tarea en su propio worktree para que varias sesiones de Claude Code avancen en paralelo sin pisarse. Úsala solo cuando el usuario pida worktrees, el repositorio tenga claude.mode equipo o haya que limpiar worktrees ya fusionados.
---

# Sesiones paralelas con worktrees

**Por defecto no se usan worktrees:** se trabaja en la carpeta de siempre, con una rama por tarea creada desde `developer` (`entregar`). No los crees por iniciativa propia.

Son opcionales por repositorio. Con `git config claude.mode equipo`, cada sesión trabaja en su propio worktree y rama, y el hook `guardia-worktree` bloquea `Edit`/`Write`/`NotebookEdit` en el checkout compartido. Se desactiva con `git config --unset claude.mode`.

## Antes de empezar: hooks versionados

Los worktrees salen de la rama remota (`origin/HEAD`), así que los hooks solo existen en ellos si están versionados. Para que partan de `developer`: `git remote set-head origin developer`.

- **Con `EnterWorktree`:** antes de crearlo, ejecuta `git ls-files .claude/settings.json .claude/hooks`.
- **Con `claude -w <tarea>`:** la sesión ya arrancó dentro del worktree; ejecuta la misma comprobación al cargar esta skill.

Si no aparecen `settings.json`, `bloquear-git-destructivo.mjs` y `guardia-worktree.mjs`, **avisa**: en ese worktree no hay bloqueo determinista y la skill `entregar` no aplica. Propón versionarlos en un cambio aparte.

## Arranque

1. Elige un nombre corto de tarea: `claude -w <tarea>` desde la terminal, o la herramienta `EnterWorktree` dentro de una sesión. El worktree queda en `.claude/worktrees/<tarea>` con la rama `worktree-<tarea>`.
2. El plan de la tarea (`Planes/…`) se registra **dentro del worktree**: viaja en su rama y su PR.
3. Una segunda tarea en el mismo worktree solo con el árbol limpio y una rama nueva (`git switch -c <otra-tarea>`).

## Bootstrap del worktree

- `.worktreeinclude` en la raíz lista los archivos ignorados que se copian al crear el worktree (por ejemplo `.env`). Solo copia en local; nunca versiones `.env`.
- Instala dependencias si el worktree las necesita (`npm ci` o el equivalente del proyecto).
- Recursos por sesión: si el proyecto usa una base de datos o un puerto, usa uno distinto por worktree para no compartir estado.
- Añade `.claude/worktrees/` al `.gitignore` del proyecto si no está.

## Subagentes que escriben en paralelo

En modo equipo, lanza cada subagente que edite con `isolation: worktree`; un único integrador une los resultados. Los subagentes de solo lectura no lo necesitan.

## Límites conocidos

- La guardia no ve escrituras hechas con `Bash` o `PowerShell` (redirecciones, `sed -i`, scripts). En modo equipo, no escribas archivos desde la shell en el checkout compartido.
- Si falta `node` o el archivo de un hook, Claude Code no recibe el código 2 y la orden pasa. La comprobación de «Antes de empezar» lo detecta.
- `batclaude init` se niega a ejecutarse si hay worktrees en `.claude/worktrees/`: para actualizar el preset sin tocarlos usa `batclaude update`.

## Limpieza

Solo a mano y solo worktrees fusionados y limpios:

1. `git worktree list` y, para cada uno, comprueba que `git -C <ruta> status --short` está vacío y que su rama está fusionada (`git branch --merged <base>`).
2. `git worktree remove <ruta>` y `git branch -d <rama>`. Nunca `--force` ni `branch -D`.
3. Si un worktree tiene cambios sin commit o su rama no está fusionada, no lo toques: informa.
