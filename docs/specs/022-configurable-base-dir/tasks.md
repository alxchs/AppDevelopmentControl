# TASKS — SPEC-0022: Diretório base dinâmico e pastas monitoradas configuráveis

Status: APROVADO (Claude, 18/12/2026; spec aprovada pelo Alexandre na mesma data).

`[PEGO] SPEC-0022 T1a a T3 · Claude · 2026-12-19 · branch claude/spec-0022-configurable-base-dir · pronto = o de cada tarefa · NÃO inclui = push, merge na main, publicação`

`[FEITO] 6b35e31 SPEC-0022 T1a a T3, mais o ajuste de desempenho no commit seguinte; aguarda o Alexandre para push, merge e publicação`

Branch: `claude/spec-0022-configurable-base-dir` (a `codex/` prevista nunca foi criada). Uma tarefa = um commit local (METODO §6/§22). Antes de marcar `[x]`: `npm test` inteiro verde, `npm run check:version` OK e `Validar-Producao.ps1 -Path .` OK.

- [x] **T1a — Caminhos, validação segura e bump BE inicial** (FR-002, FR-003, FR-005, AC-1, AC-1b, AC-2, AC-2b, AC-4)
  - `src/paths.js`: `normalizeProjectPath` (comparação sem diferenciar maiúsculas no Windows), `resolveDefaultBaseDirs`, `validateBaseDirCandidate` (valida caminho **real** via `fs.realpathSync.native` sem processo com janela para barrar junções/links/UNC; recusa unidade raiz, pastas do sistema, `C:\Users`, raiz do perfil, `AppData`, UNC, unidade de rede mapeada via `opts.getDriveType` / `pwsh` com letra validada `^[A-Za-z]$` passada em `$env:ADC_DRIVE_LETTER` e `windowsHide: true` — recusando também em falha da consulta —, inexistente e aninhada; aceita `opts.forbiddenSubtreeDirs` e `opts.forbiddenExactDirs` para testes em `%TEMP%` sem variável de ambiente que afrouxe produção) e `resolveAllowedRoots`. Precedência: salvas na tela → `ADC_BASE_DIR` → pasta pai (AC-2b, com teste). **Tanto `ADC_BASE_DIR` quanto o fallback da pasta pai** passam por `validateBaseDirCandidate` (fallback recusado deixa `effective = []`, `allowedRoots` sem a raiz e retorna `fallbackRejected`).
  - `package.json`: incrementar versão BE (1º commit que altera `src/`, garantindo `test_version_spec11` e `check:version` verdes desde o T1a) e incluir `node test/test_base_dirs_spec22.mjs` no `npm test`.
  - Testes unitários em `test/test_base_dirs_spec22.mjs` (`%TEMP%`, com `opts.forbiddenSubtreeDirs` / `opts.forbiddenExactDirs` injetados): fallback pasta pai válido, **fallback pasta pai recusado** (`projectRoot` sob raiz de unidade ou perfil), `ADC_BASE_DIR` válido e inválido, junção para pasta proibida, drive mapeado (`getDriveType: () => 'Network'`) e falha de consulta (`getDriveType: () => null`), UNC, pastas proibidas simulando `C:\Users`/perfil/`AppData`, aninhamento.
  - **Pronto:** testes de caminhos e validação verdes; `npm test` e `npm run check:version` verdes.

- [x] **T1b — Persistência de bases, carga inicial de nomes, identidade e preservação de propósitos** (FR-006, FR-007, FR-008, AC-6, AC-7, AC-9)
  - `src/db.js`: tabela `app_settings` (`getBaseDirs`, `setBaseDirs`), tabela `project_overrides` (carga inicial idempotente na migração para `purpose_override = 1` pré-existentes, atualização em `updatePurposeOverride` e restauração em `upsertProject`), e tabela `project_names` (`normalized_path PRIMARY KEY`, `project_name UNIQUE NOT NULL`) com **carga inicial idempotente (`INSERT OR IGNORE`) a partir de `projects (path, name)` antes de qualquer varredura**, comparando caminhos sem diferenciar maiúsculas no Windows e implementando o FR-008/AC-9 (revincular somente quando houver 1 único registro antigo ausente **e** 1 único candidato novo sem vínculo na varredura inteira; sufixo se coexistirem ou houver 2+ candidatos novos).
  - Testes em `test/test_base_dirs_spec22.mjs`: banco pré-existente com `purpose_override = 1` e `projects (BaseB/App -> App)` migrado com `project_names` vazio antes da varredura (incluindo variação de maiúsculas/minúsculas no Windows), provando que na 1ª varredura com `BaseA/App` vindo antes de `BaseB/App`, `BaseB/App` mantém `App` e não é sobrescrito via `ON CONFLICT(name)`; preservação após purga/retorno; nomes estáveis na troca de ordem ou desligamento de base; e teste do AC-9 (incluindo cenário com 1 registro antigo ausente e 2 candidatos novos na mesma varredura).
  - **Pronto:** testes de persistência verdes; `npm test` verde.

