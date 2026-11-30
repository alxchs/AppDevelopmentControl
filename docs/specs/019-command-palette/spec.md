# SPEC-0019 — Procurar tudo com Ctrl+K — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideia 4, que ele escolheu junto com o tema como "SPEC-0014"; separada em 29/11 porque abre specs no leitor da SPEC-0013, enquanto os temas vêm antes de tudo). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0019. Pontos: 3. Papel: Dependente (SPEC-0014 e SPEC-0013).
Maquete: https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideia 4).

## 1. Por quê

A busca atual filtra só a lista de projetos. Para achar uma spec, uma pendência ou um commit, o Alexandre precisa saber em que projeto está e navegar até lá.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero apertar Ctrl+K (ou um botão no cabeçalho), digitar parte de um nome e ver projetos, specs, pendências e commits que batem, agrupados.
- **US2 (P1)** Como Alexandre, quero Enter para abrir o item: projeto na página, spec no leitor, pendência na caixa de entrada.
- **US3 (P2)** Como Alexandre, quero executar ações pela mesma caixa: Sincronizar, Briefing, Novo projeto, Trocar tema.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | qualquer tela | aperto Ctrl+K | a caixa abre com o foco no campo |
| AC-2 | a caixa aberta | digito "relat" | vejo grupos Specs, Projetos, Pendências, Commits, Ações, com o trecho que bateu destacado, até 8 por grupo |
| AC-3 | um resultado de spec selecionado | Enter | abre a página do projeto com aquela spec no leitor |
| AC-4 | a caixa | digito com erro de digitação ("relatorio" sem acento, "vivre") | ainda encontra (busca aproximada já existente) |
| AC-5 | a caixa | setas, Enter, Esc | navega, abre e fecha; Esc devolve o foco |
| AC-6 | sem internet | uso a caixa | funciona igual |
| AC-7 | celular | toco no botão de busca do cabeçalho | a caixa abre em tela cheia |

## 4. Requisitos

- **FR-001** A busca DEVE usar o índice local que o painel já mantém, sem IA e sem serviço externo.
- **FR-002** O índice DEVE incluir títulos de specs, pendências e mensagens de commit, além dos projetos.
- **NFR-001** Resultado em até 150 ms depois de parar de digitar, com o portfólio atual (31 projetos, 458 specs).

## 5. Casos de borda

- Nada encontrado: "Nada encontrado para X" e sugestão de sincronizar.
- Ctrl+K dentro de um campo de texto do próprio painel: abre a caixa mesmo assim; dentro do navegador em outra página não interfere.

## 6. Fora de escopo

- Busca dentro do texto completo das specs (só títulos e resumos nesta spec).

## 7. Critérios de sucesso

- O Alexandre chega a qualquer spec do portfólio digitando parte do título.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude; antes fazia parte da "SPEC-0014 Tema + Ctrl+K" escolhida pelo Alexandre.
