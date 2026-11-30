# SPEC-0017 — Calendário de atividade e linha do tempo das specs — SPEC

Status: APROVADA (Claude, 29/11/2026). Escopo escolhido pelo Alexandre em 29/11/2026 (ideia 5). `plan.md` e `tasks.md` pendentes.
ID: SPEC-0017. Pontos: 8. Papel: Dependente (SPEC-0014 e SPEC-0013).
Maquete (ilustrativa): https://claude.ai/artifact/5HFzDWdZWjDfuuiukMVqdZ (ideia 5).

## 1. Por quê

O painel mostra quanto um projeto andou em 7 e 30 dias, mas não o ritmo ao longo das semanas nem quanto tempo cada spec levou. O Alexandre não vê constância, abandono nem specs que ficaram semanas em validação.

## 2. Histórias de usuário (por prioridade)

- **US1 (P1)** Como Alexandre, quero ver, por projeto, um calendário de quadradinhos com os commits de cada dia das últimas 26 semanas.
- **US2 (P1)** Como Alexandre, quero ver cada spec do projeto como uma barra do início até a entrega (ou até hoje, se aberta), colorida pela situação.
- **US3 (P2)** Como Alexandre, quero um calendário do portfólio inteiro, somando todos os projetos.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | um projeto com git | abro a aba Linha do tempo | vejo 26 semanas × 7 dias, com intensidade proporcional aos commits e o número no passar do mouse |
| AC-2 | a mesma aba | olho abaixo do calendário | vejo uma barra por spec com início, fim e duração em dias, da mais recente para a mais antiga |
| AC-3 | uma spec sem eventos de início | olho a linha do tempo | ela aparece em "sem datas registradas", não com data inventada |
| AC-4 | uma spec em validação há mais de 7 dias | olho a barra | ela tem destaque âmbar e o texto "em validação há N dias" |
| AC-5 | a tela inicial | abro "Linha do tempo" no menu | vejo o calendário somado do portfólio |
| AC-6 | commits feitos hoje | sincronizo | aparecem no quadradinho de hoje |

## 4. Requisitos

- **FR-001** A sincronização DEVE guardar a contagem de commits por dia de cada projeto (pelo menos 26 semanas).
- **FR-002** Início e fim das specs DEVEM vir dos eventos de produção registrados; sem evento, a data é "desconhecida".
- **FR-003** Worktrees do mesmo repositório NÃO DEVEM contar o mesmo commit duas vezes.
- **NFR-001** Sincronização completa no máximo 10% mais lenta que na `main` (mesmo script de `tools/perf`).
- **NFR-002** Desenho do calendário em até 100 ms.

## 5. Casos de borda

- Projeto sem git: calendário vazio com aviso.
- Fuso horário: o dia é o de São Paulo.
- Commit com data no futuro ou muito antiga: ignorado no calendário.

## 6. Fora de escopo

- Previsão de entrega.
- Horas trabalhadas (só pontos; horas não são inventadas, METODO §25).

## 7. Critérios de sucesso

- O Alexandre vê quais projetos têm ritmo constante e quais specs ficaram paradas em validação.

## 8. Pontos em aberto

- Nenhum.

## 9. Histórico

- 29/11/2026 — criada pela Claude a partir da ideia 5.
