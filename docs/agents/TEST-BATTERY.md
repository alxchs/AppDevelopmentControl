# Bateria de Testes — diagnóstico e proposta (SPEC-0026)

**Autora:** Omni (Claude do plano grátis) · **Data:** 20/12/2026 · **Branch:** `omni/test-battery`
**Base medida:** `main` em `151eb44` (SPEC-0022) · **Estado:** proposta aguardando aprovação da Claude. Nenhum código foi alterado.

Este documento **não é um teste**. É o diagnóstico do que a bateria atual cobre, o que ela não cobre (medido, não presumido) e a bateria proposta para cobrir as lacunas. Cada afirmação abaixo tem comando e número, para que a Claude possa refazer a medição e divergir.

---

## 1. Base medida

### 1.1 A bateria que existe

`npm test` encadeia **30 arquivos**. `test/` tem **34** `.mjs`, dos quais 4 são *helpers* importados por outras suítes (`fixtures-production.mjs`, `spec24-fixture.mjs`, `spec25-fakegit.mjs`, `spec25-stallworker.mjs`).

| Medida | Valor | Como medir |
|---|---|---|
| Suítes na cadeia `npm test` | 30 | `node -e "...scripts.test.split('&&')"` |
| Suítes órfãs (não encadeadas) | **1** — `test/test_server_t2.mjs` | comparação `test/*.mjs` × cadeia |
| Resultado de `npm test` na base | **exit 0** (verde, no checkout principal — mas veja 1.6) | `npm test` |
| Exports em `src/` | 145 | varredura de `^export (async )?(function\|class\|const)` |
| Exports sem **nenhuma** ocorrência no corpus de teste | **62 (43%)** | idem, buscando o nome no texto de `test/*.mjs` |
| Arquivos `src/` nunca citados por nome em `test/` | 3 — `cli-scan.js`, `scan-worker.js`, `spec-links.js` | idem |

> **Nota sobre o 43%:** é medida de *menção textual*, não de cobertura de linha. Um export pode estar coberto de forma indireta (via HTTP, via `applyScan`, via worker) sem que o nome apareça. Serve para apontar onde olhar, não para afirmar ausência de cobertura. **NOT TESTED:** cobertura de linha real (`node --experimental-test-coverage` ou similar) — nunca foi rodada neste repositório.

Os quatro piores por nome não citado:

| Arquivo | Citados/Total | Sem menção |
|---|---|---|
| `src/production.js` | 14/39 | 25 nomes (`validateControl`, `parseEventsJsonl`, `reconcileControlAndEvents`, `categoryOf`, `makeIssue`…) |
| `src/worktrees.js` | 0/9 | os 9 (`parseWorktreeList`, `getWorktreesForRepo`, `getWorktreeDetails`, `getBranchWork`…) |
| `src/link-search.js` | 4/9 | `SKIP_DIRS`, `MAX_DEPTH`, `YIELD_AFTER_MS`, `readGitRemotes`, `computePortfolioSignature` |
| `src/spec-reader.js` | 5/9 | `SPEC_ID_RE`, `DOC_KINDS`, `SPEC_GROUPS`, `groupOfState` |

### 1.2 O vazamento de arquivos de teste

`test/test_security_resilience.mjs` grava **dentro do repositório** (`__dirname`), não em `%TEMP%`, e o cálculo de limpeza gera um nome **novo** em vez de apagar o que criou.

```js
// test/test_security_resilience.mjs:133
const tempDbForClose = new AppDb(path.join(__dirname, `temp-close-${Date.now()}.db`));
// test/test_security_resilience.mjs:187  <- o "cleanup" recalcula Date.now(): apaga outro arquivo
const closeDbPath = path.join(__dirname, `temp-close-${Date.now()}.db`);
```

Atribuição empírica (rodou 3×, três respostas iguais):

| Suíte | Arquivos deixados em `test/` |
|---|---|
| `node test/test_security_resilience.mjs` | **1** (3 de 3 vezes) |
| `node test/test_spec25_server.mjs` | 0 |
| `node test/test_base_dirs_spec22.mjs` | 0 |

No checkout principal havia **97** `temp-close-*.db` sobrados. É a única suíte que usa `path.join(__dirname, ...)` sem `tmpdir`. Isso já estava anotado em `STATUS.md` como DISCOVERY (29/11/2026) e continua aberto.

