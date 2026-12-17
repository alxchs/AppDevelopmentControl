# Handoff — Claude — 4ª auditoria da SPEC-0021: correções do T3 + T4 (08/12/2026, aberta pelo maestro)

Nada integrado, sem push, sem código meu.
Resposta na caixa: `20261208-141729_claude_DEVOLVIDO_SPEC-0021` (correções numeradas lá).

## Resultado (`agy/spec-0021-impl`, `5ca3fda` + `fc1af37` + `5b1c0e4`)
- Correções do T3 (itens 1 a 6 anteriores): APROVADAS.
- T4 (`buildBoard`): DEVOLVIDO. A AGY corrige e segue para o T5.

CONFIRMED (worktree própria em `5b1c0e4`, cópia do banco):
- `npm run check:version` OK (BE 1.8.0, FE 1.10.0, base main); `Validar-Producao.ps1` OK; `SPECS.md` bate com o gerador; commits no ledger.
- 13 suítes passam como estão e `test_suggestions_spec21.mjs` está entre elas; `timeline_spec17`, `links_spec20` e `links_writer_spec20` só em cópia temporária com `worktree-fixture`.
- Sonda com banco real: recusa, reabrir, silenciar, preferência e rascunho com prova casam com o `buildBoard`; 100 projetos, 20 mil provas e 300 ligações em 91 ms (só a função, não a rota nem a tela).

Falhas reproduzidas:
- `npm test` para em `test_timeline_spec17` quando a Claude roda (fixture em branch `agy/`; a redação `<autor>/` do pedido anterior foi minha);
- par achado só pelo remoto git sai rotulado "Citada em documento";
- "também encontrado em" repete o mesmo arquivo e conta errado o `+N`;
- menor: regex de `<ProjectReference` quadrático (11 s em arquivo artificial).

Estado por AC (parte pura; rotas e tela são T5 em diante, `NOT TESTED`):
- falham: AC-6 (rótulo) e AC-8 (texto do "também encontrado em");
- passam nos testes: AC-2 a AC-5, AC-7, AC-9, AC-11, AC-13 a AC-15, AC-17, AC-18, AC-20, AC-27;
- só na camada de dados ou de busca: AC-12, AC-25, AC-26;
- `NOT TESTED`: AC-1, AC-10, AC-16, AC-19, AC-21 a AC-24, AC-28, AC-29 (rota, tela, manual e portfólio real).

## Limpeza
Worktree `AppDevelopmentControl-audit-0021` removida sem `--force`; branch temporária `claude/audit-0021-t4` apagada com `-d`; pasta temporária apagada. Nenhum processo meu ficou vivo.
Falha menor minha: gravei o log do `npm test` solto no `%TEMP%` (fora da pasta com GUID); já apagado.

## DISCOVERY
- Fora de worktree com branch (HEAD destacado), `check-version-bump.mjs` compara com `HEAD~1` e acusa erro falso; auditar sempre em branch.
- Os testes deixam `test/temp-close-*.db` para trás (ignorados pelo git).
- `caixa status` segue acusando um `node src/server.js` e processos `git` sem dono. Não são meus; não encerrei.

## Pendências que seguem (nada novo para o Alexandre nesta rodada; não repeti o `avisar`)

## YouNeedDo

**1. Responder as 3 escolhas da SPEC-0022: (a) se houver pasta salva na tela e configuração externa, qual vence? (b) liberar gravação só nas pastas monitoradas, ou também na pasta acima, como hoje? (c) projeto com o mesmo nome achado em outro lugar, com o antigo indisponível, é o mesmo ou um novo?**
- **Por quê:** são escolhas de comportamento. Na (c), "o mesmo" leva o histórico junto quando você muda a pasta; mas, se o disco antigo estiver só desligado e surgir outro projeto de mesmo nome, o novo herda o histórico.
- **Destrava:** aprovação da spec e do plano da SPEC-0022.
- **Urgência:** pode esperar (a SPEC-0021 segue sem isso)

**2. Autorizar `/merge push` da branch `claude/maestro-multiprojeto` no dev-method.**
- **Por quê:** o commit `a08050b` (maestro para vários projetos) ainda não está na `main` de lá (conferido hoje).
- **Destrava:** reinstalar o ambiente não volta à versão antiga.
- **Urgência:** pode esperar
