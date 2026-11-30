# Evidência — SPEC-0013 (página do projeto e leitor de specs)

Medido em 29/11/2026 pela Claude, mesmo computador, com dois servidores ocultos lado a lado sobre a mesma cópia do banco: `main` (FE 1.3.0, porta 3398) e `feature/spec-0013-project-page` (BE 1.2.0, FE 1.4.0, porta 3399). Medição só depois do fim da varredura inicial dos dois.

## Lista inicial (NFR-003)

Comando: `node tools/headless/perf-compare.mjs http://127.0.0.1:3398 http://127.0.0.1:3399 9` (9 rodadas por versão, intercaladas, Chrome headless novo a cada rodada).

| Métrica | `main` | branch | Diferença |
|---|---|---|---|
| Primeira pintura, mediana | 980 ms | 944 ms | −36 ms |
| Evento load, mediana | 1.064 ms (943–1.333) | 1.023 ms (903–1.230) | −41 ms |
| Heap JS após carregar | 11,5 MB | 11,7 MB | +0,2 MB |
| Bytes (`/` + scripts + CSS) | 924.653 B | 956.327 B | +31.674 B (+3,4%: `project-page.js`, `markdown.js`, CSS da página) |
| Linhas de projeto na lista | 32 | 32 | igual |

Sem regressão: tempos dentro da faixa da própria `main`.

## Abrir uma spec (NFR-001, limite 300 ms para até 50 KB)

- Vivere, 10 specs mais novas (até 8,2 KB), busca + markdown + desenho, sem cache: mediana 17,9 ms, máximo 26,8 ms.
- Texto de 45,3 KB (spec real de 15 KB repetida 3 vezes): mediana 60,3 ms, máximo 101,2 ms em 10 rodadas.
- Primeira spec aberta pelo teclado (Enter), com o servidor frio: 104 ms.
- Lista de specs do Vivere (131 specs) no servidor: ~55 ms quente, ~150 ms fria.

## Conferência de tela (Chrome headless, sem janela)

Comando: `node tools/headless/spec13-page.mjs evidencia/spec13 http://127.0.0.1:3399 Vivere`. Saída completa: `headless-vivere.json`.

| AC | Resultado |
|---|---|
| AC-1 | Clique no nome do Vivere abre `#/p/Vivere`: nome, situação, propósito, caminho, último commit e 4 números (110/129 specs, 324 · 111 pontos, 104 commits, 6 em validação). `ac1-pagina.png` |
| AC-2 | Grupos na ordem: Em validação 6, Em andamento 2, Na fila 9, Impedidas 2, Entregues 110, Canceladas 2 |
| AC-3 | SPEC-0131: situação, dono, pontos com justificativa, 4 fases com %, texto com títulos e listas. `ac3-spec.png`, `ac3-spec-linen.png` (tema claro) |
| AC-4 | Tarefas: "4 de 4 tarefas feitas"; Plano: "Q74 · Plano". `ac4-tarefas.png` |
| AC-5 | SPEC-0009 sem plano: "Esta spec ainda não tem plano."; SPEC-0054 sem pasta: aviso e caminho registrado fora de `docs/specs`. `ac5-sem-pasta.png` |
| AC-6 | Endereço `#/p/Vivere/s/SPEC-0131/tasks` aberto do zero: mesma spec selecionada e aba Tarefas |
| AC-7 | `test/test_project_page_spec13.mjs`: 9 endereços manipulados e 2 links para fora recusados |
| AC-8 | J/J/K/J move o foco, Enter abre e leva o foco ao título; Esc volta à lista com a spec em foco; Esc de novo volta ao painel com a linha do Vivere em foco |
| AC-9 | 400 px: lista sozinha, depois leitor sozinho com "← Specs"; `scrollWidth` 400 nos dois. `ac9-400-lista.png`, `ac9-400-leitor.png` |
| FR-005 | Gaveta: "Abrir página \| Abrir painel completo \| Fechar"; "Abrir página" abre a página e fecha a gaveta |

Console do navegador: sem erros.
