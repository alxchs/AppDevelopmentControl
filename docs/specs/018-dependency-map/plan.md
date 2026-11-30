# PLAN — SPEC-0018: Mapa de dependências entre specs

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0018-dependency-map`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `production_specs.dependencies_json` guarda o campo `dependencies` de cada spec; no banco real está vazio em todos os projetos.
- A lista `dependencies` de nível do controle (`{from, to, type}`) **não** era importada. Ela existe no AgyPool (6), Vivere (2), KyraDB (1) e no próprio AppDevelopmentControl (12), com referências em texto livre ("SPEC-0007 (S01)", "SPEC Q41-pendencias (AC-11)", "Q42").
- `production.js` já valida referências e ciclos do controle (só alerta). Apelidos antigos ficam em `raw_json.legacy_ids`.

## Decisões

1. **Importar a lista de nível do controle:** coluna nova `production_imports.dependencies_json` (criada se faltar), gravada em `replaceProductionImport`. Vale a partir da próxima sincronização.
2. **Grafo no servidor** (`src/dependencies.js`, puro): resolve cada referência pelo id, depois por qualquer `XXX-123`/`Q42` no texto, por id ou apelido; sem resolver vira caixa "não encontrada" (AC-6). Seta = provedora → consumidora: `finish_to_start` (e tipos desconhecidos) é `from → to`; `depends_on`, `validates`, `requires`, `blocked_by` invertem. Ciclos por busca em profundidade (AC-7). "Destrava" = spec aberta com mais specs abertas adiante (desempate por pontos); "Decidir" se ela espera o Alexandre, senão "Entregar" (AC-3). Rota `GET /api/projects/:name/dependencies`.
3. **Desenho no cliente** (`public/js/depmap.js`): colunas pelo caminho mais longo a partir das provedoras (arestas de ciclo ficam de fora do cálculo), caixas com id, pontos e título, setas curvas, SVG próprio (NFR-002). Cores: entregue = verde-azulado, espera você = âmbar, impedida = violeta tracejado, aberta = neutra, não encontrada = pontilhada; aresta de ciclo violeta tracejada. Caixa é link para a spec no leitor (AC-4).
4. **Entregues** sem ligação com specs abertas ficam atrás de "mostrar entregues" (FR-002). Specs sem dependência não entram; o rodapé conta quantas.
5. **Aba "Dependências"** na página do projeto. As abas extras ganham ordem fixa (Linha do tempo, Dependências, Esperando você), como na FR-002 da SPEC-0013.
6. Tela estreita: o SVG rola dentro da própria caixa (borda).

## Arquivos

- Novos: `src/dependencies.js`, `public/js/depmap.js`, `test/test_depmap_spec18.mjs`, `tools/headless/spec18-depmap.mjs`.
- Alterados: `src/db.js` (coluna, gravação, `getDependencyInputs`), `src/server.js` (rota), `public/js/project-page.js` (ordem das abas), `public/js/inbox.js` (ordem), `public/app.js`, `public/styles.css`.
- **Não mexer:** validação de referências em `production.js`.

## Testes por AC

- Unidade: resolução por id e apelido, tipos, grupos, não encontrada, destrava, ciclo, colunas, entregues escondidas, 150 specs, rota e projeto sem dependências.
- Headless: AgyPool e Vivere (AC-1 a AC-5, cores, 400 px).
