# PLAN — SPEC-0020: Ligações entre projetos

Status: APROVADO (Alexandre, 07/12/2026: "Aprovado com necessidade do campo external_dependencies"). METODO §6: spec → plan → tasks → código.
Branch: `claude/feature/spec-0020-project-links` (prefixo do autor, METODO §31). Fonte da verdade do comportamento: [spec.md](spec.md).

## 1. Arquitetura lida no código (CONFIRMED em 07/12/2026)

Tudo abaixo foi aberto e lido nesta data.

| # | Fato | Onde |
|---|---|---|
| A1 | O servidor escuta em `0.0.0.0`, responde `Access-Control-Allow-Origin: *` em toda resposta JSON e responde `OPTIONS` com `*` para qualquer rota. Não há autenticação. Hoje já existem rotas que alteram estado (`PUT .../purpose`, `POST /api/projects/register`, `POST /api/actions/mark`, `POST /api/scan`). | `src/server.js:521` (`listen(PORT, '0.0.0.0')`), `87-96` (`sendJson`), `204-212` (OPTIONS), `328`, `352`, `376`, `414` (rotas que alteram estado) |
| A2 | `isPathWithinAllowedRoots(target, roots)` existe, mas é função interna do `server.js`. As raízes vêm de `ADC_ALLOWED_ROOTS` (padrão `c:\desenv`) ou de `createServer({ allowedRoots })`. | `src/server.js:21-35`, `155` |
| A3 | O painel **nunca escreve** em pasta de projeto: `replaceProductionImport` diz "Nunca grava nada no projeto monitorado"; o banco é "DERIVADA e reconstruível". `production_imports`, `production_specs`, `production_events` e `production_issues` são apagadas e refeitas a cada importação. | `src/db.js:330-331`, `636-698` |
| A4 | O validador do painel só exige os blocos `project`, `summary`, `specs`, `dependencies`, `alerts`, `audit` e `schema_version == "2.0"`. **Campo extra no topo é aceito.** O `Validar-Producao.ps1` do dev-method exige os mesmos blocos e não rejeita campo extra. | `src/production.js:33-40`, `157-189`; `~/.dev-method/producao/Validar-Producao.ps1:14-16` |
| A5 | O campo atual `dependencies` do controle liga **specs do mesmo projeto**; referência a spec inexistente gera `BROKEN_REF`. Por isso a ligação entre projetos **não** pode ir ali. | `src/production.js:433-452` |
| A6 | Eventos: obrigatórios `event_id`, `timestamp` (ISO com fuso), `project_id`, `entity_id`, `event_type`, `actor`, `summary`; `project_id` tem de ser o do controle; evento com `entity_id` no formato `SPEC-n`/`TASK-n` que não existe vira `EVENT_ORPHAN`. Já existe `event_type` `project.baselined` (entidade que não é spec). `entity_type` é lido se vier. | `src/production.js:261-325`, `351`; `db.js:684-688`; `docs/production/production-events.jsonl` |
| A7 | O controle real tem 2 espaços de recuo, CRLF e `\n` final; `JSON.stringify(parse(x), null, 2)` reproduz o arquivo do painel. Outros projetos podem ter outro recuo ou LF (não verificado em todos). | leitura de `docs/production/production-control.json` |
| A8 | `readProductionControl(projectPath)` devolve `found`, `status` (`valid`, `valid_with_alerts`, `rejected`, `absent`) e `control`. O scanner lê o checkout principal primeiro e só cai em worktree se o principal não tiver controle. | `src/production.js:535-595`; `src/scanner.js:263-274`, `366-377` |
| A9 | `persistProduction(name, production, specsSource)` chama `replaceProductionImport`; `scanCanonicalProject` conhece `projectPath` e `treeStatus`. `safeGit(args, cwd)` roda git via `spawnSync` com `GIT_ENV` e devolve `''` em falha. | `src/scanner.js:24-37`, `388-400`, `265` |
| A10 | O banco tem migração por `PRAGMA user_version` (`migrateSchema`) e coluna nova em `production_imports` é adicionada por checagem de `PRAGMA table_info` (`dependencies_json`, linha 399). | `src/db.js:272-328`, `395-399` |
| A11 | O grafo de specs reaproveitável: `findCycles(ids, edges)` exportado de `src/dependencies.js`; aresta = provedora → consumidora. | `src/dependencies.js:73-95` |
| A12 | Frontend: páginas por hash (`PAGE_HASH_RE = /^#\/(p\|inbox)(\/\|$)/`), `enterPage`/`leavePage`; abas extras da página do projeto via `registerProjectTab({ id, label, order, ... })` (usada por `depmap.js`, `timeline.js`, `inbox.js`); `pageHref(projeto)` gera `#/p/<nome>`; a página fica em `<main id="ux-project-page">` e a caixa de entrada em `<main id="ux-inbox-page">`. | `public/js/views.js:3`; `public/js/project-page.js:24-30`; `public/index.html:197-200` |
| A13 | Ctrl+K: `initPalette({ commands: [{ id, label, keywords, run }] })` em `app.js`; o índice de busca vem de `GET /api/search-index`. | `public/app.js:43-52`; `src/db.js:984-1001` |
| A14 | `renderMarkdown(texto)` em `public/js/markdown.js` suporta títulos, listas, tabelas, citação, código, linha horizontal; escapa HTML; só links `http(s)` viram `<a>`. | `public/js/markdown.js` |
| A15 | Testes: `package.json` encadeia `node test/test_*.mjs`; o padrão de teste novo usa `AppDb` com banco temporário e `createServer({ db, scanner, allowedRoots })` (ver `test/test_depmap_spec18.mjs`). A evidência de tela usa Chrome headless sem janela via `tools/headless/cdp.mjs`. | `package.json`, `test/test_depmap_spec18.mjs`, `tools/headless/spec18-depmap.mjs` |
| A16 | Versões: BE em `package.json` (1.6.0), FE em `public/js/version.js` (1.9.0); `tools/check-version-bump.mjs --require-clean` trava a publicação. | `package.json`, `public/js/version.js`, AGENTS.md diretriz 12 |