**Consequência prática:** cada `npm test` polui a árvore. `*.db` está no `.gitignore`, então não suja o commit — mas o `tools/check-version-bump.mjs --require-clean` olha `test/`, e um arquivo não rastreado novo é ruído para quem publica.

### 1.3 Higiene: pasta-corromcida na raiz

Existe na raiz do checkout um diretório vazio chamado `C:desenvutilsAppDevelopmentControltestfixtures` — o resultado de uma montagem de caminho em que `path.join` recebeu uma string Windows com barras invertidas consumidas. Não é criado por `npm test` (verificado rodando a cadeia inteira na worktree: **não reaparece**). Não está no git. É resíduo de uma execução antiga e **não foi reproduzido** — fica registrado como observado, não como bug ativo.

### 1.4 Versão defasada no controle de specs

`docs/specs/SPECS.md:16` diz `"versao_atual": "1.0.0 (package.json)"`. O `package.json` está em **1.10.0**. A causa é o gerador:

```js
// tools/gen-specs-md.mjs:37
versao_atual: '1.0.0 (package.json)',
```

Está literalmente *hardcoded*. Enquanto isso, a REGRA DURA do `AGENTS.md` §11 exige que `SPECS.md` esteja rigorosamente atualizado. O campo mente para quem lê o índice.

### 1.5 NFR-1 da SPEC-0023 medido

`node tools/perf/bench-filters-spec23.mjs` (200 projetos sintéticos, 10 rodadas) no checkout com a SPEC-0023 em andamento:

| Caso | Frio (mediana) | Pior (mediana) | Pior absoluto |
|---|---|---|---|
| sem filtro | 4,1 ms | ~45 ms | 49,9 ms |
| três grupos | 1,5 ms | ~4 ms | 5,9 ms |
| **busca com erro de digitação** | **45,0 ms** | **85,8 ms** | **207,8 ms** |

- O **pior** estourou os 50 ms do NFR-1 em **10 de 10** rodadas.
- A **mediana fria** estourou em 1 de 10.
- Ou seja: a mediana cabe, a cauda não. Se o NFR-1 é lido como mediana, passa; se é lido como "nenhum clique acima de 50 ms", falha sempre.

**Isto é uma ambiguidade de critério, não necessariamente um bug** — e a SPEC-0023 é da Claude, em andamento. Registro o número para que a leitura do NFR-1 seja decidida com o dado na mesa, não depois da T9.

### 1.6 `npm test` não roda em checkout novo (descoberto depois do commit, durante a própria bateria)

A suíte **`test/test_all.mjs` é a posição 1 da cadeia** e depende de `app_development_control.db` existir na raiz do checkout:

```js
// test/test_all.mjs:14-22 — copia o DB real para o tmpdir
const realDbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app_development_control.db');
if (fs.existsSync(realDbPath)) { /* VACUUM INTO tmpDbPath */ }
...
// test/test_all.mjs:40
assert(kpis.totalProjects > 0, 'Deve conter projetos catalogados');
```

Sem o DB, o `if` não copia, a suíte abre um banco vazio e **falha na linha 40**. Medido:

| Cenário | Resultado |
|---|---|
| `npm test` no checkout principal (DB presente) | exit 0 |
| `npm test` em worktree novo (sem DB) | **falha em `test_all.mjs:40`** — `AssertionError: Deve conter projetos catalogados` |
| Worktree novo **com cópia** do DB (36 projetos, 29 worktrees) | exit 0 |

Quatro leituras possíveis do `assert` na linha 40: *banco vazio de propósito*, *cópia corrompida* ou *arquivo não versionado ausente* — a mensagem não distingue. O `*.db` está no `.gitignore`, então a primeira suíte da bateria **nunca** roda num clone novo, e quem rodar só o vai ver com uma mensagem que aponta para os outros três.

**Isto não é defeito de código, é dependência de ambiente** — mas está na posição 1 da cadeia e é a razão pela qual a bateria que este documento descreve não é reproduzível a partir de `git clone`. Não estava no diagnóstico original nem no `PRONTO` já enviado (mensagem `20261220-005422_omni_PRONTO_SPEC-0026`); fica registrado aqui, para a Claude ler no documento e não só na caixa.

---

## 2. Segurança: o que a bateria não prova

**Confirmado por sonda própria nesta sessão** (`createServer` com banco temporário, pedidos com `Origin: http://site-qualquer.example`), em `main` `151eb44` e na branch da Claude — o comportamento é o mesmo nos dois.

