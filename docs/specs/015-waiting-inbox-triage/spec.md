# SPEC-0015 — Caixa de entrada "Esperando você" com triagem — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideia 7). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0015. Pontos: 5. Papel: Dependente (SPEC-0014 e SPEC-0013).
Maquete: https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideia 7).

## 1. Por quê

"Esperando você" mostra 20 itens, e vários são o título-modelo "PENDING DECISION (Dúvidas que o executor encontrar...)" sem decisão real dentro. Isso infla a contagem e marca projetos terminados como bloqueados (o PDFReader tem 27 de 27 specs entregues e aparece como bloqueado). O Alexandre não consegue separar o que é dele de verdade.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero que títulos-modelo vazios não contem como pendência.
- **US2 (P1)** Como Alexandre, quero uma caixa de entrada: lista à esquerda, e à direita o trecho real do arquivo, o que preciso fazer, o que destrava e há quanto tempo está parado.
- **US3 (P2)** Como Alexandre, quero marcar um item como "visto" (sai do topo, continua contando) ou "não é pendência" (sai da contagem), e que isso fique guardado após nova sincronização.
- **US4 (P2)** Como Alexandre, quero desfazer essas marcações.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | um `DECISIONS.md` com o título "PENDING DECISION" seguido só do texto-modelo, sem decisão escrita | sincronizo | esse título não vira pendência |
| AC-2 | um `PENDING DECISION` com conteúdo real abaixo | sincronizo | vira pendência, com o trecho real |
| AC-3 | a caixa de entrada | clico num item | vejo projeto, arquivo e linha, trecho, dono, "o que você precisa fazer", "destrava" (quando o texto disser) e dias parado |
| AC-4 | um item | marco "não é pendência" e sincronizo de novo | ele não volta e a contagem do cabeçalho cai |
| AC-5 | um item marcado | abro "Marcados" e desfaço | ele volta para a lista |
| AC-6 | um item cujo texto mudou no arquivo depois da marcação | sincronizo | ele volta como novo (a marcação vale para aquele texto) |
| AC-7 | só teclado | J/K, Enter, V (visto), N (não é pendência), U (desfazer) | funciona com foco visível |
| AC-8 | a página do projeto (SPEC-0013) | abro a aba Esperando você | vejo só os itens daquele projeto, com as mesmas ações |

## 4. Requisitos

- **FR-001** A detecção DEVE ignorar títulos de pendência sem conteúdo próprio (só texto-modelo ou vazio).
- **FR-002** Cada item DEVE guardar arquivo, linha, trecho, data em que foi visto pela primeira vez e uma impressão digital do texto.
- **FR-003** "Visto" e "não é pendência" DEVEM ficar gravados no banco e sobreviver a novas sincronizações enquanto o texto não mudar.
- **FR-004** A contagem do cabeçalho, a frase-resumo e a situação "bloqueado" DEVEM ignorar itens marcados "não é pendência".
- **NFR-001** Sincronização completa no máximo 10% mais lenta que na `main` (mesmo script).

## 5. Casos de borda

- Mesmo texto em dois worktrees do mesmo projeto: um item só.
- Arquivo apagado: itens daquele arquivo somem na próxima sincronização; marcações órfãs ficam guardadas, sem aparecer.
- Acesso pela LAN: qualquer aparelho na rede pode marcar (igual ao propósito editável hoje); registrar quem marcou não é exigido.

## 6. Fora de escopo

- Responder a pendência pelo painel (escrever no arquivo do projeto).
- Avisos por Telegram.

## 7. Critérios de sucesso

- Depois de sincronizar, "Esperando você" só lista decisões com texto real, e o PDFReader deixa de aparecer como bloqueado se não houver pendência real.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir da ideia 7; absorve a DISCOVERY de pendências falsas registrada na SPEC-0012.
