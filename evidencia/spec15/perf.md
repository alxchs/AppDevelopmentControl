# Evidência — SPEC-0015 (caixa de entrada "Esperando você")

Medido em 29/11/2026 pela Claude, mesmo computador, dois servidores ocultos sobre a mesma cópia do banco: `main` com a SPEC-0013 (BE 1.2.0, FE 1.4.0, porta 3398) e `feature/spec-0015-waiting-inbox` (BE 1.3.0, FE 1.5.0, porta 3399).

## Sincronização completa (NFR-001, limite +10%)

`node tools/headless/scan-compare.mjs http://127.0.0.1:3398 http://127.0.0.1:3399 3` (3 rodadas intercaladas, 32 projetos):

| Rodada | 1ª medição `main` | 1ª medição branch | 2ª medição `main` | 2ª medição branch |
|---|---|---|---|---|
| mediana | 34.362 ms | 34.236 ms (−0,4%) | 28.977 ms | 28.695 ms (−1,0%) |

Arquivo: `scan-compare.json` (2ª medição). Sem regressão.

## Lista inicial (§18, zero regressão)

`node tools/headless/perf-compare.mjs http://127.0.0.1:3398 http://127.0.0.1:3399 <n>`:

| Medição | FCP `main` | FCP branch | Load `main` | Load branch | Heap |
|---|---|---|---|---|---|
| 9 rodadas (`perf-compare.json`) | 996 ms | 1.184 ms | 1.127 ms (945–1.817) | 1.347 ms (1.156–1.443) | 11,6 / 11,7 MB |
| 11 rodadas, repetição | 1.140 ms | 1.200 ms | 1.326 ms (1.129–1.941) | 1.325 ms (1.143–2.341) | 11,7 / 11,8 MB |

A primeira medição saiu pior para a branch; a repetição com 11 rodadas deu load igual (−1 ms) e FCP +60 ms, dentro da faixa da própria `main`. Leio a primeira como ruído do computador (a `main` também variou 945–1.941 ms entre rodadas), mas fica registrada. Bytes: +16.978 B (`inbox.js`, `views.js`, CSS da caixa).

## Banco real (cópia), antes e depois

| | `main` | branch |
|---|---|---|
| Itens em "Esperando você" | 20 | 9 |
| Projetos bloqueados | 9 (AgyPool, spec-004, DevToolchain, KyraDB, KyraFiles, OneToOneSupport, PDFReader, SmartDockGroups, Vivere) | 6 (AgyPool, KyraDB e OneToOneSupport por pontos impedidos no controle; spec-004, KyraFiles, Vivere por pendência real) |
| PDFReader | bloqueado (27/30) | em tração |

Os 11 itens que saíram: 6 títulos-modelo `PENDING DECISION` vazios (AgyPool, DevToolchain, KyraDB, KyraFiles, PDFReader, SmartDockGroups), 4 menções entre crases nas specs e no `DECISIONS.md` do `spec-004`, 1 título-modelo do `spec-004`.

## Conferência de tela (Chrome headless, sem janela)

`node tools/headless/spec15-inbox.mjs evidencia/spec15 http://127.0.0.1:3399` → `headless-inbox.json`.

| AC | Resultado |
|---|---|
| AC-1 | Nenhum item com título-modelo e corpo só entre parênteses (`ac1_templates: 0`) |
| AC-3 | Item com projeto, `arquivo:linha` (`docs/specs/F036-copy-queue/tasks.md:7`), trecho real, o que fazer, dono e dias parado. `ac3-caixa.png` |
| AC-4 | N no item: sai de Pendentes (9 → 8); depois de `POST /api/scan` e recarregar, continua fora e o KPI do cabeçalho cai de 9 para 8 |
| AC-5 | Em Marcados, U devolve o item para Pendentes (8 → 9). `ac5-marcados.png` |
| "visto" | V: o item vai para o fim da lista com a etiqueta "visto" e a contagem continua 9 |
| AC-7 | J, J, K seleciona o 2º item com foco nele e o endereço `#/inbox/<impressão>`; Enter leva o foco ao título do detalhe |
| AC-8 | `#/p/KyraFiles/t/inbox`: aba "Esperando você" com os 6 itens só do KyraFiles. `ac8-aba-projeto.png` |
| Esc | Volta ao painel |
| 400 px / tema claro | `scrollWidth` 400; `caixa-400.png`, `caixa-fog.png` |

"Parado há" mostra 0 dias nesta cópia porque a data de primeira detecção começa a ser guardada a partir desta versão.

Console do navegador: sem erros.
