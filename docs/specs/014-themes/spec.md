# SPEC-0014 — Temas claros e escuros com troca na hora — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo e tema padrão escolhidos pelo Alexandre em 29/11/2026.
ID: SPEC-0014. Pontos: 5. Papel: Fundação (todas as telas novas das SPEC-0013, 0015 a 0019 usam estes temas).
Prévia das paletas: https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (botões de tema no topo).

## 1. Por quê

O painel só tem um visual escuro fixo. O Alexandre escolheu "Oceano profundo" como padrão e pediu, literalmente: "gostaria de poder trocar o tema na hora, inclusive com pelo menos 3 opções claras também". As telas novas (página do projeto, leitor de specs, radar) precisam nascer já respeitando o tema; por isso esta spec vem primeiro.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero escolher entre 6 temas (3 escuros, 3 claros) e ver a troca na hora, sem recarregar a página.
- **US2 (P1)** Como Alexandre, quero que o painel abra com o último tema que escolhi naquele aparelho (computador ou celular na LAN).
- **US3 (P2)** Como Alexandre, quero que todas as partes do painel (lista, gaveta, Painel Completo, Novo projeto, avisos) mudem juntas, sem pedaço escuro num tema claro.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | o painel aberto pela primeira vez num aparelho | carrega | usa o tema Oceano profundo |
| AC-2 | o painel aberto | abro o seletor de tema | vejo 6 opções, agrupadas em "Escuros" (Oceano profundo, Meia-noite índigo, Grafite e ciano) e "Claros" (Névoa, Gelo e menta, Linho), cada uma com amostra das cores |
| AC-3 | qualquer tema ativo | escolho outro | a página inteira troca em até 100 ms, sem recarregar, sem perder busca, filtro, rolagem nem gaveta aberta |
| AC-4 | escolhi Linho e fechei o navegador | reabro o painel no mesmo aparelho | abre em Linho, sem piscar o tema padrão antes |
| AC-5 | um tema claro ativo | abro a gaveta, o Painel Completo (4 abas), Novo projeto e um aviso | nenhum fundo escuro sobra e nenhum texto fica ilegível |
| AC-6 | qualquer um dos 6 temas | meço o contraste de texto normal, texto secundário, âmbar de "precisa de você" e acento sobre o fundo e a superfície | todos ficam em 4,5:1 ou mais |
| AC-7 | qualquer tema | procuro vermelho em qualquer cor do tema | não existe; erro e impedido usam violeta, atenção usa âmbar |
| AC-8 | só teclado | Tab até o botão de tema, Enter, setas, Enter | troco de tema; Esc fecha o seletor e o foco volta ao botão |

## 4. Requisitos

- **FR-001** O sistema DEVE oferecer 6 temas com nomes em português: Oceano profundo (padrão), Meia-noite índigo, Grafite e ciano, Névoa, Gelo e menta, Linho.
- **FR-002** O seletor DEVE ficar no cabeçalho, como um botão discreto que abre a lista dos temas com amostras.
- **FR-003** A escolha DEVE ser guardada no próprio aparelho e aplicada antes da primeira pintura da página.
- **FR-004** Todas as cores do painel DEVEM vir do tema ativo, inclusive as telas antigas (modais, Pipeline, Tabela, avisos, barras de rolagem).
- **FR-005** Cada tema DEVE ter os papéis de cor: fundo, superfície, superfície 2, linha, texto, texto secundário, apagado, acento, texto sobre acento, entregue, precisa de você, impedido/erro (violeta), informação.
- **NFR-001** Troca de tema em até 100 ms medidos no navegador (`performance.now()` antes e depois da troca e do próximo quadro).
- **NFR-002** Contraste mínimo 4,5:1 nos pares do AC-6, verificado por teste automático.
- **NFR-003** Sem regressão de desempenho em relação à `main` (tempo até a lista aparecer e memória da aba, mesmo script da SPEC-0012).
- **NFR-004** Continua 100% offline, sem fonte ou script de fora.

## 5. Casos de borda

- Armazenamento do navegador bloqueado ou vazio: usa Oceano profundo e não quebra.
- Valor guardado que não existe mais (tema renomeado): volta ao padrão.
- Celular estreito: o seletor cabe na tela e não cria rolagem lateral.
- "Reduzir movimento" ligado: a troca não anima.

## 6. Fora de escopo

- Tema automático pelo claro/escuro do sistema operacional (pode virar spec futura).
- Editor de cores ou tema personalizado.
- Guardar o tema no servidor (cada aparelho tem o seu).

## 7. Critérios de sucesso

- O Alexandre troca entre os 6 temas pelo cabeçalho e todas as telas acompanham.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir da escolha do Alexandre (tema Oceano profundo e pedido de 3 temas claros).
