# PLAN — SPEC-0021: Sugestões de ligações entre projetos

Status: APROVADO (Alexandre, 08/12/2026: "1 aprovado"; R-3: "pode aparecer", trecho de prova visível também pela rede). METODO §6: spec → plan → tasks → código; nada de código antes dos três aprovados.
Fonte do comportamento: `spec.md` (APROVADA). Números medidos: `levantamento.md`. Branch: `claude/spec-0021-auto-links` (METODO §31).

## 1. Arquitetura lida no código (07/12/2026)

**CONFIRMED** (arquivo aberto e lido nesta sessão):

- **Varredura.** `ProjectScanner.scanAll()` (`src/scanner.js:49`) lista as subpastas de `baseDir`, separa worktrees de projetos principais e chama `scanCanonicalProject` por projeto (`:165`). O servidor chama `scanAll()` em `runScan` (`src/server.js:240-260`), disparada na subida (`:842`), por intervalo (`:846`) e por `POST /api/scan` (`:685`). A varredura é **síncrona** (`spawnSync` de git).
- **A causa do DISCOVERY "cópia aparece, principal não".** `scanAll` ignora de propósito as pastas `AppDevelopmentControl` e `ProjectsDashboard` (`src/scanner.js:60`). Uma worktree cujo principal não está no mapa cai no ramo `:110-116` e vira projeto próprio. Por isso `AppDevelopmentControl-spec-004-…` aparece e o principal não. **É comportamento do escâner, não do `/api/projects`.** Não há campo `parent_project` em `src/` nem em `public/` (grep sem resultado): a afirmação do rascunho vinha de olhar a saída da rota e fica **sem base**. Consequência para esta spec: o agrupamento de cópias não pode depender de a principal estar na lista (ver D-4).
- **Dados de projeto.** `projects` (nome, caminho), `project_worktrees` (`src/db.js:113`), `production_imports` com `external_links_json` e `links_dirty` (`:400-404`). `getLinkInputs()` (`:1103`) já devolve projetos, declaradas, rascunhos e gravadas; `mergeLinks`/`buildProjectGraph` (`src/project-links.js`) fazem o resto. Limpeza de projeto sumido (`purgeNonExistentProjects`, `:431`) só toca as tabelas que ela lista: tabela nova de usuário **não** é apagada por ela.
- **Ligações (SPEC-0020).** `project_links` guarda rascunho e gravado (`src/db.js:408`). `normalizeLink` descarta campos que não conhece; `mergeLinks` monta os itens a partir dele (`:32-84`, `:315`, `:377`). `POST /api/links` valida, cria rascunho e responde (`src/server.js:408-425`). A guarda é `guardMutation` (mesma origem; loopback só para gravar no projeto, `:194-206`). Rotas `/api/links*` nunca liberam CORS (`:282`, o teste é `startsWith('/api/links')`, **que não cobre** `/api/link-suggestions`).
- **Interface.** `initLinksWizard()` devolve `openCreate({ sourceProject, projects, existingLinks, canWrite, onChanged })` e `openDetail` (`public/js/links-wizard.js:494-521`); o estado inicial fixa `kind: 'depends_on'`, `strength: 'soft'`. `public/js/links.js` renderiza o mapa (`renderLinksSvg`, `:24`), a página `#/links` (`renderMapPage`, `:180`), o manual (`:159`) e registra a aba "Ligações" da página do projeto (`registerProjectTab`, `:300`). Ajuda curta em `public/js/links-help.js`. Manual servido por `GET /api/manual/links` a partir de `docs/manual-ligacoes.md` (`src/server.js:606`).
- **Testes.** `npm test` encadeia os arquivos de `test/` (`package.json`); a tela se testa por scripts `tools/headless/spec<N>-*.mjs` com Chrome sem janela (`tools/headless/cdp.mjs`).
- **Levantamento.** `evidencia/levantamento.mjs` e `classificar.mjs` já implementam os sinais medidos (caminho completo, manifesto, menção em documento principal, remoto git) e as exclusões (pastas de dependência e build, profundidade 6, arquivo ≤ 400 KB).
- **Junção (`mklink /J`) no Windows (CONFIRMED no T2, 08/12/2026).** Confirmado na máquina (Node v26.13.1): `Dirent` de junção devolve `isDirectory() === false` e `isSymbolicLink() === true`, e `lstat` também devolve `isSymbolicLink() === true`. Em `src/link-search.js`, atalhos `.lnk`, `isSymbolicLink()` e `realpath` fora da raiz são recusados e contados em `skippedLinks` (FR-017, NFR-005).

