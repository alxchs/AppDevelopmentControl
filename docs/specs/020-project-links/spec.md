# SPEC-0020 — Ligações entre projetos (manual, ajuda e gravação no projeto) — SPEC

Status: APROVADA (Alexandre, 07/12/2026: "Spec aprovada, pode escrever plan e tasks"). Ajuste de segurança da Claude em 07/12/2026 (FR-020, AC-34), registrado no Histórico. `plan.md` e `tasks.md` em rascunho.
ID: SPEC-0020. Pontos: 8 (era 5 no desenho de 06/12; subiu porque o Alexandre pediu manual, ajuda clara e gravação no projeto). Papel: Dependente (SPEC-0018 e SPEC-0013).
Fonte da verdade do **comportamento**. Sem tecnologia, arquivo ou classe aqui: isso é do `plan.md`.

## 1. Por quê

O painel liga specs dentro de um projeto (SPEC-0018), mas não mostra como os **projetos** se relacionam: qual usa qual, qual nasceu de qual, quais formam uma suíte. Pedido do Alexandre (06/12/2026): "ligar um projeto a outro, mas sem obrigatoriedade dessa ligação", manualmente ou por avaliação de dependência, com "um manual e ajuda bem clara para ligar os projetos dentro da dashboard" e "solicitação de gravação da dependência no projeto".

Esta spec entrega a base: a ligação **manual**, o mapa dos projetos, a ajuda e a gravação no projeto. A detecção automática fica para a SPEC-0021 e o impacto nas pendências para a SPEC-0022 (seção 6).

Princípios decididos (Alexandre, 06/12/2026):
- Uma ligação é uma **afirmação com origem e estado**, nunca um fato automático.
- **Ligar é opcional.** Projeto sem ligação é normal: não entra em saúde, nota de SDD nem alerta.
- A ligação **mora no projeto** (no controle de produção dele), para viajar com ele entre computadores. O painel pede permissão para gravá-la lá.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero ligar o projeto A ao projeto B escolhendo o tipo da ligação, para registrar que um usa, vem de ou faz parte do outro.
- **US2 (P1)** Como Alexandre, quero que o painel me **peça permissão para gravar** a ligação no projeto e me mostre exatamente o que vai mudar, para que ela não fique só na tela.
- **US3 (P1)** Como Alexandre, quero uma **ajuda curta ao lado de cada passo** e um **manual completo** dentro do painel, para ligar projetos sem lembrar regra nenhuma.
- **US4 (P1)** Como Alexandre, quero ver um **mapa dos projetos** ligados e, na página de cada projeto, de quem ele depende e quem depende dele.
- **US5 (P2)** Como Alexandre, quero **remover** ou **desfazer** uma ligação, inclusive no projeto, com a mesma clareza.
- **US6 (P2)** Como Alexandre, quero que ligações já escritas nos projetos apareçam no painel sozinhas, para não cadastrar duas vezes.

## 3. Cenários de aceite

Cada um é testável; teste e handoff citam o ID.

### 3.1 Ligar

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | a página de um projeto ou a tela Ligações | clico "Ligar a outro projeto" | abre um assistente de 3 passos: escolher o projeto, escolher o tipo, revisar e gravar |
| AC-2 | o passo 1 | digito parte do nome | a lista de projetos filtra (aceita erro de digitação); o próprio projeto e projetos já ligados com o mesmo tipo não aparecem como escolha |
| AC-3 | o passo 2 | olho os tipos | vejo 4 opções em português simples, cada uma com uma frase e um exemplo: **Depende de**, **Veio de** (fork, renomeado, substituído), **Faz parte de** (suíte ou família) e **Relacionado** (sem direção) |
| AC-4 | o tipo "Depende de" escolhido | olho as opções | posso marcar **"Se o outro quebrar, este quebra"** (forte) ou deixar como **referência** (fraca); a ajuda explica a diferença com um exemplo |
| AC-5 | o passo 3 | olho a tela | vejo a frase da ligação ("A depende de B"), a nota opcional e a pergunta **"Gravar esta ligação no projeto A?"** |
| AC-6 | o assistente | uso só teclado (Tab, Enter, Esc, setas) | consigo percorrer, concluir e cancelar; Esc cancela sem gravar nada |