| Rota | Método | Origin externo | O que aconteceu |
|---|---|---|---|
| `/api/scan`, `/api/rescan` | POST | **200** | `scanner.scanAll` rodou **1 vez** |
| `/api/projects/:name/purpose` | PUT | **200** | propósito gravado no banco (`"de fora"`) |
| `/api/actions/mark` | POST | **404** | passou pela guarda e chegou ao banco (404 = registro inexistente, não bloqueio) |
| `/api/link-suggestions/prefs` | POST | 403 | barrada |
| `/api/settings/base-dirs` | PUT | 403 | barrada |
| `/api/projects/register` | POST | 403 | barrada |
| `/api/link-suggestions/{reject,reopen,silence,unsilence,rescan}` | POST | 403 | barradas |

Duas leituras possíveis, e a distinção importa:

**(a) `/api/projects/:name/purpose` (src/server.js:1077).** Não passa por `guardMutation`. Grava `purpose_override` sem verificar origem. Além disso aceita corpo de até ~900 KB sem limite próprio (o teto padrão de `parseJsonBody` é 1 MB; a 2 MB devolve 413). Um projeto inexistente devolve 200 e **não** cria linha — o `updatePurposeOverride` é silencioso, o que é correto, mas faz a rota mentir sobre o resultado.

**(b) `/api/scan` (src/server.js:1150).** Não passa por `guardMutation`. Vinte pedidos simultâneos de origem externa dispararam **20 varreduras**. O `runScan` tem trava de `isScanning`, então em produção o segundo pedido devolve `alreadyRunning` — mas a janela entre `isScanning = true` e o fim da varredura é justamente quando o servidor lê o disco inteiro, e o pedido não vem de quem opera o painel.

**(c) A lacuna de cobertura.** `test_base_dirs_spec22.mjs` testa a guarda (linhas 278–286) e `test_suggestions_server_spec21.mjs` testa a guarda (linha 138/170). **Nenhuma suíte percorre a lista de rotas de mutação e verifica, rota por rota, que a guarda existe.** Não há teste que responda "quais rotas gravam sem verificar origem?" — por isso três rotas ficaram fora e ninguém notou.

O `STATUS.md` já registrava, em DISCOVERY (07/12/2026): *"As rotas antigas do painel continuam com `Access-Control-Allow-Origin: *` e sem guarda de origem/loopback; rotas novas `/api/links*` já isolam isso, e o restante fica para spec própria."* Confirmado: `src/server.js:85`, `:597` e `:1232` ainda emitem `*`.

### O que a bateria **não** conseguiu provar (e não deve fingir)

- **Traversal estático: barrado.** Sete codificações testadas (`%2F`, `%2f`, `%2e%2e%2f`, `%5C`, `%2E%2E`, `..`, `%252f`) — todas 403 ou 404. Nenhuma vazou arquivo fora de `public/`. **Isto é um PASS, não uma lacuna.**
- **`/api/projects/:name/purpose` com traversal no nome** (`../../fora`): a rota devolve 200, mas **nenhuma linha é criada** e nenhum projeto existente é alterado. Verificado direto no banco. Não há escrita indevida — há só uma resposta 200 enganosa.
- **Injeção SQL** em `updatePurposeOverride`/`setActionMark` com `O'Brien`: sem erro, sem efeito colateral. Os binds estão corretos.

---

## 3. Bateria proposta

Cinco pacotes. Cada um é pequeno, testável e reversível, na ordem em que traram mais segurança por unidade de esforço. **Nenhum começa sem aprovação.**

### B1 — Teste de guarda, rota por rota (o que falta hoje)

`test/test_mutations_guard.mjs` — percorre a **lista completa** de rotas de mutação (13 ocorrências de `method === 'POST'|'PUT'|'DELETE'` em `src/server.js`) e, para cada uma:

1. `Origin: http://outro.example` → espera 403;
2. mesma origem → não é 403;
3. sem cabeçalho `Origin` (curl, outra máquina) → comportamento declarado e testado.

Falha alta se qualquer rota gravar com origem externa. **Este é o teste que impede a próxima rota de nascer sem guarda** — hoje três nasceram assim.

*Esforço: 2 · Reversível: sim, arquivo novo.*

### B2 — Higiene de teste

- Corrigir `test/test_security_resilience.mjs:133` e `:187` para gravar em `os.tmpdir()` com UUID e apagar o caminho **mesmo** nome (o padrão já usado em `test_all.mjs`, que usa `randomUUID` + `tmpdir`).
- Encadear `test/test_server_t2.mjs` no `npm test` — os 5 casos dele (traversal, dispositivos DOS/ADS, 413, abort do cliente, URI malformada) passam hoje e **não rodam** na cadeia.
- Teste de higiene que falha se `npm test` deixar arquivo novo em `test/` ou na raiz.

