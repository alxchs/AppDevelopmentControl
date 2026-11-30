# TASKS — SPEC-0016: Radar do portfólio

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0016-portfolio-radar`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Radar na tela** (FR-001 a FR-003, AC-1 a AC-7, NFR-002)
  - `public/js/radar.js`, modo "Radar" em `app.js`/`index.html`, CSS por tokens, `test/test_radar_spec16.mjs`. `FRONTEND_VERSION` 1.5.0 → 1.6.0.
  - Feito (Claude, 29/11): de quebra, o seletor de modos passa a quebrar linha em tela estreita (com 4 botões a página rolava de lado em 400 px).

- [x] **T2 — Evidências** (NFR-001)
  - `tools/headless/spec16-radar.mjs`, `evidencia/spec16/`.
  - Feito (Claude, 29/11): desenho com 20 bolhas em ~10 ms.