### 3.2 Gravar no projeto

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-7 | o passo 3 | clico para ver o que vai mudar | vejo o nome do arquivo do projeto que será alterado e as linhas que serão acrescentadas, antes e depois |
| AC-8 | a pré-visualização | clico **"Gravar no projeto"** | só então o arquivo é alterado: nada é gravado sem esse clique |
| AC-9 | a gravação feita | abro o arquivo do projeto | só as linhas da ligação foram acrescentadas; o resto está idêntico e o arquivo continua válido para a validação de produção |
| AC-10 | a gravação feita | olho a ligação | aparece **"No projeto · aguardando commit"**, com o aviso de que o painel nunca faz commit e quem deve commitar; depois que o projeto commita, vira **"No projeto"** |
| AC-11 | a gravação feita | clico **"Desfazer"** enquanto o arquivo não mudou depois | o arquivo volta ao que era antes e a ligação some |
| AC-12 | o passo 3 | escolho **"Só no painel por enquanto"** | a ligação existe como **"Rascunho (só no painel)"**; o painel passa a mostrar "N ligações ainda não gravadas nos projetos" com atalho para gravá-las |
| AC-13 | o passo 3 | escolho **"Copiar trecho"** | o trecho vai para a área de transferência e a tela explica onde colá-lo; a ligação fica como rascunho até o painel encontrá-la no projeto |
| AC-14 | o projeto de origem não tem controle de produção, ou o arquivo está inválido, ou tem alteração não commitada | chego ao passo 3 | a opção de gravar fica desligada com o motivo escrito e o que fazer; "Só no painel" e "Copiar trecho" continuam disponíveis |
| AC-15 | uma falha no meio da gravação (disco cheio, arquivo em uso) | clico "Gravar no projeto" | o arquivo original continua intacto, vejo mensagem clara e a ligação continua como rascunho |
| AC-16 | uma gravação feita | olho o histórico de produção do projeto | há um registro novo (sem apagar nenhum anterior) dizendo que o painel gravou a ligação a pedido do Alexandre, com data e hora |
| AC-34 | o painel aberto de outro computador da rede (não no computador onde ele roda) | chego ao passo 3 | a opção de gravar no projeto fica desligada com o motivo "abra o painel no computador onde ele roda para gravar"; ver, criar rascunho e copiar trecho continuam funcionando |

### 3.3 Ver

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-17 | a tela Ligações | a abro | vejo os projetos como caixas e setas "usa", da esquerda (provedores) para a direita (consumidores); nada vermelho |
| AC-18 | o mapa | olho as linhas | "Depende de" forte = linha cheia; fraca = linha fina; "Veio de" = tracejada com seta; "Faz parte de" = caixa agrupadora; "Relacionado" = linha pontilhada sem seta; rascunho = contorno tracejado com a etiqueta "rascunho" |
| AC-19 | o mapa | olho o rodapé | leio "Projeto X é usado por N projetos" para o mais usado e a contagem "M projetos sem ligação (normal)" |
| AC-20 | o mapa | clico numa caixa | abre a página desse projeto |
| AC-21 | a página de um projeto | a abro | há uma seção **Ligações** com "Depende de", "Usado por", "Veio de", "Faz parte de", "Relacionados" e o botão de ligar; sem ligações, vejo "Sem ligações (isso é normal)" e o botão |
| AC-22 | uma ligação | clico nela | vejo tipo, força, nota, quem a criou, quando, e o estado (No projeto, aguardando commit, rascunho) |
| AC-23 | ligações formando um ciclo entre projetos | abro o mapa | o mapa desenha e avisa o ciclo (é permitido, só avisado) |

### 3.4 Remover e ler dos projetos

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-24 | uma ligação gravada no projeto | clico "Remover ligação" | o painel pergunta **"Remover também do projeto A?"** com a mesma pré-visualização e o mesmo desfazer da gravação |
| AC-25 | um projeto cujo controle já declara ligações | o painel sincroniza | essas ligações aparecem sozinhas como **"No projeto"**, sem cadastro manual |
| AC-26 | uma ligação declarada para um projeto que não existe no portfólio | sincroniza | a seta aponta para uma caixa **"projeto não encontrado"** e o problema é listado com o que fazer |
| AC-27 | uma ligação que o painel gravou e que depois sumiu do arquivo do projeto | sincroniza | a ligação fica marcada **"sumiu do projeto"**, não é apagada em silêncio; posso regravar ou removê-la |
| AC-28 | nenhuma ligação cadastrada | abro a tela Ligações | vejo uma explicação de 3 linhas do que são ligações, o aviso "ligar é opcional" e o botão de começar, sem erro e sem alerta |