**INFERRED** (confirmar na tarefa indicada):

- O custo de percorrer e dar `stat` em todos os arquivos dos 33 projetos a cada varredura. **Medido no T0/D-6:** 2.820 / 1.022 / 979 ms vs 19.962 ms (~14% fria, ~5% quente); NFR-001 completo fica para o T11.
- As variáveis de tema para "informação" (azul) cobrem os temas claros e escuros da SPEC-0014. **Confirmado no T7 (08/12/2026):** `public/styles.css` define `--ux-info-rgb` e `--ux-info` nos 6 temas (`ocean`, `midnight`, `graphite`, `fog`, `ice`, `linen`); testado no headless em `ocean` e `linen` sem vermelho, violeta ou âmbar (`tools/headless/spec21-suggestions.mjs`).

## 2. Decisões

**D-1. Dois módulos, um puro e um com IO.**
- `src/link-detect.js` (puro, sem `fs`): `classifyFile(rel)` (manifesto, código/configuração, documento, outro), `findEvidence(texto, rel, ctx)`, `maskSecrets(texto)`, `normalizeRemote(url)`, `buildBoard(entrada)` (D-7). Tudo testável sem disco.
- `src/link-search.js` (IO): percorre as pastas, lê com cache, resolve grupo de repositório (D-4), lê o remoto, grava as provas no banco. É o único lugar que lê arquivo de projeto, **somente leitura** (`fs.promises.readdir/stat/readFile`; o módulo não importa `child_process` nem chama `writeFile`, e o teste procura isso, como a SPEC-0020 fez para o commit).

**D-2. Níveis de prova (FR-003) e como cada um nasce.** Mesmos padrões do levantamento, que foram medidos:

| Nível | Interno | Posto | Sinal |
|---|---|---|---|
| Confirmada no código | `confirmed_in_code` | 3 | (a) referência em manifesto (`<ProjectReference>` em `.csproj/.props/.targets`, `file:`/`link:` em `package.json`, `path:` em `pubspec.yaml`, `url` local em `.gitmodules`) que, **resolvida a partir da pasta do arquivo** (FR-004), cai dentro de **outro** projeto; (b) caminho do projeto B escrito em script/configuração (`.ps1 .psm1 .cmd .bat .js .mjs .cjs .ts .py .json .yml .yaml .toml .dpr .dpk .dproj .props .targets`) |
| Citada em documento | `cited_in_doc` | 2 | caminho do projeto B em `.md`/`.txt`; ou **mesmo repositório remoto** (tipo sugerido `related`) |
| Só o nome | `name_only` | 1 | nome inteiro de B, delimitado, em `AGENTS/README/STATUS/AGENT_CONTEXT/DECISIONS/CHANGELOG.md`, só para nome com 6+ letras (a regra medida) |