**INFERRED (verificar na tarefa indicada):** o recuo e o fim de linha dos controles dos outros projetos (T3a testa os dois e tabulação); o padrão do modal usado por "Novo projeto" e o conjunto de classes CSS reaproveitáveis (T7, ao abrir `public/app.js` e `public/styles.css`).

## 2. Decisões

**D-1. Onde a ligação mora no projeto.** Novo bloco opcional no topo do `production-control.json`:

```json
"external_dependencies": [
  { "project": "KyraDB", "project_id": "PRJ-kyradb", "kind": "depends_on", "strength": "hard",
    "note": "usa o motor de dados", "declared_at": "2026-12-07T09:10:00-03:00",
    "declared_by": "Alexandre (via AppDevelopmentControl)" }
]
```

- `kind` ∈ `depends_on`, `derived_from`, `part_of`, `related` (nomes internos em inglês, METODO §13; a tela fala português).
- `strength` ∈ `hard`, `soft`, só com `depends_on`.
- `project_id` é opcional (projeto de destino sem controle de produção não tem); a identificação é por `project_id` quando existir, senão por `project` (nome, sem diferenciar maiúsculas).
- Pelo A5, **não** usar o bloco `dependencies`. Pelo A4, o bloco novo não quebra nenhum validador. Não altero `validateControl`: um item malformado é ignorado pelo leitor de ligações e listado como problema na tela (nunca vira erro fatal de importação).
- O mesmo bloco funciona como contrato para a SPEC-0021 (detecção) e para o próprio protocolo: a Claude deve propor ao Alexandre acrescentá-lo ao `Protocolo_Controle_Producao_SPECS_v2.md` quando a spec entregar (item de `DISCOVERY`, fora desta spec).

