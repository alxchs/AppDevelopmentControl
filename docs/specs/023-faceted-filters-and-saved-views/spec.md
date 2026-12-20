# SPEC-0023: Filtros facetados, busca com operadores e visões salvas

Status: **APROVADA pelo Alexandre em 20/12/2026** · Autora: Claude

> Antiga SPEC-004, renumerada em 17/12/2026. A aprovação de 06/11 valeu para a interface antiga e não vale para este texto. Os números de projetos abaixo foram medidos no painel publicado (BE 1.10.0, FE 1.14.0) em 19/12/2026, com 36 projetos.

## 1. Por quê
O painel tem **um** filtro por vez (botões de saúde, "Com modificações", "Com worktrees") e uma caixa de busca livre. Com 36 projetos, o Alexandre não consegue perguntar "o que está parado, em .NET, com alteração sem commit e pendência minha?". Falta combinar critérios, ver quantos projetos cada um alcança e guardar as perguntas que ele repete.

## 2. Histórias de usuário
- **US1 (P1)** Como gestor, quero combinar filtros (E entre grupos, OU dentro do mesmo grupo) para chegar ao subconjunto que me interessa.
- **US2 (P1)** Como gestor, quero ver em cada opção quantos projetos ela alcança, para não clicar em opção que esvazia a lista.
- **US3 (P1)** Como gestor, quero digitar operadores na busca (`stack:.net sujo:sim`) junto com texto livre, para filtrar sem tirar a mão do teclado.
- **US4 (P2)** Como gestor, quero salvar filtros, ordenação e modo de exibição com um nome e reabrir com um clique.
- **US5 (P2)** Como gestor, quero que o endereço da página carregue os filtros, para voltar ao mesmo ponto ao recarregar ou mandar o link a alguém na rede.
- **US6 (P3)** Como gestor, quero exportar a lista filtrada em planilha (CSV) e em JSON.

## 3. Grupos de filtro
| Grupo | Escolha | Opções (entre parênteses, quantos projetos hoje) | Como se conta |
|---|---|---|---|
| Saúde | várias | Bloqueados (7), Em tração (2), Em incubação (14), Estáveis (4), Pausados (7), Em risco (2) | o farol do painel; "Em risco" é parado há mais de 45 dias com specs abertas |
| Stack | várias | a tecnologia detectada de cada projeto, ou "desconhecida" (10 opções hoje) | nome exato detectado |
| Alterações sem commit | uma | com (15), sem (11), sem git (10) | a pasta principal do projeto, como o botão "Com modificações" |
| Pastas paralelas | uma | com (7), sem (29) | como o botão "Com worktrees" |
| Pendência do Alexandre | uma | com (5), sem (31) | pendências abertas agora, não menções antigas |
| Specs | uma | todas concluídas (4), com pendentes (18), sem specs (14) | |
| Maturidade SDD | faixa | 0–39 (15), 40–69 (6), 70–100 (15) | |
| Inatividade | faixa | até 7 dias (8), 8–30 (9), 31–90 (15), mais de 90 (4) | dias desde a última mudança |
| Tag de checkpoint | uma | tem (21), nunca teve (5), sem git (10) | |
| Documentação | várias | falta AGENTS.md, falta AGENT_CONTEXT.md, falta STATUS.md, falta DECISIONS.md | |
| Controle de produção | várias | sem controle (15), válido (14), com alertas (5), recusado (2) | |

**Ficaram de fora, por falta de dado que preste:**
- **Último agente:** o painel marca "Alexandre" em 26 projetos e nada em 10, porque só reconhece Claude ou AGY quando o nome aparece no título do commit. Um filtro assim responderia errado.
- **Fase atual:** só 7 dos 36 projetos informam, cada um com um texto diferente. Cada opção teria um projeto.

A busca livre continua achando pelos dois textos.