- **Caminho do alvo** não é mais `desenv\utils\<nome>` fixo (o levantamento usou isso porque media um portfólio só): casa o **caminho real completo do projeto sem a unidade** (ex.: `desenv/utils/relatorios`, não apenas `pasta-pai + nome`, evitando falso positivo como `src/utils/relatorios.js` — decidido pela Claude 08/12/2026), sem diferenciar maiúsculas nem barra, delimitado por caractere que não seja letra, número, `_` ou `-` (nem `.` seguido de identificador, para não casar arquivo homônimo). Se o projeto estiver na raiz da unidade (ex.: `d:/Projeto`), exige a unidade. Funciona com o diretório base configurável da SPEC-0022 da AGY.
- Lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`) ficam de fora: não são autoria e não estavam entre os sinais medidos.
- O T3 reproduz os números do levantamento sobre uma fixture que imita o portfólio (10 pares de caminho, 15 só de nome, 0 de manifesto, 1 ferramenta citada por 7); o T9 repete a medição no portfólio real, só leitura, e anota a diferença.

**D-3. Onde cada dado mora (três lugares, como na SPEC-0020).**

| Tabela | Conteúdo | Natureza |
|---|---|---|
| `link_evidence` | uma linha por (projeto de origem, alvo, arquivo, sinal): nível, linha, trecho **já mascarado**, tamanho e data do arquivo | **derivada**, refeita pela busca; apagada junto com o projeto que some |
| `link_search_files` | (projeto, arquivo, tamanho, data) do que já foi lido, para o incremental | derivada |
| `link_search_runs` | por projeto e por execução: arquivos lidos, pulados por tamanho, pastas ignoradas, tempo; e o resumo da última busca, com a **assinatura do portfólio** | derivada |
| `link_suggestion_marks` | recusa lembrada: par e direção, nível da prova recusada, motivo, data; e **alvos silenciados** | **dado do usuário**, nunca apagado pela busca |
| `link_suggestion_log` | registro só-acrescenta de decisões (`accepted`, `rejected`, `reopened`) com nível e data, base do "aceitas X de Y" (AC-25) | dado do usuário |
| `link_prefs` | chave/valor (`show_name_mentions`) | dado do usuário |
| `project_links` + `evidence_json`, `evidence_level` | a prova guardada na ligação criada a partir de sugestão (AC-12) | dado do usuário (coluna nova) |

Banco recriado perde as marcas do usuário e **nada mais**: a tela avisa, como a spec manda (borda "Banco do painel recriado").

**D-4. Quem é "o mesmo projeto" (FR-013, AC-7) sem depender do `scanner`.** Grupo de repositório = diretório git comum, lido **sem iniciar processo**: `.git` pasta → ela mesma; `.git` arquivo com `gitdir: <repo>/.git/worktrees/<n>` → `<repo>/.git`. Projeto sem git forma grupo sozinho. Dois projetos do mesmo grupo nunca geram sugestão um para o outro (cobre a cópia que o escâner listou como projeto próprio, seção 1). Alvo citado por caminho de uma cópia é atribuído ao projeto do grupo que **está** na lista; se nenhum está (o principal do painel é ignorado pelo escâner), não há sugestão. **Decidido pela Claude (08/12/2026):** o conteúdo é buscado somente no projeto canônico de cada grupo (evita duplicação de provas entre principal e cópias listadas no mesmo grupo); os demais membros servem apenas como caminhos de alvo, e `onlyProject` de um membro resolve para o canônico.
- Descartado: usar `project_worktrees`. Só liga cópia a principal quando o principal está no mapa, que é justamente o caso que falha.
- **A causa do DISCOVERY fica fora desta spec** (registrar no handoff): o escâner ignora `AppDevelopmentControl`; mudar isso altera a lista de projetos, os KPIs e os alertas.

**D-5. Remoto git (AC-6).** Lê `[remote "origin"]` e `[remote "upstream"]` do arquivo `config` do diretório git comum, direto, sem `git`. `normalizeRemote` tira `.git`, esquema, usuário e senha, caixa e diferença `ssh`/`https`. Dois **grupos** diferentes com o mesmo remoto geram uma sugestão `related` simétrica (origem = o primeiro em ordem alfabética, só para ter chave estável). Credencial dentro da URL nunca é guardada.

**D-6. Busca incremental e quando ela roda (FR-001, NFR-001, NFR-003).**
- Dispara depois de **cada** `runScan` concluída (e na subida), pelo envoltório `server.runScan`, **sem esperar** a busca para devolver a varredura. Uma busca por vez; pedido novo durante uma busca marca "refazer ao terminar" (nunca em fila longa).
- É **assíncrona** (`fs.promises`, devolve o controle ao servidor a cada 50 arquivos): a tela e as outras rotas não travam; `GET` da lista informa `searching: true` e o progresso. A varredura de projetos continua síncrona como hoje (fora de escopo mexer nela).
- **Cache por arquivo** (tamanho + data de modificação): arquivo igual é pulado sem ler. **Assinatura do portfólio** = hash dos nomes, caminhos e grupos dos projetos: se mudou (projeto novo, renomeado, removido), a busca relê tudo uma vez, porque um alvo novo pode estar escrito em qualquer arquivo. Projeto removido apaga a evidência dele e a que o cita (a recusa fica, escondida).
- "Procurar de novo neste projeto" (AC-26) ignora o cache **desse** projeto e só dele.
- O custo extra é **medido** (T0 antes, T9 depois, mesmo script e mesmos projetos) e comparado ao tempo da varredura. **Decisão da Claude após o T0 (08/12/2026):** em `c:\desenv\utils`, o `--walk` deu `2820 / 1022 / 979 ms` contra `19.962 ms` da varredura atual do painel (1ª passada fria ~14%, incremental com cache quente ~5%). **NÃO adotar** o atalho por data da pasta raiz e do `.git`: editar um arquivo não altera a data da pasta (nem da raiz, nem da subpasta), então o atalho perderia mudanças (FR-001). Mantém `stat` por arquivo; NFR-001 se decide no T11, medido.

**D-7. Montar o quadro (`buildBoard`) — ordem fixa, pura e testada.**
1. Prova por par ordenado (A cita B): melhor nível, contagem de arquivos, até 3 provas (as de maior nível primeiro, depois ordem de arquivo).
2. Tira: par do mesmo grupo (AC-7); par que **já tem ligação em qualquer estado, nos dois sentidos** (AC-8, FR-014); alvo silenciado (AC-17); alvo ou origem que não está mais na lista.
3. Recusa lembrada (FR-010): oculta a sugestão se o nível atual **não** passa do nível guardado na recusa; se passa, mostra com marca "Reapareceu com prova nova". Recusar de novo grava o nível novo.
4. "Só o nome" só entra com `show_name_mentions` ligado (FR-012); o que ficou escondido é contado ("N menções por nome escondidas").
5. Agrupar (FR-011): alvo com **5+ origens distintas** entre as sugestões **visíveis** vira um cartão `common_tool` com a lista; o nível do cartão é o maior dos membros. O limite é uma constante nomeada.
6. "Também encontrado em…" (AC-8): para par já ligado cuja melhor prova seja `cited_in_doc` ou melhor e passe do nível guardado na ligação (nenhum, se ela foi manual), devolve a nota por `link_key`.
7. Tipo sugerido (AC-11, FR-009): `confirmed_in_code` → `depends_on` com `strength: 'soft'`; os demais → `related`; **`hard` não é produzido em lugar nenhum** (teste procura).
8. Texto da hipótese (FR-008, AC-9) vem de uma tabela de frases em `link-detect.js` (“A parece depender de B”, “A cita B em N arquivos”, “A e B parecem ser o mesmo repositório”); teste recusa as formas afirmativas.
9. Ordenação: maior nível, mais arquivos, nome.

**D-8. Aceitar (US2, AC-10 a AC-12).**
- A tela chama `wizard.openCreate({ …, prefill: { to, kind, strength: 'soft', suggestion: { from, to, level, proofs } } })`. O assistente abre no passo 1 com o destino já escolhido, mostra a prova em todos os passos e deixa trocar tudo.
- No envio, `POST /api/links` recebe `suggestion: { from, to }` (só o par). O **servidor** busca a prova atual desse par no banco e a grava em `project_links.evidence_json` e `evidence_level`; **nunca confia no que o navegador manda como prova** (D-9). Em seguida acrescenta `accepted` ao log. Rascunho e gravação no projeto seguem exatamente a SPEC-0020 (mesmo token, mesma guarda, mesmo editor); a busca não escreve nada em projeto (FR-005).
- `normalizeLink` e `mergeLinks` passam a carregar um campo opcional `evidence` (mudança aditiva; os testes da SPEC-0020 continuam verdes sem edição).

**D-9. Rotas e guarda.** Todas sob `/api/link-suggestions`, sem CORS (a verificação de CORS em `OPTIONS` passa a cobrir os dois prefixos) e com `sendNoCorsJson`.

| Rota | Faz | Guarda |
|---|---|---|
| `GET /api/link-suggestions` | quadro completo (D-7), "O que examinou", taxa por nível, preferências, recusadas e silenciadas, `searching` | leitura |
| `POST /api/link-suggestions/reject` `{ from, to, reason? }` | grava recusa e `rejected` no log | mesma origem |
| `POST /api/link-suggestions/reopen` `{ from, to }` | desfaz recusa (`reopened`) | mesma origem |
| `POST /api/link-suggestions/silence` e `/unsilence` `{ project }` | silencia ou volta o alvo | mesma origem |
| `POST /api/link-suggestions/prefs` `{ show_name_mentions }` | guarda preferência | mesma origem |
| `POST /api/link-suggestions/rescan` `{ project }` | busca só nesse projeto | mesma origem |

Nenhuma exige loopback: mexem só no estado do painel, não em arquivo de projeto (igual ao rascunho da SPEC-0020). Corpo com limite de 16 KB; `project`, `from` e `to` são conferidos contra a lista de projetos antes de qualquer gravação.
- **Trecho de prova na LAN.** Quem abre o painel pela rede também vê o trecho (já mascarado e cortado em 160 caracteres), como já vê textos de spec e de pendência. É o mesmo nível de exposição da dashboard hoje, mas é **novo conteúdo de arquivo** na tela: registrado como risco R-3 para o Alexandre decidir se prefere ocultar o trecho fora do computador do painel.

**D-10. Mascarar segredo (FR-016, AC-27).** `maskSecrets` roda **antes** de qualquer trecho ser guardado ou devolvido. Cobre: `senha|password|passwd|secret|token|api[_-]?key|authorization|bearer` seguido de `:` ou `=` e valor; `usuario:senha@` em URL; prefixos conhecidos de chave (`ghp_`, `github_pat_`, `sk-`, `AKIA`, `xox`); sequência longa de hexadecimal ou base64 (32+); bloco `-----BEGIN … KEY-----`. O valor vira `••••`. Se a linha casa com um padrão de segredo e não dá para mascarar com segurança, o trecho é trocado por "(trecho omitido: parece conter segredo)". Os testes montam o segredo falso por concatenação em tempo de execução (não deixam texto com cara de chave no repositório).

**D-11. Telas.**
- **Seção "Sugestões"** em `#/links` (acima da lista): contador e data da última busca (AC-1), ajuda de 3 linhas (AC-28), cartões (AC-9), grupo de ferramenta comum (AC-18), caixa "Mostrar menções por nome" (AC-20), "Recusadas" e "Silenciados" com desfazer (AC-16, AC-17), "O que o painel examinou" (AC-24) e o resumo "aceitas X de Y" por nível (AC-25). Módulo novo `public/js/suggestions.js`, ligado por `links.js` sem mexer na lógica das ligações reais. Aviso discreto, em azul de informação; **sem violeta nem âmbar** (FR-018).
- **Mapa:** caixa "Mostrar sugestões" (AC-21). Com ela ligada, `renderLinksSvg` recebe `suggestions` e desenha linhas **pontilhadas azul-claro sem seta**, com legenda própria; os nós só de sugestão entram no desenho (`layoutGraph` sobre a união), mas o rodapé (`buildLinksFooter`), os ciclos e os isolados continuam calculados **só com as ligações reais** (teste).
- **Aba Ligações do projeto:** bloco "Sugestões para este projeto" separado, sem mudar a contagem de reais (AC-22).
- **Detalhe da ligação:** "também encontrado em…" quando houver (AC-8).
- Teclado, foco visível, 400 px sem rolagem lateral (NFR-004): mesmas classes do assistente da SPEC-0020 para foco e lista.