### 3.5 Ajuda e manual

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-29 | qualquer passo do assistente | olho a tela | há um texto de ajuda curto (até 3 linhas) ao lado do campo, sem jargão técnico, com um exemplo real |
| AC-30 | a tela Ligações, o assistente ou a seção Ligações da página do projeto | clico **"Como ligar projetos"** | abre o **manual** dentro do painel, sem sair da tela e sem internet |
| AC-31 | o manual | o leio | cobre, nesta ordem: o que é uma ligação e por que é opcional; os 4 tipos com exemplos; passo a passo com o assistente; o que significa gravar no projeto e por que o painel pede permissão; os estados (No projeto, aguardando commit, rascunho, sumiu do projeto); como remover e desfazer; perguntas frequentes e o que fazer em cada aviso |
| AC-32 | a caixa de busca Ctrl+K (SPEC-0019) | digito "ligar" ou "manual" | encontro "Ligar projetos" e "Manual de ligações" |
| AC-33 | cada aviso ou erro do assistente | o leio | diz o que houve, por que, e o que fazer, em uma frase cada |

## 4. Requisitos

- **FR-001** O painel DEVE permitir criar, ver e remover ligações entre dois projetos do portfólio, com tipo, força (só para "Depende de"), nota opcional, criador e data.
- **FR-002** Os tipos são exatamente: Depende de, Veio de, Faz parte de, Relacionado.
- **FR-003** Ligar DEVE ser sempre opcional: nenhum projeto é cobrado, pontuado ou alertado por não ter ligação.
- **FR-004** Uma ligação nunca liga um projeto a ele mesmo.
- **FR-005** Ligar dois projetos com o mesmo tipo e a mesma direção uma segunda vez DEVE ser recusado com explicação.
- **FR-006** A ligação DEVE ser gravada no controle de produção do **projeto de origem** (aquele em que o Alexandre começou o assistente); o outro projeto não é alterado.
- **FR-007** O painel NUNCA DEVE gravar sem o clique explícito do Alexandre naquele momento, depois de mostrar o que vai mudar (AC-7, AC-8). A permissão vale para uma gravação.
- **FR-008** A gravação DEVE alterar apenas o que se refere à ligação, deixar o resto do arquivo intacto e acrescentar um registro ao histórico de produção do projeto sem alterar os anteriores (AC-9, AC-16).
- **FR-009** A gravação DEVE ser tudo-ou-nada: em caso de falha o arquivo original fica como estava (AC-15).
- **FR-010** O painel NUNCA DEVE fazer commit, push ou qualquer operação de git no projeto. Mostra o estado "aguardando commit" (AC-10).
- **FR-011** O painel DEVE recusar gravar quando o projeto não tem controle de produção, o arquivo está inválido, tem alteração não commitada, ou o caminho não está dentro das pastas monitoradas, sempre dizendo o motivo (AC-14).
- **FR-012** O painel NUNCA DEVE criar um controle de produção que não exista; isso é migração do projeto, não do painel.
- **FR-013** O painel DEVE oferecer "Desfazer" da última gravação enquanto o arquivo não tiver mudado desde então (AC-11).
- **FR-014** O painel DEVE ler as ligações declaradas nos projetos a cada sincronização e tratá-las como "No projeto" (AC-25), sem duplicar as que já criou.
- **FR-015** Uma ligação cuja declaração sumiu do projeto DEVE ficar visível como "sumiu do projeto", nunca ser apagada em silêncio (AC-27).
- **FR-016** O mapa e a seção da página do projeto DEVEM seguir as cores do projeto: sem vermelho em nenhum elemento; erro e perigo em violeta com ícone de alerta; atenção em âmbar; sucesso em verde-azulado; informação em azul (METODO §28).
- **FR-017** O assistente, a ajuda e o manual DEVEM funcionar 100% offline e sem chamada a modelo de IA ou serviço pago.
- **FR-018** O manual DEVE existir também como documento no repositório do painel, com o mesmo conteúdo da tela.
- **FR-019** Projetos que são cópias de trabalho (worktrees) DEVEM contar como o projeto principal; a ligação e a gravação sempre usam o principal.
- **FR-020** Gravar no projeto, remover do projeto e desfazer DEVEM funcionar só para quem abre o painel no próprio computador onde ele roda, e só a partir de páginas do próprio painel (nunca por requisição vinda de outro site ou de outro computador).
- **NFR-001** O mapa abre em até 300 ms com 100 projetos e 300 ligações (medido com o mesmo script de antes e depois).
- **NFR-002** A gravação conclui em até 1 s num arquivo de controle de 1 MB.
- **NFR-003** O assistente é operável só por teclado, com foco visível e ordem de foco previsível; o mapa rola dentro da própria caixa, sem rolagem lateral da página.
- **NFR-004** Nenhuma gravação sai das pastas monitoradas: caminhos com `..`, atalhos ou links simbólicos que apontem para fora são recusados.
- **NFR-005** Nenhuma biblioteca externa é baixada em tempo de uso.

