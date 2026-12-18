# SPEC-0024 — PLAN

Status: APROVADO (Claude, 17/12/2026, depois da aprovação da spec).

Base lida: `main` em 169cffc, 17/12/2026.

## 1. Como está (CONFIRMED)

- `ProjectScanner.scanAll` (`src/scanner.js:49-163`) pula a pasta `AppDevelopmentControl` (linha 60). Sem o principal na lista, as paralelas dela não acham pai e viram projetos (linhas 108-116). Essa é a causa do caso relatado.
- O agrupamento usa o nome da pasta do repositório e, na falta, o prefixo `^[a-zA-Z0-9]+[-_]` (linhas 100-127), que falha com espaço e hífen no nome.
- Pasta sem `.git` com o prefixo vira "worktree" (linhas 119-127); a branch gravada fica `worktree` (linha 173).
- Por pasta paralela só se guarda branch, alterações não gravadas e data de modificação (`src/db.js:113-122`).
- `consolidateSpecsAndActions` lê decisões, fila, specs e `SPECS.md` de **todas** as pastas paralelas, inteiras (linhas 923-1263).
- A tela mostra nome e branch (`public/app.js:895-910`).

## 2. Como fica

1. **Novo `src/worktrees.js`** (só leitura): por repositório principal, `git worktree list --porcelain` (inclui pastas fora da base e as que sumiram); por pasta: branch, HEAD, commits à frente/atrás da principal (`origin/main`, senão `main`/`master`), arquivos e assuntos próprios da branch, último commit, alterações não gravadas.
2. **"Conteúdo já na principal":** sem commits à frente, ou todos os arquivos alterados pela branch idênticos na principal (cobre squash). Na dúvida, "fora da principal". Não usar `merge-tree --write-tree` (escreve objetos no repositório monitorado).
3. **Ligação com spec (FR-002/003):** função pura sobre branch, arquivos, assuntos e contexto, casando com os IDs e `legacy_ids` do projeto; o título vem da pasta `docs/specs` daquela paralela (AC-7).
4. **Scanner:** tirar a exclusão do próprio painel; agrupar pelo diretório git comum; pasta sobrando = sem `.git` e nome `<principal>-<sufixo>` (o maior nome de projeto que casa); caminho monitorado que seja paralela entra no principal. Das paralelas, aproveitar specs e pendências só dos arquivos que a branch mudou (AC-10, AC-11). As specs só da paralela **não entram em `project_specs`** (lá `UNIQUE(project_name, spec_id)` colide no caso do 004, AC-7): ficam no registro da pasta.
   As métricas do `SPECS.md` vêm só da principal; hoje a paralela com mais specs vence (linhas 1181-1184). A paralela só vale se a principal não tiver índice, como na D-006, que segue valendo.
5. **Leitor de specs** (`src/spec-reader.js:80-155`): a lista junta as specs só de paralela, marcadas, e lê os documentos na pasta de origem.
6. **Atividade:** campo novo com a atividade mais recente entre todas as pastas (AC-14); `last_commit_date` continua sendo o da principal, porque o alerta `STALE_CONTROL` depende dele.
7. **Banco:** colunas novas em `project_worktrees` (tipo, head, à frente, atrás, último commit, autor, integrada, specs em JSON) e em `projects` (branch e specs da principal). Base derivada: migração por `ALTER TABLE` conferindo `PRAGMA table_info`, sem subir `user_version`.
8. **Custo:** guardar por pasta a chave (HEAD da pasta, HEAD da principal) e só recalcular o que mudou; o estado não gravado é sempre relido, com `GIT_OPTIONAL_LOCKS=0`.
9. **Tela:** aba "Pastas de trabalho" na página do projeto (`registerProjectTab`), resumo na lista, índice do Ctrl+K com pasta, branch e spec.

Descartado: agrupar por nome (causa do erro); somar specs das paralelas aos totais (repete pontos).

## 3. Arquivos

Mexer: `src/worktrees.js` (novo), `src/scanner.js`, `src/db.js`, `src/spec-reader.js`, `public/js/` (novo módulo da aba), `public/js/project-page.js`, `public/app.js`, `public/styles.css`, `test/`, `package.json` (versão), `public/js/version.js`.
Não mexer: `src/project-writer.js`, `src/project-links.js`, `src/production.js`, projetos monitorados.

## 4. Riscos

- A SPEC-0021 já está na `main` local (cae2bc6) e mudou `db.js`: conferir os números de linha deste plano antes de editar.
- A SPEC-0022 (diretório base configurável, ainda não iniciada) mexe no mesmo ponto do scanner: não executar as duas ao mesmo tempo.
- A sincronização é síncrona e hoje bloqueia o servidor; 49 paralelas no portfólio em 17/12. Medir a linha de base antes de codificar (NFR-002).
- O banco apaga sozinho os "projetos" que eram paralelas; marcações de pendência feitas neles se perdem.

## 5. Testes

Repositórios git de fixture em pasta temporária, com paralelas criadas por `git worktree add`: AC-1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13 (cada teste falha antes e passa depois). AC-4, 8, 14, 15: teste do índice/API mais conferência da tela em navegador sem janela. NFR-001: `HEAD` e `status` dos monitorados iguais antes e depois.
