# PLAN-0023: Filtros facetados, busca com operadores e visões salvas

Status: APROVADO pela Claude em 20/12/2026 (spec aprovada pelo Alexandre no mesmo dia) · Autora: Claude

## 1. Arquitetura atual (lida no código em 19 e 20/12/2026) — CONFIRMED
- `public/app.js`: `currentFilter` (um valor), `currentSort`, `currentViewMode`. `applyFilterAndRender()` roda `intelligentSearch`, um `if/else if` por filtro, ordena e desenha um de cinco modos. Toda ordenação reordena a lista, então a pontuação da busca não tem efeito visível.
- `intelligentSearch` casa com **qualquer** palavra, não ignora acento e trata `alexandre` e `dirty` como casos especiais. Nenhum teste a cita.
- `public/js/search.js` (Ctrl K): `matchItem` exige todas as palavras, ignora acento e tolera erro pequeno. É puro.
- `renderFilters()` monta os botões em `#filter-chips`; `UX_GROUPS` junta `stale` em "Pausados".
- `GET /api/projects` traz tudo o que os grupos usam. `doc_health` é objeto (`has_agents`, `has_agent_context`, `has_status`, `has_decisions`, ...). Projeto sem git chega com `worktree_clean = 1`.
- Páginas por hash: `#/p/`, `#/inbox`, `#/links`. Nenhuma navegação do painel apaga a parte `?` do endereço. `?open=<projeto>` já existe.
- `public/js/timeline.js`: `renderPortfolioTimeline` pede `/api/timeline` a **cada** desenho, sem cuidar de resposta atrasada, e o título diz "Portfólio inteiro" mesmo com a lista filtrada.

## 2. Abordagem
Tudo no navegador. Nada muda em `src/`.

**Estado único** em `app.js`: `{ search, facets: { grupo: [valores] }, sort, view }`. O filtro efetivo é a união de `facets` com o que `parseQuery(search)` reconhece. O operador fica no texto da caixa; tirar a etiqueta dele remove o trecho da caixa.

**Módulos novos**
| Arquivo | O quê |
|---|---|
| `public/js/filters.js` | puro: definição dos grupos, valor de cada projeto, `parseQuery`, `applyFilters`, `countOptions`, `serializeState`, `readState`, `exportRows`, `toCsv` |
| `public/js/saved-views.js` | ler e gravar visões no `localStorage`, com queda para memória |
| `public/js/filter-panel.js` | painel "Filtros", etiquetas, menu "Visões" e botões de exportar |

**Valor de cada grupo**
| Grupo | Regra |
|---|---|
| saude | `health_status`; valor desconhecido conta como `paused` |
| stack | `stack`; vazio ou `Indefinida` = `desconhecida` |
| sujo | sem git → `semgit`; senão `worktree_clean === 0` → `sim`, senão `nao` |
| paralelas | `parallelsOf(p).length > 0` |
| pendente | `alexandre_pending_count > 0` |
| specs | `total_specs === 0` → `sem`; `pending_specs === 0` → `concluidas`; senão `pendentes` |
| sdd | `0-39`, `40-69`, `70-100` |
| parado | `ate7`, `8-30`, `31-90`, `90+`; sem git e sem data nenhuma fica fora de todas |
| tag | sem git → `semgit`; senão `tem` ou `nunca` |
| falta | cada `has_*` falso; sem `doc_health`, nenhum (desconhecido não é "falta") |
| producao | `production.status`: `absent`, `valid`, `valid_with_alerts`, `rejected` |

**Contagem (AC-3), como a spec escreve:** opção não marcada mostra quantos projetos a lista teria se ela fosse marcada (num grupo de várias escolhas, soma às já marcadas; num grupo de uma, substitui). Opção marcada mostra quantos da lista atual são dela.

**Botões atuais (AC-11):** clicar num botão troca a seleção dos três grupos que eles representam (saúde, alterações, paralelas) e não mexe nos demais. "Todos" limpa todos os grupos e mantém o texto, como hoje. "Pausados" = `paused` + `stale`. As contagens dos botões continuam sendo do portfólio inteiro.

**Texto livre (FR-9):** palavras separadas por espaço, todas exigidas, com `matchItem` sobre nome, stack, propósito, fase, próxima ação, caminho, pastas, saúde (rótulo em português), tag e agente. Separar por espaço preserva `c#` e `.net`.

