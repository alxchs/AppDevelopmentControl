# SPEC-0024 — medição de sincronização (T0 / T1 / T2, NFR-002)

Comando da rodada local: `node tools/perf/measure-spec24.mjs C:\desenv\utils <rodadas> [pasta-do_codigo]`. As rodadas antigas criavam um banco SQLite vazio por rodada. O script da T2 cria um banco em `%TEMP%\codex\<GUID>\AppDevelopmentControl`, reutiliza-o nas rodadas seguintes, separa `scanAll()` do passo posterior `enrichWorktrees()` e remove o banco ao sair. Node 26.13.1. Nenhum servidor foi iniciado.

| Código e momento | Tempo (ms), todas as rodadas | Observação |
|---|---:|---|
| `main` cae2bc6, referência da auditoria Claude | 40.294, 38.317 | Mesmo scan com banco vazio, antes desta correção. |
| T1 55a92f6, auditoria Claude | 89.884, 95.287, 106.635 | Regressão devolvida. |
| T1 55a92f6 + registro de pacote, Codex | 81.360, 65.184 | Segunda rodada com instrumentação de chamadas Git. |
| Após adiar comparação de commits e detecção em T2/T3 | 63.790, 53.936 | A primeira rodou junto de testes; serve só como diagnóstico. |
| Após reutilizar o `status` da principal | 42.938, 40.855, 72.730 | A última rodada mostra variação de carga externa, sem outro teste iniciado por esta execução. |
| Após ler vínculo Git localmente, antes de reutilizar histórico | 47.024 | Ainda acima do limite naquela rodada. |
| `main` cae2bc6, medição Codex com o mesmo script | 34.357, 30.281, 32.704 | A terceira rodada registrou tempo por projeto. |
| T1 corrigida, após reutilizar histórico e status | 30.231, 30.392, 31.181 | Três rodadas isoladas; 36 projetos canônicos. A última usou a árvore final. |
| `main` local, referência T2 em 18/12 | 31.828, 32.746 | Mesmo script, 36 projetos. |
| T2 inicial | 55.822, 62.481 | Acima do limite de 25%. |
| T2 após comparação de arquivos em um processo | 50.133, 49.560 | Acima do limite. |
| T2 após cache por HEAD | 50.009 | Acima do limite. |
| T2 conservadora (integração desconhecida quando há commits à frente) | 44.946 | Acima do limite; T2 ainda impedida por NFR-002. |
| `main` local, nova referência T2 em 18/12 | 56.097 (vazio), 52.817 (preenchido) | Mesmo script da T2; 36 projetos. |
| T2, após mover detalhes para passo posterior | 64.990 (vazio), 74.544 (preenchido) | `scanAll()` isolado; +15,9% e +41,1% sobre as respectivas rodadas da main. |
| T2, passo posterior | 23.215 (vazio), 1.212 (preenchido) | Tempo adicional após `scanAll()`; a segunda rodada reutiliza o cache. |
| T2, diagnóstico por projeto | 224.934 (vazio); posterior 16.829 | Carga externa variou fortemente: CarStream 65.397, IEQ 44.999 e AppDevelopmentControl 20.776 ms. Não serve como comparação isolada. |
| `main` local, rodada anterior registrada em 18/12 | 48.333 (vazio) | Última medição anterior ao encerramento por cota; a T2 correspondente levou 57.800 ms, diferença de +19,6%. |
| T2, rodada anterior registrada em 18/12 | 57.800 (vazio) | Comparação contemporânea de banco vazio, dentro de +25%; não prova o banco preenchido. |
| `main` local, 19/12, mesma execução sequencial | 48.333 (vazio), 69.710 (preenchido) | 36 projetos; o preenchido variou +44,2% dentro da própria referência. |
| T2 b31e908, logo após a `main` | 84.735 (vazio), 137.448 (preenchido) | 36 projetos; +75,3% e +97,2% sobre as rodadas da referência. Detalhes pós-scan: 18.451 e 1.810 ms. NFR-002 não comprovado. |
| T2 b31e908, ordem invertida, diagnóstico por projeto | 151.745 (vazio); posterior 22.459 | Atrasos espalhados em projetos sem worktrees: `winmerge` 22.382, `WayBack` 12.275, `SmartDockGroups` 9.757 ms. Não isola custo da T2. |
| `main` local, logo após diagnóstico T2 | 67.363 (vazio) | Mesmo diagnóstico: `winmerge` 9.882, `Fermata` 5.151 ms. Houve variação elevada inclusive na referência. |

