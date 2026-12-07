# TASKS — SPEC-0020: Ligações entre projetos

Status: APROVADO (Alexandre, 07/12/2026: "Aprovado com necessidade do campo external_dependencies"). Branch: `claude/feature/spec-0020-project-links` (METODO §31). Executora: Claude. Uma tarefa = um commit local. Antes de marcar `[x]`: `npm test` inteiro verde e `pwsh -NoProfile -File ~/.dev-method/producao/Validar-Producao.ps1 -Path .` OK.

Regras de execução: nenhum teste escreve em projeto real; fixtures nascem em `%TEMP%\claude\<GUID>\desenv\utils\AppDevelopmentControl\` e a pasta do GUID é apagada ao fim (METODO §12). Tela só em Chrome headless, sem janela e sem puxar foco (METODO §16, §21). Em cada tarefa: atualizar `docs/production/production-control.json`, `production-events.jsonl` e `SPECS.md` (`node tools/gen-specs-md.mjs`) conforme o andamento (METODO §25), e anotar a tarefa abaixo com o hash.

Ordem (METODO §26): provedoras primeiro. T1 e T2 alimentam tudo; T3a/T3b são independentes de T1 e T2 e entram antes das rotas (T4); a interface (T6, T7) só depois das rotas.

- [x] **T1 — Núcleo puro das ligações** (FR-001, FR-002, FR-003, FR-004, FR-005, AC-17, AC-18, AC-19, AC-23) — `58573d2`
  - Criar `src/project-links.js`: `normalizeLink`, `linkKey`, `validateNewLink`, `mergeLinks(declaradas, rascunhos, gravadas, projetos)` com os estados `in_project`, `awaiting_commit`, `draft`, `missing_in_project`, `target_missing`, e `buildProjectGraph(links, projetos)` (provedora → consumidora, ciclos por `findCycles`, "mais usado", isolados).
  - Item malformado vira `problemas`, nunca exceção.
  - Teste `test/test_links_spec20.mjs` (parte pura): 4 tipos, força só em `depends_on`, auto-ligação recusada, duplicada recusada, resolução por `project_id` e depois por nome sem caixa, destino inexistente, ciclo, mais usado, isolados contados. Citar `[0020:FR-001]` etc.
  - **Pronto:** testes da parte pura verdes; `npm test` verde; nenhum arquivo fora de `src/project-links.js` e `test/` alterado.

- [x] **T2 — Persistir e ler as ligações declaradas** (FR-014, FR-015, AC-25, AC-26, AC-27) — `abdd31c`
  - `src/db.js`: tabela `project_links` (rascunhos e gravações; fora das quatro tabelas apagadas pela importação), colunas `production_imports.external_links_json` e `links_dirty` (mesmo padrão da linha 399), `replaceProductionImport` grava `control.external_dependencies`, `getLinkInputs()`, CRUD de rascunho, `reconcileDrafts()` (declaração vence rascunho).
  - `src/scanner.js`: calcular `links_dirty` com `safeGit(['status','--porcelain','--','docs/production/production-control.json'], projectPath)` só para projeto que declara ligação; passar em `prod`.
  - `src/server.js`: `GET /api/links` e `GET /api/projects/:name/links` (só leitura; `can_write` calculado na T4).
  - `package.json` `1.6.0` → `1.7.0`; adicionar `node test/test_links_spec20.mjs` ao `npm test`.
  - Testes: três projetos de fixture em repositório git temporário; ligação declarada aparece "No projeto"; arquivo sujo → `awaiting_commit`; destino inexistente → `target_missing`; ligação gravada e depois removida à mão → `missing_in_project`; importação `absent` não apaga rascunhos; `rejected` mantém a última boa.
  - Medir o custo do `git status` extra no scan (antes/depois, mesmo comando) e registrar em `evidencia/spec20/perf.md`.
  - **Pronto:** `GET /api/links` devolve o quadro correto para a fixture; scan sem projeto com ligação custa o mesmo que antes (medido).

- [x] **T3a — Caminhos e editor textual do JSON** (FR-008, FR-011, NFR-004; base do AC-9) — `d6f3440`
  - Mover `isPathWithinAllowedRoots` de `src/server.js` para `src/paths.js` (mesmo comportamento) e acrescentar `resolveInside(roots, alvo)` com `fs.realpathSync` (recusa `..`, atalho e junção que saem das raízes). `test_security_resilience.mjs` precisa continuar verde sem mudança.
  - Em `src/project-writer.js` (parte pura, sem IO): `detectFormat(texto)` (BOM, CRLF/LF, recuo), `scanJson` com strings e escapes, `addExternalDependency(texto, item)`, `removeExternalDependency(texto, chave)` com a tripla verificação do plan D-5.2 (parse, igualdade profunda, remoção devolve o original byte a byte).
  - Testes `test/test_links_writer_spec20.mjs` (parte pura): CRLF, LF, tabulação, 4 espaços, BOM, campo ausente, vazio, no início, no meio e no fim, string com `]`/`}`/`"` escapado dentro de outro campo, texto com aspas curvas e acentos, objeto raiz com último campo sem vírgula; 200 iterações aleatórias confirmando que remover o trecho inserido devolve o original.
  - **Pronto:** todos os casos passam; recusa de caminho fora das raízes, com `..` e com junção coberta.

