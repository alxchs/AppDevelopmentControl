# SPEC-0023: medições

200 projetos sintéticos (`tools/perf/fixture-spec23.mjs`), Chrome sem janela, LENOVO com outros processos pesados rodando durante as medições.

## Base, antes de tocar em `public/` (20/12/2026, árvore igual à `main` em `public/` e `src/`)

Comando: `node tools/perf/page-load-spec23.mjs <raiz>`.

| Medida | Mediana | Rodadas (ms) |
|---|---|---|
| Lista aparece | 1476 ms | 2332, 1445, 1224, 1829, 1476 |
| Clique num filtro | 40,3 ms | 48,6, 40,3, 37,7, 41,4, 15,0 |
| Palavra na busca | 18,4 ms | 16,7, 18,4, 19,3, 19,2, 10,3 |

O número de "palavra na busca" desta tabela não serve para comparar: o texto usado não achava nada na busca antiga (ela não ignorava acento), e a lista ficava vazia. O script passou a digitar `sincroniza`, que devolve os 200 nos dois lados.

## NFR-2: `main` contra a branch, CPU da aba (20/12/2026)

Comando: `node tools/perf/cpu-spec23.mjs <raiz-main> <raiz-branch> --rounds=40` (`TaskDuration` da própria aba, lados alternados a cada rodada; mediana).

| Medida | `main` | Branch | Diferença |
|---|---|---|---|
| Carga da página | 1066,2 ms | 1077,3 ms | +1% |
| Palavra na busca | 205,2 ms | 205,1 ms | 0% |
| Cliques seguintes num filtro | 51,1 ms | 52,9 ms | +3,5% |
| **Primeiro** clique num filtro | 46,2 ms | 56,7 ms | **+10 ms**, uma vez por página |

O primeiro clique é o único custo que ficou: a etiqueta e o painel entram na página pela primeira vez. Antes do ajuste (marcador oculto com as classes novas em `index.html`) eram 87 ms.

## NFR-2: relógio de parede

Comando: `node tools/perf/page-load-spec23.mjs <raiz-main> <raiz-branch>`. Muito ruidoso nesta máquina: séries diferentes variaram de -10% a +21% na mediana. A série mais longa (30 rodadas alternadas, anterior ao marcador oculto):

| Medida | Diferença branch × `main` |
|---|---|
| Lista aparece, mediana | 1324 → 1426 ms (+7,7%) |
| Lista aparece, 1º quartil | +7,1% |
| Lista aparece, mínimo | -7,3% |
| Scripts prontos | +3% |

Pela CPU da aba o limite de 5% é cumprido; pelo relógio de parede não há como afirmar nem negar nesta máquina.

## NFR-1: filtrar e contar 200 projetos

Comando: `node tools/perf/bench-filters-spec23.mjs` (código final, 20/12/2026 01:45).

| Caso | Frio (mediana / pior) | Quente (mediana / pior) |
|---|---|---|
| Sem filtro | 1,9 / 38,6 ms | 0,8 / 1,9 ms |
| Três grupos | 0,9 / 2,4 ms | 0,4 / 1,0 ms |
| Busca com erro de digitação | 10,4 / 16,0 ms | 7,1 / 11,8 ms |

Em rodadas anteriores, com a máquina mais carregada, o pior frio chegou a 68 ms na busca com erro e a 67 ms sem filtro (casos isolados; mediana 15 a 16 ms). Limite: 50 ms. Antes do ajuste na comparação de texto, a busca com erro levava 42 a 66 ms na mediana.
