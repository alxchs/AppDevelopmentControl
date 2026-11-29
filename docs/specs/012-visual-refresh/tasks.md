# TASKS — SPEC-0012: Novo visual da dashboard

Status: APROVADO pela Claude (28/11/2026). Branch: `feature/visual-refresh`. Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde (Node ≥ 22, ver `INSTRUCTIONS_OPERARY.md`).
Referência visual e de código: `public/preview.html`, `public/preview.css`, `public/preview.js` e `previa/*.png`. Porte, não reinvente.

- [x] **T1** (Claude): registrar SPEC-0012 em `docs/production/` e `SPECS.md`; spec, plan e tasks aprovados; `FRONTEND_VERSION` 1.1.0 → 1.2.0.

- [x] **T2 — Tokens e base visual** (NFR-1, NFR-2, NFR-3, AC-2)
  - Em `public/styles.css`, acrescente os tokens `--ux-*` e as classes de `preview.css` com prefixo `ux-` (`.top`→`.ux-top`, `.row`→`.ux-row`, `.dot`→`.ux-dot`, `.meter`→`.ux-meter`, `.btn`→`.ux-btn`, etc.). Mantenha o que já existe (scrollbar).
  - `body` em `index.html`: troque `bg-slate-950 text-slate-100 font-sans` por `class="ux-body"` (fundo `--ux-bg`, fonte do corpo). Não toque nos modais.
  - Pronto: `npm test` verde; página atual ainda funciona (só mudou fundo/fonte).

- [x] **T3 — Cabeçalho, frase, "Esperando você" e números** (FR-1, FR-2, FR-3, AC-1, AC-2, AC-6, D-2)
  - `index.html`: novo `<header class="ux-top">` (marca, `#scan-status-pill` e `#version-pill` como texto, `#btn-copy-lan` discreto, botões `#btn-export-notebooklm` "Briefing", `#btn-add-project` "Novo projeto", `#btn-rescan` "Sincronizar" primário). Apague `#project-spotlight-section`, `#kpi-cards`, `#alexandre-panel`, a seção dos gráficos, o `<footer>` e o `<script src="vendor/chart.umd.min.js">`. Crie `#ux-hero` (h1 + p), `#ux-waiting-list`, `#ux-stat-list`, `#ux-specs-bar`, conforme `preview.html`.
  - `app.js`: porte `renderHero`, `renderWaiting`, `renderNumbers` de `preview.js` (use `escapeHtml`). Remova `renderKpis`, `renderAlexandrePanel`, `renderCharts`, `activityChart`, `specsChart` e as chamadas em `loadAllData`. Item de "Esperando você" abre a gaveta (`data-action="open-drawer"`; até T5 pode abrir o modal). `renderScanStatus` e `renderVersions` só trocam texto/classe `ux-` (mantenha `Atualizado às`).
  - Apague `public/vendor/chart.umd.min.js`.
  - Pronto: `npm test` verde; `grep -n "Chart\|kpi-\|chart-" public/app.js public/index.html` vazio.

- [x] **T4a — Lista agrupada no lugar dos cartões** (FR-4, AC-3, AC-5, D-1, AC-8)
  - `index.html`: troque `#projects-grid` por `#ux-groups`; seletor de visão `#btn-view-list` (Lista, padrão), `#btn-view-pipeline`, `#btn-view-table`; chips de filtro sem emoji, gerados por `renderFilters()` com contagem (Todos, Bloqueados, Em tração, Em incubação, Estáveis, Pausados, Com modificações, Com worktrees); mantenha `#search-input`, `#btn-clear-search`, `#sort-select`, `#filtered-count`, `#total-count`.
  - `app.js`: `currentViewMode = 'list'`; `setViewMode` com `'list'`; `renderProjectsList(filtered)` portado de `row()`/`renderGroups()` da prévia, agrupando por `health_status` (`paused`+`stale` = Pausados) e respeitando a ordem de `#sort-select` dentro de cada grupo. Novo filtro `health-paused`. Apague `renderProjectsGrid`.
  - Coluna "Atenção": `N para você` (âmbar), `N arquivos sem commit` (cinza), `prodAlertCounts(p.production)` e `p.production?.status === 'rejected' ? prodSourceBadge(p.production) : ''` (o teste 0007 exige exatamente 2 ocorrências de cada no arquivo).
  - Pronto: `npm test` verde.

- [x] **T4b — Pipeline e Tabela abrem a gaveta** (AC-9)
  - Em `renderProjectsTable` e `renderProjectsPipeline`, troque `onclick="setSpotlightProject(...)..."` por `data-action="open-drawer" data-project="..."`. Não mude mais nada nessas duas funções.
  - Pronto: `grep -n "setSpotlightProject" public/app.js` só aparece em código que T5 vai apagar.

- [x] **T5 — Gaveta de detalhe; remove spotlight** (FR-5, AC-4, AC-9, NFR-3)
  - `index.html`: `<aside id="ux-drawer" aria-hidden="true">` e `#ux-scrim`, como na prévia.
  - `app.js`: porte `openDrawer`/`closeDrawer`; acrescente o botão "Abrir painel completo" (`data-action="open-modal"`). Delegação: `open-drawer` → `openDrawer`. Esc fecha o modal se aberto, senão a gaveta. Foco no "Fechar" ao abrir; volta ao elemento de origem ao fechar. `?open=<nome>` abre a gaveta (só para prova).
  - Apague `spotlightCurrentProject`, `initOrUpdateSpotlight`, `navigateSpotlight`, `setSpotlightProject` (e o `window.setSpotlightProject`), `renderSpotlightPanel`, o listener de `#spotlight-project-select`/prev/next/`#btn-spotlight-open-modal`, `focus-spotlight` da delegação, e `getPipelineStageBadge` se ficar sem uso.
  - Pronto: `npm test` verde; `grep -n "spotlight" public/` vazio.

- [x] **T6 — Limpeza, versão, teste e evidência** (AC-1..AC-9)
  - Apague `public/preview.html`, `public/preview.css`, `public/preview.js`.
  - Confira `FRONTEND_VERSION = '1.2.0'` (já subido no T1, para o `npm test` ficar verde desde o início).
  - Crie `test/test_visual_spec12.mjs` (sem servidor, leitura de arquivos) cobrindo o "Teste por AC" do `plan.md` (AC-2, AC-3, AC-5, AC-6, AC-8, delegação de AC-4/AC-9); inclua no `scripts.test` do `package.json`.
  - Evidência: suba o servidor oculto em outra porta (`PORT=3399`), capture com Chrome `--headless=new` (sem janela, METODO §21) `evidencia/depois-1440.png` (1440x3000), `evidencia/gaveta.png` (`?open=Vivere`, 1440x1000), `evidencia/estreito.png` (600x1200). Pare só o processo que você subiu.
  - AC-7: na `main` e na branch, meça com o mesmo comando a soma de bytes de `/`, `app.js`, `styles.css` e scripts carregados pelo `index.html`, e o tempo do Chrome headless até gerar a captura (3 rodadas, mediana). Registre em `evidencia/perf.md`.
  - `node tools/check-version-bump.mjs` verde. Atualize `docs/production/` (estado `in_validation`, evento) e regenere `SPECS.md` com `node tools/gen-specs-md.mjs`.
  - Pronto: `npm test` verde; relatório por AC (CONFIRMED / NOT TESTED) com saída literal e `git diff --stat main...HEAD`.
