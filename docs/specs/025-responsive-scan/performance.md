# Medições — SPEC-0025

Script: `tools/perf/probe-scan.mjs` (o mesmo antes e depois). Ele sobe o painel em porta própria, com banco em `%TEMP%`, faz uma varredura de aquecimento (banco vazio) e mede a segunda (banco cheio) enquanto outro processo consulta situação, lista, projeto e busca a cada 200 ms. "Duração" é varredura + detalhamento das pastas paralelas. Memória é o pico do processo do painel; processador é o do processo do painel (não soma os processos do git).

Comando: `node tools/perf/probe-scan.mjs <pasta do código> C:\desenv\utils <rótulo>`

## Antes (T1, 19/12/2026, código de `main` em `68e8cb3`, 36 projetos)

Máquina ocupada; o painel em uso na porta 3333 continuou ligado.

| Rodada | Duração | Só a varredura | Processador | Pico de memória | Banco vazio (duração) |
|---|---|---|---|---|---|
| 1 | 87,4 s | 67,8 s | 13,2 s | 117 MB | 107,2 s |
| 2 | 67,0 s | 54,4 s | 11,7 s | 110 MB | 111,0 s |
| 3 | 64,8 s | 53,2 s | 11,9 s | 128 MB | 84,5 s |

Tempo de resposta durante a varredura, mediana / **pior**:

| Rodada | Situação | Lista | Projeto | Busca |
|---|---|---|---|---|
| 1 | 18 ms / **67,7 s** | 66 ms / **67,7 s** | 26 ms / **67,7 s** | 19 ms / **67,7 s** |
| 2 | 38 ms / **54,3 s** | 51 ms / **54,3 s** | 16 ms / **54,3 s** | 30 ms / **54,3 s** |
| 3 | 13 ms / **53,2 s** | 49 ms / **53,2 s** | 36 ms / **53,2 s** | 38 ms / **53,2 s** |

- O pior tempo é a varredura inteira: o pedido feito durante ela espera o fim.
- A mediana é baixa porque quase todos os pedidos caem no detalhamento, que já cede a vez ao painel.
- Em cada rodada, um pedido de cada tipo terminou em erro (o que ficou preso na varredura).
- Sem varredura, o pior tempo observado foi de 99 ms.

## Aplicação do resultado (T3, 19/12/2026, 36 projetos reais, banco em `%TEMP%`)

A aplicação é o único trecho da varredura que ocupa a linha do painel. Teto do plano: 500 ms.

| Rodada | Retrato do banco | Recolher | **Aplicar** |
|---|---|---|---|
| 1 (banco vazio) | 0 ms | 52,6 s | **67 ms** |
| 2 | 4 ms | 32,3 s | **128 ms** |
| 3 | 3 ms | 32,7 s | **88 ms** |
| 4 | 3 ms | 33,5 s | **282 ms** |

## Depois (T7, 19/12/2026, três pares alternados, 36 projetos)

"Antes" é o código de `main` em `68e8cb3`, exportado para uma pasta temporária e medido de novo, alternado com o novo. A máquina varia muito entre rodadas (o código antigo foi de 29,5 s a 43,2 s na mesma série), por isso vale a comparação dentro de cada par. A comparação usa a coluna **Duração** (no código antigo, "só a varredura" não inclui o detalhamento das pastas paralelas).

### Série 1: antes do ajuste do console (NFR-002 não cumprido)

| Par | Código | Duração | Só a varredura | Processador | Pico de memória | Banco vazio | Duração x antes | Memória x antes |
|---|---|---|---|---|---|---|---|---|
| 1 | antes | 30,9 s | 25,3 s | 6,4 s | 123 MB | 52,0 s | — | — |
| 1 | depois | 39,8 s | 39,6 s | 8,8 s | 154 MB | 61,4 s | +29% | +31 MB |
| 2 | antes | 42,8 s | 35,3 s | 9,1 s | 120 MB | 69,6 s | — | — |
| 2 | depois | 66,5 s | 66,2 s | 15,5 s | 141 MB | 91,0 s | +55% | +21 MB |
| 3 | antes | 38,4 s | 31,2 s | 8,6 s | 124 MB | 75,9 s | — | — |
| 3 | depois | 47,4 s | 47,2 s | 10,8 s | 151 MB | 76,0 s | +23% | +27 MB |

Tempo de resposta durante a varredura, mediana / **pior**:

| Par | Código | Situação | Lista | Projeto | Busca | Erros |
|---|---|---|---|---|---|---|
| 1 | antes | 13 ms / **25,3 s** | 24 ms / **25,3 s** | 23 ms / **25,3 s** | 23 ms / **25,3 s** | 4 |
| 1 | depois | 2 ms / **107 ms** | 25 ms / **135 ms** | 5 ms / **107 ms** | 16 ms / **110 ms** | 0 |
| 2 | antes | 33 ms / **35,3 s** | 46 ms / **35,3 s** | 13 ms / **35,3 s** | 18 ms / **35,3 s** | 4 |
| 2 | depois | 4 ms / **386 ms** | 35 ms / **386 ms** | 4 ms / **389 ms** | 18 ms / **387 ms** | 0 |
| 3 | antes | 34 ms / **31,2 s** | 38 ms / **31,2 s** | 42 ms / **31,2 s** | 40 ms / **31,2 s** | 4 |
| 3 | depois | 5 ms / **108 ms** | 29 ms / **140 ms** | 4 ms / **107 ms** | 6 ms / **106 ms** | 0 |

Causa, medida à parte em três rodadas: abrir um console oculto em cada chamada do git (`windowsHide`) custa cerca de 30 ms (74 a 89 ms sem, 105 a 116 ms com). O ajuste faz o git reaproveitar o console oculto do painel (`ADC_SHARED_CONSOLE=1`, posto pelo `start-silent.ps1`).

### Série 2: com o ajuste (vale)

| Par | Código | Duração | Só a varredura | Processador | Pico de memória | Banco vazio | Duração x antes | Memória x antes |
|---|---|---|---|---|---|---|---|---|
| 1 | antes | 29,5 s | 24,5 s | 6,6 s | 127 MB | 52,1 s | — | — |
| 1 | depois | 26,9 s | 26,8 s | 6,4 s | 157 MB | 40,1 s | -9% | +30 MB |
| 2 | antes | 35,3 s | 29,2 s | 7,8 s | 117 MB | 68,9 s | — | — |
| 2 | depois | 33,6 s | 33,5 s | 8,6 s | 151 MB | 42,6 s | -5% | +34 MB |
| 3 | antes | 43,2 s | 35,5 s | 9,8 s | 116 MB | 71,2 s | — | — |
| 3 | depois | 29,1 s | 28,9 s | 7,0 s | 154 MB | 60,9 s | -33% | +38 MB |

Tempo de resposta durante a varredura, mediana / **pior**:

| Par | Código | Situação | Lista | Projeto | Busca | Erros |
|---|---|---|---|---|---|---|
| 1 | antes | 8 ms / **24,5 s** | 29 ms / **24,5 s** | 15 ms / **24,5 s** | 14 ms / **24,5 s** | 4 |
| 1 | depois | 3 ms / **34 ms** | 21 ms / **36 ms** | 3 ms / **28 ms** | 16 ms / **35 ms** | 0 |
| 2 | antes | 9 ms / **29,2 s** | 35 ms / **29,2 s** | 23 ms / **29,2 s** | 10 ms / **29,2 s** | 4 |
| 2 | depois | 3 ms / **34 ms** | 28 ms / **137 ms** | 4 ms / **39 ms** | 5 ms / **124 ms** | 0 |
| 3 | antes | 20 ms / **35,4 s** | 42 ms / **35,4 s** | 45 ms / **35,4 s** | 43 ms / **35,4 s** | 4 |
| 3 | depois | 3 ms / **89 ms** | 21 ms / **115 ms** | 4 ms / **91 ms** | 11 ms / **116 ms** | 0 |

| Requisito | Limite | Medido (série 2) |
|---|---|---|
| NFR-001 | situação em até 1 s; lista, projeto e busca em até 2 s | pior de todos: 137 ms |
| NFR-002 | varredura no máximo 25% mais demorada | -9%, -5% e -33% |
| NFR-003 | memória no máximo +100 MB | +30, +34 e +38 MB |

### Janela (FR-007)

`evidencia/fr007-janela.ps1` (saída em `fr007-janela.txt`): painel de teste iniciado pelo `start-silent.ps1`, porta 3399, varredura dos 36 projetos. O console do painel não é visível e, em 1841 amostras das janelas visíveis, nenhuma janela de console nova apareceu.

Não medido: tempos durante a busca de ligações que roda depois da varredura; acesso de outro computador da rede.