- [x] **T3b — Gravar, remover e desfazer com segurança** (FR-006 a FR-013, FR-019, AC-7, AC-9, AC-10, AC-11, AC-14, AC-15, AC-16, AC-24, NFR-002) — `91ae8b3`
  - `src/project-writer.js` (com IO): `checkPreconditions` (D-5.1, cada recusa com mensagem própria), `planWrite`/`planRemove` (devolve linhas antes e depois e `sha256`), `applyWrite`/`applyRemove` (temporário na mesma pasta, `fsync`, `renameSync`, linha de evento, restauração se o evento falhar), `undoWrite` (só se `sha256` atual == registrado; evento `project.link_write_undone`, histórico nunca apagado).
  - O módulo não faz commit, `add` nem `push`; `child_process` só para `git status`.
  - Testes (fixtures em git temporário): AC-9 byte a byte; AC-14 (sem controle, controle inválido, arquivo sujo, só em worktree, fora das raízes, junção); AC-15 (falha forçada no `rename` e na linha de evento: original idêntico, sem `.tmp`); AC-16 (histórico anterior idêntico, `readProductionControl` sem erro novo, `Validar-Producao.ps1` OK); desfazer recusado se o arquivo mudou; "arquivo mudou entre a pré-visualização e a gravação" recusado; arquivo de histórico ausente criado com uma linha; texto procura chamadas proibidas (`commit`, `add`, `push`).
  - Medir `applyWrite` em controle de 1 MB (NFR-002) e registrar.
  - **Pronto:** testes verdes, `applyWrite` ≤ 1 s medido, nenhuma sobra de `.tmp` em nenhuma falha forçada.

- [x] **T4 — Rotas de ligação, guarda e token** (FR-007, FR-020, AC-8, AC-12, AC-34) — `888a938`
  - `src/server.js`: `POST /api/links`, `DELETE /api/links/:key`, `write-preview`, `write`, `remove-preview`, `remove`, `undo` (plan D-7); `guardMutation` (Origin igual ao Host em toda mutação; para gravar, remover e desfazer, `remoteAddress` e `Host` de loopback); token de uso único em memória (128 bits, 2 min, amarrado a projeto, operação, ligação e `sha256`); `OPTIONS /api/links*` → 403 sem CORS; `can_write` real em `GET /api/links`; respostas sem `Access-Control-Allow-Origin`.
  - Não mexer nas rotas antigas.
  - Testes HTTP com `createServer({ db, scanner, allowedRoots })`: sem token, token vencido (relógio injetável), token reutilizado, token de outra operação e `Origin` de outro site → 403 e arquivo intacto; `remoteAddress` de rede e `Host` falso (rebinding) → gravar recusado, `can_write` falso, rascunho continua permitido; fluxo feliz preview → write → undo.
  - **Pronto:** todos os testes de segurança verdes; `grep` confirma que nenhuma rota antiga mudou.

- [x] **T5 — Manual e ajuda** (FR-017, FR-018, AC-30, AC-31, AC-33) — `39a13f0`
  - `docs/manual-ligacoes.md` (a única fonte do manual) com as 7 seções da AC-31 na ordem: o que é e por que é opcional; os 4 tipos com exemplo; passo a passo; o que é gravar no projeto e por que o painel pede permissão; os estados; remover e desfazer; perguntas frequentes e avisos. Escrito em português simples, sem jargão (METODO §14-B), cada aviso com "o que houve, por que, o que fazer".
  - `GET /api/manual/links` devolve o arquivo (caminho fixo no código).
  - `public/js/links-help.js` (módulo de dados): ajuda curta de cada passo (até 3 linhas + exemplo) e mensagens de recusa do gravador traduzidas.
  - Testes: a rota devolve exatamente o arquivo do repositório; as 7 seções existem na ordem; nenhuma ajuda passa de 3 linhas; lista de termos proibidos ausente; toda recusa do gravador tem mensagem com o que fazer.
  - **Pronto:** manual lido por mim de ponta a ponta e aprovado pelo critério "ligar sem abrir o manual" (spec §7).

