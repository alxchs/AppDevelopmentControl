# PLAN — SPEC-0016: Radar do portfólio

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0016-portfolio-radar`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `/api/projects` já traz `changes_30d`, `pending_points`, `total_specs`, `alexandre_pending_count` (corrigida pela SPEC-0015) e `health_status`. Nada novo no servidor (FR-001).
- `public/app.js` alterna Lista/Pipeline/Tabela por `setViewMode` e desenha a lista filtrada em `applyFilterAndRender`. A busca e os filtros valem para todos os modos.
- `public/js/project-page.js` exporta `pageHref` (SPEC-0013).

## Decisões

1. Radar é um 4º modo do seletor ("Radar"), sobre a lista já filtrada.
2. `public/js/radar.js`: `radarModel` puro (quem entra, posição 0..1, raio, quadrante) e `renderRadar` em SVG próprio (NFR-002).
3. Eixos: commits em 30 dias (horizontal) e pontos pendentes (vertical), escala por raiz quadrada sobre o máximo (AC-5); limites 10 commits e 40 pontos, linhas tracejadas e nomes dos 4 quadrantes no gráfico (FR-002).
4. Quadrantes: muitos commits e muitos pontos = Em tração; poucos commits e muitos pontos = Pesado e parado; muitos commits e poucos pontos = Terminando; poucos e poucos = Quieto.
5. Cor (FR-003): âmbar = espera você (`alexandre_pending_count > 0`), violeta = impedido (bloqueado sem item seu: pontos impedidos no controle), depois as situações da lista. Tamanho cresce com os itens esperando.
6. Entra quem tem specs ou commits em 30 dias; os outros viram "N projetos quietos fora do radar" (AC-6). Posições idênticas são espalhadas em roda para todos ficarem alcançáveis; nomes só onde não batem em outro nome nem em outra bolha.
7. Bolha é link para `#/p/<projeto>` (AC-3); passar o mouse ou focar mostra os números; no toque, o primeiro toque mostra e o segundo abre (AC-2). Tabela equivalente em "Ver como tabela" e `aria-label` em cada bolha (AC-7).

## Arquivos

- Novos: `public/js/radar.js`, `test/test_radar_spec16.mjs`, `tools/headless/spec16-radar.mjs`.
- Alterados: `public/app.js` (modo), `public/index.html` (botão e seção), `public/styles.css`, `public/js/version.js`.
- **Não mexer:** servidor, banco, scanner.

## Testes por AC

- Unidade: quadrantes, limites, quem fica fora, escala, cores, posições idênticas, NFR-001 do cálculo, tokens.
- Headless: AC-1 (tempo de desenho), AC-2, AC-3, AC-4 nos temas, AC-5, AC-7, 400 px.