**D-2. Direção e destino da gravação (FR-006).** A entrada é gravada no controle do projeto de **origem**: `depends_on`, `derived_from` e `part_of` leem "origem → destino" (a origem usa/vem de/faz parte do destino); `related` é gravado na origem escolhida e a tela o mostra nos dois lados.

**D-3. Três lugares de dados, um só vocabulário de estado.**

| Fonte | O que guarda | Natureza |
|---|---|---|
| `external_dependencies` no controle do projeto | ligações declaradas | verdade (viaja com o projeto) |
| tabela nova `production_imports.external_links_json` | cópia lida a cada varredura (ligações declaradas e se o arquivo está sem commit) | derivada, refeita junto com a importação (padrão do A3, A10) |
| tabela nova `project_links` | rascunhos criados no painel e as ligações que o painel gravou (para saber "sumiu do projeto" e para "Desfazer") | **dado do usuário**, nunca apagado pela importação |

Estado visível de cada ligação (calculado na leitura): `in_project` ("No projeto"), `awaiting_commit` ("No projeto · aguardando commit"), `draft` ("Rascunho (só no painel)"), `missing_in_project` ("sumiu do projeto"), `target_missing` ("projeto não encontrado").

- Declarada no controle e também em `project_links` como rascunho: a varredura apaga o rascunho (a declaração venceu) e registra que foi gravada pelo painel só se havia gravação dele.
- `project_links` fica em tabela própria e **não** entra nas quatro tabelas que `replaceProductionImport` apaga (A3).
- Como o banco pode ser recriado (A3), os rascunhos são o único dado perdível. A tela já avisa (spec, borda 3).

**D-4. Núcleo puro e sem IO.** `src/project-links.js`: normaliza e valida ligações, calcula chave estável (`link_key` = 12 primeiros hex de sha1 de `origem\0tipo\0destino`), junta declaradas + rascunhos + gravadas nos estados da D-3, monta o grafo de projetos (reusa `findCycles` do A11), "mais usado" e a contagem de isolados. Aresta do mapa = provedora → consumidora (`depends_on`: destino → origem); `derived_from` e `part_of` seguem a mesma direção; `related` é sem direção.

**D-5. A gravação é um módulo separado, nunca o `db.js`.** `src/project-writer.js` é o **único** código que escreve em pasta de projeto. O `db.js` continua sem escrever fora do banco (A3). O módulo recebe `allowedRoots`, o caminho do projeto principal e um relógio injetável.

Procedimento de gravação (tudo-ou-nada, FR-008, FR-009):

1. **Pré-condições (FR-011, FR-012, AC-14), nesta ordem, cada uma com mensagem própria:** projeto existe e tem controle no **checkout principal** (A8: se só há controle em worktree, recusa, FR-019); caminho real do arquivo (`fs.realpathSync`) dentro das raízes permitidas (NFR-004; resolve atalhos e junções); `readProductionControl` com status `valid` ou `valid_with_alerts`; `git status --porcelain -- docs/production/production-control.json docs/production/production-events.jsonl` sem alteração (uso de `spawnSync` com `windowsHide: true`, sem shell; se o projeto não for repositório git, segue e avisa que não há como saber).
2. **Edição textual, não reserialização.** Ler o arquivo como texto, guardar BOM, fim de linha (CRLF ou LF) e o recuo detectado (2, 4 espaços ou tabulação). Um escâner de JSON que respeita strings e escapes localiza o valor do campo `external_dependencies` no nível raiz:
   - campo ausente: inserir `,` + quebra + o bloco antes do `}` final do objeto raiz;
   - campo presente: inserir o elemento antes do `]` correspondente (com vírgula se já houver elementos);
   - remover: apagar o elemento e a vírgula vizinha; se ficar vazio, deixa `[]`.
   Depois, três verificações antes de gravar: `JSON.parse` do novo texto funciona; o objeto novo é igual ao antigo mais o elemento (comparação profunda); retirar o trecho inserido devolve o texto original byte a byte (AC-9). Falhou qualquer uma: nada é gravado.
