# SPEC-0012: Novo visual da dashboard (clareza e hierarquia)

Status: APROVADA pelo Alexandre (28/11/2026)
Prévia funcional: `/preview.html` na branch `feature/visual-refresh` (dados reais, só leitura).
Capturas: `previa/antes-desktop.png`, `previa/depois-desktop.png`, `previa/depois-gaveta.png`, `previa/depois-estreito.png`.

## Problema

A página atual é cansativa e confusa:
- Tudo está em caixa dentro de caixa (cartão, sub-cartão, chip), sem hierarquia: o olho não sabe onde começar.
- Cada cartão de projeto mostra até 8 selos coloridos; âmbar aparece em quase tudo e deixa de significar "precisa de você".
- O mesmo dado aparece três vezes (spotlight, KPIs, cartões; gráfico de barras e rosca contam a mesma coisa).
- Texto pequeno demais (10 a 11 px), rótulos em CAIXA ALTA, emojis nos filtros.
- 31 cartões altos obrigam a rolar muito para comparar projetos.

## Objetivo

Responder em 5 segundos, sem rolar: o que espera por mim, o que está andando, o que está parado.

## Histórias

1. (P1) Ao abrir, vejo numa frase quantas decisões me esperam e em quantos projetos.
2. (P1) Vejo a lista do que espera por mim, agrupada por projeto, antes de qualquer gráfico.
3. (P1) Comparo todos os projetos numa lista agrupada por situação (bloqueados, em tração, incubação, estáveis, pausados), uma linha por projeto.
4. (P2) Clico num projeto e vejo o detalhe numa gaveta lateral, sem perder a lista.
5. (P2) Funciona em tela estreita (celular na LAN).

## Critérios de aceite

- AC-1: Dado o painel aberto, quando carrega, então a primeira tela mostra a frase-resumo, a lista "Esperando você" e os números do portfólio, sem rolar em 1440x900.
- AC-2: Âmbar só aparece em itens que dependem do Alexandre; nenhuma cor vermelha em lugar nenhum.
- AC-3: Cada linha de projeto mostra no máximo: situação (ponto colorido), nome, stack, propósito, próxima ação, commits em 30 dias, specs entregues e atenção (pendências/arquivos sem commit).
- AC-4: Clicar numa linha ou numa pendência abre a gaveta do projeto; Esc ou clique fora fecha; Enter numa linha focada abre.
- AC-5: Busca e filtros por situação continuam funcionando, 100% offline, sem fontes ou scripts externos.
- AC-6: Modais atuais (Painel Completo com 4 abas, Novo projeto), Briefing NotebookLM e Sincronizar continuam acessíveis.
- AC-7: Sem regressão de performance em relação à `main` (tempo até a lista aparecer, memória da aba).

## Requisitos

- FR-1: Cabeçalho em uma linha: nome, hora da última sincronização e versão em texto simples, três ações.
- FR-2: Frase-resumo grande no topo, gerada dos dados.
- FR-3: Bloco "Esperando você" agrupado por projeto, com até 6 projetos e "ver os outros".
- FR-4: Lista de projetos agrupada por situação, com cabeçalho de colunas único.
- FR-5: Gaveta lateral de detalhe substitui o spotlight fixo do topo; o Painel Completo continua acessível pela gaveta.
- NFR-1: Tipografia com escala clara (corpo 15 px, mínimo 12 px); fontes do próprio Windows (Bahnschrift para títulos e números, Segoe UI para texto); fallback do sistema em outros aparelhos.
- NFR-2: Paleta: navy/slate de fundo, indigo como único acento interativo, emerald para entregue, amber só para "precisa de você".
- NFR-3: Foco de teclado visível; respeita "reduzir movimento".

## Fora de escopo

- Mudar backend, banco, scanner ou cálculo de métricas.
- Corrigir pendências falsas vindas dos arquivos (ex.: título-modelo "PENDING DECISION" sem conteúdo); vira DISCOVERY separada.

## Decisões do Alexandre (28/11/2026)

Resposta literal: "a lista substitui pipeline e tabela, pode remover o gráfico" e "as visões Pipeline e Tabela Densa continuam como alternativas, top 10 sai".

Leitura adotada (as duas frases juntas): a **lista agrupada substitui a visão em Cartões** e vira a visão padrão; **Pipeline e Tabela Densa continuam** como visões alternativas no seletor. Se a intenção era remover Pipeline e Tabela, basta apagar a tarefa T4b do `tasks.md`.

- D-1: Seletor de visão fica `Lista | Pipeline | Tabela`; `Lista` é a padrão. A grade de cartões sai.
- D-2: O gráfico "Top 10 por atividade" sai. A rosca de specs também sai (a barra "Specs entregues" já mostra o mesmo dado, como na prévia aprovada). Chart.js deixa de ser carregado.
- AC-8: Dado o painel aberto, então não há gráfico Top 10 nem rosca, e o seletor oferece Lista, Pipeline e Tabela, com Lista selecionada.
- AC-9: Dado Pipeline ou Tabela selecionados, quando clico num projeto, então abre a mesma gaveta de detalhe da lista.
