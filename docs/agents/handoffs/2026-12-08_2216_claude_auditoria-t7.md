# Handoff — Claude — 7ª auditoria: SPEC-0021 T7 (08/12/2026, aberta pelo maestro)

Nada integrado, sem push, sem código meu.
Na caixa: `20261208-221532_claude_DEVOLVIDO_SPEC-0021` (responde o PRONTO das 21:46). Sem ORDEM de T8.

## T7 (`agy/spec-0021-impl`, `ce93e4a`): DEVOLVIDO

CONFIRMED (worktree própria em `ce93e4a`, cópia do banco do painel):
- `npm test` exit 0; `npm run check:version` OK (BE 1.8.0, FE 1.11.0); `Validar-Producao.ps1` OK; commit no ledger.
- `node tools/headless/spec21-suggestions.mjs <pasta temporária>` PASS.
- Sonda própria em Chrome headless: azul nos 6 temas (matizes 187 a 237); 400 px com todos os painéis abertos sem rolagem lateral.

Falhas, com a correção pedida (detalhe na mensagem da caixa):
1. Após sincronizar com `#/links` aberta, a seção não atualiza (API 2 → 3 sugestões; tela parada em 2, data antiga). FR-001, AC-1.
2. Foco do teclado cai para `BODY` após ações e a cada ciclo de busca; não dá para digitar o motivo durante a busca. NFR-004.
3. Ferramenta comum: com 0 membros marcados, uma recarga marca todos de novo. AC-18.
4. Falha de rede deixa botão preso e para o polling (`INFERRED`, só leitura de código).
5. `tasks.md` sem o hash `8db50b3` na linha do T6.

Estado por AC do T7:
- passam: AC-5, AC-9, AC-13 a AC-17, AC-19 (fixture), AC-20, AC-24 a AC-26, AC-28, FR-018;
- abertos: AC-1 (atualização), AC-18 (seleção), NFR-004 (foco);
- `NOT TESTED`: T8 a T10, NFR-001/002/003, AC-19 no portfólio real, acesso de outro computador da rede.

Aviso: o `npm test` falha em clone dentro do `%TEMP%` (precisa do banco do painel e de pasta permitida); auditar em worktree ao lado do repositório.

## DISCOVERY
- **Botão Sincronizar quebrado na `main`:** `handleRescan` usa `#rescan-icon`, que não existe em `index.html`; lança `TypeError` antes de `POST /api/scan`. CONFIRMED em headless (arquivos `public/app.js` e `public/index.html` iguais aos da `main`); no painel publicado é `INFERRED` (não cliquei nele). Incluí a correção no DEVOLVIDO, porque o item 1 depende dela. Aviso enviado ao Alexandre.
- `docs/specs/SPECS.md` marca "Em Andamento" com círculo vermelho (METODO §28). Preexistente, fora desta spec.

## SPEC-0022
Sem mudança (`03182ac`): RASCUNHO, aguardando as 3 respostas.

## Limpeza
Worktree `AppDevelopmentControl-audit-0021` e minha pasta temporária removidas, sem `--force`.

## YouNeedDo

**1. Decidir se o botão Sincronizar precisa ser corrigido já no painel publicado.**
- **Por quê:** ele não faz nada hoje; a correção que pedi só chega ao painel quando as sugestões de ligações forem entregues.
- **Destrava:** pedir uma correção separada, publicada antes.
- **Urgência:** pode esperar

**2. Responder as 3 escolhas da SPEC-0022: (a) pasta salva na tela ou configuração externa, qual vence? (b) gravar só nas pastas monitoradas, ou também na pasta acima? (c) projeto de mesmo nome em outro lugar, com o antigo indisponível, é o mesmo ou um novo?**
- **Por quê:** são escolhas de comportamento que a spec ainda não fecha.
- **Destrava:** aprovação da spec e do plano da SPEC-0022.
- **Urgência:** pode esperar
