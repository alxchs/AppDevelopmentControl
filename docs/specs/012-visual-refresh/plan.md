# PLAN — SPEC-0012: Novo visual da dashboard

Status: APROVADO pela Claude (28/11/2026). Fonte do visual: prévia `public/preview.html|css|js` (commit 5034ebf) e capturas em `previa/`.

## Arquitetura lida no código (CONFIRMED em 28/11/2026)

- `public/index.html` (606 linhas): Tailwind local (`vendor/tailwindcss.min.js`) com classes utilitárias; Lucide e Chart.js locais; `styles.css` só tem scrollbar e `.filter-chip.active`.
- `public/app.js` (1718 linhas), ES module. Estado global: `allProjects`, `allAlexandreActions`, `kpiData`, `currentFilter`, `currentSort`, `currentViewMode` ('cards'|'pipeline'|'table'), `activityChart`, `specsChart`.
  - `loadAllData()` chama `renderLanInfo`, `renderVersions`, `renderScanStatus`, `renderKpis`, `renderCharts`, `renderAlexandrePanel`, `initOrUpdateSpotlight`, `applyFilterAndRender`.
  - `applyFilterAndRender()` faz busca (`intelligentSearch`), filtro (`currentFilter` com valores `health-*`, `with-worktrees`, `tree-dirty`), ordenação (`currentSort`) e despacha para `renderProjectsGrid` / `renderProjectsPipeline` / `renderProjectsTable`.
  - Delegação de clique em `[data-action]`: `open-modal`, `focus-spotlight`, `copy-cmd`.
  - Spotlight: `spotlightCurrentProject`, `initOrUpdateSpotlight`, `navigateSpotlight`, `setSpotlightProject` (exposto em `window`), `renderSpotlightPanel`, `getPipelineStageBadge` (usado também pelo spotlight bar).
  - Tabela (linha 893) e Pipeline (linha 1688) chamam `setSpotlightProject(...)` por `onclick` inline.
- `public/production-ui.js`: `prodSourceBadge`, `prodAlertCounts`, `prodPanelHtml` (globais, carregado antes de `app.js`).
- Dados: `GET /api/projects` (campos usados: `name`, `path`, `stack`, `purpose`, `health_status`, `health_reason`, `current_phase`, `next_action`, `changes_7d`, `changes_30d`, `total_specs`, `done_specs`, `alexandre_pending_count`, `uncommitted_count`, `worktree_clean`, `worktrees`, `last_commit_message`, `last_agent`, `days_since_last_change`, `sdd_score`, `stepper[]` com `spec_id`/`title`/`status`, `production`), `GET /api/kpis` (`totalProjects`, `activeProjectsMonth`, `commits7d`, `totalWorktrees`, `totalSpecs`, `doneSpecs`, `totalPoints`, `donePoints`), `GET /api/alexandre-actions` (`project_name`, `file_path`, `title`, `snippet`), `GET /api/status` (`lastScanAt`, `isScanning`, `backendVersion`).

## Restrições vindas dos testes atuais (não quebrar)

| Teste | Exige |
|---|---|
| `test_production_v2.mjs` [0007:AC-1] | `index.html` com `id="modal-production-panel"`; `production-ui.js` carregado antes de `app.js`; em `app.js` exatamente **2** ocorrências de `prodSourceBadge(p.production)` e **2** de `prodAlertCounts(p.production)`; `loadProductionPanel(projectName)` e `prodPanelHtml(` presentes |
| `test_production_v2.mjs` [0007:NFR-004] | nenhum vermelho em `app.js`, `index.html`, `styles.css`, `production-ui.js` |
| `test_version_spec11.mjs` | `index.html` com `id="version-pill"`; `app.js` com `FRONTEND_VERSION`, `renderVersions`, texto `Atualizado às` |
| `test_clarity_spec10.mjs` | sem CDN em `index.html`; `app.js` não chama `/api/rescan` |
| `check-version-bump.mjs` | mudou `public/` → subir `FRONTEND_VERSION` em `public/js/version.js` (1.1.0 → **1.2.0**). `src/` não muda, `package.json` fica 1.1.0 |

## Decisões de implementação

