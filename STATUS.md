# Status do Projeto — AppDevelopmentControl

## O que está PRONTO e FUNCIONANDO
- **Filtros facetados, busca com operadores e visões salvas (SPEC-0023)** — CONCLUIDA, na `main` (BE `1.10.0`, FE `1.15.0`): painel "Filtros" com contagens e etiquetas, operadores na busca, visões salvas no navegador, estado no endereço, exportação CSV/JSON. CPU da aba +1% na carga; primeiro clique num filtro +10 ms (`docs/specs/023-faceted-filters-and-saved-views/performance.md`). NOT TESTED: link da rede em outro computador, CSV aberto no Excel, leitor de tela.
- **Pastas monitoradas configuráveis (SPEC-0022)** — CONCLUIDA, na `main` (BE `1.10.0`, FE `1.14.0`): sem pasta fixa no código; adiciona e remove pastas na janela "Novo projeto", valendo na hora; raiz de disco, pasta do sistema, rede e aninhada são recusadas; nome do projeto preso ao caminho; propósito escrito à mão sobrevive a pasta desligada. Atualização sobre cópia do banco real: os mesmos 36 nomes (`docs/specs/022-configurable-base-dir/performance.md`). NOT TESTED: unidade de rede mapeada e pendrive reais; acesso de outro computador (simulado em teste).
- **Painel responde durante a varredura (SPEC-0025)** — CONCLUIDA, na `main`, BE `1.9.0`, FE `1.13.0`: a varredura roda fora do caminho dos pedidos e troca os dados de uma vez; a tela diz que está sincronizando, de quando são os dados e o que falhou. Pior resposta medida durante a varredura: 137 ms (antes, a varredura inteira); duração -9%, -5% e -33% em três pares; memória +30 a +38 MB (`docs/specs/025-responsive-scan/performance.md`). NOT TESTED: acesso de outro computador da rede; tempos durante a busca de ligações.
- **Pastas paralelas dentro do projeto (SPEC-0024)** — CONCLUIDA, na `main` (BE `1.8.3`, FE `1.12.0`): aba "Pastas de trabalho" com branch, spec (e de onde veio) e situação; totais sem repetição; busca por pasta e branch. Handoff em `docs/agents/handoffs/2026-12-19_0930_claude_spec-0024.md`.
- **Sugestões de Ligações entre Projetos (SPEC-0021)** — EM VALIDAÇÃO (`agy/spec-0021-impl`, BE `1.8.0`, FE `1.11.0`, T0 a T12 concluídas; handoff em `docs/agents/handoffs/2026-12-09_0355_agy_spec-0021-sugestoes.md`):
  - Detecção somente leitura e incremental (`src/link-detect.js`, `src/link-search.js`), persistência em SQLite (`src/db.js`), quadro puro (`buildBoard`), gancho pós-varredura e rotas `/api/link-suggestions*` sem CORS (`src/server.js`), seção Sugestões + mapa + aba do projeto + assistente preenchido + manual seção 8.
  - **Itens abertos de desempenho (T11, `evidencia/spec21/perf.md`):** NFR-001 no portfólio real (`18,78%` / `5.368,84 ms` vs alvo `≤ 10%`), NFR-002 carga fria (`656,29 ms`) e 1ª troca de rota (`368,20 ms` vs `≤ 300 ms`), NFR-003 caso extremo `winmerge` (`5.446,55 ms` vs `≤ 3 s`).
  - **AC-19 (`OBSERVED`):** 14 cartões no padrão (0 `name_only` visíveis); agrupamento de `Antigravity` (8 origens) aparece apenas com "mostrar menções por nome" ligado (`portfolio-real.md`).
  - **NOT TESTED:** acesso real a partir de outro computador na LAN e taxa de aceite acumulada após semanas de uso.
