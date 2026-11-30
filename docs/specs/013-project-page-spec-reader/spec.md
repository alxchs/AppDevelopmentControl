# SPEC-0013 — Página do projeto e leitor de specs — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideias 1 e 2). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0013. Pontos: 8. Papel: Intermediária (depende da SPEC-0014; é base das SPEC-0015, 0017, 0018 e 0019).
Maquete: https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideias 1 e 2).

## 1. Por quê

Queixa do Alexandre em 29/11/2026: "Não consigo abrir as specs e ver o que cada uma delas define. Continuo sem visão abrangente dos projetos." A gaveta mostra só os códigos das 4 últimas specs. O painel já conhece título, situação, pontos, justificativa e progresso por fase de cada spec, mas não mostra nada disso.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero abrir uma página inteira de um projeto, com os números principais e todas as specs agrupadas por situação.
- **US2 (P1)** Como Alexandre, quero clicar numa spec e ler o que ela define (spec, plano e tarefas) sem sair do painel.
- **US3 (P2)** Como Alexandre, quero ver de cada spec: pontos e por quê, progresso por fase (desenvolvimento, teste, integração, documentação), critérios de aceite e tarefas feitas ou abertas.
- **US4 (P2)** Como Alexandre, quero mandar o link de uma spec aberta (ou abrir o mesmo link no celular) e cair direto nela.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | a lista de projetos | clico num projeto ou em "Abrir página" na gaveta | abre a página do projeto com nome, situação, propósito, caminho, último commit e 4 números: specs entregues/total, pontos entregues/fila, commits em 30 dias, specs em validação |
| AC-2 | a página do projeto | olho a aba Specs | vejo todas as specs agrupadas em Em validação, Em andamento, Na fila, Impedidas, Entregues (nessa ordem), cada uma com código, título, pontos e progresso |
| AC-3 | a aba Specs | clico numa spec | o leitor ao lado mostra situação, dono, pontos com justificativa, as 4 fases com %, e o texto da spec formatado (títulos, listas, tabelas, código) |
| AC-4 | o leitor aberto | escolho Plano ou Tarefas | vejo o texto correspondente; tarefas mostram quantas estão feitas de quantas |
| AC-5 | uma spec sem arquivo de plano ou tarefas | abro essa aba | vejo "Esta spec ainda não tem plano" (ou tarefas), sem erro |
| AC-6 | uma spec aberta | copio o endereço e abro em outra aba ou no celular | cai na mesma página e na mesma spec |
| AC-7 | o leitor | peço um arquivo fora da pasta de specs do projeto (endereço manipulado) | o painel recusa e não mostra nada fora dessa pasta |
| AC-8 | só teclado | J/K movem entre specs, Enter abre, Esc volta para a lista | funciona com foco visível |
| AC-9 | celular na LAN (400 px) | abro a página e uma spec | lista e leitor viram uma coluna, sem rolagem lateral |

## 4. Requisitos

- **FR-001** Cada projeto DEVE ter uma página própria, com endereço próprio, aberta pela lista, pela gaveta e por Pipeline/Tabela.
- **FR-002** A página DEVE ter abas: Specs (nesta spec), e lugares reservados para Linha do tempo (SPEC-0017), Dependências (SPEC-0018) e Esperando você (SPEC-0015), que aparecem só quando existirem.
- **FR-003** O leitor DEVE exibir o conteúdo real dos arquivos da spec, só leitura, formatado.
- **FR-004** O painel DEVE ler apenas arquivos de texto dentro da pasta de specs do projeto monitorado.
- **FR-005** A gaveta continua existindo como prévia rápida, com botão "Abrir página".
- **NFR-001** Abrir uma spec em até 300 ms numa spec de até 50 KB, medido no navegador.
- **NFR-002** 100% offline; sem biblioteca externa nova baixada da internet em tempo de uso.
- **NFR-003** Sem regressão de desempenho na lista inicial em relação à `main`.

## 5. Casos de borda

- Projeto sem nenhuma spec: página abre com "Nenhuma spec registrada" e o resto dos dados.
- Spec registrada no controle mas sem pasta no disco: leitor mostra os dados do controle e avisa que o arquivo não foi encontrado.
- Specs de worktree (mesma spec em duas pastas): mostra a da pasta principal e indica a origem.
- Arquivo muito grande (> 500 KB): mostra o começo e avisa que foi cortado.
- Texto com HTML embutido: aparece como texto, nunca executa.

## 6. Fora de escopo

- Editar specs pelo painel.
- Abrir o arquivo no VS Code a partir do painel (roubaria o foco; METODO §21).
- Linha do tempo, dependências e caixa de entrada (SPEC-0017, 0018, 0015).

## 7. Critérios de sucesso

- O Alexandre abre qualquer spec do Vivere em dois cliques a partir da lista e lê o que ela define.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir das ideias 1 e 2 aprovadas pelo Alexandre.