## 5. Casos de borda

- Duas pessoas ou IAs mexendo no mesmo projeto: se o arquivo mudou entre a pré-visualização e o clique de gravar, a gravação é recusada com "o arquivo mudou; veja de novo" (nada é gravado às cegas).
- Projeto renomeado depois da ligação: a ligação aponta para o projeto antigo e aparece como "projeto não encontrado" (AC-26) com a sugestão de religar.
- Ligação criada como rascunho e banco do painel recriado: o rascunho se perde; por isso o painel o marca como "só no painel" e lembra de gravar (AC-12).
- Muitos projetos sem ligação: ficam fora do mapa, só contados (AC-19).
- Dois projetos ligados nos dois sentidos: permitido, aparece como ciclo avisado (AC-23).
- Arquivo do projeto com finais de linha diferentes (CRLF): preservados como estão.
- Tela estreita: mapa rola dentro da caixa; assistente cabe sem rolagem horizontal.

## 6. Fora de escopo

- **SPEC-0021 (planejada):** detecção automática por avaliação de dependência (manifestos, caminhos, repositórios, menções), caixa de sugestões, rejeição com memória.
- **SPEC-0022 (planejada):** impacto entre projetos nas pendências do Alexandre, aviso de deriva ("o provedor mudou, o consumidor não"), ligações no briefing do NotebookLM.
- Ligações entre **specs** de projetos diferentes.
- Ligar a projetos fora do portfólio (terceiros).
- Commit, push ou merge automático no projeto.
- Criar ou migrar o controle de produção de um projeto que não o tem.

## 7. Critérios de sucesso

- O Alexandre liga dois projetos em menos de 1 minuto, na primeira vez, sem abrir o manual (o manual existe para a dúvida, não para a rotina).
- Nenhum arquivo de projeto é alterado sem ele ter visto a pré-visualização e clicado.
- Uma ligação feita hoje aparece no painel de outro computador depois que o projeto for commitado e sincronizado.

## 8. Pontos em aberto

Nenhum. As escolhas abaixo foram tomadas pela Claude dentro das decisões do Alexandre e estão registradas no Histórico para ele revisar ao aprovar.

## 9. Histórico

- 07/12/2026 — **aprovada pelo Alexandre.** No levantamento do plan a Claude achou que o painel atende a rede inteira (todas as interfaces) e responde a qualquer site do navegador, sem identificação. Como esta é a primeira spec que escreve em arquivo de projeto, acrescentou FR-020 e AC-34 (gravar só no computador do painel). Não muda nenhum outro comportamento aprovado; o Alexandre pode revisar.

- 06/12/2026 — desenho do modelo apresentado ao Alexandre; ele aceitou: (1) ligação declarada **no projeto** como fonte principal; (2) ligação "detectada forte" não entra nos números de impacto sem confirmação (vale para a SPEC-0021); (3) pediu manual, ajuda clara e solicitação de gravação no projeto.
- 07/12/2026 — spec rascunhada pela Claude. Escolhas dela, para revisão:
  - a ligação é gravada no projeto de **origem** apenas;
  - se o Alexandre recusar gravar, a ligação fica como rascunho local com lembrete (não existe "ligação só no painel" definitiva);
  - a gravação também acrescenta registro ao histórico de produção (protocolo v2, §25);
  - o painel recusa gravar em arquivo com alteração não commitada, para não misturar mudanças de outra IA ou de outra pessoa;
  - pontos 5 → 8 pelo acréscimo de manual, ajuda e gravação. Acima de 8 pediria dividir; por isso a detecção e o impacto ficaram nas SPEC-0021 e 0022.
