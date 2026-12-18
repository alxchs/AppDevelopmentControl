# SPEC-0021 — Sugestões de ligações entre projetos (detecção automática) — SPEC

Status: APROVADA (Alexandre, 07/12/2026: "1 aprovada"). `plan.md` e `tasks.md` ainda nao existem: proximos portoes.
ID: SPEC-0021. Pontos: 5. Papel: Dependente (SPEC-0020, já entregue).
Fonte da verdade do **comportamento**. Sem tecnologia, arquivo ou classe aqui: isso é do `plan.md`. Os números citados vêm de `levantamento.md` (medido).

## 1. Por quê

A SPEC-0020 permite ligar projetos à mão. Falta o painel **ajudar a lembrar**: olhar o que os projetos dizem uns dos outros e propor ligações, sem nunca decidir por conta própria. Pedido do Alexandre (06/12/2026): ligar "pode ser manual ou por avaliação de dependência".

O que o levantamento mostrou nos 33 projetos do portfólio (07/12/2026) e que molda esta spec:
- **Referências de construção entre projetos: zero.** Todas as 44 referências de projeto encontradas apontam para dentro do próprio projeto. Nenhum compartilha repositório remoto com outro. A detecção "pura" por dependência existe, mas hoje não acha nada: tem que estar pronta para quando houver.
- **O sinal que existe é textual:** 10 pares de projetos com o caminho completo de outro projeto escrito (8 só em documentos, 2 também em script ou configuração) e 15 pares só com o nome citado em documento.
- **A menção por nome é muito ruidosa:** "Antigravity" aparece em 7 projetos porque é o nome de uma ferramenta, e "relatorios" é palavra comum. Mostrar tudo como sugestão encheria a tela de falso positivo.

Por isso a spec trata a detecção como **evidência com nível de confiança**, nunca como fato, e dá ao Alexandre o controle do ruído (agrupar, recusar com memória, silenciar uma ferramenta).

Princípios (herdados da SPEC-0020 e das decisões do Alexandre, 06/12/2026):
- Uma sugestão é uma **hipótese com prova à vista**, nunca uma ligação.
- **Nada é gravado em projeto sem o assistente da SPEC-0020 e o clique explícito do Alexandre.**
- Ligação detectada, mesmo forte, **não entra nos números de impacto** sem confirmação (decisão 2 do Alexandre; a spec futura de impacto só conta ligações confirmadas).
- Sugestão não é pendência: não entra em alerta, em "esperando você", em saúde nem em nota.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero ver uma **caixa de sugestões** com os projetos que parecem ligados, **com a prova de cada uma** (qual arquivo, qual trecho), para decidir em segundos se faz sentido.
- **US2 (P1)** Como Alexandre, quero **aceitar** uma sugestão e cair direto no assistente de ligar, já preenchido, para não digitar de novo e para gravar no projeto pelo mesmo caminho seguro.
- **US3 (P1)** Como Alexandre, quero **recusar** uma sugestão e o painel **lembrar**, para ela não voltar toda semana.
- **US4 (P1)** Como Alexandre, quero que o painel **não me afogue em ruído**: menção solta fica escondida, e ferramenta citada por muitos projetos vira um aviso só.
- **US5 (P2)** Como Alexandre, quero ver as sugestões **no mapa**, de forma discreta e separada das ligações reais, para enxergar o que falta ligar.
- **US6 (P2)** Como Alexandre, quero saber **o que o painel examinou** e **quantas sugestões foram acertadas** (aceitas contra recusadas), para confiar ou desconfiar de cada tipo de prova.

## 3. Cenários de aceite

Cada um é testável; teste e handoff citam o ID.