3. **Hash.** `sha256` do arquivo lido; a pré-visualização devolve esse hash e o servidor só grava se o hash atual for o mesmo (borda "arquivo mudou").
4. **Escrita atômica.** Gravar em `production-control.json.<pid>.<aleatório>.tmp` na **mesma pasta**, `fsync`, `renameSync` sobre o original. Em erro, apagar o `.tmp` e deixar o original (AC-15). O teste confere que a pasta não ganha sobra de arquivo temporário (METODO §12).
5. **Histórico.** Acrescentar uma linha a `production-events.jsonl` (append-only, mesmo fim de linha do arquivo): `event_type` `project.link_added` (ou `project.link_removed`, `project.link_write_undone`), `entity_type` `project`, `entity_id` = `project_id` do controle (não casa com `SPEC-n`, então não vira `EVENT_ORPHAN`, A6), `actor` `AppDevelopmentControl (pedido do Alexandre)`, `timestamp` ISO com o fuso local, `summary` em português, `after` com a ligação. Se o arquivo de histórico não existir, é criado só com essa linha. Se a linha falhar depois do controle gravado, **o controle é restaurado** do texto original (mesmo procedimento atômico) e a operação reporta falha.
6. **Registro para desfazer.** Em `project_links`: o texto inserido, a posição, o `sha256` do arquivo **depois** da gravação e a hora. "Desfazer" só roda se o `sha256` atual do arquivo for igual ao registrado (FR-013): remove exatamente o trecho inserido, acrescenta o evento `project.link_write_undone` (o histórico nunca é apagado) e marca a gravação como desfeita.
7. O painel **não** faz commit nem `git add`; marca `awaiting_commit` na leitura seguinte.

