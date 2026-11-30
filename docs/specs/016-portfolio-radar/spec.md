# SPEC-0016 — Radar do portfólio — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideia 3). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0016. Pontos: 3. Papel: Dependente (SPEC-0014; usa a contagem corrigida da SPEC-0015).
Maquete com dados reais de 29/11/2026: https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideia 3).

## 1. Por quê

A lista agrupada compara projetos linha a linha, mas não mostra o portfólio de uma vez. O Alexandre quer "visão abrangente": ver num relance o que está em tração, o que está pesado e parado, o que está terminando e o que está quieto.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero um gráfico em que cada projeto é uma bolha: quanto andou em 30 dias (horizontal) contra quantos pontos faltam (vertical).
- **US2 (P1)** Como Alexandre, quero quatro quadrantes com nome: Em tração, Pesado e parado, Terminando, Quieto.
- **US3 (P2)** Como Alexandre, quero que o tamanho da bolha mostre quanto espera por mim e a cor mostre a situação.
- **US4 (P2)** Como Alexandre, quero passar o mouse (ou tocar) e ver os números, e clicar para abrir a página do projeto.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | o painel | abro "Radar" | vejo uma bolha por projeto com specs ou commits nos últimos 30 dias, nos eixos e quadrantes descritos |
| AC-2 | o radar | passo o mouse ou toco numa bolha | vejo nome, commits em 30 dias, pontos pendentes, itens esperando por mim |
| AC-3 | o radar | clico numa bolha | abre a página do projeto (SPEC-0013) |
| AC-4 | qualquer tema | olho o radar | cores, linhas e textos seguem o tema; nada vermelho |
| AC-5 | projetos com valores muito diferentes (104 e 1 commit) | olho o radar | todos ficam visíveis e separados (escala que comprime valores altos) |
| AC-6 | projetos sem specs e sem commits em 30 dias | olho o radar | ficam fora do gráfico, com a contagem "N projetos quietos fora do radar" |
| AC-7 | leitor de tela | foco no radar | existe uma tabela equivalente com os mesmos números |

## 4. Requisitos

- **FR-001** O radar DEVE usar só dados que o painel já tem (commits em 30 dias, pontos pendentes, itens esperando, situação).
- **FR-002** Os limites dos quadrantes DEVEM ser mostrados e documentados (padrão: 10 commits e 40 pontos).
- **FR-003** A situação "bloqueado" usada na cor DEVE separar "espera você" de "impedido de verdade".
- **NFR-001** Desenha em até 100 ms com 50 projetos.
- **NFR-002** Sem biblioteca de gráficos externa.

## 5. Casos de borda

- Bolhas sobrepostas: nomes só nas maiores; o resto no passar do mouse.
- Portfólio sem nenhum projeto ativo: mensagem no lugar do gráfico.

## 6. Fora de escopo

- Evolução do radar ao longo do tempo (animação entre datas).

## 7. Critérios de sucesso

- O Alexandre aponta, sem ler a lista, quais projetos estão pesados e parados.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir da ideia 3.
