# TASKS — SPEC-0015: Caixa de entrada "Esperando você" com triagem

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0015-waiting-inbox`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Detecção sem falso positivo, impressão digital e marcações** (FR-001 a FR-004, AC-1, AC-2, AC-4, AC-5, AC-6)
  - `src/actions.js`; scanner com linha, corpo e impressão; `db` migração v3, `action_marks`, primeira detecção, filtros; rotas `GET /api/alexandre-actions[?all=1]` e `POST /api/actions/mark`. `package.json` 1.2.0 → 1.3.0.
  - Pronto: `test/test_inbox_spec15.mjs` verde.
  - Feito (Claude, 29/11): no banco real copiado, 20 → 11 itens; PDFReader, DevToolchain e SmartDockGroups deixam de ser bloqueados. Menção entre crases também deixou de contar (era a causa das 2 pendências falsas do `spec-004`).

- [x] **T2 — Caixa de entrada na tela** (AC-3, AC-7, AC-8)
  - `public/js/inbox.js`, `public/js/views.js`, aba na página do projeto, ligação do "Esperando você" do painel. `FRONTEND_VERSION` 1.4.0 → 1.5.0.
  - Pronto: headless abre a caixa, marca, desfaz e usa o teclado; aba do projeto só com os itens dele.

- [x] **T3 — Evidências** (NFR-001)
  - `tools/headless/spec15-inbox.mjs`, `tools/headless/scan-compare.mjs`, `evidencia/spec15/`.
  - Pronto: sincronização no máximo 10% mais lenta que a `main`.