**D-6. Proteção das rotas novas (A1, FR-007, FR-020).** Todas as rotas que mudam estado em `/api/links*` passam por uma guarda `guardMutation(req)`:
- **todas** as rotas que mudam estado: se houver `Origin`, ela precisa ter o mesmo `host:porta` do `Host` (impede outro site de chamar o painel). Rascunhos podem ser criados também por quem abre o painel pela rede;
- **gravar, remover e desfazer** (escrevem em arquivo de projeto), além disso: `req.socket.remoteAddress` loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`) e `Host` de loopback (`localhost`, `127.0.0.1`, `[::1]`, com a porta), o que também impede DNS rebinding;
- resposta sem `Access-Control-Allow-Origin`; `OPTIONS` em `/api/links*` responde 403 sem cabeçalhos CORS (a rota genérica de `OPTIONS` do A1 fica intacta para o resto, para não mudar comportamento de rotas existentes);
- gravar, remover e desfazer exigem um **token de uso único** (128 bits aleatórios, em memória, validade 2 minutos) devolvido pela pré-visualização e amarrado a `{projeto, operação, ligação, sha256 do arquivo}`. Sem token, token vencido, reutilizado ou de outra operação: 403 (AC-7, AC-8, FR-007).
- Fora do escopo da spec e **não** alterado: as rotas antigas continuam com CORS `*`. A Claude registra como `DISCOVERY` (risco já existente) e propõe ao Alexandre tratá-lo em spec própria.

**D-7. Rotas novas.**

| Método e caminho | O que faz |
|---|---|
| `GET /api/links` | tudo para a tela: nós, ligações com estado, caixas "não encontrado", ciclos, "mais usado", isolados, `rascunhos`, `problemas`, `can_write` (true só para loopback) |
| `GET /api/projects/:name/links` | as ligações agrupadas de um projeto (Depende de, Usado por, Veio de, Faz parte de, Relacionados) |
| `POST /api/links` | cria rascunho `{from, to, kind, strength?, note?}` com validação (FR-001, 002, 004, 005) |
| `DELETE /api/links/:key` | apaga **rascunho** (ligação gravada só sai pelo fluxo de remoção) |
| `POST /api/links/:key/write-preview` | devolve arquivo, linhas antes e depois, motivo de recusa se houver e o token |
| `POST /api/links/:key/write` | `{token}` → grava (D-5) |
| `POST /api/links/:key/remove-preview`, `POST /api/links/:key/remove` | mesma ideia para remover do projeto |
| `POST /api/links/:key/undo` | `{token}` → desfaz a última gravação |
| `GET /api/manual/links` | texto do manual (D-9) |

**D-8. Leitura a cada varredura (FR-014, FR-015).** `replaceProductionImport` passa a guardar em `production_imports.external_links_json` o conteúdo de `control.external_dependencies` (lista; item não objeto é guardado como problema) e `links_dirty`. O scanner calcula `links_dirty` só quando o controle declara ao menos uma ligação externa, com `safeGit(['status','--porcelain','--','docs/production/production-control.json'], projectPath)` (um processo git por projeto com ligações; os demais custam zero). Após uma gravação o painel marca `awaiting_commit` direto, sem esperar a próxima varredura. Em importação `absent` as linhas somem junto, como as outras; em `rejected`, mantém a última boa (D-009 do A3).

**D-9. Manual e ajuda (US3, FR-017, FR-018).**
- **Uma fonte só:** `docs/manual-ligacoes.md` no repositório (FR-018); o servidor devolve esse arquivo em `GET /api/manual/links` (caminho fixo no código, sem parâmetro do usuário, então sem traversal) e a tela o desenha com `renderMarkdown` (A14). Offline, sem biblioteca nova.
- **Ajuda curta** de cada passo mora num módulo do frontend (`public/js/links-help.js`) como dados (título, 1 a 3 linhas, exemplo), para o teste conferir "até 3 linhas" e "sem jargão" (lista de termos proibidos: `JSON`, `endpoint`, `commit` só aparece em "aguardando commit", explicado na primeira ocorrência).
- Atalhos para o manual: botão "Como ligar projetos" na tela, no assistente e na seção do projeto; comandos "Ligar projetos" e "Manual de ligações" no Ctrl+K (AC-32, A13).

**D-10. Frontend (A12).**
- Tela nova `#/links` (e `#/links/manual`), em `<main id="ux-links-page">` novo; `PAGE_HASH_RE` passa a `/^#\/(p|inbox|links)(\/|$)/` (se esquecer isto o painel inicial reaparece por cima).
- Mapa de projetos em SVG próprio (NFR-005): camadas pelo caminho mais longo a partir dos provedores, como `layoutGraph` do `depmap.js`; **reaproveitar `layoutGraph`** (já exportado por `public/js/depmap.js`) em vez de copiar; o teste de unidade da 0018 continua valendo. Estilos de linha do AC-18; rascunho em contorno tracejado; sem vermelho (FR-016): perigo e erro em violeta com ícone de alerta.
- Seção **Ligações** na página do projeto como aba (`registerProjectTab`, `order: 40`, depois de Esperando você).
- Assistente de 3 passos como diálogo (`role="dialog"`, `aria-modal`, foco preso, Esc fecha, devolve o foco ao botão que abriu: AC-6, NFR-003). O padrão visual e de foco do modal de "Novo projeto" será lido na T7 antes de escrever CSS (INFERRED hoje).
- Nada de `alert`/`confirm` do navegador (roubam o foco); toda confirmação é do próprio diálogo (METODO §21 vale para o painel também).

## 3. Opções descartadas

| Opção | Por que não |
|---|---|
| Reserializar o controle com `JSON.stringify` | reordena e reformata o arquivo inteiro; o diff do projeto vira ruído e viola AC-9 |
| Gravar no campo `dependencies` existente | dispara `BROKEN_REF` (A5) |
| Guardar só no banco do painel | perde-se ao recriar o banco e não viaja entre os três computadores (Alexandre: "mora no projeto") |
| Arquivo novo do painel dentro de cada projeto | cria arquivo fora do protocolo v2 e mais um para o projeto manter |
| Autenticação com senha | complexidade desproporcional para uma ferramenta de uso pessoal; guarda por loopback + Origin + token de uso único cobre os dois riscos reais (outro site, outro computador) |
| Fazer o painel commitar | o painel não conhece a política de commit do projeto, e mexer em checkout com IA trabalhando viola METODO §4; só mostra "aguardando commit" |
| Trocar o CORS `*` global agora | mudaria comportamento de rotas existentes; vira `DISCOVERY` |

