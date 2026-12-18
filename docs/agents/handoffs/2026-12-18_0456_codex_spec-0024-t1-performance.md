# SPEC-0024 T1 — correção de desempenho

- Branch: `codex/spec-0024-worktree-insights`, baseada em `main` cae2bc6. Escopo: T0 e desempenho da T1; T2 a T6 não iniciadas.
- Problema auditado: a T1 iniciava dezenas de subprocessos Git por worktree para dados de T2/T3 e repetia `status` e `log` da pasta principal. A sincronização havia subido de 38–40 s para 90–107 s na auditoria da Claude.
- Correção: T1 conserva vínculo por diretório Git comum, branch e estado não gravado. A leitura do vínculo usa `.git` e `commondir`; a pasta principal reutiliza status e histórico já lidos. Comparação de commits, autor e integração de paralelas ficam `null`/`unknown` até T2. Consulta de `project_specs` passa a ocorrer uma vez por projeto.
- Evidência de desempenho: `docs/specs/024-worktree-insights/performance.md`. Rodadas finais 30.231, 30.392 e 31.181 ms; `main` contemporânea 34.357, 30.281 e 32.704 ms, mesmo script e banco vazio. A rodada intermediária de 72.730 ms evidencia variação ambiental.
- Testes: `npm test` exit 0, terminando com `PASS [0024:AC-1/AC-2/AC-12/AC-13]`; `npm run check:version` exit 0, `BE v1.8.1 · FE v1.11.0`; `git diff --check` exit 0. Antes de alterar, `npm test` também passou.
- AC-1, AC-2, AC-12 e AC-13: CONFIRMED pela fixture Git real. NFR-002: OBSERVED nas rodadas listadas. AC-3, AC-5 a AC-11, AC-14 e AC-15: não provados nesta tarefa; pertencem a T2–T5. NFR-001 e NFR-003: não provados nesta tarefa.
- Riscos restantes: a T1 ainda lê `status` das paralelas para preservar o indicador de alterações não gravadas; sua duração varia com o conteúdo de cada pasta. A fixture não mede ausência de escrita nos repositórios monitorados. A integração por `null`/`unknown` requer T2 antes de ser exibida como situação final.
