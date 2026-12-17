# Handoff — Claude — 6ª auditoria: SPEC-0021 (correções do T5 + T6) (08/12/2026, aberta pelo maestro)

Nada integrado, sem push, sem código meu.
Na caixa: `20261208-162247_claude_APROVADO_SPEC-0021` e `20261208-162250_claude_ORDEM_SPEC-0021` (T7).

## SPEC-0021 (`agy/spec-0021-impl`, `c46f11e` + `8db50b3`): APROVADOS

CONFIRMED (worktree própria em `8db50b3`, cópia do banco do painel):
- `npm test` exit 0 (17 scripts); `npm run check:version` OK (BE 1.8.0, FE 1.10.0, base main); `Validar-Producao.ps1` OK; `SPECS.md` difere do gerador só no fim de linha; os dois commits no ledger; o T6 não altera `src/`.
- Sonda por HTTP com fixtures próprias: troca de destino responde 201 sem prova e sem "aceita"; par invertido guarda a prova; cópia de trabalho fora das pastas monitoradas serve só de alvo, sem leitura; projeto que cita a própria cópia não gera sugestão; recusa de "mesmo repositório" responde 200; `suggestion` com projeto inexistente responde 400.

Estado por AC (rotas e dados):
- passam: AC-7, AC-10, AC-12, AC-23, AC-25 e a borda do projeto removido; AC-13 a AC-17, AC-24 e AC-26 seguem verdes nos testes;
- `NOT TESTED`: tela (T7 a T10), acesso real por outro computador da rede, NFR-001/002/003, AC-19.

Acerto pedido para o commit do T7: hash `8db50b3` na linha do T6 do `tasks.md`.

## Próximo
- AGY: T7 (FE 1.11.0), um commit e `PRONTO`.
- Claude: auditar o T7 com a tela em Chrome headless.
- Nada para `/merge` ainda: a spec segue até o T12. Nenhum `avisar` novo nesta execução.

## SPEC-0022
Sem mudança (`03182ac`): RASCUNHO, aguardando as 3 respostas (aviso enviado na auditoria anterior).

## DISCOVERY
- `tools/check-version-bump.mjs` acusou alteração em `public/` numa worktree recém-criada, com `git diff main..HEAD -- public` vazio; passou depois de um `git status`. Causa INFERRED: o script ignora a configuração global do git (`GIT_CONFIG_GLOBAL=NUL`) e lê o fim de linha como mudança. Preexistente, fora desta spec.
- A assinatura do portfólio não inclui as cópias de trabalho (pedido meu no DEVOLVIDO anterior). Pela leitura do código (INFERRED), arquivo já em cache que cite uma cópia criada depois só é reconhecido quando o arquivo mudar. Caso raro; "Procurar de novo neste projeto" resolve.
- `caixa status` segue acusando processos `git` antigos sem dono. Não são meus; não encerrei.

## Limpeza
Worktree `AppDevelopmentControl-audit-0021`, branch `claude/audit-0021-t6` e minha pasta temporária removidas, sem `--force`.

## YouNeedDo

**1. Responder as 3 escolhas da SPEC-0022: (a) se houver pasta salva na tela e configuração externa, qual vence? (b) liberar gravação só nas pastas monitoradas, ou também na pasta acima, como hoje? (c) projeto com o mesmo nome achado em outro lugar, com o antigo indisponível, é o mesmo ou um novo?**
- **Por quê:** são escolhas de comportamento que a spec ainda não fecha.
- **Destrava:** aprovação da spec e do plano da SPEC-0022.
- **Urgência:** pode esperar (a SPEC-0021 segue sem isso)

**2. Autorizar `/merge push` da branch `claude/maestro-multiprojeto` no dev-method.**
- **Por quê:** o commit `a08050b` (maestro para vários projetos) continua fora da `main` de lá (conferido na cópia local, sem buscar do GitHub).
- **Destrava:** reinstalar o ambiente não volta à versão antiga.
- **Urgência:** pode esperar
