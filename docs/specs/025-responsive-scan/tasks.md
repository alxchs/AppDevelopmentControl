# TASKS — SPEC-0025: Painel responde durante a varredura

Status: APROVADO (Claude, 19/12/2026). Plano: [plan.md](plan.md). Branch: `claude/spec-0025-responsive-scan`.

`[FEITO] c5631b3 SPEC-0025 plan.md e tasks.md aprovados`

`[PEGO] SPEC-0025 T1 a T7 · Claude · 2026-12-19 · branch claude/spec-0025-responsive-scan · pronto = o de cada tarefa · NÃO inclui = push, merge na main, publicação`

`[FEITO] 575f123 SPEC-0025 T1 a T7 (último commit de código; a T7 e os registros vêm no commit seguinte)`

Cada tarefa é um commit, na ordem. O teste de cada uma falha antes e passa depois.

- [x] **T1 — Medir o antes** (NFR-001, NFR-002, NFR-003). `tools/perf/probe-scan.mjs <pasta do código>`: sobe o painel em porta própria, com banco em `%TEMP%`, dispara a varredura e, de outro processo, consulta situação, lista, projeto e busca a cada 200 ms; registra mediana e pior tempo, duração (varredura + detalhamento), pico de memória e processador.
  - Pronto: três rodadas na versão atual registradas em `performance.md`, com o comando.
- [x] **T2 — Git com limite de tempo por projeto** (FR-005, FR-007). `src/git-run.js`; `scanner.js` e `worktrees.js` passam a usá-lo.
  - Pronto: comando simulado que não termina é cortado no limite, o projeto é marcado como falho e nenhuma chamada nova é feita para ele; `npm test` verde.
- [x] **T3 — Ler sem gravar e aplicar de uma vez** (FR-002, FR-003; AC-4, AC-5). `scan-recorder.js`, `scan-apply.js`, `finalizeRecord`, `SAVEPOINT` e `app_settings`; falha no detalhamento de um projeto não derruba os outros.
  - Pronto: recolher e aplicar dá o mesmo banco que `scanAll()` + detalhamento; marcação, propósito, registro e ligação feitos entre recolher e aplicar continuam; erro no meio da aplicação não muda nada; aplicação dos 36 projetos abaixo de 500 ms, medida.
- [x] **T4 — Varredura fora do caminho dos pedidos** (FR-001, FR-004; AC-1, AC-2, AC-6, AC-8, AC-9). `scan-runner.js`, `scan-worker.js`, rotas, situação nova, hora dos dados guardada, registro manual pelo executor, encerramento ao fechar.
  - Pronto: com a varredura segurada, situação responde em até 1 s e lista, projeto e busca em até 2 s com os dados anteriores; segundo pedido responde "já em andamento"; projeto preso vira falha sem derrubar os outros; falha geral mantém os dados.
- [x] **T5 — Reiniciar e publicar** (AC-10, AC-11). `start-silent.ps1` encerra a árvore; `publish.ps1` espera até 30 s e confere a versão.
  - Pronto: painel de teste morto no meio da varredura volta com os dados anteriores e nenhum processo da varredura fica; publicação durante a primeira varredura termina com sucesso.
- [x] **T6 — Avisos na tela** (AC-3, AC-6, AC-7, AC-8, AC-9). `scan-watch.js`, botão, mensagem da primeira vez, falhas em violeta com ícone; versões BE 1.9.0 e FE 1.13.0.
  - Pronto: teste com relógio falso; capturas no Chrome sem janela (1440 e 400 px) em `evidencia/spec25/`; a lista se atualiza sem recarregar a página.
- [x] **T7 — Medir o depois e fechar** (NFR-001, NFR-002, NFR-003). Mesmo script da T1, três pares alternando versão atual e nova, todas as rodadas em `performance.md`.
  - Pronto: AC-1 e AC-2 cumpridos no pior tempo, varredura no máximo 25% mais demorada, memória no máximo +100 MB; handoff com o estado por AC, `STATUS.md`, `AGENT_CONTEXT.md` e controle de produção atualizados.