## 4. Requisito → código

| Requisito | Onde |
|---|---|
| FR-001, 002, 004, 005 | `src/project-links.js` (`normalizeLink`, `linkKey`, `validateNewLink`) + `POST /api/links` |
| FR-003 | nenhum cálculo de saúde, SDD ou alerta lê ligação; teste garante que `computeHealthStatus` e `computeSddMaturityScore` não mudam com ou sem ligações |
| FR-006, 008, 009, 011, 012, 013, 019 | `src/project-writer.js` (D-5) |
| FR-007, 020, AC-8, AC-34 | guarda e token (D-6) + `can_write` em `GET /api/links` |
| FR-010 | o módulo não importa `child_process` para nada além de `git status` (leitura); teste procura chamadas de `commit`, `add`, `push` |
| FR-014, 015 | `replaceProductionImport` + `project-links.js` (D-8) |
| FR-016 | CSS com os tokens de tema existentes; teste de cor lê o estilo calculado (como `spec18-depmap.mjs`) |
| FR-017, 018 | D-9 |
| NFR-001 | mapa: medir `performance.now()` no navegador com 100 projetos e 300 ligações de fixture |
| NFR-002 | medir `applyWrite` com controle de 1 MB |
| NFR-003 | verificação por teclado no headless |
| NFR-004 | `realpath` + teste com `..`, junção e atalho |

## 5. Arquivos

- **Novos:** `src/project-links.js`, `src/project-writer.js`, `src/paths.js` (só a função `isPathWithinAllowedRoots`, movida do `server.js` sem mudar o comportamento, para o servidor e o gravador usarem a mesma), `public/js/links.js` (tela e mapa), `public/js/links-wizard.js`, `public/js/links-help.js`, `docs/manual-ligacoes.md`, `test/test_links_spec20.mjs`, `test/test_links_writer_spec20.mjs`, `tools/headless/spec20-links.mjs`.
- **Alterados:** `src/db.js` (tabela `project_links`, coluna `external_links_json` e `links_dirty`, `getLinkInputs`, CRUD de rascunhos e de gravações), `src/scanner.js` (calcular `links_dirty` e passá-lo no `prod`), `src/server.js` (rotas, guarda, token; importa `paths.js`), `public/index.html` (`<main id="ux-links-page">`), `public/js/views.js` (`PAGE_HASH_RE`), `public/app.js` (inicialização, comandos do Ctrl+K), `public/styles.css`, `package.json` (versão e script de teste), `public/js/version.js`.
- **Não mexer:** `src/production.js` (validação, A4), `src/dependencies.js` (só importar `findCycles`), cálculo de saúde e SDD (`src/evaluator.js`), `src/notebooklm.js` (briefing é SPEC-0022), rotas e CORS existentes.

## 6. Versões

BE `1.6.0` → `1.7.0` (há mudança em `src/`); FE `1.9.0` → `1.10.0` (há mudança em `public/`). O bump do BE entra na T2 e o do FE na T6, cada um com seu commit (AGENTS.md diretriz 12; `npm run check:version`).