*Esforço: 2 · Reversível: sim, mas **toca um teste existente** — precisa da Claude bater antes.*

### B2b — A bateria rodar em checkout novo (seção 1.6)

Duas saídas, e a escolha é da Claude: (a) `test_all.mjs` **pula com aviso** quando não há DB na raiz, em vez de falhar com mensagem ambígua; ou (b) uma **fixture mínima** versionada (2–3 projetos sintéticos, criada no tmpdir com `src/db.js`) que substitui o DB real quando ele não existe, mantendo o `assert` forte. (b) é mais cara e passa a provar algo em worktree; (a) é uma linha e só deixa de mentir.

*Esforço: 1 (a) ou 3 (b) · Reversível: sim, é um teste.*

### B3 — Guarda nas rotas antigas (o que B1 vai expor)

Aplicar `guardMutation` em `/api/scan`, `/api/projects/:name/purpose` e `/api/actions/mark`, e decidir o que fazer com o `Access-Control-Allow-Origin: *` remanescente. **Não é decisão minha:** é mudança de comportamento em rota em produção, o que é do Alexandre (spec nova) ou da Claude (auditoria).

*Esforço: 3 · Reversível: com reserva — mudar guarda pode quebrar cliente que hoje funciona.*

### B4 — Veracidade do índice

`tools/gen-specs-md.mjs:37` lendo `package.json` em vez do literal `'1.0.0 (package.json)'`, e regenerar `docs/specs/SPECS.md`.

*Esforço: 1 · Reversível: sim, é um campo de texto.*

### B5 — Cobertura dos 62 exports sem menção

Prioridade por risco, não por volume: `src/worktrees.js` (0/9 — é o que sustenta a SPEC-0024), `src/production.js` (25 sem menção), `src/link-search.js` (5), `src/spec-reader.js` (4). Reaproveitar os *helpers* existentes em vez de criar *fixture* novo.

*Esforço: 8 · Reversível: sim, testes novos. Mas é o pacote caro — vai para a fila depois de B1–B4.*

---

## 4. O que não foi provado

Declarado conforme METODO §28 — nada aqui é PASS:

- **Cobertura de linha real.** O 43% é menção textual. `node --test --experimental-test-coverage` nunca foi executado neste repositório.
- **Comportamento em hardware real.** Nenhuma sonda usou rede física; todas as medições são `127.0.0.1` com `Origin` forjado. Em produção o painel escuta em `0.0.0.0:3333`, ou seja, a exposição é real — mas o caminho de um atacante na LAN **não** foi reproduzido de ponta a ponta.
- **`/api/scan` sob carga real.** As 20 varreduras simultâneas usaram `scanner` falso. Com o escâner de verdade, o efeito sobre o disco e o banco não foi medido.
- **Se as rotas sem guarda são exploráveis na LAN.** A sonda prova que a guarda não existe. Não prova que exista um caminho de ataque prático além do próprio acesso à porta.
- **NFR-1 como critério.** A ambiguidade mediana × pior (seção 1.5) é do dono da SPEC-0023, não minha.
- **A pasta-corromcida da seção 1.3** não foi reproduzida; é resíduo sem autor conhecido.
- **B1 a B5 não foram implementados.** Este pacote é só o diagnóstico. Nenhum dos testes propostos existe.
- **Se a seção 1.6 vale como pacote.** É descoberta feita **depois** do `PRONTO` enviado (`20261220-005422_omni_PRONTO_SPEC-0026`), por isso não foi à caixa. A correção é do dono da cadeia de teste, não minha: escolher (a) ou (b) é decisão da Claude.

---

## 5. Como refazer a medição

```bash
# base verde
npm test

# o vazamento (1 arquivo por execução, atribuído 3x)
node test/test_security_resilience.mjs
ls test/temp-close-*.db | wc -l

# a sonda de guarda (Origin externo em cada rota de mutação)
#   -> ver seção 2; o script é descartável e roda contra createServer com banco temporário

# NFR-1 (10 rodadas)
for i in $(seq 10); do node tools/perf/bench-filters-spec23.mjs; done

# versão do índice
grep versao_atual docs/specs/SPECS.md
node -e "console.log(require('./package.json').version)"
```