- **Versão BE/FE no Cabeçalho + Trava de Publicação (SPEC-0011)** — PRONTO PARA `/ship` (`feature/be-fe-version-badge`):
  - `BE v1.1.0` (`package.json` via `GET /api/status`) e `FE v1.1.0` (`public/js/version.js`) exibidos no cabeçalho junto à hora exata da última atualização (`Atualizado às HH:MM:SS`), com alerta âmbar se divergirem.
  - Trava `tools/check-version-bump.mjs` + `tools/publish.ps1` e comando `Publicar` no `AGENTS.md`: bloqueiam publicação sem bump de versão ou sem commit.
- **Clareza Real, Limpeza e Profissionalização LAN (SPEC-0010)** — EM VALIDAÇÃO (`feature/claude-imports`, `npm test` 4/4 suítes verdes):
  - Correção `/api/rescan` → `/api/scan` e `404` JSON para qualquer `/api/*` inexistente.
  - Fim do falso `done` em `spec.md` apenas aprovada; `buildStepper` sem mangling `FSPEC-`; sinais de `production_v2` integrados no farol de saúde.
  - Visibilidade de alterações não commitadas em worktrees (`worktree_dirty_count`) e detector de divergências docs vs Git (`divergence_alerts`).
  - Snapshots diários (`portfolio_snapshots`, `GET /api/snapshots`), auto-scan em background (`GET /api/status`) e trava de raízes autorizadas em `POST /api/projects/register`.
  - Frontend 100% offline na LAN (`public/vendor/` com Tailwind, Lucide e Chart.js locais), toasts sem `alert()`, event delegation, e ordenação por Prioridade Executiva.
  - Limpeza de código morto (`parseSpecsIndex`, `.spin`, 28 `ALTER TABLE` cegos substituídos por `PRAGMA user_version`) e remoção de `test/temp-close-1795281550577.db` e `debug.log`.
- **Ingestão do controle de produção v2 (SPEC-0007) e sua suíte (SPEC-0008)** — EM VALIDAÇÃO, branch `feature/ingestao-producao-v2` (sem push, sem merge na main). Estado por critério de aceite: `docs/agents/handoffs/2026-11-14_0050_claude_ingestao-producao-v2.md`.
  - *Leitura somente leitura* de `docs/production/` (control, eventos, baseline) de cada projeto, sem nunca escrever neles; erro isolado por projeto (CONFIRMED: `npm test`, testes AC-14/AC-21/AC-22 e hash de pasta).
  - *Validação* de schema, valores (pontos Fibonacci, datas, percentuais), referências, duplicidades, ciclos, eventos (linha corrompida, repetido, de outro projeto, órfão) e declarado x calculado.
  - *Banco derivado e reconstruível*: tabelas `production_*` em transação, idempotentes; importação rejeitada mantém a última boa (D-009).
  - *Prioridade*: v2 aceito vence o `SPECS.md` da spec 006; principal vence worktree (D-006); `alexandreActions` preservadas; origem em `projects.specs_source`.
  - *Indicadores* §11 e §12 (produção, esforço com cobertura, previsibilidade, fluxo, bloqueios, qualidade do controle, baseline): horas nulas permanecem nulas ("sem dado").
  - *API aditiva*: `production` em `/api/projects` e `GET /api/projects/:name/production`. *UI mínima*: selo de origem, contagem de alertas e painel de indicadores no modal (sem vermelho).
  - **NOT TESTED**: abrir a Dashboard e usar o selo/painel (teste de tela só depois das 23:59 e sem roubar foco); a UI foi validada só por HTML/JS servido em memória e execução do JS em `vm`.
  - Varredura real (`npm run scan`, 26 projetos): mediana 20721 ms antes e 18868 ms depois (3 execuções cada), sem regressão; 4 projetos reais têm control.json rejeitado por falta de blocos obrigatórios (DevToolchain, KillTask, OneToOneSupport, SmartDockGroups) e 1 tem 15 eventos incompletos (FolderOrganAIzer): são problemas dos arquivos desses projetos, sinalizados pela própria Dashboard.