### 3.1 Descobrir

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | o portfólio sincronizado | abro a tela Ligações | vejo a seção **Sugestões** com o número de sugestões pendentes e a data da última busca; a seção nunca aparece como alerta, nem em "esperando você" |
| AC-2 | um projeto A cujo arquivo de construção, de dependências ou de submódulos aponta (por caminho absoluto ou relativo) para dentro de outro projeto B do portfólio | a busca roda | aparece a sugestão "A parece depender de B" com nível **Confirmada no código** e o arquivo e o trecho que provam |
| AC-3 | um projeto A cujo script ou arquivo de configuração tem o caminho completo de B | a busca roda | aparece a sugestão com nível **Confirmada no código** |
| AC-4 | um projeto A cujo documento tem o caminho completo de B (sem estar em script ou configuração) | a busca roda | aparece a sugestão "A cita B" com nível **Citada em documento**, marcada "pode ser só uma citação" |
| AC-5 | um projeto A cujo documento principal só tem o nome de B | a busca roda | a sugestão existe com nível **Só o nome**, mas **fica escondida** até eu marcar "mostrar menções por nome" |
| AC-6 | dois projetos com o mesmo repositório remoto | a busca roda | aparece a sugestão de "Relacionado" com a prova "mesmo repositório" (e a ajuda diz que pode ser cópia ou renomeação) |
| AC-7 | A é cópia de trabalho (worktree) de um projeto principal | a busca roda | a sugestão sempre usa o projeto principal; nunca sugere ligar um projeto a si mesmo nem às próprias cópias |
| AC-8 | A e B já têm uma ligação (qualquer tipo, qualquer estado, inclusive rascunho) | a busca roda | não há sugestão para esse par; se a prova nova for mais forte que a registrada, a ligação existente mostra "também encontrado em ..." |
| AC-9 | uma sugestão | olho o cartão | vejo: a frase em tom de hipótese ("A cita B em 3 arquivos"), o nível, até 3 provas (arquivo e trecho curto) e o tipo sugerido, **nunca** a frase afirmativa "A depende de B" |

### 3.2 Decidir

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-10 | uma sugestão | clico **"Ligar..."** | abre o assistente de 3 passos da SPEC-0020 com projeto e tipo já escolhidos e a prova visível; posso trocar tudo; nada é gravado até o clique de gravar do passo 3 |
| AC-11 | o tipo sugerido | olho o assistente | nível **Confirmada no código** sugere **Depende de** como referência (fraca); os demais sugerem **Relacionado**; **nunca** vem marcado "se o outro quebrar, este quebra" |
| AC-12 | uma sugestão aceita e gravada (ou salva como rascunho) | volto às Sugestões | ela saiu da lista e virou ligação normal, com a prova guardada na ligação |
| AC-13 | uma sugestão | clico **"Não é uma ligação"** (com motivo opcional) | ela some da lista e o painel lembra a recusa para esse par e direção |
| AC-14 | uma recusa lembrada | a busca roda de novo sem prova nova | a sugestão **não volta** |
| AC-15 | uma recusa lembrada | a busca acha prova de nível **mais alto** que a da recusa | a sugestão volta marcada **"Reapareceu com prova nova"**; recusar de novo vale para essa prova |
| AC-16 | a seção Sugestões | abro **"Recusadas"** | vejo as recusas com data e motivo e posso **desfazer** cada uma |
| AC-17 | uma sugestão | clico **"Ignorar este projeto como alvo"** | o projeto B nunca mais é sugerido como alvo por ninguém, e a lista de silenciados é visível e reversível |

### 3.3 Ruído

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-18 | um projeto B citado por 5 ou mais projetos diferentes | a busca roda | aparece **um cartão só**: "B é citado por N projetos (parece uma ferramenta comum)", com a lista; posso aceitar ligar todos, escolher alguns, ou **silenciar B** (AC-17) |
| AC-19 | as 15 menções por nome e os 10 caminhos do levantamento | a busca roda sobre o portfólio de hoje | a tela mostra poucos cartões (os de nível **Confirmada no código** e **Citada em documento**, com a ferramenta comum agrupada) e **nenhum** cartão de "Só o nome" antes de eu pedir |
| AC-20 | a opção "mostrar menções por nome" | marco | os cartões de nível **Só o nome** aparecem, claramente separados e em segundo plano; a escolha fica lembrada |

### 3.4 Ver no mapa e na página do projeto

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-21 | o mapa de ligações | marco **"Mostrar sugestões"** | as sugestões aparecem como linhas pontilhadas em azul-claro, com legenda, **sem** setas de ligação real e **sem** entrar nas contagens do rodapé do mapa |
| AC-22 | a aba **Ligações** de um projeto | olho a página | vejo "Sugestões para este projeto" separadas das ligações reais; o número de ligações reais **não muda** com as sugestões |
| AC-23 | qualquer tela de saúde, nota de SDD, alerta ou "esperando você" | comparo com antes da SPEC | nada mudou: sugestão não conta em lugar nenhum |

### 3.5 Transparência e confiança

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-24 | a seção Sugestões | abro **"O que o painel examinou"** | vejo quantos projetos e arquivos foram lidos na última busca, quantos foram pulados (grande demais, pasta de dependências ou de build) e quanto tempo levou |
| AC-25 | sugestões já aceitas e recusadas | olho o resumo | vejo por nível de prova "aceitas X de Y decididas" (ex.: "Confirmada no código: 3 de 3"), para saber em que prova confiar |
| AC-26 | um projeto | clico **"Procurar de novo neste projeto"** | só ele é reexaminado, o resultado aparece em segundos e o restante não é lido de novo |
| AC-27 | uma prova cujo trecho tem algo parecido com senha, token ou chave | olho o cartão | o trecho aparece **mascarado**; o segredo nunca é mostrado nem guardado |

