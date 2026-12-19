# PLAN — SPEC-0025: Painel responde durante a varredura

Status: APROVADO (Claude, 19/12/2026; spec aprovada pelo Alexandre em 18/12/2026).
Branch: `claude/spec-0025-responsive-scan`. Fonte da verdade do comportamento: [spec.md](spec.md).

## 1. Arquitetura lida no código (CONFIRMED em 19/12/2026, `main` em `68e8cb3`)

| # | Fato | Onde |
|---|---|---|
| A1 | `runScan` chama `scanner.scanAll()` de forma bloqueante, na mesma linha de execução que atende o painel; `POST /api/scan` e o relógio de 10 min passam por ele. | `src/server.js:412-437`, `:987-995`, `:1157-1162` |
| A2 | A varredura chama o git com `spawnSync`, sem limite de tempo e sem `windowsHide`. | `src/scanner.js:42-55`, `src/worktrees.js:15-28` |
| A3 | `scanAll()` grava no banco conforme avança, sem transação única: apaga projetos ausentes, depois grava um projeto por vez. | `src/scanner.js:158-175`, `:510-518` |
| A4 | O detalhamento das pastas paralelas roda depois, na linha principal; a gravação das pastas zera os detalhes das que mudaram até ele terminar. | `src/scanner.js:178-225`, `src/server.js:425-427` |
| A5 | A contagem de pendências usa as marcações lidas **durante** a leitura do projeto, e dela saem saúde, maturidade e estágio. | `src/scanner.js:418-419`, `:492-500` |
| A6 | `purgeRemovedLinkProjects` abre `BEGIN IMMEDIATE` e `replaceProductionImport` abre `BEGIN`: nenhuma das duas pode rodar dentro de outra transação. | `src/db.js:877`, `:1506-1516`, `:1769` |
| A7 | `POST /api/projects/register` lê o projeto de forma bloqueante. | `src/server.js:963-984` |
| A8 | A hora da última varredura só existe em memória (`scanState`): depois de reiniciar, a tela não sabe de quando são os dados. | `src/server.js:404-410` |
| A9 | A busca de sugestões já cede a vez ao servidor (`breathe`, leitura assíncrona). Não muda. | `src/link-search.js:209-264`, `:448` |
| A10 | `publish.ps1` espera 900 ms e consulta `/api/status` uma vez, com 5 s. | `tools/publish.ps1` |
| A11 | O painel é reiniciado com `Stop-Process` no processo que ocupa a porta, sem encerrar os filhos. | `start-silent.ps1` |

Medido em 19/12/2026 (`SPEC24_PROJECT_TIMES=1 node tools/perf/measure-spec24.mjs C:\desenv\utils 2`, 36 projetos, máquina ocupada):

| Rodada | Varredura | Detalhamento das pastas | Pior projeto |
|---|---|---|---|
| 1 (banco vazio) | 33,2 s | 26,0 s | 5,6 s |
| 2 (banco cheio) | 34,1 s | 10,3 s | 4,9 s |

## 2. Opções

| Opção | Por que não / por que sim |
|---|---|
| Trocar o git bloqueante por assíncrono em toda a varredura | Descartada: reescreve `scanner.js` inteiro; a leitura de arquivos continua bloqueante e a mistura de dados velhos com novos continua. |
| Varredura em outra linha de execução gravando direto no banco, numa transação longa | Descartada: o SQLite aceita um escritor por vez; a gravação do usuário ficaria esperando ou falharia (FR-003). |
| Varredura gravando num banco provisório, copiado no fim | Descartada: a cópia tabela a tabela repete a lógica de cada gravação e pode apagar dado do usuário. |
| Processo separado | Descartada: mais memória, e um processo preso sobrevive ao reinício do painel. |
| **Linha de execução separada que só lê; o resultado é aplicado no fim, numa transação curta** | **Escolhida.** A leitura não abre o banco; a linha principal continua livre; a troca é de uma vez. |

## 3. Desenho

### D1. Gravador (`src/scan-recorder.js`, novo)

Objeto com a mesma interface que o `scanner` usa do banco. As leituras saem de um retrato tirado antes da varredura (pastas registradas, cache das paralelas, specs conhecidas); as gravações viram uma lista de operações agrupada por projeto. O `scanner` não sabe a diferença, e `scanAll()` continua igual para o `cli-scan` e os testes.

Um projeto que falhar ou estourar o tempo tem o grupo dele descartado: os dados anteriores ficam (FR-005).

### D2. Aplicação (`applyScan` em `src/scan-apply.js`, novo)

Uma transação só, na linha principal:

1. Apaga os ausentes, **sem** apagar os projetos registrados durante a varredura.
2. Para cada projeto: recalcula pendências abertas com as marcações **atuais** e, delas, saúde, maturidade e estágio (`finalizeRecord`, extraída do `scanner`); depois repete as gravações.
3. Pula o projeto registrado durante a varredura (o registro é mais novo).
4. Pula a importação de produção do projeto em que o painel gravou, removeu ou desfez ligação durante a varredura (a próxima varredura reconcilia).
5. Guarda hora, duração, total e falhas (`app_settings`).

Para isso, `_inTransaction` e `replaceProductionImport` passam a usar `SAVEPOINT`, que pode ser aninhado.

`app_settings (key, value, updated_at)` é a mesma tabela prevista no plano da SPEC-0022, que passa a reaproveitá-la.

### D3. Executor (`src/scan-runner.js` e `src/scan-worker.js`, novos)

