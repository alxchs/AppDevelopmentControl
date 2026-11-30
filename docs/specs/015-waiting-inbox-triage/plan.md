# PLAN — SPEC-0015: Caixa de entrada "Esperando você" com triagem

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0015-waiting-inbox`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `src/scanner.js` `consolidateSpecsAndActions`: pendências vêm de 4 fontes: `DECISIONS.md` (e variantes) com `PENDING DECISION`/"Decisão pendente"/"Aguardando Alexandre" em qualquer linha; `FILA.md` com `[BLOQUEADO]` e Alexandre; `spec.md` que cite `PENDING DECISION`/"Aguardando Alexandre"; `tasks.md` com `- [ ]` citando Alexandre/Aprovação/Decisão. Nenhuma guarda linha; o trecho é a linha anterior e as 2 seguintes.
- O título-modelo `## PENDING DECISION` seguido de "(Dúvidas que o executor encontrar...)" gera pendência em AgyPool, DevToolchain, KyraDB, KyraFiles, PDFReader, SmartDockGroups. Menções entre crases (`` `PENDING DECISION` `` em textos de spec) também.
- `db.saveAlexandreActions` apaga e reinsere a cada varredura (`detected_at` = agora). `alexandre_pending_count` = número de itens; `evaluator.computeHealthStatus` marca `blocked` se > 0. `getKpis().alexandreActionsCount` conta a tabela inteira.
- `public/app.js`: hero, "Esperando você" e gaveta leem `/api/alexandre-actions`.

## Decisões

1. **Detecção (FR-001)** em `src/actions.js`: título com o marcador só conta se o corpo da seção (até o próximo título) tiver linha que não seja texto-modelo (parênteses inteiros, "Nenhuma…", "Sem pendência", separador). Marcador entre crases é documentação e não conta. Vale para `DECISIONS.md` e `spec.md`.
2. **Impressão digital (FR-002)**: SHA-1 de projeto + arquivo + título + texto normalizado (sem linha e sem worktree). Mesmo texto em duas worktrees = um item; texto mudou = item novo (AC-6).
3. **Primeira detecção** preservada entre varreduras pela impressão digital (`detected_at`). Itens antigos ganham data na primeira varredura depois da atualização.
4. **Marcações (FR-003)** em tabela própria `action_marks (project_name, fingerprint, mark, marked_at)`, fora do ciclo apaga-e-reinsere. Marcação órfã fica guardada e não aparece.
5. **Contagem (FR-004)**: `alexandre_pending_count`, KPI e hero ignoram "não é pendência"; "visto" continua contando. Ao marcar, a contagem do projeto muda na hora; a situação (bloqueado) se recalcula na próxima sincronização.
6. **API**: `GET /api/alexandre-actions` (sem descartados; `?all=1` com eles), com `line`, `body`, `fingerprint`, `mark`, `hints` (o que fazer, destrava, dono, quando o texto disser) e `days_waiting`. `POST /api/actions/mark {project, fingerprint, mark: 'seen'|'dismissed'|null}`.
7. **Tela**: página `#/inbox[/<impressão>]` (lista + detalhe, abas Pendentes/Marcados, J/K/Enter/V/N/U) e aba "Esperando você" na página do projeto (AC-8). "Esperando você" do painel leva à caixa. `public/js/views.js` passa a cuidar de esconder/mostrar o painel entre páginas.

## Arquivos

- Novos: `src/actions.js`, `public/js/inbox.js`, `public/js/views.js`, `test/test_inbox_spec15.mjs`.
- Alterados: `src/scanner.js` (detecção, linha, impressão, contagem), `src/db.js` (migração v3, marcações, primeira detecção, filtros), `src/server.js` (rotas), `public/app.js`, `public/js/project-page.js` (views e aba), `public/index.html`, `public/styles.css`, `public/js/api.js`.
- **Não mexer:** `src/evaluator.js`, `src/production.js`, leitura de `FILA.md` além da linha.

## Riscos

- Migração v3 no banco real: só `ADD COLUMN` e tabela nova; reversível apagando o banco (base derivada, exceto as marcações).
- Heurística de "o que fazer"/"destrava" depende do texto: quando não houver, mostra a primeira linha do trecho e omite "destrava".

## Testes por AC

- `test/test_inbox_spec15.mjs`: AC-1, AC-2, AC-3 (dados), AC-4, AC-5, AC-6, FR-002, borda de worktree, com repositórios git temporários e o scanner real.
- Headless `tools/headless/spec15-inbox.mjs`: AC-3, AC-4 (marca, sincroniza, recarrega), AC-5, AC-7, AC-8, 400 px e tema claro.
- NFR-001: `tools/headless/scan-compare.mjs` contra a `main`.