### 3.6 Ajuda

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-28 | a seção Sugestões | olho a ajuda curta | em até 3 linhas: o que é uma sugestão, que ela não é uma ligação e que nada é gravado sem eu confirmar |
| AC-29 | o manual de ligações | abro | tem a seção nova **"Sugestões automáticas"**: os níveis de prova com exemplo, como recusar, agrupar e silenciar, e como ler "O que o painel examinou" |

## 4. Requisitos

- **FR-001** O painel DEVE procurar sugestões depois de cada sincronização do portfólio, de forma **incremental** (só reexamina o que mudou) e **somente leitura**.
- **FR-002** Uma sugestão DEVE sempre mostrar a prova (arquivo e trecho) e o nível; sugestão sem prova DEVE ser descartada.
- **FR-003** Níveis de prova, do mais forte ao mais fraco: **Confirmada no código** (referência em arquivo de construção, de dependências ou de submódulos; ou caminho em script ou configuração), **Citada em documento** (caminho completo de B em documento), **Só o nome** (nome de B em documento principal), e **Mesmo repositório** (tratado como Citada em documento para ordenar).
- **FR-004** Caminhos relativos DEVEM ser resolvidos a partir do arquivo onde estão; só vale se o resultado cair dentro de **outro** projeto do portfólio (referência para dentro do próprio projeto não é sugestão).
- **FR-005** A detecção NUNCA DEVE criar, alterar ou remover ligação, nem gravar em projeto. Toda ligação nasce do assistente da SPEC-0020 (AC-10).
- **FR-006** Ligação detectada NUNCA DEVE entrar nos números de impacto da spec futura de impacto sem ter sido confirmada (decisão 2, 06/12/2026).
- **FR-007** Sugestão NUNCA DEVE aparecer em alerta, "esperando você", saúde ou nota de SDD (AC-23).
- **FR-008** O texto da sugestão DEVE ser hipótese ("parece", "cita"), nunca afirmação (AC-9).
- **FR-009** O tipo sugerido DEVE ser editável e NUNCA DEVE vir como dependência forte (AC-11).
- **FR-010** Recusa DEVE ser lembrada por par e direção, não voltar sem prova de nível mais alto, ser reversível e ter motivo opcional (AC-13 a AC-16).
- **FR-011** O painel DEVE agrupar alvo citado por muitos projetos em um cartão só, com limite de 5 projetos distintos (AC-18), e DEVE permitir silenciar um projeto como alvo, de forma visível e reversível (AC-17).
- **FR-012** A menção só por nome DEVE ficar escondida por padrão (AC-5, AC-20).
- **FR-013** Cópias de trabalho (worktrees) DEVEM contar como o projeto principal; ninguém é sugerido a si mesmo (AC-7).
- **FR-014** Par que já tem ligação, em qualquer estado, NÃO DEVE gerar sugestão (AC-8).
- **FR-015** O painel DEVE mostrar o que examinou e o que pulou, e a taxa de aceite por nível (AC-24, AC-25).
- **FR-016** Trechos de prova DEVEM ter segredos mascarados antes de aparecer ou de ser guardados (AC-27).
- **FR-017** A busca DEVE ler apenas arquivos de texto dentro das pastas monitoradas, ignorar pastas de dependências e de build, pular arquivos grandes demais, e NUNCA seguir atalho ou link simbólico para fora das pastas monitoradas.
- **FR-018** Cores sem vermelho (METODO §28): sugestão em azul (informação); nada em violeta ou âmbar, que são de problema ou atenção.
- **FR-019** Tudo DEVE funcionar 100% offline, sem modelo de IA nem serviço pago, e sem baixar biblioteca em tempo de uso.
- **FR-020** O manual DEVE ganhar a seção "Sugestões automáticas" no mesmo documento do repositório (AC-29), e a ajuda curta (AC-28).
- **NFR-001** A busca incremental DEVE acrescentar no máximo **10%** ao tempo da sincronização do portfólio (medido antes e depois, mesmo script, mesmos projetos) e DEVE rodar sem travar a tela.
- **NFR-002** A tela Sugestões DEVE abrir em até **300 ms** com 100 projetos e 500 sugestões.
- **NFR-003** "Procurar de novo neste projeto" DEVE terminar em até **3 s** num projeto de tamanho típico do portfólio (medido).
- **Aceite (Alexandre, 18/12/2026: "aceito"):** ficam aceitos os tempos medidos acima da meta do NFR-002 (1a troca para a tela ~440 ms e carga fria da pagina ~800 ms, meta 300 ms). A mediana (~220 ms) atende. Evidencia em `evidencia/spec21/perf.md`.
- **NFR-004** Operável só por teclado, foco visível, sem rolagem lateral em 400 px.
- **NFR-005** Nenhum caminho fora das pastas monitoradas é lido ou guardado; `..`, atalhos e links simbólicos são recusados.

