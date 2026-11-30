# Instruções para a executora (AGY) — AppDevelopmentControl

Leia antes de qualquer tarefa. Mantido pela Claude a partir das auditorias.

## Regras de entrega

- Não faça commit, push, stash, reset nem troca de branch, a menos que o brief peça. Todo commit precisa entrar no `~/.dev-method/ship/AI-GIT-LEDGER.md` (`Log-AiGit.ps1`). O commit `8f9646a` (2026-11-19) ficou fora do ledger.
- Só marque uma tarefa como `concluído` no `tasks.md` quando a suíte inteira (`npm test`) estiver verde. Uma suíte parcial não conta.
- O relatório traz a saída literal dos comandos e o `git diff --stat`.

## Ambiente

- O `node` do PATH é o 20.20.2 e não tem `node:sqlite`, que o `src/db.js` exige. Rode os testes com Node 22 ou superior. Neste PC: `C:\Program Files\Adobe\Adobe Creative Cloud Experience\libs\node.exe` (v24.22.2).
- O `test/test_all.mjs` depende de dados reais da máquina: projeto `KillTask` em `c:\desenv\utils` e banco real populado. Neste PC ele falha no passo 7/8.

## Base de Conhecimento e Padrões Sólidos

### Servidor HTTP (`src/server.js`), validado em 34c8101 e 8f9646a
- O handler inteiro fica dentro de um `try/catch` central, que responde com `err.statusCode || 500`. Se `res.headersSent`, só chama `res.end()`.
- Arquivo estático: `decodeURIComponent` dentro de `try` (falha vira 400). Antes de qualquer chamada ao filesystem, rejeite com 400 todo segmento que case `DOS_DEVICE_RE` ou contenha `:` (fluxos alternativos do NTFS). Use `path.resolve` e exija `startsWith(PUBLIC_DIR + path.sep)`.
- Use um único `serveStaticFile`, com `stream.on('error')` registrado antes do `pipe`.
- `parseJsonBody` corta em 1 MB, faz `req.resume()` e entrega o 413 ao cliente pelo `catch` central.

### Git no scanner (`src/scanner.js`), validado em 8f9646a
- Chame o git sempre por `this.safeGit([...args], cwd)`, que usa `spawnSync` com array, `maxBuffer` de 10 MB e `stdio` com `ignore` no stderr. Nunca interpole string em comando de shell.
- `safeGit` retorna `''` em erro. Quem chama trata `''` como ausência, como antes fazia o `catch`.

### Testes
- Arquivo temporário de teste vai para o `%TEMP%`, nunca para `test/`. Gere o caminho **uma vez**, guarde numa variável e apague essa mesma variável no `finally`. O erro encontrado: o `test_security_resilience.mjs` gerava `temp-close-${Date.now()}.db` duas vezes, então a limpeza nunca achava o arquivo e sobrava um `.db` por execução.
- Teste não escreve no banco real (`app_development_control.db`). Use `new AppDb(<caminho temporário>)` e `createServer({ db, scanner })`.

### Visual da dashboard (SPEC-0012), validado na prévia 5034ebf
- Classes novas vão em `public/styles.css` com prefixo `ux-`. Nunca nomes soltos (`.row`, `.group`, `.dot`): o Tailwind local já usa `group`/`hidden` e há colisão.
- Cores só pelos tokens `--ux-*`: indigo `--ux-accent` é o único acento clicável; emerald `--ux-done` é entregue; amber `--ux-attention` só para o que depende do Alexandre. Vermelho proibido (o teste 0007:NFR-004 varre `public/`).
- Fontes do Windows (`Bahnschrift` títulos/números, `Segoe UI Variable Text` corpo), nunca fonte externa. Texto mínimo 12 px; sem CAIXA ALTA em rótulo; sem emoji em filtro.
- Captura de tela para prova: Chrome `--headless=new --window-size=LxA --virtual-time-budget=8000 --screenshot=<caminho absoluto>` com servidor em `PORT=3399`. Abaixo de 500 px de largura o headless corta errado: use 600.

### Temas (SPEC-0014), padrão definido pela Claude em 29/11/2026
- Seis temas no `<html data-theme>`: `ocean` (padrão), `midnight`, `graphite`, `fog`, `ice`, `linen`. Cada tema só redefine trincas `--ux-<papel>-rgb`; os tokens `--ux-*` e o `tailwind.config` leem essas trincas.
- Tela nova nunca usa hex, `text-white` nem cor do Tailwind fora do mapeamento do `docs/specs/014-themes/plan.md`. Texto sobre botão de acento: `text-on-accent` / `var(--ux-on-accent)`. Impedido ou erro: `--ux-danger` (violeta).
- Toda tela nova é conferida em pelo menos um tema escuro e um claro (captura headless) antes do PRONTO.
- Mapeamento real (29/11): `slate-600` = `muted-2` (texto de estado vazio), não `line-strong`. `text-slate-200` = texto principal (substitui `text-white`).
- Conferência de tela sem roubar foco: `tools/headless/cdp.mjs` (Chrome `--headless=new`, perfil em `%TEMP%/claude/<GUID>`, apagado ao fechar). Enter por CDP só dispara clique com `text` = carriage return (já tratado no `press`). Rode contra um servidor numa cópia em pasta temporária (`PORT=3399`) para não disputar o banco com o painel em uso.

### Páginas, abas e leitura de arquivos (SPEC-0013 a SPEC-0019), validado pela Claude em 29-30/11/2026

- Páginas por hash sobre o painel: `#/p/<projeto>[/s/<spec>/<spec|plan|tasks>][/t/<aba>]` (`public/js/project-page.js`) e `#/inbox[/<impressão>]` (`public/js/inbox.js`). Entrar/sair de página só por `enterPage`/`leavePage` de `public/js/views.js`; página nova entra em `PAGE_HASH_RE`.
- Aba nova na página do projeto: `registerProjectTab({ id, label, order, render(el, { project, specs }) })`. Ordem: Linha do tempo 10, Dependências 20, Esperando você 30. O `el` é novo a cada render (pode pendurar ouvintes nele).
- Leitura de arquivo de projeto pela rede: o cliente nunca manda caminho; o servidor acha o arquivo pelo banco e confere com `realpath` dentro de `docs/specs` (`src/spec-reader.js`). Markdown só por `public/js/markdown.js` (escapa tudo antes; link só `http(s)`).
- Pendências: impressão digital em `src/actions.js`; marcações em `action_marks` (única tabela que não sai dos arquivos do projeto). Contagens públicas ignoram `mark = 'dismissed'`.
- Cor âmbar (`--ux-attention`) só em seletor com `ux-flag`, `ux-waiting-item`, `ux-meta-warn`, `ux-w-count` ou `ux-dot.blocked` (o teste da SPEC-0012 confere). Para "espera você" em gráfico, use a classe `ux-flag-waiting`.
- Medições reaproveitáveis (sempre contra cópias do banco em `%TEMP%\claude\<GUID>`, portas 3398 = `main` via `git archive`, 3399 = branch): `tools/headless/perf-compare.mjs` (carga da lista) e `tools/headless/scan-compare.mjs` (sincronização). A sincronização varia muito neste computador: rode 5 rodadas.
- Nada de processo git novo por projeto no scanner sem medir: cada `git log` custa ~300 ms por projeto (+12% na sincronização). Reaproveite a leitura de `extractGitMetrics`.
- Arquivos do repositório viram CRLF depois do commit: substituição por script com `\n` falha em silêncio; use a ferramenta de edição ou normalize antes.
