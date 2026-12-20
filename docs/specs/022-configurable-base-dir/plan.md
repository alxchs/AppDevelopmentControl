# PLAN — SPEC-0022: Diretório base dinâmico e pastas monitoradas configuráveis

> 17/12/2026 (integracao da SPEC-0021 na main): `server.js` e `db.js` mudaram, entao os numeros de linha citados abaixo sao anteriores a isso; reler no codigo antes de executar. A busca de sugestoes (`src/link-search.js`, chamada por `server.js`) tambem usa as raizes permitidas e precisa passar a usar as raizes dinamicas desta spec.

Status: APROVADO (Claude, 18/12/2026; spec aprovada pelo Alexandre na mesma data).
Branch: `claude/spec-0022-configurable-base-dir` (a Claude assumiu a fila em 19/12/2026). Fonte da verdade do comportamento: [spec.md](spec.md).

> 19/12/2026: a SPEC-0025 (antes desta na fila) cria a tabela `app_settings` e tira a varredura da linha principal; reaproveitar a tabela e disparar a varredura pelo executor dela.

> 18/12/2026: a SPEC-0024 reescreve partes de `src/scanner.js` e `src/db.js` (pasta paralela passa a ser ligada pelo vínculo do git; o nome só liga pasta sobrando). A tabela da seção 1 é anterior a isso: reler o código antes de cada tarefa.

## 1. Arquitetura lida no código (CONFIRMED em 08/12/2026)

| # | Fato | Onde |
|---|---|---|
| A1 | `ProjectScanner` define `constructor(db, baseDir = 'c:\\desenv\\utils', opts = {})` e pula `AppDevelopmentControl`/`ProjectsDashboard`. | `src/scanner.js:18`, `:60` |
| A2 | `scanAll()` usa `mainProjects` indexado por `entry.name`, junta prefixo `<Nome>-<sufixo>` globalmente (`:120-127`), incorpora `monitored_paths` (`:129-143`) e chama `purgeNonExistentProjects` (`:147`), apagando projetos e `purpose_override` em `projects` (`db.js:64`, `name TEXT UNIQUE`, `db.js:431-444`). | `src/scanner.js:89`, `:120-147`; `src/db.js:64`, `:431-444` |
| A3 | `DEFAULT_ALLOWED_ROOTS` usa `process.env.ADC_ALLOWED_ROOTS \|\| 'c:\\desenv'`; `allowedRoots` é calculado uma vez em `createServer` (`:182`), `scanner` nasce uma vez em `getDefaultDeps()` (`:38`). | `src/server.js:25`, `:38`, `:182` |
| A4 | `OPTIONS` pré-flight (`:282`) só bloqueia CORS em `/api/links`; `POST /api/projects/register` (`:661-682`) usa `isPathWithinAllowedRoots`, mas não tem guarda de `Origin`/loopback. | `src/server.js:282`, `:661-682` |
| A5 | `generateNotebookLmDoc` escreve `**Ambiente**: c:\\desenv\\utils` fixo. | `src/notebooklm.js:9` |
| A6 | Modal "Novo projeto" exibe `c:\desenv\utils` no texto explicativo e placeholder. | `public/index.html:413,418` |
| A7 | `src/cli-scan.js:6` instancia `new ProjectScanner(db)` sem passar `baseDir`. | `src/cli-scan.js:6` |

## 2. Decisões