## 5. Casos de borda

- **Primeira busca** num portfólio grande: roda por inteiro uma vez, mostra progresso e não bloqueia a tela; as seguintes são incrementais.
- **Projeto sem arquivos legíveis ou sem git:** é examinado pelos documentos; sem erro nem alerta.
- **Arquivo muito grande ou binário:** pulado e contado em "O que o painel examinou".
- **Dois projetos com nomes parecidos** (um é prefixo do outro): a menção só vale com o nome inteiro, delimitado; o caminho só vale se bater com a pasta inteira do projeto.
- **Alvo é nome de palavra comum** (ex.: "relatorios"): nunca vira sugestão por nome; só por caminho. O alvo comum também cai no agrupamento do AC-18 se for muito citado.
- **Projeto B removido ou renomeado depois da sugestão:** a sugestão some; a recusa dele fica guardada, mas escondida.
- **Banco do painel recriado:** recusas e silenciados se perdem (ficam só no painel); por isso a tela avisa que são locais. Isso não afeta nenhuma ligação, que mora no projeto.
- **Mesma prova em vários arquivos:** uma sugestão só, com a contagem e até 3 provas.
- **Prova que é só exemplo** ("coloque aqui C:\...\NomeDoProjeto" em documentação): vira nível **Citada em documento**, e a ajuda diz "pode ser só uma citação".
- **Referência para fora do portfólio** (terceiros): ignorada; não vira sugestão (fora de escopo).

## 6. Fora de escopo

- **Spec futura de impacto (sem número; o 0022 foi tomado por outra spec em 07/12):** impacto entre projetos nas pendências, aviso de deriva, ligações no briefing do NotebookLM.
- Detectar "Veio de" por renomeação, nome do repositório diferente da pasta ou fork (ex.: KillTask vem do repositório "Assistent"): fica para uma spec futura, com evidência própria.
- Origem externa (fork de projeto de terceiros, submódulos de terceiros).
- Análise de código de linguagem específica (imports de código-fonte, grafo de chamadas).
- Modelo de IA ou busca semântica.
- Gravar ou alterar qualquer arquivo de projeto fora do assistente da SPEC-0020.
- Ligações entre specs de projetos diferentes.

## 7. Critérios de sucesso

- Sobre o portfólio de 07/12/2026, a tela mostra **poucos cartões úteis** e **zero** cartões de "Só o nome" sem eu pedir (AC-19).
- Nenhum arquivo de projeto muda sem o assistente e o clique do Alexandre (FR-005).
- Depois de algumas semanas de uso, o resumo "aceitas X de Y" (AC-25) deixa claro em que nível de prova confiar, com números reais do uso.
- A busca incremental não deixa a sincronização perceptivelmente mais lenta (NFR-001).

## 8. Pontos em aberto

Nenhum bloqueante. Valores escolhidos pela Claude dentro das decisões do Alexandre, registrados no Histórico para ele revisar ao aprovar.

## 9. Histórico

- 07/12/2026 — **aprovada pelo Alexandre** ("1 aprovada"), com as escolhas da Claude listadas abaixo aceitas sem ajuste.
- 06/12/2026 — decisão do Alexandre (modelo da SPEC-0020): ligação detectada forte não entra nos números de impacto sem confirmação; a detecção fica para esta spec.
- 07/12/2026 — spec rascunhada pela Claude após medir o portfólio (`levantamento.md`: 0 referências de construção entre projetos, 10 caminhos, 15 menções, ferramenta citada por 7 projetos). Escolhas dela, para revisão:
  - **nível de prova** como eixo da tela, e menção por nome **escondida por padrão** (a medição mostrou ruído alto);
  - **limite de 5 projetos** para agrupar um alvo como "ferramenta comum";
  - recusa e silenciados **só no painel** (não gravados no projeto), porque são juízo de quem olha e não fato do projeto; custo: se perdem se o banco for recriado;
  - o tipo sugerido nunca vem como dependência forte;
  - "Veio de" por renomeação ficou de fora por falta de evidência medida (só um caso, KillTask/Assistent);
  - **5 pontos**: reaproveita o assistente, o mapa e a gravação da SPEC-0020; o novo é a busca incremental, os níveis, a recusa com memória e o agrupamento.
