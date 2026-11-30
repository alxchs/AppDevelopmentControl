# SPEC-0018 — Mapa de dependências entre specs — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideia 6). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0018. Pontos: 5. Papel: Dependente (SPEC-0014 e SPEC-0013).
Maquete (ilustrativa): https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideia 6).

## 1. Por quê

O controle de produção de cada projeto já registra quais specs dependem de quais e quais estão impedidas. O painel não mostra essa cadeia. Para decidir a ordem da fila (METODO §26: provedoras primeiro), o Alexandre precisa ver qual spec destrava as outras.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero ver um diagrama das specs de um projeto ligadas pelas dependências.
- **US2 (P1)** Como Alexandre, quero ver em destaque a spec aberta que destrava mais pontos.
- **US3 (P2)** Como Alexandre, quero clicar numa spec do diagrama e abri-la no leitor.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | um projeto com dependências registradas | abro a aba Dependências | vejo as specs como caixas, setas de "depende de", da esquerda (provedoras) para a direita (consumidoras) |
| AC-2 | o diagrama | olho as cores | entregue = verde-azulado, espera você = âmbar, impedida = violeta tracejado, demais = neutro; nada vermelho |
| AC-3 | o diagrama | olho o rodapé | leio "Decidir/entregar SPEC-X destrava N specs (P pontos)" para a spec aberta que mais destrava |
| AC-4 | o diagrama | clico numa caixa | abre essa spec no leitor (SPEC-0013) |
| AC-5 | um projeto sem dependências registradas | abro a aba | vejo "Nenhuma dependência registrada" e a aba não quebra |
| AC-6 | dependência para spec que não existe | abro a aba | a seta aponta para uma caixa "não encontrada" e o problema é listado |
| AC-7 | uma dependência circular | abro a aba | o diagrama desenha e avisa o ciclo |

## 4. Requisitos

- **FR-001** O diagrama DEVE usar as dependências e bloqueios já importados do controle de produção.
- **FR-002** Specs entregues sem ligação com specs abertas PODEM ficar escondidas atrás de "mostrar entregues".
- **NFR-001** Desenha em até 300 ms com 150 specs (Vivere tem 131).
- **NFR-002** Sem biblioteca externa baixada em tempo de uso.

## 5. Casos de borda

- Projeto com muitas specs soltas (sem dependência): mostra só as ligadas e a contagem das soltas.
- Tela estreita: diagrama rola dentro da própria caixa, sem rolagem lateral da página.

## 6. Fora de escopo

- Editar dependências pelo painel.
- Dependências entre projetos diferentes.

## 7. Critérios de sucesso

- O Alexandre identifica em um olhar qual spec destrava mais trabalho em cada projeto.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir da ideia 6.
