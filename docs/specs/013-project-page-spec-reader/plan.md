# PLAN — SPEC-0013: Página do projeto e leitor de specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0013-project-page`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `src/server.js`: servidor `http` puro; rotas `/api/projects/:name` (`db.getProjectByName`) e `/api/projects/:name/production` (`db.getProductionDetail`). Estáticos só de `public/`; `/` serve `index.html`. Não há rota por caminho de página: navegação no cliente precisa ser por `#hash`.
- Duas fontes de spec no banco:
  - `project_specs` (scanner, todo projeto): `spec_id` = id do controle v2 (`SPEC-0001`) ou nome da pasta (`001-build-infrastructure`), `spec_name`, `status` (`done`, `in_progress`, `pending`, `blocked`, `awaiting_alexandre`, `invalid`), `weight`, `total_tasks`, `completed_tasks`, `source_worktree`.
  - `production_specs` (controle v2): `state` (`completed`, `in_validation`, `in_progress`, `not_started`, `blocked`, `suspended`, `reopened`, `cancelled`), `points`, `progress_json`, `raw_json` com `owner`, `points_justification`, `legacy_ids`, `source_files`.
- O id do controle não é o nome da pasta: Vivere `SPEC-0001` → `docs/specs/Q08-parser-numerico/` (achado por `source_files` e `legacy_ids`). 8 de 456 specs do banco real não têm `source_files`; OneToOneSupport aponta para `docs/reviews/` (fora da pasta de specs).
- `public/app.js`: clique na linha abre a gaveta (`openDrawer`); Esc global fecha modal/gaveta; `escapeHtml` local. Pipeline e Tabela usam `data-action="open-modal"`.

## Decisões

1. **O cliente nunca manda caminho.** Rotas novas recebem só o nome do projeto, o id da spec (`^[A-Za-z0-9._-]{1,120}$`) e o tipo (`spec|plan|tasks`). O servidor acha a pasta a partir do banco e confere com `realpath` que o arquivo está dentro de `<projeto>/docs/specs/` (AC-7, FR-004). Id fora da lista do projeto → 404.
2. **Pasta da spec, nesta ordem:** pasta citada em `source_files` (só um segmento depois de `docs/specs/`, nunca `..`); pasta com o próprio id; pasta que começa com um `legacy_id` + `-`; pasta que começa com o número do id (`SPEC-0013` → `013-`). Sem pasta: o leitor mostra os dados do controle e o aviso de arquivo não encontrado (borda).
3. **Worktree:** procura primeiro na pasta principal; se não achar e a spec veio de worktree, procura na worktree e devolve `origin` com o nome dela.
4. **Arquivo > 500 KB:** lê os primeiros 500 KB e devolve `truncated: true`.
5. **Markdown próprio, seguro e offline** (`public/js/markdown.js`, sem dependência nova, NFR-002): escapa todo o HTML antes; depois títulos, listas (com `[ ]`/`[x]`), tabelas, blocos de código, citações, `código`, **negrito**, *itálico* e links só `http(s)`/relativos como texto clicável com `rel="noopener"`. HTML embutido aparece como texto (borda).
6. **Página por hash:** `#/p/<projeto>` e `#/p/<projeto>/s/<spec>/<spec|plan|tasks>`. Copiar o endereço abre a mesma página e spec (AC-6). A lista some e a página aparece no mesmo `index.html`; voltar restaura rolagem.
7. **Grupos (AC-2), pelo estado do controle; sem controle, pelo `status` do scanner:**
   - Em validação: `in_validation`, `awaiting_alexandre`
   - Em andamento: `in_progress`, `reopened`
   - Na fila: `not_started`, `pending`
   - Impedidas: `blocked`, `suspended`
   - Entregues: `completed`, `done`
   - Canceladas (`cancelled`, `invalid`): grupo extra no fim, só se houver.
8. **Abrir a página (FR-001, FR-005):** nome do projeto na linha vira link; gaveta ganha "Abrir página"; Tabela e Pipeline ganham link da página ao lado do painel completo. Clique na linha continua abrindo a gaveta.
9. **Abas da página (FR-002):** só "Specs" nesta spec; o código já aceita abas extras que outras specs registram.
10. **Teclado (AC-8):** na lista de specs, J/K e setas movem, Enter abre, Esc volta do leitor para a lista e da página para o painel.

## Requisito → código

| Requisito | Onde |
|---|---|
| FR-003, FR-004, AC-3, AC-4, AC-5, AC-7 | `src/spec-reader.js` (novo), rotas em `src/server.js` |
| AC-3 (texto formatado) | `public/js/markdown.js` (novo) |
| FR-001, FR-002, AC-1, AC-2, AC-6, AC-8, AC-9 | `public/js/project-page.js` (novo), `public/index.html`, `public/styles.css` |
| FR-005 | `public/app.js` (gaveta, linha, tabela, pipeline) |

**Não mexer:** `src/scanner.js`, `src/production.js`, esquema do banco, `production-ui.js`, temas da SPEC-0014.

## Riscos

- Spec sem pasta ou com pasta ambígua: cai no aviso de arquivo não encontrado; nunca abre outra spec por engano (o número só entra na última tentativa e precisa de um único candidato).
- Tamanho da lista do Vivere (131 specs): uma chamada, render único; medir.
- Rota nova abre leitura de disco pela LAN: só `.md` fixos dentro de `docs/specs`, com `realpath`.

## Testes por AC

- `test/test_project_page_spec13.mjs`: rotas com projeto de mentira (controle v2 com `source_files`, `legacy_ids`, sem pasta, arquivo grande, HTML embutido) → AC-2 (grupos), AC-3/4/5, AC-7 (ids manipulados, `..`, `%2F`, link simbólico para fora), borda 500 KB; `markdown.js` → títulos, listas, tabelas, código, escape.
- Headless (`tools/headless/spec13-page.mjs`): AC-1, AC-3, AC-4, AC-6 (recarregar no endereço), AC-8 (J/K/Enter/Esc), AC-9 (400 px sem rolagem lateral), NFR-001 (tempo de abrir spec), capturas.
- NFR-003: mesmo método de `evidencia/spec14/perf.md` → `evidencia/spec13/perf.md`.
