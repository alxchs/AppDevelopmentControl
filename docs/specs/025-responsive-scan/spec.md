# SPEC-0025 — Painel responde durante a varredura

Status: APROVADA (Alexandre, 18/12/2026: "sim"), com as três decisões da seção 7.
ID: SPEC-0025. Pontos: 5 (provisório). Papel: Dependente (SPEC-0024, que mexe nas mesmas partes).
Fonte da verdade do **comportamento**. Sem tecnologia, arquivo, função ou rota aqui: isso é do `plan.md`.

## 1. Por quê

Pedido do Alexandre (18/12/2026): "faça a spec do travamento".

Enquanto varre os projetos, o painel não atende nenhum pedido: a tela não abre, não navega e não grava. A varredura acontece ao iniciar, a cada 10 minutos e no botão "Sincronizar".

Medido em 18/12/2026, neste computador, sempre com a máquina ocupada:

| Medição | Valor |
|---|---|
| Espera de um pedido feito durante a varredura (versão 1.8.1) | 83 s |
| Duração da varredura (versão 1.8.1) | 92 s |
| Duração da varredura (versão 1.8.2), três rodadas | 365 s, 148 s e 74 s |

Com 74 s a cada 10 minutos, o painel fica parado cerca de 12% do tempo; nas rodadas mais lentas, muito mais.

## 2. Histórias de usuário

- **US1 (P1)** Como Alexandre, quero usar o painel enquanto ele varre: abrir, navegar, buscar e gravar.
- **US2 (P1)** Como Alexandre, quero saber que há uma varredura em andamento e de quando são os dados que estou vendo.
- **US3 (P1)** Como Alexandre, quero que o que eu escrever durante a varredura não se perca.
- **US4 (P2)** Como Alexandre, quero que a publicação não acuse falha só porque o painel está varrendo.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | uma varredura em andamento, disparada ao iniciar, pelo relógio ou pelo botão | o painel é consultado sobre a própria situação | responde em até 1 s |
| AC-2 | uma varredura em andamento | abro a lista, a página de um projeto ou faço uma busca | responde em até 2 s com os dados da última varredura completa |
| AC-3 | uma varredura em andamento | olho a tela | vejo "Sincronizando", há quanto tempo, e a data e hora dos dados mostrados; ao terminar, a lista se atualiza sem recarregar a página |
| AC-4 | uma varredura em andamento | olho os totais e a lista | vejo o conjunto anterior inteiro; nenhum projeto some, aparece pela metade ou mistura número novo com velho |
| AC-5 | uma varredura em andamento | escrevo um propósito, marco uma pendência, registro uma pasta ou gravo uma ligação | a gravação é aceita na hora e continua lá depois que a varredura termina |
| AC-6 | uma varredura em andamento | clico em "Sincronizar" | não começa uma segunda; o painel diz que já há uma em andamento e avisa quando ela terminar, sem anunciar conclusão antes da hora |
| AC-7 | o painel iniciado pela primeira vez, sem dados | abro a tela | ela abre e diz que a primeira sincronização está em andamento, em vez de mostrar "nenhum projeto" |
| AC-8 | um projeto cuja leitura falha ou não termina | o painel varre | a varredura termina, os outros projetos são atualizados, esse mantém os dados anteriores e o painel diz qual foi e por quê |
| AC-9 | a varredura inteira falha | olho o painel | os dados anteriores continuam disponíveis e o erro aparece na tela |
| AC-10 | o painel é reiniciado ou desligado no meio de uma varredura | ele volta | os dados da última varredura completa estão intactos e nenhum processo da varredura antiga continua rodando |
| AC-11 | o painel acabou de subir e está na primeira varredura | publico | a publicação termina com sucesso, informando a versão no ar |

## 4. Requisitos

- **FR-001** O painel DEVE continuar atendendo durante qualquer varredura, seja qual for o disparo.
- **FR-002** Durante a varredura, o que é mostrado DEVE vir inteiro da última varredura completa; os dados novos entram todos de uma vez, ao terminar.
- **FR-003** Gravações feitas pelo usuário durante a varredura NÃO DEVEM ser perdidas nem desfeitas por ela.
- **FR-004** DEVE haver no máximo uma varredura por vez.
- **FR-005** A leitura de um projeto DEVE ter limite de tempo; estourar o limite não derruba a varredura.
- **FR-006** A varredura DEVE continuar somente leitura nos projetos monitorados.
- **FR-007** Nada DEVE abrir janela nem tirar o foco.
- **NFR-001** Os tempos de AC-1 e AC-2 são medidos durante uma varredura real, com o mesmo script antes e depois, incluindo o pior tempo observado, não só a mediana.
- **NFR-002** A varredura fica no máximo **25%** mais demorada que a atual, medida no mesmo computador, alternando versão atual e nova, com todas as rodadas registradas.
- **NFR-003** O pico de memória do painel cresce no máximo **100 MB**; uso de processador e memória são medidos antes e depois.

## 5. Casos de borda

- Pedido de sincronização chegando no instante em que outra termina.
- Pasta base desconectada no meio da varredura.
- Projeto registrado à mão durante a varredura: aparece na hora e não some quando ela termina.
- Varredura mais longa que o intervalo de 10 minutos: a seguinte não se acumula.
- Busca de sugestões de ligação, que hoje começa ao fim de cada varredura: também não pode parar o painel.

## 6. Fora de escopo

- Deixar a varredura em si mais rápida.
- Mudar o intervalo entre varreduras.
- Mostrar dados projeto a projeto enquanto a varredura roda.
- Os dados por pasta paralela (SPEC-0024).

## 7. Decisões confirmadas na aprovação

1. **Os números mudam de uma vez, ao fim da varredura**, e não projeto a projeto. Evita totais que misturam o velho com o novo.
2. **O intervalo continua em 10 minutos.**
3. **Esta spec vem antes da SPEC-0022** na fila, por ser de desempenho (METODO §26). As duas esperam a SPEC-0024.

## 8. Ligações com outras specs

- **SPEC-0024:** mexe na mesma varredura; esta começa depois que ela entrar na `main`.
- **SPEC-0022:** prevê nova varredura ao salvar as pastas; com esta entregue, essa varredura também não para o painel.
- **SPEC-0021:** a regra de não começar uma segunda busca e a de não derrubar a varredura continuam valendo.
