# TASKS-0023: Filtros facetados, busca com operadores e visões salvas

Status: APROVADO pela Claude em 20/12/2026 · Autora: Claude · Branch: `claude/spec-0023-review`

`[PEGO] SPEC-0023 · Claude · 2026-12-20 · branch claude/spec-0023-review · pronto = T1 a T9 · NÃO inclui = push, merge na main, publicação`

Uma tarefa por commit, em ordem. Cada uma termina com `npm test` verde. Pacote pego se registra aqui antes de começar (METODO §22).

- [x] **T1: base medida, antes de tocar em `public/`.** Criar `tools/perf/page-load-spec23.mjs` (servidor de teste com 200 projetos sintéticos, Chrome sem janela, tempo até a lista aparecer, 5 rodadas). Medir a carga na `main` (o `bench-filters-spec23.mjs` puro nasce na T3, quando houver o que medir). Pronto = números e comando em `performance.md`. (NFR-1, NFR-2)
- [x] **T2: núcleo dos grupos.** `public/js/filters.js`: definição dos grupos, valor por projeto, `applyFilters`, `countOptions`. Pronto = testes de AC-1, AC-2, AC-3, AC-13 verdes, com casos de valor ausente, escritos antes do código e falhando. (FR-1, FR-2)
- [x] **T3: operadores e texto livre.** `parseQuery`, apelidos pt/en, aspas, aviso, remoção de trecho; texto livre com `matchItem`. Pronto = testes de AC-4, AC-5 e FR-9 (todas as palavras, acento, erro pequeno, `c#` e `.net`). (FR-3, FR-9) · T2 e T3 saíram num commit só (mesmo módulo).
- [x] **T4: integração.** Estado único em `app.js`, botões atuais como atalhos, bloco único de lista vazia, Linha do tempo com cache, descarte de resposta atrasada e título certo. FE 1.15.0. Pronto = `npm test` verde sem mudar teste antigo; tela: AC-10, AC-11, AC-12, AC-14.
- [x] **T5: painel e etiquetas.** `filter-panel.js`: botão "Filtros", grupos com contagem, opção com 0 esmaecida, etiquetas removíveis, "Limpar tudo", teclado e Esc. Pronto = AC-3 e AC-6 na tela, capturas em 1440 e 400 px, dois temas. (FR-4, NFR-4, NFR-6)
- [x] **T6: endereço.** `serializeState`, `readState`, `replaceState`, "Copiar link LAN" com os filtros. Pronto = teste de ida e volta, estado corrompido e `open` preservado; tela: AC-8, AC-15. (FR-6)
- [x] **T7: visões salvas.** `saved-views.js` e menu "Visões": salvar, abrir, renomear, excluir. Pronto = AC-7 na tela após recarregar; teste com armazenamento indisponível e nome vazio ou repetido. (FR-5)
- [x] **T8: exportação.** CSV e JSON da lista filtrada. Pronto = testes de AC-9 e AC-16 sobre o conteúdo. (FR-7)
- [x] **T9: fechamento.** `tools/headless/spec23-filters.mjs` cobrindo os AC de tela e NFR-3; NFR-1 e NFR-2 medidos; `performance.md`, `STATUS.md`, `AGENT_CONTEXT.md`, controle de produção e handoff. Pronto = estado por AC com evidência; o que não foi provado fica NOT TESTED. · `[FEITO]` handoff `2026-12-20_0150_claude_spec-0023.md`

## Entrega
Push, merge na `main` e publicação pedidos pelo Alexandre com `/ship-` em 20/12/2026.
