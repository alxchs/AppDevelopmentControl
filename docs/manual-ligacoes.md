# Manual de ligações entre projetos

## 1. O que é uma ligação e por que é opcional

Uma ligação registra como dois projetos do seu portfólio se relacionam — por exemplo, qual projeto usa o código ou os dados de outro, qual nasceu de outro ou quais fazem parte da mesma família.

**Ligar é sempre opcional.** Um projeto sem nenhuma ligação é completamente normal: ele não recebe alertas, não perde pontos e continua funcionando do mesmo jeito. Você só cria ligações quando quiser enxergar essas relações no mapa.

---

## 2. Os 4 tipos de ligação (com exemplos)

- **Depende de** — Um projeto precisa do outro para funcionar ou consultar alguma parte.
  - *Exemplo:* `Vivere` depende de `KyraDB`.
  - Você também escolhe a força:
    - **Se o outro quebrar, este quebra (forte):** quando uma mudança ou falha no projeto usado para este projeto.
    - **Apenas referência (fraca):** quando um consulta ou usa algo do outro, mas continua funcionando mesmo se o outro mudar.
- **Veio de** — Um projeto nasceu a partir de outro (cópia, renomeação ou substituição).
  - *Exemplo:* `KyraFiles` veio de `FilesApp`.
- **Faz parte de** — Um projeto integra uma suíte ou família maior de ferramentas.
  - *Exemplo:* `SmartDockGroups` faz parte de `DevToolchain`.
- **Relacionado** — Dois projetos têm afinidade ou assunto em comum, sem que um dependa do outro.
  - *Exemplo:* `KillTask` é relacionado a `OneToOneSupport`.

---

## 3. Passo a passo com o assistente

1. Abra a tela **Ligações** (ou a aba **Ligações** dentro de um projeto) e clique em **Ligar a outro projeto**.
2. **Passo 1 — Escolher o destino:** digite parte do nome do outro projeto (a busca aceita pequenos erros de digitação) e selecione-o. O próprio projeto e ligações repetidas do mesmo tipo não aparecem na lista.
3. **Passo 2 — Escolher o tipo:** escolha entre *Depende de*, *Veio de*, *Faz parte de* ou *Relacionado*. Se escolher *Depende de*, marque se a dependência é forte ou apenas referência.
4. **Passo 3 — Revisar e gravar:** confira a frase resumida (por exemplo, *"Vivere depende de KyraDB"*), escreva uma nota se quiser e escolha se deseja **Gravar no projeto**, deixar **Só no painel por enquanto** (rascunho) ou **Copiar trecho** para colar manualmente depois.

Você pode percorrer todo o assistente usando apenas o teclado (`Tab`, setas, `Enter` e `Esc` para cancelar sem gravar nada).

---

## 4. O que significa gravar no projeto e por que o painel pede permissão

As ligações que você grava moram dentro da pasta do **projeto de origem** (no arquivo de controle de produção dele). Assim, a ligação viaja com o projeto entre seus computadores e nunca se perde mesmo se o banco do painel for recriado.

Por segurança, o painel **nunca altera arquivos de um projeto sem você ver antes e clicar em confirmar**. No Passo 3, você vê o nome do arquivo que será alterado e exatamente o trecho novo que será acrescentado antes de autorizar a gravação.

---

## 5. Os estados de uma ligação

- **No projeto:** a ligação está salva no controle do projeto e já confirmada no histórico de versões.
- **No projeto · aguardando commit:** o painel gravou a ligação no arquivo do projeto, mas a alteração ainda não foi confirmada no Git (o *commit*, que é o registro definitivo dessa mudança no histórico do projeto). O painel nunca faz commit sozinho; quem trabalha no projeto faz o commit normalmente.
- **Rascunho (só no painel):** você criou a ligação apenas neste painel. Se o banco local do painel for recriado, rascunhos se perdem — por isso o painel mostra quantos rascunhos existem com atalho para gravar nos projetos.
- **sumiu do projeto:** o painel gravou essa ligação antes, mas na última leitura ela não estava mais no arquivo do projeto. Ela continua visível para você decidir se quer regravar ou remover.
- **projeto não encontrado:** a ligação aponta para um nome de projeto que não existe mais no portfólio (por exemplo, foi renomeado ou removido).

---

## 6. Como remover e desfazer

- **Desfazer logo após gravar:** depois de clicar em *Gravar no projeto*, aparece o botão **Desfazer**. Enquanto ninguém tiver mexido no arquivo depois da gravação, clicar em *Desfazer* devolve o arquivo exatamente ao que era antes e registra no histórico que a gravação foi desfeita.
- **Remover uma ligação já gravada:** abra os detalhes da ligação e clique em **Remover ligação**. O painel pergunta se você quer **Remover também do projeto** e mostra a pré-visualização antes de apagar.
- **Apagar um rascunho:** rascunhos locais podem ser removidos diretamente sem mexer em nenhum arquivo de projeto.

---

## 7. Perguntas frequentes e o que fazer em cada aviso

**Por que o botão "Gravar no projeto" está desligado?**
Veja os avisos mais comuns e como resolver cada um:

