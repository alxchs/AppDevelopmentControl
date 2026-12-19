# SPEC-0024 — TASKS (um commit por tarefa)

Status: APROVADO (Claude, 17/12/2026). A integração das worktrees já está na `main` local (cae2bc6): pode começar.

[FEITO] T1-desempenho · codex · 0461be2 · sincronização medida dentro do limite NFR-002, testes completos e versão conferida.
[FEITO] T2–T6 · Claude · 2026-12-19 · branch codex/spec-0024-t2-dados-por-pasta · integrada na main pelo /ship- de 19/12

- [x] T0 — Depois da aprovação: trazer a `main` atualizada, (registro no controle de produção já feito pela Claude) medir o tempo da sincronização atual. Pronto = número medido registrado em `performance.md`. (NFR-002)
- [x] T1 — Agrupar pelo vínculo do git, mostrar o próprio painel, separar pasta sobrando e sumida. Pronto = testes de AC-1, AC-2, AC-12, AC-13. BE 1.8.2 após rebase na main publicada. (FR-001, FR-005)
- [x] T2 — Dados por pasta: branch, autor, commits fora da principal, último commit, integrada; recálculo só do que mudou. Pronto = testes de AC-9 e NFR-001. (FR-004)
- [x] T3 — Ligação pasta → spec com origem, para paralelas e principal. Pronto = testes de AC-5, AC-6, AC-7, AC-8. (FR-002, FR-003)
- [x] T4 — Specs e pendências das paralelas sem repetir. Pronto = testes de AC-3, AC-10, AC-11.
- [x] T5 — Aba "Pastas de trabalho", resumo na lista e busca. Pronto = AC-4, AC-14, AC-15 conferidos em navegador sem janela. (NFR-003)
- [x] T6 — Medição depois, versões ainda pendentes (FE se `public/` mudar; BE apenas se houver nova alteração em `src/` após T1), documentação e handoff por AC. Pronto = NFR-002 dentro do limite, `npm test` e `npm run check:version` verdes.