- O trabalhador (`worker_threads`) cria um `ProjectScanner` com o gravador, roda `scanAll()` **e** `enrichWorktrees()` e devolve as operações. O detalhamento entra junto, para tudo mudar de uma vez (FR-002).
- O trabalhador avisa a cada projeto iniciado. Sem aviso por 2× o limite, a linha principal o encerra, repete a varredura sem aquele projeto e o registra como falha. Depois de 3 repetições, a varredura falha inteira (AC-9).
- `createServer` aceita `deps.runScanJob` para teste; scanner simulado (sem ser `ProjectScanner`) roda direto, como hoje.
- Registro manual de pasta usa o mesmo executor para um projeto só (A7).
- Fechar o servidor encerra o trabalhador.

### D4. Git com limite de tempo (`src/git-run.js`, novo)

`scanner.js` e `worktrees.js` passam a chamar o git por aqui, sempre sem janela e com o tempo que resta ao projeto. (19/12/2026: `windowsHide` em cada chamada custa ~30 ms e estourou o NFR-002; o `start-silent.ps1` define `ADC_SHARED_CONSOLE=1` e o git reaproveita o console oculto do painel. Sem a variável, `windowsHide` continua.) Estourou: o projeto é marcado como falho, nenhuma chamada nova é feita para ele e nada do que foi lido é gravado (resultado parcial nunca vira dado). Limite padrão: **60 s por projeto** (10× o pior medido), ajustável por `ADC_PROJECT_TIMEOUT_MS`.

### D5. Estado e rotas (`src/server.js`)

`GET /api/status` ganha `scanStartedAt` e `failedProjects` (`{ name, reason }`); `lastScanAt` passa a ser a hora da última varredura **aplicada** e sobrevive ao reinício. `POST /api/scan` continua respondendo só ao terminar; com uma varredura em andamento, responde na hora `alreadyRunning: true`.

### D6. Tela (`public/js/scan-watch.js`, novo)

Consulta a situação a cada 2 s durante a varredura e a cada 15 s parado. Mostra "Sincronizando há N s · dados de DD/MM HH:MM"; quando a hora dos dados muda, recarrega a lista sem recarregar a página e sem mexer em janela ou campo aberto. Primeira vez sem dados: "Primeira sincronização em andamento". Falha geral ou projetos com falha aparecem em violeta, com ícone de alerta.

### D7. Publicação e reinício

- `start-silent.ps1 -Restart` encerra a árvore do processo (`taskkill /T /F`), sem janela.
- `publish.ps1` tenta `/api/status` por até 30 s e confere que a versão no ar é a do `package.json`.

## 4. Requisito → código

| Requisito | Onde | AC |
|---|---|---|
| FR-001 | D3 | AC-1, AC-2 |
| FR-002 | D1, D2, D3 | AC-4 |
| FR-003 | D2 | AC-5 |
| FR-004 | D5 | AC-6 |
| FR-005 | D1, D3, D4 | AC-8 |
| FR-006 | D3 (o trabalhador não grava nos projetos nem no banco) | todos |
| FR-007 | D4, D7 | todos |

## 5. Arquivos

**Mexer:** `src/server.js`, `src/scanner.js`, `src/worktrees.js`, `src/db.js`, `public/app.js`, `public/index.html`, `public/styles.css`, `public/js/api.js`, `public/js/sync-button.js`, `public/js/version.js`, `package.json`, `start-silent.ps1`, `tools/publish.ps1`; novos `src/git-run.js`, `src/scan-recorder.js`, `src/scan-apply.js`, `src/scan-runner.js`, `src/scan-worker.js`, `public/js/scan-watch.js`, `tools/perf/probe-scan.mjs`, `test/test_spec25_*.mjs`.

**Não mexer:** `src/link-search.js`, `src/project-writer.js`, `src/production.js`, `src/cli-scan.js`, o banco em uso (testes usam banco em `%TEMP%`).

## 6. Riscos

| Risco | Tratamento |
|---|---|
| A aplicação final bloqueia a linha principal | Medir com os 36 projetos; teto de 500 ms. Passou disso, rever antes de seguir. |
| `worker.terminate()` não interrompe chamada de arquivo presa | A linha principal segue com outro trabalhador; o limite do git cobre o caso comum. |
| O `git.exe` do PATH chama um segundo processo, que pode escapar ao encerramento (INFERRED, não testado) | O teste do AC-10 lista os processos depois de matar o painel; se sobrar algum, a tarefa não fecha. |
| Primeira subida com banco vazio demora mais a mostrar dados (33 s → cerca de 60 s), porque o detalhamento entra junto | Aceito: AC-7 avisa na tela. Depois disso o detalhamento leva cerca de 10 s. |
| A duração mostrada na tela passa a incluir o detalhamento | NFR-002 compara varredura + detalhamento nas duas versões. |
| Banco compartilhado com um `cli-scan` rodando ao mesmo tempo | Fora de escopo; comportamento atual preservado. |

## 7. Testes por AC

| AC | Prova |
|---|---|
| AC-1, AC-2 | `tools/perf/probe-scan.mjs` numa varredura real (antes e depois, com o pior tempo); teste automático com trabalhador lento. |
| AC-3, AC-6, AC-7 | Teste do `scan-watch.js` com relógio falso; captura da tela no Chrome sem janela. |
| AC-4 | Ler a API no meio de uma varredura segurada: conjunto anterior inteiro. |
| AC-5 | Gravar propósito, marcação, registro e ligação com a varredura segurada; conferir depois. |
| AC-8 | Git simulado que não termina em um projeto: os outros atualizam, esse mantém os dados e aparece nas falhas. |
| AC-9 | Trabalhador que falha: banco intacto e erro na situação. |
| AC-10 | Matar o painel de teste no meio da varredura; conferir banco e lista de processos. |
| AC-11 | Publicar durante a primeira varredura (versão no ar informada). |