**Endereço (AC-8, AC-15):** parte `?` via `history.replaceState`: `q`, `sort`, `view` e um `f=grupo:valor` por seleção. `open` é preservado. O que não for reconhecido é ignorado. "Copiar link LAN" passa a copiar o endereço da rede mais essa parte.

**Visões (AC-7):** `localStorage['adc-views'] = [{ name, state }]`, com o mesmo formato do endereço. Nome vazio é recusado; nome repetido pede confirmação na própria lista antes de substituir (sem `confirm()` do navegador).

**Modos (AC-10, AC-12):** com filtro ou busca e lista vazia, um bloco único "nenhum projeto" com "Limpar filtros" substitui o conteúdo de qualquer modo. Na Linha do tempo, os dados ficam guardados até a próxima carga de projetos (NFR-3), resposta atrasada é descartada e o título vira "Projetos filtrados" quando houver filtro.

**Exportação (AC-9, AC-16):** no navegador, por Blob. CSV em UTF-8 com BOM e `;`. Colunas: nome, saúde, stack, fase, dias parado, specs, SDD, pendências. Texto começando com `=`, `+`, `-`, `@`, tabulação ou retorno recebe `'` na frente. JSON com os mesmos campos, sem o prefixo.

**Opções descartadas**
- Estado em `#f=`: colide com as páginas por hash e os comandos do Ctrl K gravam `#/`.
- Filtrar no servidor: fere NFR-3 sem ganho com 200 projetos.
- Trocar o motor do Ctrl K: não é preciso; `matchItem` é reaproveitado sem alteração.
- Painel lateral modal: exige prender o foco; um bloco que abre abaixo dos botões funciona melhor em 400 px.

## 3. Requisito → código
| Req | Onde |
|---|---|
| FR-1, FR-2 | `filters.js: applyFilters, countOptions` |
| FR-3, FR-9 | `filters.js: parseQuery` + `search.js: matchItem` |
| FR-4 | `filter-panel.js` (etiquetas) |
| FR-5 | `saved-views.js` + `filter-panel.js` |
| FR-6 | `filters.js: serializeState, readState` + `app.js` |
| FR-7 | `filters.js: exportRows, toCsv` + `filter-panel.js` |
| FR-8 | `app.js: applyFilterAndRender` |
| NFR-3 | `timeline.js` (cache) |

## 4. Arquivos
- **Mexer:** os três módulos novos, `public/app.js`, `public/index.html`, `public/styles.css`, `public/js/timeline.js`, `public/js/version.js` (FE 1.15.0), `test/test_filters_spec23.mjs` (novo), `package.json` (só para incluir o teste em `npm test`), `tools/headless/spec23-filters.mjs`, `tools/perf/bench-filters-spec23.mjs`, `tools/perf/page-load-spec23.mjs`, docs.
- **Não mexer:** `src/`, `public/js/search.js`, `public/js/palette.js`.

## 5. Riscos
| Risco | Mitigação |
|---|---|
| Testes antigos leem `app.js` e `index.html` | manter os ids e funções que `test_visual_spec12` exige; não editar teste antigo para passar |
| Stack com `#`, `+` e espaço no endereço | `URLSearchParams` codifica; teste de ida e volta |
| Contagens recalculadas a cada tecla | texto pré-normalizado por projeto (`WeakMap`); medir NFR-1 com busca e painel abertos |
| `replaceState` a cada tecla | gravar só quando muda; um atraso faria o "voltar" do navegador ler o estado velho |
| Painel novo quebrar 400 px ou um tema | capturas nos dois tamanhos e em dois temas; só variáveis de tema, sem vermelho |
| Roubar foco | telas só em Chrome sem janela (`tools/headless/cdp.mjs`) |

## 6. Teste por AC
- Puro (`test_filters_spec23.mjs`): AC-1, 2, 3, 4, 5, 9, 11, 13, 16, ida e volta do estado (AC-7, AC-8), armazenamento indisponível.
- Tela em Chrome sem janela, com projetos de teste: AC-6, 7, 8, 10, 12, 14, 15, teclado, 400 px e temas, sem pedido novo ao filtrar (NFR-3).
- NFR-1: `bench-filters-spec23.mjs`, 200 projetos sintéticos. NFR-2: `page-load-spec23.mjs`, 200 projetos, 5 rodadas alternadas entre a `main` e a branch.

## Histórico
- 2026-11-06 · primeiro plano (interface antiga, descartado).
- 2026-12-20 · refeito sobre a spec aprovada e o código atual.
