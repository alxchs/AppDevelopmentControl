# SPEC-0024 — Pastas paralelas dentro do projeto (branch, spec e situação) — SPEC

Status: APROVADA (Alexandre, 17/12/2026: "aprovada"), com as três decisões da seção 8. `plan.md` e `tasks.md` aprovados pela Claude na mesma data.
ID: SPEC-0024. Pontos: 5 (provisório). Papel: Autônoma.
Fonte da verdade do **comportamento**. Sem tecnologia, arquivo ou classe aqui: isso é do `plan.md`.

## 1. Por quê

Pedido do Alexandre (17/12/2026): o painel trata pasta paralela (worktree) de um projeto como se fosse outro projeto. Isso está errado, e a informação dessas pastas deve ser detalhada dentro do projeto principal, com a branch e a spec de cada uma, como nos projetos de uma pasta só.

Medido em 17/12/2026 no painel em uso:
- as 4 pastas paralelas do próprio AppDevelopmentControl aparecem como 4 projetos, e o projeto principal **não aparece**; juntas somam 66 specs, 327 pontos e 96 commits que repetem o mesmo projeto;
- o IEQ já aparece uma vez só, mas conta 2 pastas sobrando (IEQ-ag-02 e IEQ-ag-06) como se fossem pastas paralelas e não mostra spec nenhuma por pasta.

## 2. Palavras

- **Pasta principal:** a pasta original do repositório.
- **Pasta paralela:** outra pasta de trabalho do mesmo repositório (worktree do git), em qualquer lugar do disco.
- **Pasta sobrando:** pasta com nome de pasta paralela que o git não reconhece mais.

## 3. Histórias

- **US1 (P1)** Como Alexandre, quero ver cada projeto uma vez só, com números que não se repetem.
- **US2 (P1)** Como Alexandre, quero abrir um projeto e ver cada pasta de trabalho dele com branch, spec e situação.
- **US3 (P2)** Como Alexandre, quero saber o que está parado, o que ainda não chegou na principal e o que já pode ser removido.

## 4. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | um projeto com pastas paralelas | sincronizo | ele aparece uma vez; nenhuma pasta paralela aparece como projeto, inclusive as do próprio painel, que passa a aparecer |
| AC-2 | pasta paralela com nome que não lembra o projeto (com espaço, hífen ou fora da pasta base) | sincronizo | ela fica dentro do projeto certo, pelo vínculo do git |
| AC-3 | um projeto com pastas paralelas | olho os totais do painel | projetos, specs, pontos, commits e pendências são os mesmos que seriam sem as pastas paralelas |
| AC-4 | a página do projeto | abro "Pastas de trabalho" | vejo a principal e cada paralela com: pasta, branch, quem criou (pelo prefixo), spec, data e texto do último commit |
| AC-5 | uma pasta cuja branch, arquivos ou commits indicam uma spec | olho a linha dela | vejo o número, o título, o estado e **de onde veio** a ligação |
| AC-6 | uma pasta sem indício de spec | olho a linha dela | vejo "sem spec identificada"; o painel não adivinha |
| AC-7 | uma pasta paralela em que o número da spec é outra spec na principal | olho a linha dela | o título é o da spec daquela pasta |
| AC-8 | um projeto de uma pasta só | abro a página dele | vejo a branch atual e a spec, do mesmo jeito |
| AC-9 | uma pasta paralela | olho a situação | vejo quantas alterações não gravadas, quantos commits fora da principal, há quantos dias está parada e, **só quando verificado**, "conteúdo já na principal" |
| AC-10 | uma spec que só existe numa pasta paralela | olho as specs do projeto | ela aparece marcada "só em <branch>" e não entra nos totais nem nos pontos |
| AC-11 | pendência escrita num arquivo de pasta paralela | sincronizo | só vira pendência se aquela pasta mudou aquele arquivo; o mesmo texto conta uma vez |
| AC-12 | uma pasta sobrando | abro o projeto dela | aparece como "pasta sobrando (o git não a reconhece)"; não conta como paralela nem como projeto |
| AC-13 | pasta paralela registrada no git e apagada do disco | abro o projeto | aparece como "pasta não existe mais" |
| AC-14 | a lista de projetos | olho um projeto com paralelas | vejo quantas são e quantas têm alterações não gravadas; a última atividade considera todas |
| AC-15 | a busca (inclusive Ctrl+K) | digito nome de pasta, branch ou spec de uma paralela | o resultado é o projeto principal |

## 5. Requisitos

- **FR-001** Agrupar pelo vínculo real do git, nunca só pelo nome.
- **FR-002** A spec de uma pasta vem, nesta ordem: nome da branch; specs que a branch alterou; specs citadas nos commits próprios da branch; contexto escrito na pasta, só se ele declarar a mesma branch. Cada uma mostra a origem.
- **FR-003** Reconhecer os identificadores que o próprio projeto usa (ex.: SPEC-0021, 004, Q47, F086).
- **FR-004** A pasta principal continua sendo a verdade de specs, pontos e estado do projeto.
- **FR-005** Nenhuma pasta paralela ou sobrando é apagada, movida ou alterada pelo painel.
- **NFR-001** Somente leitura nos projetos monitorados.
- **NFR-002** A sincronização fica no máximo 25% mais demorada que a atual, medida antes e depois com o mesmo script.
- **NFR-003** Funciona offline; sem vermelho.

## 6. Bordas

Branch sem commits próprios; pasta sem branch (commit solto); várias specs na mesma branch (mostrar todas, a mais citada primeiro); projeto sem specs; principal parada numa branch de trabalho; pasta paralela ilegível (mostrar o que der e não derrubar o projeto); sem a branch principal remota (comparar com a local).

## 7. Fora de escopo

Remover, integrar ou criar pastas paralelas; agrupar clones independentes do mesmo repositório.

## 8. Decisões confirmadas na aprovação

1. O próprio AppDevelopmentControl passa a aparecer na lista.
2. Pasta sobrando aparece dentro do projeto, só como aviso.
3. Spec que só existe em pasta paralela aparece, mas não soma pontos.