- **Veracidade dos Dados do Portfólio & Resiliência Documental (Spec 005)**:
  - *Correção Crítica de Binds SQL*: Binds parametrizados corrigidos em `db.js` (`(p.name)` e `(name)`), restaurando o preenchimento de worktrees, specs, recent commits e stepper para todos os projetos da dashboard.
  - *Eliminação de Falsos Positivos de Ações do Alexandre*: Filtro estrito que descarta menções históricas passadas (`Estado: **APROVADA** pelo Alexandre`, `autorizado pelo Alexandre`) e foca unicamente em deliberações e bloqueios ativos.
  - *Caminhos Alternativos de Governança*: Descoberta e extração de decisões pendentes reais (`PENDING DECISION`) em `docs/12-decisoes.md`, `docs/decisoes.md` e bloqueios ativos `[BLOQUEADO]` em `docs/qualidade/FILA.md`.
  - *Reconhecimento Inteligente de Specs e Continuidade*: Identificação de status de aprovação no cabeçalho de specs e tabelas de status (`plano/STATUS.md`), elevando a precisão da taxa de entrega dos projetos.
- **Project Spotlight Hero & Seletor Rápido de Topo (Spec 004)**: Seletor no topo da dashboard com dropdown estilizado, botões Anterior/Próximo e atalho no `localStorage`, acompanhado do painel hero com a Tríade de Clareza Situacional:
  - *1. Onde Parou*: Último marco entregue, commit com autor/IA, tag de release e propósito executivo.
  - *2. Onde Está Agora*: Fase ativa em destaque, Stepper visual de specs (`[✓ F069] -> [✓ F086] -> [⏳ F088 (80%)] -> [⚪ F052]`), integridade da árvore e pontuação SDD.
  - *3. O Que Vem a Seguir*: Próxima ação concreta e bloco de Atenção Crítica em âmbar listando deliberações ativas aguardando o Alexandre.
  - *Barra de Ação Rápida & Radar*: Comandos de desenvolvimento (`mkfile`, `start.cmd`, `dotnet test`, `npm test`) copiáveis com 1-clique e radar de worktrees paralelas ativas.
- **Modo Pipeline de Estágios / Funil de Maturidade (Spec 004)**: Visualização em 5 colunas temáticas (`1. Planejamento`, `2. Em Desenvolvimento`, `3. Validação & Bloqueio`, `4. Publicado & Estável`, `5. Hibernando`), com contadores e cards interativos sincronizados com o Spotlight.
- **Detecção Automática de Stack Tecnológica**: Identificação de Delphi, C# / WinUI 3, C# / .NET, Flutter / Dart, Electron / Node.js, TypeScript, Python e Scripts.
- **Metadados de Continuidade e Propósito Real**: Extração de `OBJECTIVE`, `CURRENT PHASE` e `NEXT ACTION` a partir de `AGENT_CONTEXT.md`, `AGENTS.md`, `plano/STATUS.md` e `FILA.md`.
- **Rastreabilidade Git em Profundidade**: Mapeamento dos 5 últimos commits com identificação de IA (`AGY`, `Claude`, `Alexandre`) e status de integridade da árvore local (`clean` vs `uncommitted count`).
- **Saneamento e Integridade do Portfólio**: Purga de registros órfãos de pastas excluídas/renomeadas e consolidação automática de worktrees.
- **Tripla Visualização do Portfólio**: Cards Executivos, Pipeline / Funil de Estágios e Tabela Densa de Portfólio.
- **Modal de Detalhes Profundos em 4 Abas**: Ficha Técnica, Git & Commits, Roadmap SDD e Pendências do Alexandre.
- **Métricas de Saúde e SDD Maturity Score (0-100%)**: Avaliação automatizada de maturidade metodológica e farol gerencial.
- **Busca Autocontida (Zero Tokens)**: Busca fuzzy em memória + SQLite FTS5 instantânea.
- **Exportação para Google NotebookLM**: Dossiê executivo completo exportado com um clique.
- **Suíte de Testes Automatizados**: `npm test` roda `test/test_all.mjs` (suítes da Dashboard) e `test/test_production_v2.mjs` (SPEC-0008: ingestão v2, banco temporário, fixtures por código).

