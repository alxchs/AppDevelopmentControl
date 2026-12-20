# Medições — SPEC-0022

"Antes" é o código de `main` em `e89836f`. Três pares alternados em 19/12/2026, 36 projetos reais, banco em `%TEMP%`, cada código com a **sua pasta padrão**:

`node tools/perf/probe-scan.mjs <pasta do código> "" <rótulo>`

| Par | Código | Varredura | Processador | Pico de memória | Pior resposta (situação/lista/projeto/busca) | Erros |
|---|---|---|---|---|---|---|
| 1 | antes | 31,3 s | 7,3 s | 126 MB | 47/50/64/47 ms | 0 |
| 1 | depois | 31,9 s (+2%) | 8,3 s | 128 MB | 176/175/161/161 ms | 0 |
| 2 | antes | 34,7 s | 8,3 s | 133 MB | 151/168/152/154 ms | 0 |
| 2 | depois | 32,1 s (-7%) | 8,2 s | 125 MB | 73/151/85/44 ms | 0 |
| 3 | antes | 32,1 s | 7,8 s | 125 MB | 71/85/70/71 ms | 0 |
| 3 | depois | 34,8 s (+8%) | 9,3 s | 134 MB | 155/154/140/140 ms | 0 |

Média da varredura: 32,7 s antes e 32,9 s depois (+0,7%), dentro da variação da máquina. Os limites da SPEC-0025 (situação 1 s; demais 2 s) continuam cumpridos.

## Consulta de situação

A série acima mostrou a situação alguns milissegundos mais lenta: ela conferia as pastas no disco a cada pedido. Medido isolado (500 pedidos, três rodadas):

| Código | Mediana | p95 |
|---|---|---|
| antes | 0,73 a 0,86 ms | 1,38 a 1,80 ms |
| sem guardar o aviso | 3,15 a 3,49 ms | 5,07 a 5,61 ms |
| guardando o aviso por 10 s (vale) | 0,70 a 0,91 ms | 1,56 a 1,71 ms |

A série dos três pares é anterior a essa correção, que só reduz o custo.

## Atualização sobre os dados reais

Código novo sobre uma cópia do banco em uso: pasta base escolhida `C:\desenv\utils` (pasta pai), 36 projetos antes e 36 depois, mesmos nomes e caminhos, nenhum com sufixo, nenhuma falha, 37,1 s.
