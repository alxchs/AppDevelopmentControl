# PLAN — SPEC-0019: Procurar tudo com Ctrl+K

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0019-command-palette`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- Busca de hoje: `intelligentSearch` em `public/app.js` (só projetos, por substring, sem tolerância a acento ou erro) e `projects_fts` (FTS5 só de projetos, `/api/search`).
- O banco já guarda títulos de specs (`project_specs`, `production_specs` com `legacy_ids` em `raw_json`), pendências (`alexandre_actions` com impressão da SPEC-0015) e os 5 commits mais recentes de cada projeto (`project_recent_commits`).
- Páginas por hash: `#/p/<projeto>/s/<spec>/spec` (SPEC-0013) e `#/inbox/<impressão>` (SPEC-0015).

## Decisões

1. **Índice local (FR-001, FR-002):** `GET /api/search-index` monta, só do banco, projetos, specs (com apelido legado), pendências (sem as "não é pendência") e commits. Sem IA, sem rede. O cliente guarda por 60 s.
2. **Busca aproximada no cliente** (`public/js/search.js`, pura): ignora acento e caixa; termo bate por trecho (vale mais no começo de palavra) ou, a partir de 4 letras, por distância de edição 1 (2 a partir de 7), com filtro barato antes. Todos os termos precisam bater. Devolve os trechos para destacar com `<mark>` sobre o texto já escapado.
3. **Grupos fixos (AC-2):** Specs, Projetos, Pendências, Commits, Ações; até 8 por grupo, com "8 de N". A seleção começa no resultado de maior nota, em qualquer grupo.
4. **Caixa** (`public/js/palette.js`): Ctrl+K (ou Cmd+K) na janela, até dentro de campo de texto; botão "Procurar" no cabeçalho (aparece também no celular, onde a caixa ocupa a tela toda). Setas, Tab, Enter, Esc devolvendo o foco. `role="combobox"` + `aria-activedescendant`.
5. **Abrir:** spec → página do projeto com a spec no leitor; projeto e commit → página do projeto; pendência → caixa de entrada nela; ação → executa (Sincronizar, Briefing, Novo projeto, caixa de entrada, radar, voltar, e cada tema).
6. Commits: só os 5 mais recentes por projeto que o painel já guarda; aumentar isso pesaria a sincronização (fora do escopo).

## Arquivos

- Novos: `public/js/search.js`, `public/js/palette.js`, `test/test_palette_spec19.mjs`, `tools/headless/spec19-palette.mjs`.
- Alterados: `src/db.js` (`getSearchIndex`), `src/server.js` (rota), `public/app.js`, `public/index.html` (botão), `public/styles.css`, `public/js/project-page.js` e `public/js/inbox.js` (Esc da caixa não fecha a página).
- **Não mexer:** `projects_fts` e `/api/search` (continuam para a lista).

## Testes por AC

- Unidade: índice pela rota, grupos e limite, destaque escapado, acento, erro de digitação, apelido, NFR-001 com 31 projetos e 458 specs.
- Headless: AC-1 (Ctrl+K dentro do campo de busca), AC-2, AC-3, AC-4, AC-5, ação de tema, nada encontrado, NFR-001 no navegador, AC-7 em 400 px.