- [x] **T6 — Tela Ligações e mapa de projetos** (FR-016, AC-17 a AC-23, AC-28, AC-32, NFR-001, NFR-003, NFR-005) — `a53c2e5`
  - `public/index.html`: `<main id="ux-links-page" class="ux-page ux-pp ux-view-page" hidden>`. `public/js/views.js`: `PAGE_HASH_RE` com `links`.
  - `public/js/links.js`: tela `#/links` (mapa SVG com `layoutGraph` do `depmap.js`, lista por estado, rodapé "mais usado" e isolados, caixas "não encontrado", aviso de ciclo, contador de rascunhos, estado vazio da AC-28, botão "Como ligar projetos" e "Ligar a outro projeto"); aba **Ligações** na página do projeto (`registerProjectTab`, `order: 40`, grupos da AC-21 e detalhe da AC-22).
  - Comandos do Ctrl+K em `public/app.js`: "Ligar projetos" e "Manual de ligações" (palavras-chave `ligar ligacao dependencia manual ajuda`).
  - `public/styles.css` com os tokens de tema; sem vermelho; perigo/erro em violeta com ícone de alerta; mapa rola dentro da própria caixa.
  - `public/js/version.js` `1.9.0` → `1.10.0`.
  - Teste de unidade (`layout` e `rodapé`) em `test_links_spec20.mjs`; teste de cor por estilo calculado no headless.
  - **Pronto:** tela abre nos 6 temas, sem rolagem lateral em 400 px, desenho do mapa medido em 100 projetos e 300 ligações de fixture ≤ 300 ms.

- [x] **T7 — Assistente de ligação, gravação e manual na tela** (AC-1 a AC-6, AC-7 a AC-13, AC-24, AC-29, AC-30, AC-34, NFR-003) — `fd88b20`
  - Ler antes `public/app.js` e `public/styles.css` para reaproveitar o padrão do modal de "Novo projeto" e as classes existentes (INFERRED no plan).
  - `public/js/links-wizard.js`: diálogo de 3 passos (escolher projeto com busca aproximada, escolher tipo com frase e exemplo e a força de "Depende de", revisar e decidir); `role="dialog"`, `aria-modal`, foco preso, Esc fecha sem gravar, devolve o foco ao botão de origem; nenhum `alert`/`confirm` nativo.
  - Passo 3: pré-visualização do arquivo e das linhas antes e depois; **Gravar no projeto** (token da pré-visualização), **Só no painel por enquanto** (rascunho), **Copiar trecho**; opção de gravar desligada com o motivo (AC-14, AC-34); depois da gravação, o aviso "aguardando commit" e o botão **Desfazer**; remover com a mesma pré-visualização (AC-24); atalho "gravar rascunhos" a partir do contador.
  - Visualizador do manual em `#/links/manual`, usando `renderMarkdown` e `GET /api/manual/links`.
  - **Pronto:** fluxo completo feito só com teclado no headless (AC-6, NFR-003), em fixture e **nunca em projeto real**.

- [x] **T8 — Evidências, controle e relatório** (NFR-001, NFR-002, todos os AC)
  - `tools/headless/spec20-links.mjs`: AC-1 a AC-6, AC-17 a AC-24, AC-28 a AC-34 numa fixture completa em `%TEMP%`; capturas em `evidencia/spec20/` e `perf.md` com os valores medidos (comando e saída).
  - Atualizar `production-control.json` (SPEC-0020 `in_validation`, progresso por dimensão), `production-events.jsonl`, `SPECS.md`, `AGENT_CONTEXT.md`, `STATUS.md` se existir, e escrever o handoff `docs/agents/handoffs/AAAA-MM-DD_HHMM_claude_spec-0020-ligacoes.md` com o estado **por AC** e os `NOT TESTED` (o que depende de outro computador ou de commit real).
  - Registrar os dois `DISCOVERY`: proteger as rotas antigas (CORS `*` sem guarda) e incluir `external_dependencies` no protocolo v2 do dev-method.
  - **Pronto:** relatório de conclusão (METODO §18.5) e comparativo de performance contra a `main` sem regressão (§18.4). A integração na `main` (squash + rebase + fast-forward), o push e o deploy só com `/commit-push`, `/merge push` ou `/deploy` do Alexandre; depois, limpeza do §30 sem pedir.

## Mapa AC → tarefa

| AC | Tarefa |
|---|---|
| 1 a 6, 29 | T7 (diálogo), T5 (texto) |
| 7, 8, 9, 10, 11, 14, 15, 16, 24 | T3b, T4, T7 |
| 12, 13 | T4, T7 |
| 17 a 23, 28 | T1, T6 |
| 25, 26, 27 | T2 |
| 30, 31, 33 | T5, T7 |
| 32 | T6 |
| 34 | T4, T7 |
