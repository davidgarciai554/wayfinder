Transcripts sintéticos para `test/usage.test.ts` (plan 2026-12-15, incremento 1). No se copian de sesiones reales: los genera a mano un script fuera del repositorio con la misma forma que escribe Claude Code 2.1.332 (campos `type`, `message.model`, `message.id`, `requestId`, `timestamp`, `isSidechain`, `agentId` y `message.usage`), observada en este PC solo por nombres de campos y tipos.

- `claude/<sesión>.jsonl`: sesión principal. Un mensaje repartido en dos líneas, un mensaje `<synthetic>`, llamadas a `wf_set_status` y `wf_log`, un texto canario (`CANARY-7f3a-NEVER-STORED`) en el contenido y una última línea a medias.
- `claude/tail.txt`: el resto de esa última línea, que las pruebas añaden para simular que el transcript crece.
- `claude/<sesión>/subagents/`: un subagente (`agent-a1.jsonl`) y otro anidado como los de los flujos (`workflows/wf_1/agent-b2.jsonl`).