## 7. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| Edição textual do JSON errar em formato incomum | corromper o controle do projeto | tripla verificação antes de gravar (parse, igualdade profunda, remoção devolve o original) + testes com CRLF, LF, tabulação, 4 espaços, campo no início/meio/fim, vazio, comentário falso dentro de string, BOM; **nenhum teste toca projeto real** |
| Rename sobre arquivo aberto por editor/antivírus no Windows (`EPERM`/`EBUSY`) | falha na gravação | AC-15: mensagem e original intacto; `.tmp` sempre limpo |
| Gravação em checkout onde outra IA trabalha | mistura de mudanças | recusa com arquivo sujo (AC-14); não há como saber de `ia claim` pelo painel, então a mensagem pós-gravação cita o aviso e a nota de commit |
| Rotas antigas continuam com CORS `*` e sem guarda | risco preexistente | `DISCOVERY` registrado; as rotas novas não herdam o problema |
| `git status` lento em projeto grande | varredura mais lenta | só roda para projeto que declara ligação e só no arquivo do controle (`-- <arquivo>`); medir no T2 |
| Banco recriado perde rascunhos | ligação perdida | já avisado na tela; gravação no projeto é o caminho recomendado |
| Nome de projeto repetido em maiúsculas diferentes | ligação ambígua | resolução por `project_id` primeiro; nome comparado sem caixa; se ainda ambíguo, vira "projeto não encontrado" com motivo |
| Renomear projeto | ligação aponta para o nome antigo | AC-26 mostra "não encontrado" e oferece religar |

## 8. Testes por AC

| AC | Como |
|---|---|
| AC-1 a AC-6, AC-29, AC-33 | headless: abrir o assistente, percorrer só com teclado, conferir 4 tipos, ajuda curta por passo e mensagens de recusa |
| AC-7, AC-8, AC-9 | unidade do gravador (texto antes/depois e o "resto idêntico") + HTTP: sem token, token reutilizado e token vencido recusados; arquivo igual byte a byte fora do trecho |
| AC-10, AC-25 | fixture em repositório git temporário: dirty → `awaiting_commit`; commit → `in_project`; varredura lê `external_dependencies` sozinha |
| AC-11, AC-24 | desfazer devolve o arquivo ao estado anterior (hash igual ao original); desfazer recusado se o arquivo mudou; remover do projeto |
| AC-12, AC-13 | rascunho criado e listado; contador "N ligações ainda não gravadas"; trecho copiado idêntico ao da pré-visualização |
| AC-14, FR-011, FR-012, FR-019 | projeto sem controle, controle inválido, arquivo sujo, só worktree, caminho fora das raízes, atalho para fora: todos recusam com motivo e nada é criado |
| AC-15 | forçar falha no `rename` (arquivo somente leitura/em uso na fixture) e na linha de evento: original idêntico e sem `.tmp` |
| AC-16 | última linha do histórico é nossa, as anteriores idênticas, `Validar-Producao.ps1` e `readProductionControl` seguem sem erro novo |
| AC-17 a AC-23 | unidade do grafo (provedor → consumidor, ciclo, "mais usado", isolados) + headless (estilos de linha, rodapé, clique abre o projeto, seção na página do projeto, ciclo avisado) |
| AC-26, AC-27 | fixture com destino inexistente; ligação gravada pelo painel e depois removida à mão do arquivo vira "sumiu do projeto" |
| AC-28 | banco sem ligações: tela de explicação, nenhum alerta |
| AC-30, AC-31, AC-32 | `GET /api/manual/links` devolve exatamente `docs/manual-ligacoes.md`; teste confere as 7 seções na ordem; Ctrl+K acha "ligar" e "manual" |
| AC-34 | requisição com `remoteAddress` não loopback: `can_write` falso e gravar recusado; `Host` de rebinding recusado; `Origin` de outro site recusado |
| FR-003 | saúde e SDD de um projeto idênticos com e sem ligações |
| NFR-001, 002 | scripts com o mesmo comando antes e depois; valores medidos, não estimados |
| NFR-003 | headless: ordem de foco e Esc |

Antes de cada `[x]`: `npm test` inteiro verde (hoje: 78 aprovados, 0 reprovados, 1 pulado) e `Validar-Producao.ps1 -Path .` OK.

## 9. Fora deste plan

Detecção automática (SPEC-0021), impacto, deriva e briefing (SPEC-0022), proteger as rotas antigas (`DISCOVERY`), incluir `external_dependencies` no protocolo v2 do dev-method (`DISCOVERY`, decisão do Alexandre).
