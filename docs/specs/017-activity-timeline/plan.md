# PLAN — SPEC-0017: Calendário de atividade e linha do tempo das specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0017-activity-timeline`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `scanner.extractGitMetrics` já lê o histórico inteiro do ramo principal (`git log --format=%at`) para os commits em 24 h/7/30 dias e a maior parada. O banco não guarda commits por dia; `project_recent_commits` guarda só 5.
- `production_events` guarda os eventos do controle (`spec.created` 442, `spec.completed` 39, `spec.approved` 20, `spec.started` 9, `spec.state_changed`, `spec.updated` com `after.state`...).
- Abas extras da página do projeto (SPEC-0013/0018) e modos da tela inicial (Lista, Pipeline, Tabela, Radar).

## Decisões

1. **Commits por dia (FR-001, NFR-001):** a mesma leitura `git log` passa a trazer `%H%x1f%at`; dela saem os commits por dia no fuso de São Paulo, últimas 26 semanas, um por hash, sem futuro nem antigos demais. Nenhum processo git novo (uma primeira versão com `git log --all` à parte custava ~300 ms por projeto, ~12% da sincronização). Tabela `project_daily_commits`, refeita a cada sincronização.
2. **Worktrees (FR-003):** contam os commits do histórico principal; a worktree divide o mesmo repositório e seus commits entram quando integrados. Nunca em dobro; stash não conta.
3. **Datas das specs (FR-002, AC-3):** início = primeiro `spec.started`/`spec.approved` ou evento (exceto `spec.created`) que leve a `in_progress`/`in_validation`/`completed`/`blocked`; fim = último `spec.completed` ou evento que leve a `completed`; "em validação desde" = último evento que leve a `in_validation`. Sem início (ou entregue sem evento de entrega): "sem datas registradas". Nada é inventado.
4. **Destaque (AC-4):** em validação há mais de 7 dias = barra e texto âmbar, "em validação há N dias".
5. **Telas:** aba "Linha do tempo" na página do projeto (calendário 26 × 7 com o número no passar do mouse + barras da mais recente para a mais antiga) e modo "Linha do tempo" na tela inicial (calendário somado do portfólio + ritmo semanal por projeto, ordenado por semanas com commit). Também pelo Ctrl+K.
6. Rotas: `GET /api/projects/:name/timeline` e `GET /api/timeline`.

## Arquivos

- Novos: `src/timeline.js`, `public/js/timeline.js`, `test/test_timeline_spec17.mjs`, `tools/headless/spec17-timeline.mjs`.
- Alterados: `src/scanner.js`, `src/db.js`, `src/server.js`, `public/app.js`, `public/index.html`, `public/styles.css`.

## Testes por AC

- Unidade: fuso, hash repetido, futuro, janela; datas e "sem datas"; validação há N dias; grade 26 × 7; sincronização real com git, worktree e stash; rotas.
- Headless: aba do Vivere, modo do portfólio, tema claro, 400 px. NFR-001 com `scan-compare.mjs`.
