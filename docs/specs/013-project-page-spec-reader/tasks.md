# TASKS — SPEC-0013: Página do projeto e leitor de specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0013-project-page`. Executora: Claude. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.

- [x] **T1 — Leitor de specs no servidor** (FR-003, FR-004, AC-3, AC-4, AC-5, AC-7)
  - Feito (Claude, 29/11): no banco real o Vivere lista 131 specs em ~55 ms (quente); 38 delas (T-00 a T-36 e SPEC-0110) apontam para `plano/tarefas/`, fora de `docs/specs`, e mostram o aviso com o caminho registrado. Link de pasta e de arquivo para fora: recusados (403 no arquivo).
  - `src/spec-reader.js`: `listProjectSpecs(db, name)` (une `project_specs` e `production_specs`, grupo por estado, arquivos existentes) e `readSpecDoc(db, name, id, kind)` (pasta pela ordem do plano, `realpath` dentro de `docs/specs`, corte em 500 KB, contagem de tarefas).
  - Rotas `GET /api/projects/:name/specs` e `GET /api/projects/:name/specs/:id/:kind`.
  - `package.json` 1.1.0 → 1.2.0.
  - Pronto: `npm test` verde; teste novo cobre grupos, leitura, ausências e endereços manipulados.

- [x] **T2 — Markdown seguro** (FR-003, AC-3, borda de HTML)
  - Feito (Claude, 29/11): `FRONTEND_VERSION` 1.3.0 → 1.4.0 já aqui (regra da SPEC-0011). Links só `http(s)` viram link; relativos e `javascript:` ficam como texto.
  - `public/js/markdown.js` (`renderMarkdown(text)`), puro e testável no Node.
  - Pronto: teste cobre títulos, listas com caixas, tabelas, código, citação, links e escape.

- [x] **T3 — Página do projeto** (FR-001, FR-002, FR-005, AC-1, AC-2, AC-3, AC-4, AC-6, AC-8, AC-9)
  - `public/js/project-page.js`, seção `#ux-project-page` em `index.html`, estilos em `styles.css`, ligações em `app.js` (link no nome, "Abrir página" na gaveta, Tabela e Pipeline).
  - Feito (Claude, 29/11): versão já subiu na T2. Tarefas em tabela (`| T1 | ... FEITO`), formato do Vivere, também contam. Clique na linha continua abrindo a gaveta; o nome do projeto é o link da página.
  - Pronto: `npm test` verde; headless abre projeto, spec, plano e tarefas; recarregar mantém; J/K/Enter/Esc; 400 px sem rolagem lateral.

- [x] **T4 — Evidências e desempenho** (NFR-001, NFR-003)
  - Feito (Claude, 29/11): abrir spec mediana 18 ms (45 KB: 60 ms); lista inicial sem regressão (load −41 ms, dentro da faixa). `tools/headless/perf-compare.mjs` novo, reaproveitável nas próximas specs.
  - `tools/headless/spec13-page.mjs`, capturas e `evidencia/spec13/perf.md`.
  - Pronto: abrir spec ≤ 300 ms; lista inicial sem regressão em relação à `main`.
