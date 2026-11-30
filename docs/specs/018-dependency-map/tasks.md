# TASKS — SPEC-0018: Mapa de dependências entre specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0018-dependency-map`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Importar dependências e montar o grafo** (FR-001, AC-3, AC-5, AC-6, AC-7)
  - Coluna `dependencies_json`, `getDependencyInputs`, `src/dependencies.js`, rota. `package.json` 1.4.0 → 1.5.0.
  - Feito (Claude, 29/11): a lista de nível do controle não era importada; sem ela o mapa ficaria vazio em todos os projetos.

- [x] **T2 — Aba Dependências** (AC-1, AC-2, AC-4, FR-002, NFR-002)
  - `public/js/depmap.js`, CSS, ordem das abas. `FRONTEND_VERSION` 1.7.0 → 1.8.0.

- [x] **T3 — Evidências** (NFR-001)
  - `tools/headless/spec18-depmap.mjs`, `evidencia/spec18/`.
