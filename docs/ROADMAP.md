# ROADMAP: AppDevelopmentControl mais maduro, dinâmico e profundo

> Historico (06/11/2026). A numeracao 004 a 009 abaixo foi usada depois por outras specs; vale o indice `docs/specs/SPECS.md`. O item "004 Filtros facetados" agora e a SPEC-0023. Os demais temas sao ideias, sem spec.

Criado em 2026-11-06. Pedido do Alexandre: mais maturidade, dinamismo, profundidade de análise, riqueza de filtros e de informação por projeto. Cada fatia é **uma spec, uma branch, devolvida na `colab` antes da próxima** (METODO §18) e cabe em pacotes pequenos (§22).

| Spec | Tema | O que entrega | Depende de |
|---|---|---|---|
| 004 | Filtros facetados e visões salvas | 12 facetas combináveis com contagem, busca com operadores, visões salvas, estado na URL, exportar CSV/JSON | Spec 003 devolvida |
| 005 | Informação Git e de repositório | branch atual, ahead/behind do remoto, remoto, branches abertas e velhas, stash, tag e commits desde a última tag, quantidade de arquivos e linhas por linguagem, presença de testes/CI/licença, versão do produto lida do manifesto, TODO/FIXME, arquivos mais alterados em 30 dias | 003 |
| 006 | Análise e tendência | histórico de varreduras (snapshots), atividade dos últimos 90 dias por projeto e por agente (Claude × AGY × Alexandre), velocidade semanal, pontuação de risco explicada, "o que mudou desde sua última visita", comparação lado a lado de 2 a 4 projetos | 005 |
| 007 | Painel dinâmico | atualização ao vivo (eventos do servidor em vez de apertar "sincronizar"), varredura incremental só do que mudou, indicador de última varredura, notificação na página de novos alertas | 003 |
| 008 | Governança e fila de IA | lê `[PEGO]/[LIVRE]/[FEITO]/[DEVOLVIDO]` (METODO §22) e mostra quem está com o quê; conformidade com as regras (commit direto na `main`, falta de handoff, spec sem tasks aprovadas, push pendente); registro do `AI-GIT-LEDGER` por projeto | 005 |
| 009 | Visões gerenciais | quadro por fase (kanban só leitura), linha do tempo do portfólio, relatório semanal em Markdown para colar no NotebookLM | 006 |

## Sugestões novas (justificativa)
- **Visões salvas e estado na URL** (004): o Alexandre repete as mesmas perguntas; link compartilhável na LAN.
- **Snapshots históricos** (006): hoje só se vê o agora; sem série temporal não há tendência nem "o que mudou".
- **Conformidade com as regras do método** (008): o painel já sabe ler os arquivos de continuidade; transformar as regras duras (main protegida, spec antes de código, handoff) em alertas visíveis evita incidente.
- **Fila de IA** (008): mostra de relance qual IA pegou qual pacote e o que está livre.
- **Risco explicado** (006): cada ponto de risco mostra o motivo, no padrão de honestidade do método (§7).
- **Sem novas dependências pesadas**: continua Node + SQLite + HTML, rodando oculto (`start-silent.ps1`).

## Regras que valem em todas
Spec, plan e tasks aprovados antes de código; baseline de desempenho medido antes e depois (zero regressão); testes citam o AC; nada que roube foco; verificação visual só em horário seguro.
