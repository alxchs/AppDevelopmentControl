# SPEC-0024 T1 — correção da devolução

Branch: `codex/spec-0024-worktree-insights` (rebaseada na `main` a898b32). Dono: Codex. Estado: aguardando auditoria da Claude.

## Entrega

- `project_worktrees` não recebe o projeto principal. Pastas sobrando e apagadas permanecem para diagnóstico, mas não entram em `worktrees_count`, `totalWorktrees` ou nas raízes de leitura. Decisão D-010.
- Código de detecção de spec/integração da T3 e função sem uso foram removidos da T1.
- BE 1.8.2; FE 1.11.1. Sem alteração de `public/`.

## Evidência

- `npm test`: exit 0, inclusive fixture Git da SPEC-0024 e regressão da busca da SPEC-0021.
- `npm run check:version`: OK, BE 1.8.2 e FE 1.11.1, base main.
- `git diff --check`: sem erro. `node tools/gen-specs-md.mjs`: 24 specs, 126 pontos; índice sem diferença de conteúdo.
- AC-1: CONFIRMED na fixture com zero, uma e duas paralelas; contagem e KPI não incluem principal, sobra ou pasta apagada.
- AC-2: CONFIRMED na fixture para pasta externa ligada pelo Git e nome sem vínculo textual.
- AC-12/AC-13: CONFIRMED na fixture para pasta sobrando e apagada.

## Não provado nesta T1

AC-3/5–11/14/15 e NFR-001 dependem de T2–T5. NFR-002 tinha medição anterior com ruído elevado; esta correção não recebeu nova comparação de desempenho. UI de T5 ainda não existe.