- **Painel aberto de outro computador da rede:** *O que houve:* você está acessando o painel pela rede local. *Por quê:* por segurança, alterações em arquivos de projeto só funcionam no próprio computador onde o painel roda. *O que fazer:* abra o painel diretamente no computador principal para gravar, ou salve como rascunho / copie o trecho.
- **Projeto sem controle de produção:** *O que houve:* o projeto de origem ainda não tem o arquivo de controle de produção. *Por quê:* o painel nunca cria esse arquivo do zero. *O que fazer:* salve como rascunho por enquanto ou crie o controle de produção no projeto antes de gravar.
- **Controle de produção inválido:** *O que houve:* o arquivo de controle do projeto está com erro de validação. *Por quê:* gravar em cima de um arquivo quebrado pode piorar o problema. *O que fazer:* corrija o arquivo no projeto e sincronize o painel antes de tentar de novo.
- **Alterações não salvas no projeto (arquivo sujo):** *O que houve:* o arquivo de controle ou histórico do projeto já tem edições pendentes ainda não confirmadas. *Por quê:* o painel evita misturar a gravação dele com trabalho em andamento de outra pessoa ou IA. *O que fazer:* conclua ou descarte as alterações pendentes no projeto e tente novamente.
- **Controle existe apenas em cópia paralela (worktree):** *O que houve:* o arquivo de controle foi encontrado só em uma pasta paralela de trabalho. *Por quê:* ligações sempre moram na pasta principal do projeto. *O que fazer:* integre a pasta paralela na principal antes de gravar.
- **O arquivo mudou antes do clique:** *O que houve:* alguém alterou o arquivo entre a pré-visualização e o seu clique em gravar. *Por quê:* o painel bloqueia gravações às cegas para não sobrescrever nada. *O que fazer:* gere a pré-visualização novamente e confira o trecho antes de gravar.

---

## 8. Sugestões automáticas

As **sugestões automáticas** ajudam você a lembrar de relações que os próprios projetos já mencionam nos arquivos. **Uma sugestão é apenas uma hipótese com prova à vista**, nunca uma ligação confirmada — ela não entra em alertas, não aparece em "Esperando você" e não muda a nota de saúde do projeto.

Por segurança, **nada é gravado em nenhum projeto** sem você clicar em **Ligar...**, revisar no assistente e confirmar no Passo 3.

### Os níveis de prova (com exemplos)

- **Confirmada no código:** aparece quando um arquivo de construção, dependências ou submódulos (como arquivos `.csproj`, manifestos de pacotes, `pubspec.yaml` ou `.gitmodules`) aponta para outro projeto, ou quando um script ou arquivo de configuração traz o caminho completo dele.
  - *Exemplo:* um script `.ps1` ou arquivo `.csproj` que aponta para a pasta de `KyraDB`. Sugere **Depende de (Apenas referência)** — nunca marca dependência forte automaticamente.
- **Citada em documento:** o caminho completo de outro projeto aparece em um documento de texto (`.md` ou `.txt`). Vem marcada como *"pode ser só uma citação"*, pois pode ser apenas um exemplo escrito em documentação.
  - *Exemplo:* um guia de uso ou `README.md` que cita o caminho completo da pasta de outro projeto. Sugere **Relacionado**.
- **Mesmo repositório:** dois projetos apontam para o mesmo endereço remoto do Git (pode indicar cópia ou renomeação). Sugere **Relacionado**.
- **Só o nome:** apenas o nome de outro projeto aparece em um documento principal (como `README.md` ou `AGENTS.md`). Fica escondida por padrão para evitar ruído; marque **"Mostrar menções por nome"** quando quiser vê-la em segundo plano. Sugere **Relacionado**.

*(Segredos como senhas, tokens ou chaves encontrados perto de uma prova são mascarados antes de aparecer na tela ou serem guardados.)*

### Como aceitar, recusar, agrupar e silenciar

- **Ligar...:** abre o assistente já preenchido com o destino e o tipo sugerido (com a prova visível nos 3 passos). Você pode trocar qualquer campo antes de gravar.
- **Não é uma ligação (recusar):** tira a sugestão da lista (com motivo opcional) e o painel lembra a recusa para aquele par e direção. Se a busca rodar de novo sem novidade, ela não volta; só reaparece marcada como *"Reapareceu com prova nova"* se surgir uma prova de nível mais alto. Na lista **Recusadas**, você consulta data, motivo e pode clicar em **Desfazer**.
- **Agrupar (ferramenta comum):** quando 5 ou mais projetos diferentes citam o mesmo projeto, eles aparecem em um único cartão (*"parece uma ferramenta comum"*). Você pode ligar todos os selecionados em sequência, escolher só alguns ou silenciar o alvo de uma vez.
- **Ignorar este projeto como alvo (silenciar):** útil quando uma ferramenta de uso geral é citada por vários projetos sem precisar de ligações. O projeto silenciado não volta a ser sugerido como alvo para ninguém, e continua visível na lista **Silenciados** com o botão **Desfazer**.

Recusas e projetos silenciados ficam salvos apenas neste painel: se o banco local for recriado, essas escolhas se perdem, sem afetar nenhuma ligação já gravada nos projetos.

### Como ler "O que o painel examinou" e a taxa de acerto

- **O que o painel examinou:** mostra quantos projetos e arquivos foram lidos na última busca, quantos arquivos sem mudança foram reaproveitados (busca incremental), quantos foram pulados (grandes demais, pastas de dependências/construção ou atalhos/links) e quanto tempo a busca levou.
- **Taxa de acerto (*"aceitas X de Y decididas"*):** resume, por nível de prova, quantas sugestões você aceitou em relação ao total que aceitou ou recusou, ajudando a saber em qual nível confiar mais ao longo do tempo.
- **Procurar de novo neste projeto:** reexamina apenas o projeto escolhido na lista sem precisar reler o restante do portfólio.