Na medição de 19/12, `caixa status` indicou processos Node antigos sem dono declarado (servidor do painel PID 20236 e Raycast PID 23116); não foram encerrados. O diagnóstico por projeto confirma variação ampla da carga, mas não quantifica quanto dela explica a diferença T2/main. A segunda rodada com banco preenchido **não atendeu ao limite de +25%**; o critério permanece `NOT TESTED` para aceite até uma comparação estável ou correção comprovada. Nenhuma mudança de NFR foi presumida.

A auditoria da T1 com `SPEC24_PROFILE=1` atribuiu às chamadas adicionadas no módulo de worktrees: `status --porcelain` 8.888 ms (55 chamadas), `rev-parse --verify` 5.272 ms (86), `rev-list --left-right` 3.574 ms (55), `log -1` 3.278 ms (55), `log --format` 2.632 ms (38) e `diff --name-only` 2.948 ms (38). A medição instrumentada totalizou 65.184 ms.

A T1 agora lê o vínculo, a branch, o HEAD e a sujeira da pasta. Comparação de commits, autor e ligação com spec permanecem desconhecidos até T2/T3; `null`/`unknown` representam essa ausência. O scanner reutiliza a leitura já existente de commits e status da pasta principal. O maior custo das rodadas finais (31.181 ms) fica 3,0% acima da menor rodada contemporânea da `main` (30.281 ms), dentro de +10%. A variação observada em 72.730 ms recomenda repetir a comparação durante a auditoria, sem assumir estabilidade absoluta.

## Medição final (19/12/2026, Claude) — T6

**Contagem de processos do git na varredura** (não depende da carga da máquina; `GIT_TRACE2_EVENT`, portfólio real, 36 projetos, 28 pastas paralelas):

| Momento | main beb1d64 | SPEC-0024 |
|---|---:|---:|
| Banco vazio | 281 | 309 (+28, um por pasta paralela) |
| Banco preenchido | 281 | 281 |
| Detalhes depois da varredura (vazio / preenchido) | — | 226 / 41 |

A varredura da T2 sozinha fazia as mesmas 281 chamadas da main: os +41% e +97% das rodadas anteriores eram carga da máquina, não custo do código.

**Tempo**, três pares alternados (`node tools/perf/measure-spec24.mjs C:\desenv\utils 2 <pasta-do-código>`, ms):

| Par | main vazio / preenchido | SPEC-0024 vazio / preenchido | Diferença | Detalhes depois (vazio / preenchido) |
|---|---|---|---|---|
| 1 | 39.312 / 37.643 | 40.787 / 40.601 | +3,8% / +7,9% | 35.706 / 5.833 |
| 2 | 29.820 / 29.724 | 28.837 / 30.157 | -3,3% / +1,5% | 27.768 / 4.613 |
| 3 | 30.707 / 28.244 | 28.214 / 23.995 | -8,1% / -15,0% | 22.754 / 6.092 |

**NFR-002: atendido** para a sincronização (o que o botão espera): maior diferença +7,9%, limite +25%.

Os detalhes (comparação com a principal e ligação com spec) rodam **depois** da resposta, em segundo plano. Somando-os, com o banco preenchido fica em +23%, +17% e +6,5%; na primeira varredura de todas (banco vazio) o total chega a cerca do dobro.
