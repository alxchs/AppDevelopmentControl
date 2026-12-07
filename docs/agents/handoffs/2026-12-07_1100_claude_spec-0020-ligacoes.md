# Handoff — Claude — SPEC-0020 ligações entre projetos (07/12/2026)

Branch: `claude/feature/spec-0020-project-links` (METODO §31; prefixo do autor é regra global). Último commit antes deste: 36cc855.

## Estado
- spec.md, plan.md e tasks.md **APROVADOS** pelo Alexandre (07/12). Nenhum código ainda. Controle, eventos e SPECS.md já têm a SPEC-0020 (8 pts, fila).
- Decisões aceitas: ligação mora no controle do projeto (`external_dependencies`); "detectada forte" não conta no impacto sem confirmação (SPEC-0021); manual + ajuda + pedido de gravação no projeto.
- FR-020/AC-34 (gravar só no computador do painel) foram acrescentados pela Claude no plan por segurança: servidor em 0.0.0.0 com CORS * (src/server.js:521).
- Limpeza §30 feita: branches/worktree integrados removidos. Restam feature/headless-cleanup (1 commit não integrado, decisão do Alexandre pendente) e a worktree claude/spec-004 (não é da Claude).

## Próxima ação
1. Executar T1 → T2 → T3a → T3b → T4 → T5 → T6 → T7 → T8 (um commit cada; `npm test` e `Validar-Producao.ps1 -Path .` verdes antes de marcar).
2. Antes ou em paralelo: o Alexandre pediu o campo `external_dependencies` no protocolo v2. Editar a FONTE em `~/.dev-method` (ler `regras/PORTABILIDADE.md` antes; arquivo `producao/Protocolo_Controle_Producao_SPECS_v2.md`), nunca a cópia instalada; push só com autorização.
3. Registrar DISCOVERY: rotas antigas com CORS * sem guarda.

## Avisos
- O METODO em disco mudou durante a sessão (§31 branch com prefixo): a cópia carregada no chat estava velha. Reler `~/.dev-method/METODO.md` no chat novo se necessário.
- Um registro errado no AI-GIT-LEDGER (refs 52ba2c4) foi corrigido por entrada posterior.
- test/temp-close-*.db: sobra de teste ignorada pelo .gitignore; não apagada.

## YouNeedDo
Sem pendência bloqueante. Decidir o destino de `feature/headless-cleanup` (integrar ou descartar) quando puder.
