# SPEC-0023: Filtros facetados, busca com operadores e visões salvas

> 17/12/2026: antiga SPEC-004 (branch `claude/spec-004-filtros-facetados`), renumerada porque 0004 ja e outra spec. A aprovacao de 06/11 vale para a interface antiga: **revisar e reaprovar antes de implementar**.

Status: APROVADO pelo Alexandre em 2026-11-06 (visoes salvas ficam no navegador) · Autora: Claude
Pré-requisito (§18): Spec 003 devolvida na `main`/`colab` antes de iniciar o código.

## 1. Por quê
Hoje o painel tem **um** filtro por vez (chips de saúde, "com worktrees", "com modificações") e uma busca de texto livre. Com dezenas de projetos, o Alexandre não consegue perguntar "o que está parado, em Flutter, com árvore suja e pendência minha?". Falta combinar critérios, ver quantos projetos cada critério alcança e guardar as perguntas que ele faz sempre.

## 2. Histórias de usuário
- **US1 (P1)** Como gestor, quero combinar vários filtros ao mesmo tempo (E entre grupos, OU dentro do mesmo grupo) para chegar exatamente ao subconjunto que me interessa.
- **US2 (P1)** Como gestor, quero ver, ao lado de cada opção de filtro, quantos projetos ela alcança dado o que já está filtrado, para não clicar em opção que zera a lista.
- **US3 (P1)** Como gestor, quero digitar operadores na busca (`stack:flutter agente:agy sujo:sim`) além de texto livre, para filtrar sem tirar a mão do teclado.
- **US4 (P2)** Como gestor, quero salvar uma combinação de filtros + ordenação + modo de exibição com um nome e reabri-la com um clique, para repetir minhas perguntas frequentes.
- **US5 (P2)** Como gestor, quero que o endereço da página carregue o estado dos filtros, para mandar o link a alguém na LAN ou voltar ao mesmo ponto após recarregar.
- **US6 (P3)** Como gestor, quero exportar a lista filtrada (CSV e JSON) para usar fora do painel.

## 3. Facetas (grupos de filtro)
| Faceta | Tipo | Valores (origem: dado já coletado) |
|---|---|---|
| Saúde | multi | Em Tração, Bloqueado, Em Risco, Estável, Incubação |
| Stack | multi | tecnologias detectadas nos projetos |
| Último agente | multi | AGY, Claude, Alexandre, outro/desconhecido |
| Fase atual | multi | fases informadas em `AGENT_CONTEXT.md` |
| Árvore de trabalho | único | limpa, suja, qualquer |
| Worktrees | único | com, sem, qualquer |
| Pendência do Alexandre | único | com, sem, qualquer |
| Specs | único | todas concluídas, com pendentes, sem specs |
| Maturidade SDD | faixa | 0–39, 40–69, 70–100 |
| Inatividade | faixa | até 7 d, 8–30 d, 31–90 d, mais de 90 d |
| Tag de checkpoint | único | tem tag, nunca teve tag |
| Documentação | multi | falta AGENTS.md, falta AGENT_CONTEXT.md, falta STATUS.md, falta DECISIONS.md |

## 4. Cenários de aceite
- **AC-1** Dado 2 facetas ativas (Stack = Flutter e Árvore = suja), Quando a lista é exibida, Então só aparecem projetos que satisfazem as duas.
- **AC-2** Dado 2 valores na mesma faceta (Stack = Flutter, Delphi), Então aparecem projetos de qualquer das duas stacks (OU).
- **AC-3** Dado qualquer combinação, Então cada opção mostra a contagem de projetos que restariam se ela fosse marcada; opção com contagem 0 aparece esmaecida e continua clicável.
- **AC-4** Dado a busca `stack:flutter sujo:sim painel`, Então ela vira os filtros correspondentes e o texto livre "painel" continua valendo; os filtros aparecem como etiquetas removíveis acima da lista.
- **AC-5** Dado um operador desconhecido ou valor inválido (`stack:`, `foo:bar`), Então nada quebra: o trecho vira texto livre e um aviso discreto informa o operador não reconhecido.
- **AC-6** Dado filtros ativos, Quando clico em "Limpar tudo" (ou numa etiqueta), Então os filtros correspondentes saem e a lista atualiza na hora.
- **AC-7** Dado filtros + ordenação + modo cards/tabela, Quando salvo com um nome, Então a visão aparece numa lista e, ao clicá-la, o painel restaura exatamente aquele estado. Renomear e excluir visão funciona. Visões persistem após recarregar a página.
- **AC-8** Dado filtros ativos, Então o endereço contém o estado; abrir esse endereço em outra aba restaura os mesmos filtros.
- **AC-9** Dado a lista filtrada, Quando exporto, Então o CSV/JSON contém só os projetos filtrados, com colunas legíveis (nome, saúde, stack, fase, agente, dias parado, SDD, pendências).
- **AC-10** Dado a lista filtrada vazia, Então a tela mostra mensagem clara com atalho "Limpar filtros", nunca área em branco.
- **AC-11** Os 6 filtros rápidos atuais (chips) continuam funcionando e passam a ser atalhos para as facetas novas (sem regressão visível).

## 5. Requisitos
- **FR-1** Combinação E/OU conforme AC-1/AC-2. **FR-2** Contagens dinâmicas (AC-3). **FR-3** Operadores de busca (AC-4/5), em português e com apelidos em inglês (`stack`, `agent|agente`, `dirty|sujo`, `health|saude`, `phase|fase`, `sdd`, `idle|parado`). **FR-4** Etiquetas removíveis (AC-4/6). **FR-5** Visões salvas (AC-7). **FR-6** Estado na URL (AC-8). **FR-7** Exportação CSV/JSON da lista filtrada (AC-9). **FR-8** Estado vazio (AC-10).
- **NFR-1** Filtrar 200 projetos em menos de 50 ms no navegador (medido). **NFR-2** Nenhum aumento do tempo de carga inicial acima de 5% sobre o baseline da Spec 003 (medido). **NFR-3** Nenhuma chamada nova obrigatória ao servidor para filtrar (filtragem local). **NFR-4** Usável só com teclado (foco visível, Esc limpa a busca). **NFR-5** Nada de bibliotecas novas além das já carregadas.

## 6. Casos de borda
Projeto sem stack/fase/agente (entra em "desconhecido"); valores com acento e caixa diferente (`Flutter`/`flutter`/`FLUTTER`); nome de visão duplicado ou vazio; URL com estado corrompido (ignora e abre sem filtro); armazenamento do navegador indisponível (visões só na sessão, com aviso); lista de 0 e de 1 projeto.

## 7. Fora de escopo
Alterar o coletor (`scanner`) ou o banco; novos dados por projeto (Spec 005); gráficos de tendência (Spec 006); atualização ao vivo (Spec 007); edição de projetos.

## 8. Critérios de sucesso
Os 11 AC verdes por teste automatizado ou verificação visual com captura; NFR-1 e NFR-2 medidos e registrados; zero regressão nos testes existentes (`node test/test_all.mjs`).

## 9. Pontos em aberto
Nenhum `[NEEDS CLARIFICATION]` bloqueante. Premissa a confirmar pelo Alexandre: visões salvas ficam **no navegador** (cada pessoa na LAN tem as suas). Se quiser visões compartilhadas no servidor, vira decisão em `DECISIONS.md` antes do plan.

## Histórico
- 2026-11-06 · rascunho criado.
- 2026-11-06 - APROVADA pelo Alexandre; visoes salvas no navegador (decisao dele).