## Limitações Conhecidas
- **Testes E2E com navegador headless (Playwright)**: `NOT TESTED` (o projeto possui cobertura completa de lógica, endpoints REST, scanner, SQLite e renderização via testes unitários/integração).
- **Acesso externo fora da LAN**: Fora de escopo propositalmente por segurança (o serviço é estritamente local/LAN).

## DISCOVERY (29/11/2026, Claude)
- `tools/gen-specs-md.mjs` gera `SPECS.md` com o emoji vermelho para "Em Andamento" (METODO §28 proíbe vermelho). Trocar por outro marcador numa entrega que mexa no gerador.
- `test/temp-close-*.db` continua sobrando a cada `npm test` (19 arquivos em 29/11/2026), apesar da lição em `INSTRUCTIONS_OPERARY.md` → Testes. Achar o teste que ainda gera o nome duas vezes ou grava em `test/`.

## DISCOVERY (07/12/2026, Claude / AGY — SPEC-0020)
- As rotas antigas do painel (`src/server.js`) continuam com `Access-Control-Allow-Origin: *` e sem guarda de origem/loopback; rotas novas `/api/links*` já isolam isso, e o restante fica para spec própria.
- O campo `external_dependencies` (usado pela SPEC-0020 no `production-control.json`) deve ser incluído na documentação do protocolo v2 em `~/.dev-method/producao/Protocolo_Controle_Producao_SPECS_v2.md` (fora do escopo desta branch).

## DISCOVERY (09/12/2026, Claude / AGY — SPEC-0021)
- No mapa de ligações (`public/js/links.js`), se a busca de `/api/link-suggestions` falhar com a caixa "Mostrar sugestões" marcada, nada avisa o usuário na tela.
- O escâner (`src/scanner.js:60`) ignora `AppDevelopmentControl` e `ProjectsDashboard` e lista cópias órfãs (`AppDevelopmentControl-spec-*`) como projetos próprios.
- Risco R-3: trechos de prova mascarados (≤ 160 chars) ficam visíveis pela LAN (decisão do Alexandre em 08/12/2026: pode aparecer).
- Itens abertos de desempenho no T11 (`docs/specs/021-project-links-detection/evidencia/spec21/perf.md`): NFR-001 no portfólio real (`18,78%`, mediana `5.368,84 ms`), NFR-002 carga fria (`656,29 ms`) e 1ª troca (`368,20 ms`), e NFR-003 em `winmerge` (`5.446,55 ms`).
- Flaky observado em cópia limpa no `test/test_version_spec11.mjs`: primeiro `npm test` logo após `cli-scan` falhou uma vez em "alteracao em src/ desde HEAD~1" e passou na repetição sem mudança.

## 2026-12-17 · Integracao das worktrees (Claude)

`[FEITO] integra-worktrees` · SPEC-0021 (codigo e auditorias), rascunhos da SPEC-0022, antiga SPEC-004 (agora SPEC-0023) e limpeza do Chrome headless reunidos na main.

- CONFIRMED: `npm test` exit 0; `node tools/headless/spec21-suggestions.mjs` PASS; `node tools/headless/spec20-links.mjs` PASS em 3 de 3 depois do ajuste do Chrome; `Validar-Producao.ps1` OK.
- Corrigido: assistente de sugestao abria sem projeto de origem se a lista de projetos ainda nao tinha chegado; mapa sem aviso quando as sugestoes falhavam; `npm test` gravava no banco real do painel (proposito do KillTask) e dependia do AGENT_CONTEXT do KyraFiles.
- DISCOVERY: o banco real ainda guarda o proposito de teste gravado no KillTask; `spec20-links.mjs` falhou 1 vez em 147 (mapa lido durante o recarregamento) e passou nas repeticoes.
- ITEM ABERTO: NFR-001/002/003 da SPEC-0021 (numeros em `docs/specs/021-project-links-detection/evidencia/spec21/perf.md`).
