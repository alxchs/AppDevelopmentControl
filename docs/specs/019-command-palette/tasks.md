# TASKS — SPEC-0019: Procurar tudo com Ctrl+K

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0019-command-palette`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Índice e busca aproximada** (FR-001, FR-002, AC-2, AC-4, NFR-001)
  - `getSearchIndex` + `GET /api/search-index`; `public/js/search.js`; `test/test_palette_spec19.mjs`. `package.json` 1.3.0 → 1.4.0.
  - Feito (Claude, 29/11): primeira versão levava até 97 ms no teste; com campos normalizados guardados por item e filtro antes da distância de edição caiu para 28 ms (frio) e 2–6 ms (quente).

- [x] **T2 — Caixa Ctrl+K** (AC-1, AC-3, AC-5, AC-6, AC-7)
  - `public/js/palette.js`, botão "Procurar", CSS, ligação no `app.js`. `FRONTEND_VERSION` 1.6.0 → 1.7.0.
  - Feito (Claude, 29/11): Enter escolhe o resultado de maior nota (antes, "tema linho" abria uma spec do primeiro grupo).

- [x] **T3 — Evidências**
  - `tools/headless/spec19-palette.mjs`, `evidencia/spec19/`.
