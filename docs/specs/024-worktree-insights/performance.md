# SPEC-0024 — medição de sincronização (T0 / T1, NFR-002)

Comando da rodada local: `node tools/perf/measure-spec24.mjs C:\desenv\utils <rodadas> [pasta-do-codigo]`. Cada rodada cria um banco SQLite vazio em `%TEMP%\codex\<GUID>\AppDevelopmentControl`, executa `new ProjectScanner(db, 'C:\desenv\utils').scanAll()` e remove o banco ao sair. Node 26.13.1. Nenhum servidor foi iniciado.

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

A auditoria da T1 com `SPEC24_PROFILE=1` atribuiu às chamadas adicionadas no módulo de worktrees: `status --porcelain` 8.888 ms (55 chamadas), `rev-parse --verify` 5.272 ms (86), `rev-list --left-right` 3.574 ms (55), `log -1` 3.278 ms (55), `log --format` 2.632 ms (38) e `diff --name-only` 2.948 ms (38). A medição instrumentada totalizou 65.184 ms.

A T1 agora lê o vínculo, a branch, o HEAD e a sujeira da pasta. Comparação de commits, autor e ligação com spec permanecem desconhecidos até T2/T3; `null`/`unknown` representam essa ausência. O scanner reutiliza a leitura já existente de commits e status da pasta principal. O maior custo das rodadas finais (31.181 ms) fica 3,0% acima da menor rodada contemporânea da `main` (30.281 ms), dentro de +10%. A variação observada em 72.730 ms recomenda repetir a comparação durante a auditoria, sem assumir estabilidade absoluta.
