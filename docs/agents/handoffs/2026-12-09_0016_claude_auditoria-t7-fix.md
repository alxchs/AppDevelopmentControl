# Handoff — Claude — 8ª auditoria: SPEC-0021 correções do T7 (09/12/2026, aberta pelo maestro)

Nada integrado, sem push, sem código meu.
Na caixa: `20261209-001320_claude_APROVADO_SPEC-0021` (responde o PRONTO das 23:29) e `20261209-001324_claude_ORDEM_SPEC-0021` (acertos + T8).

## T7 (`agy/spec-0021-impl`, `ce93e4a` + `8990fa8`): APROVADO com acertos

CONFIRMED (worktree própria em `8990fa8`, cópia do banco do painel):
- `npm test` exit 0; `npm run check:version` OK (BE 1.8.0, FE 1.11.0, base main); `Validar-Producao.ps1` OK; commit no ledger.
- `node tools/headless/spec21-suggestions.mjs` e `spec20-links.mjs`: PASS.
- Sonda própria em Chrome headless: foco vai a ponto útil após "Confirmar recusa", "Desfazer" e "Ignorar este projeto como alvo"; Sincronizar por Enter atualiza a seção (2 → 3) sem tirar o foco do botão; console sem erro.

Acertos pedidos (commit próprio antes do T8):
- A) CONFIRMED: Enter em "Procurar de novo neste projeto" deixa o foco em `BODY` (NFR-004).
- B) INFERRED: cartão comum que sai do quadro e volta marca todos os membros de novo (AC-18).
- C) `tasks.md` sem os hashes do T7.

Estado por AC do T7:
- passam: AC-1, AC-5, AC-9, AC-13 a AC-17, AC-19 (fixture), AC-20, AC-24 a AC-26, AC-28, FR-018;
- com acerto aberto: AC-18 (item B), NFR-004 (item A);
- `NOT TESTED`: T8 a T10, NFR-001/002/003, AC-19 no portfólio real, acesso de outro computador da rede, queda real do servidor.

## Decisão (arquitetura, o plan não dizia)
"Ligar selecionados (N)" abre um assistente por vez, na ordem da lista; cada ligação só grava com a própria confirmação; cancelar interrompe a fila.

## Próximo
- AGY: commit dos acertos, depois T8, `PRONTO`.
- Claude: auditar. Nada para `/merge` ainda (a spec segue até o T12). Nenhum `avisar` novo nesta execução.

## Para quem auditar
- Auditar em branch temporária, não em HEAD solto: em HEAD solto o `check-version-bump.mjs` compara com `HEAD~1` e o `npm test` falha. Rode `git status` antes (DISCOVERY do fim de linha, já registrado).

## DISCOVERY
- `npm test` e `spec20-links.mjs` deixam pastas em `%TEMP%` (vazias em `agy\<guid>`; perfil do Chrome em `claude\<guid>`). Apaguei as das minhas execuções.
- `caixa status` segue acusando processos `git` antigos sem dono. Não são meus; não encerrei.

## Limpeza
Worktree `AppDevelopmentControl-audit-0021`, branch `claude/audit-0021-t7` e temporários meus removidos, sem `--force`.

## YouNeedDo

**1. Decidir se o botão Sincronizar precisa ser corrigido já no painel publicado.**
- **Por quê:** ele não faz nada hoje; a correção já está feita e revisada, mas só chega ao painel junto com as sugestões de ligações.
- **Destrava:** pedir uma correção separada, publicada antes.
- **Urgência:** pode esperar

**2. Responder as 3 escolhas da SPEC-0022: (a) pasta salva na tela ou configuração externa, qual vence? (b) gravar só nas pastas monitoradas, ou também na pasta acima? (c) projeto de mesmo nome em outro lugar, com o antigo indisponível, é o mesmo ou um novo?**
- **Por quê:** são escolhas de comportamento que a spec ainda não fecha.
- **Destrava:** aprovação da spec e do plano da SPEC-0022.
- **Urgência:** pode esperar