## 4. Cenários de aceite
- **AC-1** Dado 2 grupos ativos (Stack = C# / .NET e Alterações = com), Então só aparecem projetos que satisfazem os dois.
- **AC-2** Dado 2 opções no mesmo grupo, Então aparecem projetos de qualquer uma delas.
- **AC-3** Dado qualquer combinação, Então cada opção mostra quantos projetos restariam se ela fosse marcada; opção com 0 aparece esmaecida e continua clicável.
- **AC-4** Dado a busca `stack:.net sujo:sim painel`, Então os operadores viram etiquetas removíveis acima da lista e "painel" continua como texto livre.
- **AC-5** Dado operador desconhecido ou valor inválido (`stack:`, `foo:bar`), Então nada quebra: o trecho vira texto livre e um aviso discreto diz o que não foi reconhecido.
- **AC-6** Dado filtros ativos, Quando clico numa etiqueta ou em "Limpar tudo", Então os filtros saem e a lista atualiza na hora.
- **AC-7** Dado filtros, busca, ordenação e modo de exibição, Quando salvo com um nome, Então a visão aparece numa lista e, ao clicar, restaura tudo. Renomear e excluir funcionam. As visões continuam depois de recarregar.
- **AC-8** Dado filtros ativos, Então o endereço contém o estado; abrir o endereço em outra aba restaura a mesma tela, e "Copiar link LAN" leva os filtros junto.
- **AC-9** Dado a lista filtrada, Quando exporto, Então o CSV e o JSON têm só os projetos filtrados, com colunas legíveis (nome, saúde, stack, fase, dias parado, specs, SDD, pendências).
- **AC-10** Dado a lista filtrada vazia, Então aparece uma mensagem clara com "Limpar filtros", nunca área em branco.
- **AC-11** Os botões de filtro atuais continuam lá e passam a ser atalhos dos grupos novos. "Pausados" continua incluindo os projetos em risco.
- **AC-12** Os cinco modos (Lista, Pipeline, Tabela, Radar, Linha do tempo) mostram o mesmo conjunto filtrado. O título, os números do topo e "Esperando você" continuam mostrando o portfólio inteiro.
- **AC-13** Projeto sem git nunca é contado como "sem alterações" nem como "nunca teve tag".
- **AC-14** Quando uma sincronização termina, os filtros continuam. Uma opção escolhida que deixou de existir permanece como etiqueta, com 0.
- **AC-15** Abrir a página de um projeto, a caixa de entrada ou as ligações e voltar mantém os filtros.
- **AC-16** Um valor exportado que comece com `=`, `+`, `-` ou `@` abre na planilha como texto, nunca como fórmula.

## 5. Requisitos
- **FR-1** Combinação E/OU (AC-1, AC-2). **FR-2** Contagens dinâmicas (AC-3). **FR-4** Etiquetas removíveis (AC-4, AC-6). **FR-5** Visões salvas (AC-7). **FR-6** Estado no endereço (AC-8, AC-15). **FR-7** Exportação (AC-9, AC-16). **FR-8** Estado vazio (AC-10).
- **FR-3** Operadores (AC-4, AC-5), em português e com apelido em inglês: `saude|health`, `stack`, `sujo|dirty`, `paralelas|worktrees`, `pendente|pending`, `specs`, `sdd`, `parado|idle`, `tag`, `falta|missing`, `producao|production`. O mesmo operador repetido soma (OU). `stack:.net` casa parte do nome. Valor com espaço vai entre aspas.
- **FR-9** O texto livre ignora acento e maiúsculas, tolera um erro pequeno de digitação (como o Ctrl K) e exige **todas** as palavras. Hoje basta uma palavra qualquer.
- **NFR-1** Filtrar e contar 200 projetos em menos de 50 ms no navegador (medido). **NFR-2** Carga da página no máximo 5% acima da versão atual (medido). **NFR-3** Filtrar não faz pedido novo ao servidor. **NFR-4** Tudo pelo teclado, com foco visível. **NFR-5** Sem biblioteca nova, funciona sem internet. **NFR-6** Funciona em 400 px e nos seis temas, sem vermelho.

## 6. Casos de borda
Projeto sem stack (entra em "desconhecida"); acento e caixa diferentes; nome de visão repetido ou vazio; endereço com estado corrompido (abre sem filtro); navegador sem armazenamento (visões só na sessão, com aviso); lista com 0 e com 1 projeto.

## 7. Fora de escopo
Mudar a coleta de dados ou o banco; corrigir a detecção do último agente (vira item próprio); filtrar por ligações entre projetos; dados novos por projeto; visões compartilhadas entre pessoas; editar projetos.

## 8. Critérios de sucesso
Os 16 AC cobertos por teste automático ou captura de tela sem roubar o foco; NFR-1 e NFR-2 medidos antes e depois; `npm test` sem regressão.

## 9. O que o seu "sim" aprova
1. Tirar os filtros de **Último agente** e **Fase atual**.
2. A busca passa a exigir **todas** as palavras digitadas.
3. Visões salvas continuam **no navegador** (sua decisão de 06/11). Consequência: o navegador separa por endereço, então visão salva em `localhost:3333` não aparece quando você abre pelo IP da rede, nem em outro computador.
4. A exportação CSV/JSON continua no pacote, como prioridade P3.

## Histórico
- 2026-11-06 · rascunho; aprovado pelo Alexandre contra a interface antiga, com visões no navegador.
- 2026-12-19 · revisado contra o painel atual: saem Último agente e Fase atual; entram Em risco, Controle de produção e "sem git"; novos FR-9, NFR-6 e AC-12 a AC-16.
- 2026-12-20 · aprovada pelo Alexandre, com os quatro pontos da seção 9.
