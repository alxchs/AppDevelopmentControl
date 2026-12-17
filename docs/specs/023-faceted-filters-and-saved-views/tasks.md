# TASKS-0023: Filtros facetados, busca com operadores e visões salvas

> 17/12/2026: antiga SPEC-004 (branch `claude/spec-004-filtros-facetados`), renumerada porque 0004 ja e outra spec. A aprovacao de 06/11 vale para a interface antiga: **revisar e reaprovar antes de implementar**.

Status: APROVADO pelo Alexandre em 2026-11-06 (visoes salvas ficam no navegador) · Autora: Claude

- [ ] **T1: baseline medido (antes de tocar código).** Criar `tools/perf/bench-filters.mjs` e medir filtro de 200 projetos sintéticos e tempo de carga inicial da página. Registrar números em `STATUS.md`. Pronto = comando e saída registrados. (NFR-1, NFR-2)
- [ ] **T2: núcleo de filtros.** `public/filters.js` com `applyFacets` e `computeCounts` (E entre facetas, OU dentro). Testes `AC-1`, `AC-2`, `AC-3`. Pronto = testes verdes.
- [ ] **T3: parser de operadores.** `parseQuery` com apelidos pt/en, texto livre, valor inválido vira texto + aviso. Testes `AC-4`, `AC-5`. Pronto = testes verdes, incluindo acento e caixa.
- [ ] **T4: facetas a partir do payload.** Ler o formato real de `doc_health`; montar a lista de valores de Stack, Fase, Agente. Testes de borda (valor ausente → "desconhecido"). Pronto = facetas geradas dos dados reais do scan.
- [ ] **T5: integração em `app.js`.** Trocar `currentFilter` por `filterState`; chips antigos viram atalhos (AC-11); estado vazio (AC-10). Pronto = `node test/test_all.mjs` verde sem alterar testes antigos.
- [ ] **T6: UI de filtros.** Gaveta com grupos e contagens, etiquetas removíveis, "Limpar tudo" (AC-3, AC-4, AC-6). Pronto = captura de tela comprovando, tirada sem roubar foco.
- [ ] **T7: visões salvas + URL.** Salvar/abrir/renomear/excluir (localStorage com fallback) e `#f=` (AC-7, AC-8). Pronto = testes de serialização + captura.
- [ ] **T8: exportação.** CSV (UTF-8 com BOM, separador `;` para o Excel em português) e JSON da lista filtrada (AC-9). Pronto = teste do conteúdo.
- [ ] **T9: medição final e relatório.** Repetir T1, comparar (sem regressão), escrever relatório de conclusão (§18.7), atualizar `STATUS.md`, `CHANGELOG.md`, `AGENT_CONTEXT.md`, handoff. Pronto = tabela antes/depois e estado por AC.
