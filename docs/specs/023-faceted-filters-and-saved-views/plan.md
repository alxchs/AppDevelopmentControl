# PLAN-0023: Filtros facetados, busca com operadores e visões salvas

> 17/12/2026: antiga SPEC-004 (branch `claude/spec-004-filtros-facetados`), renumerada porque 0004 ja e outra spec. A aprovacao de 06/11 vale para a interface antiga: **revisar e reaprovar antes de implementar**.

Status: APROVADO pelo Alexandre em 2026-11-06 (visoes salvas ficam no navegador) · Autora: Claude

## 1. Arquitetura atual (lida no código)
- `public/app.js`: estado global `allProjects`, `currentFilter` (um único valor), `currentSort`, `currentViewMode`. `applyFilterAndRender()` aplica busca (`intelligentSearch`), **um** filtro rápido por `if/else if`, e ordena. CONFIRMED.
- Campos por projeto já disponíveis no payload de `GET /api/projects`: `health_status`, `stack`, `current_phase`, `last_agent`, `worktree_clean`, `worktrees`, `alexandre_pending_count`, `total_specs/done_specs/pending_specs`, `sdd_score`, `days_since_last_change`, `last_tag`, `doc_health`. CONFIRMED em `src/db.js` (colunas) — `doc_health` é texto/JSON: **o formato exato deve ser lido antes da T4** (INFERRED até lá).
- Chips de filtro estão em `public/index.html` (`#filter-chips`, `data-filter`). CONFIRMED.

## 2. Abordagem
Tudo no navegador, sem tocar servidor nem banco (NFR-3).
1. **Módulo novo `public/filters.js`** (funções puras, testáveis em Node): `parseQuery(texto) → {facets, text, warnings}`, `applyFacets(projects, facets) → projects`, `computeCounts(projects, facets) → {faceta: {valor: n}}`, `serializeState/deserializeState` (URL), `toCsv(projects)`.
2. **`public/app.js`** deixa de ter a cadeia `if/else if`: `currentFilter` vira `filterState = {facets, text}`; `applyFilterAndRender()` chama o módulo. Os chips antigos mapeiam para facetas (AC-11).
3. **UI**: painel lateral/gaveta "Filtros" com os grupos e contagens, faixa de etiquetas removíveis acima da lista, menu "Visões" (salvar/abrir/renomear/excluir), botão "Exportar".
4. **Persistência**: visões em `localStorage` (try/catch, degrade para memória); estado atual em `location.hash` (`#f=...`).
- **Opções descartadas**: filtrar no servidor (latência e acoplamento sem ganho: 200 projetos cabem no cliente); biblioteca de query/DSL (NFR-5); visões no SQLite (decisão do Alexandre, §9 da spec).

## 3. Mapa requisito → código
| Req | Onde |
|---|---|
| FR-1/FR-2 | `filters.js: applyFacets, computeCounts` |
| FR-3/FR-4 | `filters.js: parseQuery` + render de etiquetas em `app.js` |
| FR-5 | `app.js` (menu Visões) + `filters.js: serialize` |
| FR-6 | `app.js` (ler/gravar `location.hash`) |
| FR-7 | `filters.js: toCsv` + download por Blob |
| FR-8 | `app.js: renderProjectsGrid/Table` (estado vazio) |

## 4. Arquivos a mexer / a NÃO mexer
- Mexer: `public/filters.js` (novo), `public/app.js`, `public/index.html`, `test/test_filters.mjs` (novo), `test/test_all.mjs` (registrar suíte), docs de estado.
- **Não mexer**: `src/scanner.js`, `src/db.js`, `src/evaluator.js`, `src/server.js` (a menos que o servidor precise servir `filters.js`: ele já serve `public/` por caminho, CONFIRMED em `server.js`).

## 5. Riscos
| Risco | Mitigação |
|---|---|
| `doc_health` com formato inesperado | ler formato na T4; faceta "Documentação" some se não houver dado |
| Estado na URL grande demais | serializar só facetas ativas, com chaves curtas |
| Regressão nos chips atuais | AC-11 coberto por teste |
| Foco do SO/VS Code | **nenhum** comando de teste abre janela; verificação visual só depois das 23:59 ou com o Alexandre longe (METODO §16, §21); subir servidor só por `start-silent.ps1` |

## 6. Estratégia de teste por AC
- AC-1,2,3,4,5,6,9,10,11: testes unitários de `filters.js` em Node (`test/test_filters.mjs`), cada teste cita o AC.
- AC-7,8 (localStorage e URL): teste unitário da serialização + verificação visual registrada.
- NFR-1: script `tools/perf/bench-filters.mjs` com 200 projetos sintéticos, antes/depois. NFR-2: tempo de carga medido com o mesmo script antes e depois (zero regressão, §18.5).
- Verificação visual: captura de tela via UI Automation/navegador em segundo plano, **sem roubar foco**.

## Histórico
- 2026-11-06 · rascunho criado.