**D-12. Nada disso entra em número nenhum (FR-006, FR-007, AC-23).** `link_evidence` e `link_suggestion_*` não são lidas por `evaluator.js`, `inbox`, alertas, KPIs, snapshots nem `notebooklm.js`; o teste calcula saúde, SDD, "esperando você" e KPIs com e sem evidência no banco e exige igualdade.

**D-13. Manual e ajuda (FR-020, AC-28, AC-29).** Nova seção "Sugestões automáticas" em `docs/manual-ligacoes.md` (níveis com exemplo, recusar, agrupar, silenciar, ler "O que o painel examinou"); ajuda curta em `links-help.js`. A nova seção entra como a 8ª, no fim: o teste da SPEC-0020 (`test_links_spec20.mjs:513`, confere as 7 primeiras em ordem) continua valendo sem edição, e o teste novo confere as 8. Vale também a regra do teste existente: nem o manual nem `links-help.js` podem conter as palavras "json" e "endpoint" (`:534-538`).

## 3. Opções descartadas

| Opção | Por que não |
|---|---|
| Rodar a busca dentro de `scanCanonicalProject` | prende a busca ao ritmo síncrono do escâner, trava a tela e mexe em arquivo que a SPEC-0020 e a 0022 da AGY também tocam; o gancho no `runScan` do servidor basta |
| Perguntar ao git (`git rev-parse --git-common-dir`, `git config`) | um processo por projeto a cada busca; as duas informações estão em arquivos de texto que se lê direto |
| Gravar recusa e silenciados no projeto | é juízo de quem olha, não fato do projeto (decisão do Alexandre ao aprovar a spec) |
| Reler tudo a cada busca | custo proporcional ao portfólio inteiro; o cache por arquivo é simples e a assinatura do portfólio cobre o caso de alvo novo |
| Lista fixa `desenv\utils\` nos padrões | só funcionaria neste computador e quebraria com a SPEC-0022 da AGY (diretório base configurável) |
| Nota de confiança numérica por sugestão | a medição não sustenta número; três níveis com exemplo bastam e deixam o Alexandre julgar |
| Corrigir o escâner agora (listar `AppDevelopmentControl`) | muda a lista de projetos, KPIs e alertas; é outra spec |

## 4. Requisito → código

| Requisito | Onde |
|---|---|
| FR-001, NFR-001, NFR-003 | `link-search.js` (D-6) + envoltório em `server.js` |
| FR-002, FR-003, FR-004 | `link-detect.js` (`findEvidence`, D-2); sugestão sem prova nunca é montada |
| FR-005 | só leitura em `link-search.js` (teste de importações) + o assistente da SPEC-0020 como único caminho de gravação |
| FR-006, FR-007, AC-23 | D-12 |
| FR-008, FR-009 | `buildBoard` (D-7.7, D-7.8) |
| FR-010 | `link_suggestion_marks` + `buildBoard` (D-7.3); rotas `reject`/`reopen` |
| FR-011, FR-012 | `buildBoard` (D-7.4, D-7.5); rotas `silence`, `unsilence`, `prefs` |
| FR-013 | `repoGroupOf` (D-4) |
| FR-014 | `buildBoard` (D-7.2) |
| FR-015 | `link_search_runs`, `link_suggestion_log`, `GET /api/link-suggestions` |
| FR-016 | `maskSecrets` (D-10) |
| FR-017, NFR-005 | `link-search.js`: só `Dirent` de arquivo e pasta (atalho e junção ficam de fora), `realpath` dentro da raiz do projeto, `resolveInside` de `src/paths.js` para caminho vindo de manifesto |
| FR-018 | CSS de `public/styles.css` com os tokens de tema (T7) |
| FR-019 | nenhuma dependência nova no `package.json`; teste de que `package.json` não ganha pacote |
| FR-020, AC-28, AC-29 | D-13 |
| NFR-002 | `GET /api/link-suggestions` medido com 100 projetos e 500 sugestões de fixture |
| NFR-004 | headless: ordem de foco e largura 400 px |

## 5. Arquivos

- **Novos:** `src/link-detect.js`, `src/link-search.js`, `public/js/suggestions.js`, `test/test_suggestions_spec21.mjs` (núcleo puro, busca com fixture, mascaramento), `test/test_suggestions_server_spec21.mjs` (rotas, guarda, banco, ordem das recusas), `tools/headless/spec21-suggestions.mjs`, `tools/perf/spec21-search.mjs` (medição), `docs/specs/021-project-links-detection/evidencia/spec21/` (saídas medidas).
- **Alterados:** `src/db.js` (tabelas e métodos; coluna `evidence_json`/`evidence_level` em `project_links`), `src/server.js` (rotas, gancho pós-varredura, prefixo sem CORS), `src/project-links.js` (campo opcional `evidence`, só adição), `public/js/links.js` (seção, caixa do mapa, aba do projeto), `public/js/links-wizard.js` (`prefill` e prova visível, envio de `suggestion`), `public/js/links-help.js` (ajuda curta e textos), `public/index.html` só se a seção exigir contêiner novo, `public/styles.css`, `docs/manual-ligacoes.md`, `package.json` (versão e script de teste), `public/js/version.js`.
- **Não mexer:** `src/scanner.js` (a busca roda **depois** dele; o DISCOVERY da lista de projetos fica para outra spec), `src/project-writer.js`, `src/production.js`, `src/evaluator.js`, `src/notebooklm.js`, `src/dependencies.js`, regras de saúde, alerta, SDD e KPI, as rotas e o CORS antigos, e a SPEC-0022 da AGY (diretório base).

## 6. Versões

BE `1.7.0` → `1.8.0` (muda `src/`); FE `1.10.0` → `1.11.0` (muda `public/`). O bump do BE entra no primeiro commit que muda `src/` (T1), e o do FE no primeiro que muda `public/` (T7), cada um no seu commit (AGENTS.md diretriz 12; `npm run check:version`). Aviso: a AGY tem trabalho em `src/` na SPEC-0022; ao integrar, a versão pode colidir e o rebase resolve.

## 7. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| Busca lenta num portfólio grande | varredura percebida como mais lenta | assíncrona, cache por arquivo, assinatura do portfólio; T0 mede antes, T9 mede depois; plano de reserva em D-6 |
| Falso positivo de "Citada em documento" (caminho em exemplo de documentação) | cartão que não é ligação | nível rotulado "pode ser só uma citação" e recusa com memória; não vira alerta nunca |
| Segredo em trecho | vazamento na tela ou no banco | mascarar **antes** de guardar (D-10), teste com segredos falsos montados em tempo de execução; trecho cortado em 160 caracteres |
| **R-3** Trecho de arquivo visível pela LAN | conteúdo de projeto aparece em outro computador | mascarado e curto; mesmo alcance do painel hoje; **decidido pelo Alexandre em 08/12/2026: pode aparecer** (mantém o desenho atual) |
| Alvo com nome de palavra comum virar cartão | ruído | "Só o nome" escondido por padrão, 6+ letras, agrupamento em 5+ origens |
| Cópia de trabalho tratada como projeto à parte | sugestão de um projeto para a própria cópia | grupo por diretório git comum (D-4), testado com cópia de verdade na fixture |
| Mudança aditiva em `normalizeLink` quebrar a SPEC-0020 | ligação perde campo | teste: todos os testes da 0020 continuam verdes sem edição |
| Prefixo de rota fora da guarda de CORS | rota nova com CORS aberto | teste de `OPTIONS` e de cabeçalhos nas duas famílias de rota |
| Recusa perdida se o banco for recriado | sugestão antiga volta | já na spec; a tela avisa que recusas são locais |
| Numeração com a AGY (SPEC-0022 dela) | conflito em `production-control.json` e `SPECS.md` | cada commit atualiza o controle só na sua linha; conflito se resolve no rebase, como já ocorreu uma vez |

## 8. Testes por AC

| AC | Como |
|---|---|
| AC-1, AC-28 | headless: seção, contador, data, ajuda de 3 linhas; HTTP: nada da seção aparece em alerta, "esperando você" ou KPI |
| AC-2, AC-3, AC-4 | fixture com 3 projetos em pasta temporária: `.csproj` com `..\B`, `.ps1` com o caminho de B, `.md` com o caminho de B → três níveis certos, com arquivo e trecho |
| AC-5, AC-20 | menção por nome existe no banco, não vem no quadro; com a preferência ligada vem separada |
| AC-6 | dois grupos com o mesmo remoto (`ssh` e `https`) → uma sugestão `related`; credencial na URL não é guardada |
| AC-7 | cópia (`git worktree add`) e junto uma pasta com `.git` arquivo → nenhuma sugestão a si ou às cópias |
| AC-8 | par com rascunho, com ligação em outro tipo e com ligação invertida → sem sugestão; "também encontrado em…" aparece quando a prova nova é mais forte |
| AC-9, FR-008 | teste de texto: nenhuma frase afirmativa; até 3 provas; contagem de arquivos |
| AC-10, AC-11, AC-12, FR-009 | headless: aceitar abre o assistente preenchido sem gravar nada; tipo nunca `hard`; ao criar rascunho a prova fica na ligação e a sugestão some |
| AC-13 a AC-16 | HTTP + `buildBoard`: recusa some, não volta com a mesma prova, volta com nível maior e marca, lista de recusadas e desfazer |
| AC-17 | silenciar some com o alvo para todos e aparece na lista; desfazer devolve |
| AC-18, AC-19 | fixture com alvo citado por 5 e por 4 origens (cartão só no 5º); fixture que imita o levantamento mostra poucos cartões e zero "Só o nome" |
| AC-21, AC-22 | headless: linhas pontilhadas azul-claro sem seta, legenda, rodapé e contagens iguais com e sem a caixa; aba do projeto com bloco separado e contagem real igual |
| AC-23, FR-006, FR-007 | saúde, SDD, KPIs e "esperando você" idênticos com e sem evidência no banco |
| AC-24, AC-25, FR-015 | HTTP: lidos, pulados (grande, pasta ignorada), tempo; taxa por nível depois de aceitar e recusar na fixture |
| AC-26, NFR-003 | `rescan` de um projeto lê só ele (conta de arquivos lidos nos outros não muda); tempo medido |
| AC-27, FR-016 | segredos falsos montados em tempo de execução: nunca no banco, nunca na resposta |
| AC-29, FR-020 | `GET /api/manual/links` devolve exatamente o arquivo e ele tem as 8 seções na ordem |
| FR-005 | teste de importação: `link-search.js` não importa `child_process` nem usa `writeFile`/`rename`/`unlink`; hash dos arquivos da fixture igual antes e depois |
| FR-017, NFR-005 | fixture com atalho e junção para fora da raiz, arquivo de 401 KB, pasta `node_modules`: nada lido ou guardado fora; contados em "pulados" |
| FR-019 | `package.json` sem dependência nova |
| NFR-001 | `tools/perf/spec21-search.mjs` antes (T0) e depois (T9): mesma base de fixture e o mesmo comando; **valores medidos**, nunca estimados |
| NFR-002 | tempo da rota e da tela com 100 projetos e 500 sugestões |
| NFR-004 | headless: Tab percorre cartão e botões em ordem, Esc fecha o assistente, 400 px sem rolagem lateral |

Antes de cada `[x]`: `npm test` inteiro verde e `pwsh -NoProfile -File ~/.dev-method/producao/Validar-Producao.ps1 -Path .` OK.

## 9. Fora deste plan

Impacto entre projetos, deriva e briefing (spec futura, sem número); "Veio de" por renomeação; origem externa; análise de `import` de linguagem; corrigir a lista de projetos do escâner (DISCOVERY: `AppDevelopmentControl` ignorado de propósito e cópias órfãs listadas); proteger as rotas antigas (DISCOVERY da 0020).