- **D1. `src/paths.js`**:
  - Exportar `normalizeProjectPath(p)` retornando `path.resolve(p)` (e em `process.platform === 'win32'`, chave normalizada em minúsculas para comparação sem diferenciar maiúsculas/minúsculas).
  - Exportar `resolveDefaultBaseDirs(env, projectRoot, opts = {})` com esta precedência: pastas salvas na tela (`opts.savedDirs`) que existam neste computador; senão `ADC_BASE_DIR` (separado por `;`); senão fallback `[path.resolve(projectRoot, '..')]`. Repassa `opts` para `validateBaseDirCandidate`. **Tanto** as entradas vindas de `ADC_BASE_DIR` **quanto** o fallback da pasta pai **passam pela mesma validação** (`validateBaseDirCandidate`): se uma entrada externa for recusada, não entra em `effective` nem em `allowedRoots` e é sinalizada em `invalidExternal`; se o fallback da pasta pai for recusado (ex.: painel instalado em `C:\AppX` ou direto em `os.homedir()`), `effective` fica vazio (`[]`), `allowedRoots` não libera a pasta proibida, e `fallbackRejected` registra `{ path, reason }` para aviso na tela (AC-1b, FR-005).
  - Exportar `validateBaseDirCandidate(dirPath, existingDirs, opts = {})` resolvendo primeiro o caminho **real** via `fs.realpathSync.native` (chamada in-process da libuv sem abrir processo filho nem janela; no Windows chama `GetFinalPathNameByHandleW`, que resolve symlinks, junções de diretório e caminhos UNC — testado em Node `v26.13.1` preservando UNC `\\127.0.0.1\C$\...`; por comportamento da libuv/Win32 também resolve unidades de rede mapeadas para `\\servidor\compartilhamento\...`) e recusando: caminho vazio/inexistente/não-diretório, raiz de unidade (`C:\`, `/`), caminhos UNC (`\\...`), **unidades de rede mapeadas**, pastas aninhadas (pai ou filha de outra já configurada, comparando caminhos reais sem diferenciar maiúsculas no Windows) e as pastas proibidas do SO/perfil:
    - **Injeção de pastas proibidas para testes (sem variável de ambiente em produção):** como `%TEMP%` fica sob `<perfil>\AppData\Local\Temp`, `validateBaseDirCandidate` e `resolveDefaultBaseDirs` aceitam `opts.forbiddenSubtreeDirs` (padrão em produção: pastas do sistema operacional como `SystemRoot`/`Windows`, `Program Files`, `Program Files (x86)`, `ProgramData`, `/usr`, `/etc`, `/bin`, `/sbin`, e pastas de dados de aplicativos como `%APPDATA%`, `%LOCALAPPDATA%` e `<homedir>\AppData` — bloqueando elas e qualquer subpasta) e `opts.forbiddenExactDirs` (padrão em produção: `C:\Users` / pai do perfil sob `Users` e `os.homedir()` — bloqueando correspondência exata). Nenhuma variável de ambiente afrouxa essas listas em produção; testes em `%TEMP%` (T1a, T1c, T2 e servidor de teste do T3 headless) injetam `forbiddenSubtreeDirs` / `forbiddenExactDirs` via `opts` (inclusive listas fictícias dentro de `%TEMP%` para provar a recusa de `AppData`, sistema e perfil).
    - **Defesa em profundidade contra unidades de rede mapeadas:** quando `process.platform === 'win32'` e o caminho real começar com letra de unidade (`^[A-Za-z]:`), valida a letra com `/^[A-Za-z]$/` e consulta o tipo via `opts.getDriveType` (injetável para testes determinísticos em `%TEMP%`), cujo padrão usa cache por letra de unidade e executa:
      `spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', '[System.IO.DriveInfo]::new($env:ADC_DRIVE_LETTER).DriveType.ToString()'], { env: { ...process.env, ADC_DRIVE_LETTER: driveLetter }, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })`
      (executado em Node `v26.13.1` neste ambiente: `C` retornou `status=0`, `stdout="Fixed"`; `Q` inexistente retornou `status=0`, `stdout="NoRootDirectory"`). Recusa `'Network'`, `'NoRootDirectory'`, `'CDRom'`, `'Unknown'`. **Se a consulta falhar** (`r.error`, `r.status !== 0` ou saída vazia/inesperada), **recusa com motivo claro** (fail-closed: `"Não foi possível confirmar que a unidade <X>: é local (falha ao consultar DriveType)."`), pois o FR-005 exige nunca liberar unidade não verificada para `allowedRoots`, `pwsh` faz parte do ambiente obrigatório no Windows (METODO §12) e consultas locais válidas (`Fixed`, `Removable`, `Ram`) ficam em cache por letra no processo.
  - Exportar `resolveAllowedRoots(baseDirs, env, projectRoot, opts = {})` combinando `ADC_ALLOWED_ROOTS` e `baseDirs` ativas (recalculado dinamicamente a cada requisição; a pasta avó nunca entra; `ADC_ALLOWED_ROOTS`, quando definida, continua somando).
- **D2. `src/db.js` (persistência, proteção de `purpose_override`, carga inicial e identidade por caminho)**:
  - Nova tabela `app_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)` com `getBaseDirs()` e `setBaseDirs(dirs)`.
  - Nova tabela `project_overrides (normalized_path TEXT PRIMARY KEY, project_path TEXT NOT NULL, project_name TEXT, purpose TEXT, updated_at TEXT)`:
    - Na inicialização/migração, fazer **carga inicial idempotente** (`INSERT OR IGNORE`) de todos os registros já existentes em `projects` com `purpose_override = 1` (usando `normalizeProjectPath` sem diferenciar maiúsculas no Windows), evitando perda de dados pré-existentes.
    - Atualizada em `updatePurposeOverride` (`db.js:846`, chamado em `server.js:652`).
    - Restaurada em `upsertProject` (`db.js:450`): ao inserir/atualizar projeto por caminho normalizado, se existir entrada em `project_overrides`, gravar `purpose_override = 1` e `purpose = override.purpose`, mesmo que `projects` tenha sido limpo antes por drive desligado ou remoção temporária da pasta base.
  - Nova tabela `project_names (normalized_path TEXT PRIMARY KEY, project_path TEXT NOT NULL, project_name TEXT UNIQUE NOT NULL, base_dir TEXT, updated_at TEXT)`:
    - Na inicialização/migração (`init()`), fazer **carga inicial idempotente** (`INSERT OR IGNORE`) a partir de `projects (path, name)` **antes de qualquer varredura**, garantindo que projetos pré-existentes não percam seu nome nem tenham sua linha tomada via `ON CONFLICT(name)` caso outra base traga um homônimo antes na primeira varredura pós-migração.
    - Comparação de caminhos usa `normalized_path` (sem diferenciar maiúsculas no Windows) e garante nome único e estável: quem já tem nome registrado pelo caminho permanece com ele independentemente da ordem das bases ou de outra base estar desligada; um caminho novo cujo nome colida com outro já registrado recebe sufixo único e persistente (incluindo identificador curto/único da base para não colidir nem entre duas bases chamadas `utils`).
  - **Mudança de disco ou computador (FR-008, AC-9):**
    - **Regra:** antes de gravar/revincular nomes em `project_names`, o `scanner.js` reúne **todos** os candidatos canônicos descobertos na varredura inteira (todas as bases ativas + `monitored_paths`), agrupando por nome base (sem diferenciar maiúsculas no Windows). Para cada candidato já presente em `project_names` por `normalized_path`, mantém o `project_name` existente. Para um caminho novo cujo nome base colida com `project_names`, a revinculação só ocorre se **ambas** as condições forem verdadeiras ao mesmo tempo: (1) existe um **único** registro antigo em `project_names` com esse nome base cujo `project_path` antigo **não existe mais no disco** (`!fs.existsSync(oldPath)`), **e** (2) existe um **único** candidato novo sem vínculo em `project_names` com esse nome base na **varredura inteira**. Nesse caso único, revincula `project_names` e `project_overrides` para o novo caminho preservando o mesmo `project_name` (mantendo propósito, `project_links`, `action_marks` e histórico). Se o caminho antigo ainda existir no disco, ou houver mais de um registro antigo ausente, ou houver 2+ candidatos novos com o mesmo nome na varredura (ex.: `E:\Base1\App` e `F:\Base2\App` com `D:\App` ausente), nenhum deles revincula: todos os candidatos novos recebem sufixo único sem herdar dados e o registro antigo permanece intacto até voltar ou ser decidido.
  - **Comportamento de `purgeNonExistentProjects` (`db.js:431-444`) — tabela por tabela:**
    - `projects`: derivada (exceto `purpose`/`purpose_override`, que passam a ser protegidos e restaurados por `project_overrides` e `project_names`);
    - `project_specs`, `alexandre_actions`, `project_worktrees`, `project_recent_commits`, `projects_fts`, `project_daily_commits`, `production_imports`, `production_specs`, `production_events`, `production_issues`: todas **derivadas** dos arquivos/git do disco, refeitas automaticamente na varredura quando o projeto ou pasta base voltar;
    - **Não apagadas pela purga:** `monitored_paths` (permanece cadastrada mesmo em drive desligado), `action_marks`, `project_links`, `portfolio_snapshots`, `app_settings`, `project_overrides`, `project_names`.
- **D3. `src/scanner.js` (múltiplas bases, nomes estáveis e pastas registradas)**:
  - `ProjectScanner` recebe `opts.baseDirOpts` (contendo `forbiddenSubtreeDirs`, `forbiddenExactDirs` e `getDriveType` quando injetados em testes) e lê `getActiveBaseDirs()` a cada `scanAll()` (se nenhum `baseDir` explícito foi injetado no construtor): repassa `baseDirOpts` para `resolveDefaultBaseDirs` e `validateBaseDirCandidate`; se nenhuma pasta salva existir em disco, tenta o fallback da pasta pai (se recusado, segue com `effective = []` apenas varrendo `monitored_paths` válidos) sem apagar `app_settings` (AC-1b, AC-6).
  - O vínculo pelo git (SPEC-0024) vale entre bases; o vínculo só pelo nome (pasta sobrando) roda **por pasta base**, nunca cruzando bases diferentes (AC-7, FR-007).
  - Coleta prévia de todos os candidatos descobertos (subpastas das bases ativas + `monitored_paths`) antes da resolução estável de nomes via `project_names` (`db.js`), evitando que a ordem de varredura decida a revinculação do FR-008 e substituindo o descarte silencioso em `monitored_paths` (`scanner.js:129-143`, `if (!mainProjects.has(name))`) por atribuição estável/desambiguada quando o caminho normalizado for diferente.
- **D4. `src/server.js` (rotas, guarda, varredura imediata e sem reiniciar)**:
  - `createServer({ db, scanner, baseDirOpts } = {})` repassa `baseDirOpts` (ou `scanner.baseDirOpts`, se presente) para `resolveDefaultBaseDirs`, `validateBaseDirCandidate` e `resolveAllowedRoots` (permitindo testes em `%TEMP%` via `opts` sem qualquer variável de ambiente que afrouxe produção).
  - `OPTIONS` pré-flight (`:282`) passa a bloquear CORS tanto para `/api/links` quanto para `/api/settings` e `/api/projects/register`.
  - `GET /api/settings/base-dirs` devolve `{ configured, effective, missing, invalid_external, fallback_rejected, can_write }` sem `Access-Control-Allow-Origin: *`.
  - `PUT /api/settings/base-dirs` exige `guardMutation(req, { requireLoopback: true })` (FR-004), valida cada caminho com `validateBaseDirCandidate(..., baseDirOpts)`, salva em `app_settings`, recalcula `allowedRoots` e **dispara nova varredura (`runScan`) imediatamente** para que a lista de projetos reflita a mudança na hora (AC-3).
  - `POST /api/projects/register` passa a exigir `guardMutation(req, { requireLoopback: true })` e usa `getDynamicAllowedRoots()` (recalculado a cada requisição, sem reiniciar — AC-3, FR-003).
  - A busca de sugestões (`server.js` → `src/link-search.js`) e as rotas de gravação em projetos (planejar, aplicar, remover e desfazer) também usam `getDynamicAllowedRoots()`; hoje todas recebem o `allowedRoots` calculado uma vez em `createServer`.
- **D5. `src/notebooklm.js` e Frontend (`public/index.html`, `public/app.js`)**:
  - `generateNotebookLmDoc(db)` lê `db.getBaseDirs()` / `resolveDefaultBaseDirs()` para preencher `**Ambiente**`.
  - Modal "Novo projeto" (ou seção de pastas no modal) busca `/api/settings/base-dirs`, exibe as pastas ativas (removendo `c:\desenv\utils` fixo), exibe aviso claro quando `fallback_rejected` estiver preenchido (AC-1b) e permite adicionar/remover pastas base quando `can_write` for verdadeiro.

> 19/12/2026 (execução): a consulta de `DriveType` por `pwsh` levou 3,3 s na linha principal, contra o que a SPEC-0025 garante. A unidade do Windows (`SystemDrive`) não é consultada, porque nunca é de rede; as demais letras continuam consultadas, uma vez por processo, e recusadas se a consulta falhar.

## 3. Opções descartadas

| Opção | Por que não |
|---|---|
| Salvar em arquivo `.env` ou JSON solto fora do banco | Exigiria parser/escritor separado e duplicaria configuração fora do SQLite já usado pelo painel. |
| Usar `c:\desenv` como fallback fixo de `allowedRoots` | Mantém caminho engessado (viola FR-001) e quebra em outro drive ou Linux/macOS. |
| Permitir qualquer pasta em `PUT /api/settings/base-dirs` | Permitiria abrir `C:\` ou pastas de sistema para escrita da SPEC-0020. |

## 4. Requisito → código

| Requisito | Onde |
|---|---|
| FR-001 | `src/scanner.js`, `src/server.js`, `src/notebooklm.js`, `public/index.html` (grep vazio para `c:\desenv` em `src/` e `public/`) |
| FR-002, AC-1, AC-2, AC-6 | `src/paths.js` (`resolveDefaultBaseDirs`) + `src/scanner.js` (`getActiveBaseDirs`) |
| FR-003, AC-3 | `src/server.js` (`getDynamicAllowedRoots` por requisição) |
| FR-004, AC-5 | `src/server.js` (`guardMutation` em `/api/settings/base-dirs` e `/api/projects/register`; `OPTIONS` sem CORS) |
| FR-005, AC-4 | `src/paths.js` (`validateBaseDirCandidate`) |
| FR-006, AC-6 | `src/db.js` (`project_overrides`) + `src/scanner.js` (não apagar propósito manual em indisponibilidade) |
| FR-007, AC-7 | `src/scanner.js` (pareamento por base e desambiguação de nomes repetidos) |
| FR-002, AC-2b | `src/paths.js` (precedência tela → externa → pasta pai) |
| FR-008, AC-9 | `src/db.js` (`project_names`) + `src/scanner.js` (candidatos da varredura inteira) |
| FR-003, AC-10 | `src/server.js` (registro manual recusado fora da área permitida, com o motivo) |

## 5. Arquivos a NÃO mexer

- `src/project-writer.js` e `src/project-links.js` (SPEC-0020 continua intacta; apenas recebe `allowedRoots` dinâmico do `server.js`).
- `src/production.js` e `src/evaluator.js`.
- `test/test_all.mjs` e `test/test_production_v2.mjs` (legados fora do escopo).

## 6. Ordem de integração e versões (atualizado em 18/12/2026)

- A **SPEC-0021** já está na `main` (publicada com BE 1.8.1 / FE 1.11.1).
- A **SPEC-0024**, em andamento, também altera `src/scanner.js`: a SPEC-0022 começa depois de a SPEC-0024 entrar na `main`.
- **Regra de versão (AGENTS.md diretriz 12):** o bump da versão BE em `package.json` entra no **1º commit que altera `src/`** (T1a), e o da FE em `public/js/version.js` no commit que altera `public/` (T3), sempre a partir da versão que estiver na `main`.

## 7. Riscos

| Risco | Mitigação |
|---|---|
| `allowedRoots` dinâmico liberar pasta do sistema | `validateBaseDirCandidate` recusa unidade raiz, pastas de sistema e rede antes de salvar. |
| Banco levado para outro PC com pastas inexistentes | Scanner ignora ausentes, avisa na UI e aciona fallback da pasta pai sem apagar as salvas. |
| Conflito de nomes em duas bases | Desambiguação por sufixo da pasta base antes de persistir no SQLite. |

## 8. Testes por AC

| AC | Como |
|---|---|
| AC-1, AC-1b, AC-2, AC-6, AC-7 | `test/test_base_dirs_spec22.mjs` em `%TEMP%` (usando `opts.forbiddenSubtreeDirs` / `opts.forbiddenExactDirs` injetados por `resolveDefaultBaseDirs`, `validateBaseDirCandidate`, `ProjectScanner` e `createServer`, sem variável de ambiente afrouxando produção): fallback pasta pai válido, fallback pasta pai recusado (painel em raiz de unidade ou perfil via `projectRoot` simulado retorna `effective: []`, `fallbackRejected` preenchido e `allowedRoots` sem a raiz), múltiplas bases, `ADC_BASE_DIR` passando por `validateBaseDirCandidate`, recusa de falha na consulta `getDriveType` (`() => null`), carga inicial idempotente de `purpose_override=1` e de `project_names` a partir de `projects (path, name)` antes da 1ª varredura (com variação de maiúsculas/minúsculas no Windows), prova de que `BaseA/App` não toma a linha de `BaseB/App` via `ON CONFLICT(name)`, restauração em `upsertProject` após drive desligado / remoção e readição da base / `monitored_paths` em drive desligado, nomes estáveis ao reordenar ou desligar BaseA, duas bases chamadas `utils`, `monitored_paths` com nome repetido, precedência tela → externa → pasta pai (AC-2b), e mudança de lugar (AC-9): mover `Temp1/App` com propósito/marcações/ligações para `Temp2/App` mantendo identidade e dados; coexistência dos dois gerando sufixo; 1 registro antigo ausente + 2 candidatos novos `Temp2/App` e `Temp3/App` na mesma varredura, ambos com sufixo e nenhum herdando |
| AC-3, AC-4, AC-5, AC-10 | Testes HTTP em `createServer({ db, scanner, baseDirOpts })`: `GET /api/settings/base-dirs` expondo `fallback_rejected` quando aplicável, `PUT /api/settings/base-dirs` disparando `runScan` e refletindo lista + `allowedRoots` sem reiniciar, recusa `C:\`/UNC/drive de rede mapeado (`opts.getDriveType` retornando `'Network'` ou falhando)/junção para pasta de sistema/pastas proibidas injetadas simulando `C:\Users`, perfil e `AppData`/inexistente/aninhada (400), recusa remoto/cross-origin (403) em `base-dirs` e `register`, e registro fora das pastas monitoradas recusado com o motivo (AC-10) |
| AC-8, FR-001 | Teste de `generateNotebookLmDoc` com pasta customizada + `grep` confirmando zero `c:\desenv` em `src/` e `public/` |