1. **Tailwind continua** (modais, Pipeline e Tabela usam). O visual novo vai em `styles.css` com classes prefixadas **`ux-`** (ex.: `ux-row`, `ux-dot`, `ux-meter`). Motivo: o Tailwind já usa `.group`, `.hidden`, `.row`-like; sem prefixo há colisão (confirmado: `group` em `app.js` 725, 837, 1688).
2. Tokens CSS (`--ux-bg`, `--ux-surface`, `--ux-line`, `--ux-text`, `--ux-muted`, `--ux-accent #8b90f5`, `--ux-done #3fcf9c`, `--ux-attention #f1b440`, fontes) copiados de `public/preview.css`. O `body` passa a usar `--ux-bg` e a fonte do corpo.
3. **Sai:** spotlight (seção `#project-spotlight-section` e funções `initOrUpdateSpotlight`, `navigateSpotlight`, `setSpotlightProject`, `renderSpotlightPanel`, `getPipelineStageBadge` se ficar sem uso), cartões KPI (`#kpi-cards`, `renderKpis`), painel `#alexandre-panel` (`renderAlexandrePanel`), seção de gráficos e `renderCharts`, `activityChart`, `specsChart`, `<script src="vendor/chart.umd.min.js">`, grade de cartões (`#projects-grid`, `renderProjectsGrid`) e rodapé com selos técnicos. O arquivo `vendor/chart.umd.min.js` é apagado (REGRA de binários: nada sem uso).
4. **Entra:** `renderHero`, `renderWaiting`, `renderNumbers`, `renderFilters`, `renderProjectsList`, `openDrawer`/`closeDrawer`, portados de `public/preview.js` usando os dados que `loadAllData` já busca. `escapeHtml` existente substitui o `esc` da prévia.
5. `currentViewMode` passa a `'list'|'pipeline'|'table'`, padrão `'list'`. Botão `#btn-view-cards` vira `#btn-view-list` ("Lista").
6. Filtros: chips com contagem por situação (Todos, Bloqueados, Em tração, Em incubação, Estáveis, Pausados = `paused`+`stale`) **mais** "Com modificações" (`tree-dirty`) e "Com worktrees" (`with-worktrees`), que já existem. Sem emojis. `currentFilter` mantém os valores atuais (`health-*`) e ganha `health-paused`.
7. Ordenação (`#sort-select`) continua; na Lista ela ordena **dentro** de cada grupo.
8. Selos de produção: na linha da Lista, coluna "Atenção", entra `prodAlertCounts(p.production)` e `p.production?.status === 'rejected' ? prodSourceBadge(p.production) : ''` (mantém 2 ocorrências de cada, linha + tabela).
9. Clique em projeto em qualquer visão abre a gaveta: a delegação ganha `data-action="open-drawer"`; os `onclick="setSpotlightProject(...)"` da Tabela e do Pipeline viram `data-action="open-drawer" data-project=...`. A gaveta tem o botão "Abrir painel completo" (`data-action="open-modal"`).
10. Esc fecha primeiro o modal aberto, senão a gaveta. Foco vai para o botão "Fechar" ao abrir e volta para a linha ao fechar.
11. `renderScanStatus` passa a só trocar texto (sem `className` Tailwind), mantendo `Atualizado às` e `Sincronizando...`. `renderVersions` mantém `#version-pill` com estilo `ux-`; divergência BE≠FE continua em âmbar.

## Requisito → código

| Req | Onde |
|---|---|
| FR-1, AC-6 | `index.html` `<header>`; `renderScanStatus`, `renderVersions`, `renderLanInfo`; ids `btn-rescan`, `btn-export-notebooklm`, `btn-add-project`, `btn-copy-lan`, `version-pill`, `scan-status-pill` mantidos |
| FR-2, AC-1 | `index.html` `#ux-hero`; `renderHero(kpis)` |
| FR-3, AC-1, AC-2 | `#ux-waiting-list`; `renderWaiting()` |
| AC-1 | `#ux-stat-list`, `#ux-specs-bar`; `renderNumbers(kpis)` |
| FR-4, AC-3, AC-5, D-1 | `#ux-groups`, `#filter-chips`; `renderFilters()`, `renderProjectsList()`, `applyFilterAndRender()` |
| FR-5, AC-4, AC-9 | `#ux-drawer`, `#ux-scrim`; `openDrawer()`, `closeDrawer()`; delegação `open-drawer` |
| D-2, AC-8 | remoção de `renderCharts`, Chart.js |
| NFR-1..3 | `styles.css` |

## Arquivos

- Mexer: `public/index.html`, `public/app.js`, `public/styles.css`, `public/js/version.js`, `package.json` (só `scripts.test`), `test/test_visual_spec12.mjs` (novo), `docs/specs/012-visual-refresh/*`, `docs/production/*`, `docs/specs/SPECS.md` (gerado), `INSTRUCTIONS_OPERARY.md`.
- Apagar: `public/preview.html`, `public/preview.css`, `public/preview.js`, `public/vendor/chart.umd.min.js`.
- **Não mexer:** `src/**`, `public/production-ui.js`, `public/js/api.js`, `public/js/toast.js`, modais `#modal-project` e `#modal-add-project` (markup interno e lógica), `renderProjectsPipeline`/`renderProjectsTable` além da troca de `onclick` do spotlight.

## Riscos

- Remover Chart.js e o spotlight deixa referências mortas → T5 roda `grep` por `Chart`, `spotlight`, `kpi-`, `chart-` em `public/` e precisa dar vazio (exceto comentários removidos).
- Contagem fixa de `prodSourceBadge(p.production)` no teste → decisão 8.
- `test_all.mjs` depende de dados reais da máquina (ver `INSTRUCTIONS_OPERARY.md`); usar Node ≥ 22.

## Teste por AC

| AC | Como |
|---|---|
| AC-1 | captura headless 1440x900 (Chrome `--headless=new`, sem janela) mostra frase, "Esperando você" e números |
| AC-2 | `test_visual_spec12`: `styles.css` só usa `--ux-attention` em classes de pendência; detector de vermelho do 0007 continua verde |
| AC-3 | `test_visual_spec12`: `renderProjectsList` existe e a linha não contém `getStackBadge`/`getHealthBadge` |
| AC-4, AC-9 | teste estático (delegação `open-drawer` presente, `setSpotlightProject` ausente, `Escape` tratado) + captura headless da gaveta aberta por `?open=<projeto>` (parâmetro mantido só para prova, sem efeito se o projeto não existir). Clique real e teclado: prova manual do Alexandre; até lá `NOT TESTED` (METODO §16) |
| AC-5 | `test_clarity_spec10` (sem CDN) + `test_visual_spec12` (sem `chart.umd`, sem `fonts.googleapis`) |
| AC-6 | `test_visual_spec12`: ids mantidos presentes no `index.html` |
| AC-7 | antes/depois com o mesmo método: tamanho total transferido de `/` + scripts (curl) e tempo do Chrome headless com `--virtual-time-budget` não piora; esperado melhorar (sai Chart.js, ~200 KB) |
| AC-8 | `test_visual_spec12`: sem `chart-activity`, `chart-specs`, `btn-view-cards`; com `btn-view-list`, `btn-view-pipeline`, `btn-view-table` |
