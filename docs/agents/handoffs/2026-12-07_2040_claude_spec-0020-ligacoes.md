# Handoff — AGY — SPEC-0020 Ligações entre projetos (07/12/2026)

Branch: `agy/spec-0020-project-links` (ramificada de `claude/feature/spec-0020-project-links` em `f726167`).
Versões: `BE 1.7.0` (`package.json`) · `FE 1.10.0` (`public/js/version.js`).

## Estado por Critério de Aceite

- **CONFIRMED (unidade + integração HTTP/FS + Chrome headless em fixture `%TEMP%`):**
  - **AC-1 a AC-6, AC-29, AC-33, NFR-003:** assistente de 3 passos, busca com tolerância a erro (`Bta` → `Beta`), 4 tipos + força em `depends_on`, frase resumo, ajuda curta (≤ 3 linhas), diálogo com foco preso, `Esc` cancela sem gravar, mensagens traduzidas sem jargão (`test/test_links_spec20.mjs` T5 + `tools/headless/spec20-links.mjs`).
  - **AC-7 a AC-16, AC-24, FR-006 a FR-015, FR-019, NFR-002, NFR-004:** pré-visualização com hash `sha256` e token de uso único (2 min), gravação atômica (`.tmp` + `fsync` + `renameSync`), reversibilidade byte a byte (200 iterações), recusa por controle ausente/inválido/sujo/worktree/fora das raízes/junção, falhas forçadas de `rename` e evento sem `.tmp` residual, histórico append-only (`project.link_added`, `project.link_removed`, `project.link_write_undone`), desfazer enquanto arquivo não mudou, remover do projeto, `applyWrite` em 979 KB em **264,1 ms** (`test/test_links_writer_spec20.mjs` + `test/test_links_spec20.mjs`).
  - **AC-17 a AC-23, AC-25 a AC-28, AC-30 a AC-32, FR-003, FR-016, FR-018, NFR-001:** mapa SVG com `layoutGraph` (100 nós / 300 ligações em **5,5 ms**), rodapé ("mais usado" + isolados), ciclo detectado, estado vazio sem alerta, aba **Ligações** na página do projeto, `GET /api/manual/links` igual a `docs/manual-ligacoes.md` (7 seções na ordem), Ctrl+K acha "Ligar projetos" e "Manual de ligações", zero vermelho, 400 px sem rolagem lateral (`scrollWidth: 400`).
  - **AC-34, FR-020:** rotas `/api/links*` sem CORS (`OPTIONS` → 403), verificação de `Origin` igual ao `Host`, loopback obrigatório em `remoteAddress` e `Host` para gravar/remover/desfazer (`test/test_links_spec20.mjs` T4).

- **NOT TESTED (limitação de ambiente):**
  - Acesso real a partir de outro computador físico na LAN (simulado via `getRemoteAddress: () => '192.168.1.50'` no servidor de teste em `test_links_spec20.mjs`).
  - Gravação real em um projeto do portfólio fora de fixture (proibido por regra; testado apenas em repositórios git temporários em `%TEMP%`).

## DISCOVERY (fora do escopo desta spec)
1. Rotas antigas de mutação em `src/server.js` mantêm `Access-Control-Allow-Origin: *` e sem guarda de origem/loopback.
2. Documentar o campo `external_dependencies` em `~/.dev-method/producao/Protocolo_Controle_Producao_SPECS_v2.md`.

## Próxima ação
Auditoria da Claude sobre a branch `agy/spec-0020-project-links` e, após aprovação e autorização do Alexandre, integração na `main` (`/merge push` + `/deploy` + limpeza §30).
