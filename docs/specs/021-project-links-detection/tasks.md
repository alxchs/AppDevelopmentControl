# TASKS — SPEC-0021: Sugestões de ligações entre projetos

Status: APROVADO (Alexandre, 08/12/2026: "1 aprovado"). Branch: `claude/spec-0021-auto-links` (METODO §31). Executora: AGY (METODO §2; corrigido em 08/12/2026 a pedido do Alexandre). A Claude audita cada PRONTO. Uma tarefa = um commit local. Antes de marcar `[x]`: `npm test` inteiro verde e `pwsh -NoProfile -File ~/.dev-method/producao/Validar-Producao.ps1 -Path .` OK.

Regras de execução: nenhum teste lê ou escreve em projeto real; fixtures nascem em `%TEMP%\claude\<GUID>\desenv\utils\AppDevelopmentControl\` e a pasta do GUID é apagada ao fim (METODO §12). A única leitura de projeto real é a do T11, **somente leitura**, e é dita no relatório. Tela só em Chrome headless, sem janela e sem puxar foco (METODO §16, §21). Em cada tarefa: atualizar `docs/production/production-control.json`, `production-events.jsonl` e `SPECS.md` (`node tools/gen-specs-md.mjs`) conforme o andamento (METODO §25), e anotar a tarefa abaixo com o hash. Segredo falso em teste é montado por concatenação em tempo de execução. Nenhuma tarefa mexe em `src/scanner.js`, `src/project-writer.js`, `src/evaluator.js`, `src/production.js` nem `src/notebooklm.js`.

Ordem (METODO §26): provedoras primeiro. T1 e T2 alimentam tudo; T3 é independente de T1 e T2; o quadro (T4) precisa de T1 e T3; as rotas (T5) de T2, T3 e T4; a interface (T7 a T9) só depois das rotas.

- [x] **T0 — Medir a linha de base antes de escrever código** (NFR-001, NFR-003; base do D-6) — hash `938e769`
  - Criar `tools/perf/spec21-search.mjs` com dois modos: `--baseline` (tempo da varredura completa `scanAll` sobre uma cópia de banco temporária e as pastas de uma fixture com ≥ 30 projetos) e `--walk` (só caminhar a árvore dando `stat`, **sem ler conteúdo**, sobre as mesmas pastas). Rodar também o `--walk` somente leitura sobre `c:\desenv\utils` real e anotar o tempo e a contagem de arquivos.
  - Registrar em `docs/specs/021-project-links-detection/evidencia/spec21/baseline.md`: comando, saída, máquina, e o que **não** se mediu.
  - **Pronto:** o arquivo existe com números medidos. Se o `--walk` sozinho passar de 10% do tempo da varredura, escrever em `plan.md` D-6 a decisão do atalho (data da pasta raiz e do `.git`) **antes** do T2, e pedir a revisão do Alexandre se isso mudar o plano.

- [x] **T1 — Núcleo puro das provas** (FR-002, FR-003, FR-004, FR-016, AC-2 a AC-6, AC-27; BE `1.8.0`) — hash `d0b6b1e` + correção `ec03325` + `344a7db`
  - Criar `src/link-detect.js` (sem `fs`, sem `child_process`): `classifyFile(rel)`, `findEvidence(texto, rel, ctx)` (`ctx` = projeto de origem, lista de alvos com caminho e nome, pasta do arquivo para resolver caminho relativo), `maskSecrets(texto)`, `normalizeRemote(url)`, `snippetAround(linha, posicao)` (160 caracteres, já mascarado).
  - Níveis e padrões do `plan.md` D-2, reaproveitando as expressões de `evidencia/levantamento.mjs`; caminho do alvo pelo **caminho real sem a unidade** (ou com unidade na raiz); caminho relativo de manifesto resolvido a partir do arquivo e só vale se cair dentro de **outro** projeto; lockfiles ignorados; palavras comuns fora de `name_only`.
  - Testes `test/test_suggestions_spec21.mjs` (parte pura): `.csproj` com `..\B\B.csproj` (e `Condition`), `package.json` com `file:../B` (e BOM), `pubspec.yaml` com `path:` (com/sem aspas), `.gitmodules` local; caminho em `.ps1` (confirmada) e em `.md` (citada); nome em `README.md` (só o nome) e em `src/x.js` (nada); nome curto (< 6 letras), prefixo 6+ (`Vivere` x `Vivere-App`) e palavra comum (`relatorios`) sem falso positivo; referência para dentro do próprio projeto não gera prova; `normalizeRemote` com `ssh`, `https`, porta, `@` na senha, `.git`, caixa e credencial na URL; `maskSecrets` com cada padrão do D-10, inclusive a troca por "(trecho omitido…)" sem apagar caminhos/nomes longos. Citar `[0021:FR-003]`, `[0021:AC-2]` etc.
  - Subir `package.json` `1.7.0` → `1.8.0` (primeiro commit que muda `src/`).
  - **Pronto:** testes da parte pura verdes; `npm test` verde; `npm run check:version` OK; só `src/link-detect.js`, `test/` e `package.json` (versão + script) alterados.

- [x] **T2 — Busca somente leitura com cache** (FR-001, FR-013, FR-017, NFR-003, NFR-005, AC-6, AC-7, AC-26) — hash `d573686` + correção `344a7db`
  - Criar `src/link-search.js`: percorre cada projeto com `Dirent` (atalho e junção ficam de fora; `realpath` dentro da raiz), profundidade 6, pastas de dependência e build ignoradas, arquivo > 400 KB pulado e contado; `repoGroupOf(caminho)` (D-4, só lê `.git`); remoto lido do `config` (D-5); cache por arquivo (tamanho e data) e assinatura do portfólio (D-6); devolve controle a cada 50 arquivos; `onlyProject` ignora o cache desse projeto. A saída é uma lista de provas e as contagens de lidos e pulados; **a gravação no banco é do T3/T5**, aqui o módulo recebe um repositório de dados injetado.
  - Testes (`test_suggestions_spec21.mjs`, parte de fixture): 3 projetos em repositórios git temporários, uma cópia criada com `git worktree add`, uma pasta com `.git` arquivo órfã, uma junção e um atalho para fora, arquivo de 401 KB, `node_modules`; segunda busca sem mudança lê **0** arquivos; arquivo alterado relido; projeto novo relê tudo; `onlyProject` não toca os outros; hash de todos os arquivos da fixture igual antes e depois; o módulo não importa `child_process` nem usa `writeFile`/`rename`/`unlink`.
  - **Pronto:** todos os casos passam; junção e atalho para fora comprovadamente recusados (fecha o INFERRED da seção 1 do plan).

- [x] **T3 — Persistir provas, marcas do usuário e prova na ligação** (FR-010, FR-011, FR-015, AC-12, AC-13, AC-17, AC-25) — hash `23a5d57` + correção `5ca3fda`
  - `src/db.js`: tabelas `link_evidence`, `link_search_files`, `link_search_runs` (derivadas), `link_suggestion_marks`, `link_suggestion_log`, `link_prefs` (do usuário) e colunas `project_links.evidence_json` e `evidence_level` (mesmo padrão de `ensureColumns`); métodos para gravar o resultado de uma busca (troca as provas do projeto numa transação), ler provas, marcar e desmarcar recusa, silenciar e voltar, ler e gravar preferência, acrescentar ao log, taxa por nível, resumo da última busca; apagar provas de projeto que sumiu **sem** tocar nas marcas do usuário. `getLinkInputs()` passa a entregar `evidence` dos rascunhos e gravadas.
  - `src/project-links.js`: `normalizeLink` e `mergeLinks` carregam o campo opcional `evidence` (só adição).
  - Testes: banco novo e banco da 0020 migrado (colunas aparecem sem perder rascunho nem gravada); recriar as tabelas derivadas não apaga recusa nem silenciado; log só acrescenta; `test_links_spec20.mjs` continua verde **sem edição**.
  - **Pronto:** migração idempotente (rodar duas vezes); `npm test` verde; nenhum arquivo fora de `src/db.js`, `src/project-links.js` e `test/` alterado.

- [x] **T4 — O quadro de sugestões** (FR-008 a FR-014, AC-8, AC-9, AC-11, AC-13 a AC-20) — hash `5b1c0e4` (+ `a3718b7`)
  - `src/link-detect.js`: `buildBoard({ evidence, projetos, links, marks, silenced, prefs })` na ordem do D-7 (passos 1 a 9), constantes nomeadas (`COMMON_TOOL_MIN_ORIGINS = 5`, `MAX_PROOFS = 3`), tabela de frases em tom de hipótese, tipo sugerido sem `hard`.
  - Testes: um caso por passo do D-7; par com rascunho, tipo diferente e sentido invertido some; recusa com nível igual não volta e com nível maior volta marcada; 4 origens → cartões soltos, 5 → um cartão com a lista; menção por nome escondida e contada; "também encontrado em…" só para `cited_in_doc` ou mais forte; nenhuma frase afirmativa (`/\b(depende de|usa)\b/` nas frases de hipótese); `strength` nunca `hard`.
  - **Pronto:** testes puros verdes; `npm test` verde.

- [x] **T5 — Gancho pós-varredura, leitura e decisões** (FR-001, FR-005, FR-010, FR-011, FR-015, AC-1, AC-12 a AC-17, AC-24 a AC-26, NFR-003) — hash `98f0642` + correção `c46f11e`
  - `src/server.js`: envoltório de `server.runScan` dispara a busca depois da varredura sem esperar; uma busca por vez com "refazer ao terminar"; falha da busca vira log e nunca derruba a varredura; rotas do D-9 (`GET /api/link-suggestions`, `reject`, `reopen`, `silence`, `unsilence`, `prefs`, `rescan`) com `guardMutation`, corpo ≤ 16 KB, projeto e par conferidos contra a lista, `sendNoCorsJson`; `OPTIONS` sem CORS para o prefixo novo; `POST /api/links` aceita `suggestion: { from, to }`, busca a prova **no banco**, grava `evidence_json` e `accepted` no log.
  - Scripts de teste novos no `npm test`.
  - Testes `test/test_suggestions_server_spec21.mjs`: fluxo completo por HTTP (aceitar → rascunho com prova → sugestão some; recusar → some → desfazer → volta); origem de outro site e `Host` estranho recusados; `OPTIONS` devolve 403 sem `Access-Control-Allow-Origin`; corpo com prova inventada é ignorado (vale a do banco); busca com erro não derruba `/api/scan`; `rescan` só mexe no projeto pedido.
  - **Pronto:** `GET /api/link-suggestions` devolve o quadro certo para a fixture; `npm run check:version` OK.

- [x] **T6 — Nada disso entra em número nenhum** (FR-006, FR-007, AC-1, AC-23) — hash `8db50b3`
  - Teste de isolamento em `test_suggestions_server_spec21.mjs`: saúde, nota de SDD, KPIs, "esperando você" e snapshots idênticos com e sem provas, recusas e silenciados no banco; varredura do código-fonte de `evaluator.js`, `inbox`, `notebooklm.js` e do cálculo de KPIs mostrando que nenhum lê as tabelas novas.
  - **Pronto:** teste verde; nenhum arquivo de `src/` alterado nesta tarefa (se o teste achar leitura indevida, corrigir antes de seguir).

- [x] **T7 — Seção Sugestões na tela Ligações** (US1, US3, US4, US6, AC-1, AC-9, AC-13 a AC-20, AC-24, AC-25, AC-28, FR-018, NFR-004; FE `1.11.0`) — hash `ce93e4a` + correção `8990fa8`
  - `public/js/suggestions.js` (novo) e ligação em `public/js/links.js`: contador e data da busca, ajuda de 3 linhas, cartões com hipótese, nível, até 3 provas e botões **Ligar...**, **Não é uma ligação** (motivo opcional) e **Ignorar este projeto como alvo**; cartão de ferramenta comum com lista, escolha de membros e silenciar; caixa "Mostrar menções por nome"; listas "Recusadas" e "Silenciados" com desfazer; painel "O que o painel examinou" e o resumo "aceitas X de Y"; "Procurar de novo neste projeto". Estado "buscando…" quando `searching`.
  - `public/styles.css` com os tokens de tema; azul de informação, **sem vermelho, violeta ou âmbar** (confirma o INFERRED do tema). `public/js/version.js` `1.10.0` → `1.11.0`.
  - Teste `tools/headless/spec21-suggestions.mjs` (parte da seção): contagem de cartões, nenhum "Só o nome" por padrão, recusar e desfazer, foco por teclado, 400 px sem rolagem lateral, cores lidas do estilo calculado (como `spec18-depmap.mjs`).
  - **Pronto:** `npm test` e o script headless verdes; captura de tela guardada em `evidencia/spec21/`.

- [x] **T8 — Aceitar: assistente preenchido, prova à vista, aba do projeto** (US2, AC-10, AC-11, AC-12, AC-22, AC-8) — hash `f870430`
  - `public/js/links-wizard.js`: `openCreate` aceita `prefill` (destino, tipo, `soft`, prova); prova visível nos 3 passos; envia `suggestion: { from, to }` no `POST /api/links`; o resto do assistente fica como está. `public/js/links.js`: bloco "Sugestões para este projeto" na aba Ligações, separado e sem mudar a contagem real; "também encontrado em…" no detalhe da ligação.
  - Teste headless (continuação do script): **Ligar...** abre o assistente com destino e tipo, nada gravado até o passo 3; trocar tudo funciona; criar rascunho tira o cartão e guarda a prova; tipo nunca vem "forte".
  - **Pronto:** `npm test` e headless verdes; hash dos arquivos da fixture igual (nada escrito em projeto antes do clique de gravar).

- [x] **T9 — Sugestões no mapa** (US5, AC-21) — hash `97893d8`
  - `public/js/links.js`: `renderLinksSvg(data, { suggestions })`; caixa "Mostrar sugestões"; linhas pontilhadas azul-claro sem seta, legenda própria; nós só de sugestão entram no desenho; rodapé, ciclos e isolados continuam só com ligações reais. Classes em `public/styles.css`.
  - Teste headless: estilos das linhas, ausência de marcador de seta, rodapé e contagens iguais com e sem a caixa.
  - **Pronto:** headless verde; captura guardada.

- [x] **T10 — Manual e ajuda curta** (FR-020, AC-28, AC-29) — hash `71d0f73`
  - `docs/manual-ligacoes.md`: seção **8. Sugestões automáticas** (níveis com exemplo, recusar, agrupar, silenciar, ler "O que o painel examinou"), sem as palavras "json" e "endpoint". `public/js/links-help.js`: ajuda curta da seção (≤ 3 linhas) e rótulos dos níveis.
  - Teste novo: `GET /api/manual/links` igual ao arquivo, 8 seções em ordem, sem jargão; ajuda ≤ 3 linhas; Ctrl+K acha "sugestões".
  - **Pronto:** testes verdes (inclusive o da 0020, sem edição).

- [x] **T11 — Medir de verdade e fechar os números** (NFR-001, NFR-002, NFR-003, AC-19, AC-24) — hash `c3c725f`
  - Rodar `tools/perf/spec21-search.mjs` de novo com o mesmo comando do T0: busca completa e busca incremental sem mudança, em relação à varredura; `rescan` de um projeto; `GET /api/link-suggestions` e a tela com 100 projetos e 500 sugestões de fixture.
  - **Somente leitura** no portfólio real (com aviso no relatório): rodar o motor sobre `c:\desenv\utils` e conferir AC-19 (poucos cartões; zero "Só o nome"; a ferramenta comum agrupada) e comparar com `levantamento.md`.
  - Registrar tudo em `evidencia/spec21/perf.md` e `evidencia/spec21/portfolio-real.md` com comando e saída; o que não passar do alvo vira item aberto, não "ok".
  - **Pronto:** NFR-001 (≤ 10%), NFR-002 (≤ 300 ms) e NFR-003 (≤ 3 s) com valor medido, ou a falha dita com o número. (Medidos com itens abertos registrados: NFR-001 fixture 1,83% PASSA / real 18,78% NÃO PASSA; NFR-002 API 18,85 ms e troca de rota mediana 249,90 ms PASSAM / 1ª troca 368,20 ms e carga fria 656,29 ms NÃO PASSAM; NFR-003 típico 112,32 ms PASSA / `winmerge` 5.446,55 ms NÃO PASSA.)

- [x] **T12 — Fechar a spec** (METODO §25)
  - Atualizar `production-control.json` (SPEC-0021 `in_validation`, progresso por dimensão com base nos testes), `production-events.jsonl`, `SPECS.md`, `AGENT_CONTEXT.md` e o handoff `docs/agents/handoffs/2026-12-09_0355_agy_spec-0021-sugestoes.md` com o estado **por AC** e os `NOT TESTED` (acesso real de outro computador da rede; uso por algumas semanas para a taxa de aceite).
  - Registrar os `DISCOVERY`: o escâner ignora `AppDevelopmentControl` e lista cópias órfãs como projeto; trecho de prova visível pela LAN (R-3); rotas antigas com CORS `*` e sem guarda (da 0020).
  - **Pronto:** `Validar-Producao.ps1` OK; `npm test` verde; árvore limpa. **Entrega à `main` e publicação só com o pedido do Alexandre** (`/commit-push`, `/merge push`, `/deploy` ou `/ship-`).

- [x] **T13 — Otimizar os números abertos no T11** (NFR-001, NFR-002, NFR-003) — pedido do Alexandre em 17/12/2026 ("Otimizar"); executada pela Claude
  - Antes e depois em `evidencia/spec21/perf.md` §7. Teste `test/test_suggestions_perf_spec21.mjs` (falha no código anterior, passa no novo).
  - Fica aberto: 1ª troca de rota e carga fria do NFR-002; maior projeto do portfólio no NFR-003.
