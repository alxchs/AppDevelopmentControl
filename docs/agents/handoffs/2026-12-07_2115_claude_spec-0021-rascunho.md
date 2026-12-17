# Handoff — Claude — SPEC-0021 em rascunho (07/12/2026)

Branch: `claude/spec-0021-auto-links` (da `main` em `169cffc`). Nada publicado; sem push.

## Estado
- `docs/specs/021-project-links-detection/spec.md`: RASCUNHO completo (AC-1..29, FR-001..020, NFR-001..005). Aguarda o Alexandre. Sem `[NEEDS CLARIFICATION]` aberto.
- `levantamento.md` + `evidencia/*.mjs`: medição dos sinais em 33 projetos (0 referências de construção entre projetos; 10 pares de caminho; 15 de menção; ferramenta citada por 7).
- Controle de produção: SPEC-0021 `not_started`/`fila`, 5 pts, dependência SPEC-0020; evento `c21x0001`; `SPECS.md` regenerado; `Validar-Producao` OK.
- NÃO TESTADO: precisão real das sugestões (ninguém validou os pares; o painel mede isso depois, AC-25).

## Atualização 21:30: spec APROVADA pelo Alexandre

Próxima ação mudou: (1) `external_dependencies` no protocolo v2 (Alexandre quer); (2) escrever plan.md e tasks.md da SPEC-0021.

## Próxima ação (anterior)
1. Alexandre aprova ou ajusta a spec (escolhas da Claude estão no Histórico, seção 9).
2. Aprovada: `plan.md` (ler o código: scanner, db, project-links, project-writer, wizard) e `tasks.md`; só então código.
3. Em paralelo possível: propor `external_dependencies` ao protocolo v2 em `~/.dev-method` (fonte; ler `regras/PORTABILIDADE.md`).

## Avisos
- DISCOVERY: `/api/projects` lista `AppDevelopmentControl-spec-004-filtros-facetados` como projeto e não lista o `AppDevelopmentControl` principal; `parent_project` vazio em todos. A detecção (FR-013) exige tratar cópia como principal; confirmar a causa no plan.
- DISCOVERY da 0020 continua: rotas antigas com CORS `*` e sem guarda.

## Atualização 23:15: plan.md e tasks.md escritos (rascunho, aguardam o Alexandre)

- `plan.md` (13 decisões, D-1 a D-13) e `tasks.md` (T0 a T12) criados; controle, evento `c21x0003` e `SPECS.md` atualizados; `Validar-Producao` OK. **Nenhum código escrito.**
- `external_dependencies` já está no protocolo v2 do dev-method (seção 16.4 e modelo do 17), commit `476649b` na branch `claude/docs/protocol-external-dependencies` de `~/.dev-method`, **local, sem push** (push só com autorização dele).
- **DISCOVERY resolvido no plan (seção 1):** a causa de "cópia aparece, principal não" é o escâner ignorar de propósito `AppDevelopmentControl` e `ProjectsDashboard` (`src/scanner.js:60`) e tratar a worktree órfã como projeto (`:110-116`). `parent_project` não existe no código (a frase do rascunho estava sem base). O plan agrupa cópias pelo diretório git comum, sem depender do escâner; corrigir o escâner fica para outra spec.
- **Decisão que o Alexandre pode querer rever (R-3):** o trecho de prova (mascarado, 160 caracteres) fica visível também para quem abre o painel pela rede.
- **Próximo portão:** Alexandre aprova (ou ajusta) plan e tasks; depois T0 (medir a linha de base antes de qualquer código).

## YouNeedDo

**1. Ler `docs/specs/021-project-links-detection/plan.md` e `tasks.md` e responder "aprovado" ou o que ajustar.**
- **Por quê:** METODO §6, plan e tasks precisam de aprovação antes do código.
- **Destrava:** T0 a T12 da SPEC-0021.
- **Urgência:** bloqueia agora

**2. Dizer se o trecho de prova pode aparecer para quem abre o painel pela rede (R-3).**
- **Por quê:** é conteúdo novo de arquivo de projeto na tela, mascarado e curto.
- **Destrava:** fecha o risco R-3 do plan.
- **Urgência:** pode esperar

## Atualização 08/12: plan e tasks APROVADOS

Alexandre: "1 aprovado / 2 pode aparecer / 3 push autorizado". R-3 decidido (trecho visível pela rede). Push da branch `claude/docs/protocol-external-dependencies` feito no dev-method (a `main` de lá ainda não tem o campo: precisa de `/merge push` no dev-method para os outros computadores receberem). Próximo: T0.

## 08/12: /merge push no dev-method feito

O campo `external_dependencies` está na `main` do dev-method (`a969338`), branch removida. A frase anterior sobre a `main` sem o campo ficou superada. Próximo: T0 da SPEC-0021.

## 08/12: execução passada para a AGY

ORDEM enviada pela caixa: depois de atender o DEVOLVIDO da SPEC-0022, fazer T0 e T1 da SPEC-0021 em `agy/spec-0021-impl` (worktree própria, a partir de `claude/spec-0021-auto-links`) e mandar PRONTO. A Claude audita.

## 08/12: por que a AGY não é acordada neste projeto

O maestro (tarefa `dev-method-maestro`, LIGADO, 15 min) está configurado só para `C:\desenv\utils\Vivere` (`%LOCALAPPDATA%\dev-method\maestro\config.json`). A caixa deste repositório tem 2 pendências da AGY (DEVOLVIDO SPEC-0022 e ORDEM SPEC-0021). Pendente do Alexandre: autorizar o maestro a cobrir mais de um projeto. Nada foi mudado no maestro.

## 08/12 11:46: maestro cobre este projeto (autorizado pelo Alexandre: "autorizo")

- Maestro agora tem lista de projetos: Vivere (claude, agy, omni) e AppDevelopmentControl (claude, agy; sem buscar trabalho novo na fila).
  Fonte: dev-method, branch claude/maestro-multiprojeto, a08050b (local, sem push). Copia instalada em ~/bin.
- Enquanto nao entrar na main do dev-method, reinstalar o ambiente volta a versao antiga (que cobre so o Vivere).
- AGY entregou: agy/spec-0021-impl d0b6b1e (T0 938e769, T1 d0b6b1e) e 0022 docs b0c2b46.
- Proximo passo: auditar os dois PRONTO na caixa (0022 de 11:32 e 0021 de 11:39) antes do T2.