- [x] **T1c — Scanner multi-base, pastas registradas e desambiguação** (FR-001, FR-006, FR-007, AC-1, AC-2, AC-6, AC-7)
  - `src/scanner.js`: remover `'c:\\desenv\\utils'` fixo, aceitar `opts.baseDirOpts` repassado a `resolveDefaultBaseDirs` e `validateBaseDirCandidate`, ler pastas base ativas a cada `scanAll()`, cair para pasta pai sem apagar `app_settings`, isolar por base o vínculo só pelo nome (pasta sobrando), sem mexer no vínculo pelo git da SPEC-0024, coletar todos os candidatos da varredura inteira antes de resolver `project_names` para subpastas e para `monitored_paths` (`scanner.js:129-143`, sem descarte silencioso por nome repetido), e restaurar `purpose_override` de `monitored_paths` quando drive voltar.
  - Testes em `test/test_base_dirs_spec22.mjs` (injetando `baseDirOpts` no `ProjectScanner` para rodar em `%TEMP%`): reordenar bases, desligar BaseA mantendo nome de BaseB sem sobrescrever nem herdar dados, duas bases com mesmo nome final (`utils`), `monitored_paths` em drive desligado e com nome repetido, pasta base removida e readicionada.
  - **Pronto:** testes de scanner multi-base verdes; `npm test` verde.

- [x] **T1d — Dossiê NotebookLM dinâmico** (FR-001, AC-8)
  - `src/notebooklm.js`: substituir `c:\desenv\utils` fixo em `src/notebooklm.js:9` pelas pastas configuradas ativas.
  - Teste em `test/test_base_dirs_spec22.mjs` validando `generateNotebookLmDoc` com pasta configurada dinâmica.
  - **Pronto:** teste do dossiê verde; `npm test` verde.

- [x] **T2 — Rotas `/api/settings/base-dirs`, guarda, varredura imediata e `allowedRoots` sem reiniciar** (FR-001, FR-003, FR-004, AC-1b, AC-3, AC-4, AC-5, AC-10)
  - `src/server.js`: remover `'c:\\desenv'` fixo de `server.js:25`; `createServer({ db, scanner, baseDirOpts })` repassa `baseDirOpts` para `resolveDefaultBaseDirs`, `validateBaseDirCandidate` e `resolveAllowedRoots`; `GET/PUT /api/settings/base-dirs` (expondo `fallback_rejected`; `PUT` dispara `runScan` imediatamente para refletir na lista); `guardMutation` (Origin + loopback) em `/api/settings/base-dirs` e `POST /api/projects/register`; `OPTIONS` sem CORS em `/api/settings` e `/api/projects/register`; `getDynamicAllowedRoots()` recalculado a cada requisição e usado também na busca de sugestões e nas rotas de gravação em projetos; registro fora da área permitida recusado com o motivo (AC-10).
  - Testes HTTP em `test/test_base_dirs_spec22.mjs` (com `baseDirOpts` injetado em `createServer`): aplicação imediata pós-`PUT` refletida em `/api/projects` e `/api/projects/register` sem reiniciar, exposição de `fallback_rejected`, recusas 400 e 403.
  - **Pronto:** testes HTTP verdes; `grep` por `c:\\desenv` em `src/` vazio; `npm test` verde.

- [x] **T3 — UI configurável, bump FE, headless e fechamento documental** (FR-001, AC-1b, AC-3, AC-8)
  - `public/index.html` e `public/app.js`: remover `c:\desenv\utils` fixo do modal "Novo projeto", exibir pastas ativas/ausentes e aviso claro quando `fallback_rejected` estiver preenchido, e permitir editar/salvar quando `can_write` for verdadeiro.
  - `public/js/version.js`: incrementar versão FE.
  - Verificação em Chrome headless (tema claro e escuro) contra servidor de teste iniciado com `createServer({ db, scanner, baseDirOpts })` em fixture `%TEMP%`, atualizar `production-control.json`, `production-events.jsonl`, `SPECS.md`, `AGENT_CONTEXT.md` e enviar `PRONTO` para auditoria da Claude.
  - **Pronto:** `npm test` e `npm run check:version` verdes; `Validar-Producao.ps1` OK; `grep` por `c:\\desenv` em `src/` e `public/` vazio.
