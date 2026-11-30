# TASKS — SPEC-0017: Calendário de atividade e linha do tempo das specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0017-activity-timeline`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Commits por dia e datas das specs** (FR-001 a FR-003, AC-3, AC-6, NFR-001)
  - `src/timeline.js`, scanner, `project_daily_commits`, rotas. `package.json` 1.5.0 → 1.6.0.
  - Feito (Claude, 29/11): a primeira versão com um `git log --all` a mais deu +12,2% na sincronização (acima do limite de 10%); passou a reaproveitar a leitura que já existia.

- [x] **T2 — Telas** (AC-1, AC-2, AC-4, AC-5, NFR-002)
  - `public/js/timeline.js`, aba e modo "Linha do tempo", comando no Ctrl+K. `FRONTEND_VERSION` 1.8.0 → 1.9.0.

- [x] **T3 — Evidências**
  - `tools/headless/spec17-timeline.mjs`, `evidencia/spec17/`.
