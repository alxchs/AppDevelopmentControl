# SPEC-0021 — Levantamento de sinais de ligação (07/12/2026)

Medido pela Claude, somente leitura, sobre os 33 projetos do portfólio (worktree do próprio painel fora). Estado: **CONFIRMED** para contagens (comando abaixo); **INFERRED** para "isto é ruído / isto é dependência real" (nenhum par foi validado pelo Alexandre; ele valida usando a tela, AC-25).

Reproduzir (pasta temporária, nunca no repositório dos projetos):
`node evidencia/levantamento.mjs <projects.json> <saida.json>` e `node evidencia/classificar.mjs <pasta-com-os-dois-json>`.
Limites do script: profundidade 6, arquivos de texto até 400 KB, pastas de dependências e build ignoradas, 6954 arquivos lidos, 35 s.

## Resultado

| Sinal | Ocorrências | Pares distintos | Leitura |
|---|---|---|---|
| Referência de projeto (`ProjectReference`) que sai do próprio projeto | **0** de 44 | 0 | todas internas (`..\..\src`); nenhuma cruza para outro projeto |
| Dependência local de pacotes (`file:`/`link:`) | 0 | 0 | nenhuma |
| Submódulo git | 41 | 0 entre projetos | todas de terceiros (só o `winmerge`) |
| Remoto git igual entre dois projetos | 0 | 0 | 20 remotos, todos distintos |
| Remoto `upstream` | 1 | 0 entre projetos | `KyraFiles` vem de um projeto de terceiros |
| **Caminho completo de outro projeto** | 34 arquivos | **10** | 8 pares só em documentos; 2 também em script/configuração (`OneToOneSupport`→`electron-fixo`, `Antigravity`→`XtrctImgTreat`) |
| **Nome de outro projeto em documento principal** | 22 arquivos | **15** | muito ruidoso (abaixo) |

## Ruído medido nas menções por nome

- `Antigravity` é citado por **7** projetos (é o nome de uma ferramenta, não um projeto de que eles dependem).
- `relatorios` (palavra comum) é citado por 2; em `Vivere` a menção vem de uma pasta chamada "Relatorios" dentro do código, não do projeto `relatorios` (falso positivo provável).
- `OneToOneSupport` por 2, os demais por 1.

## Pares com caminho (os 10)

AgyPool→Antigravity · Antigravity→XtrctImgTreat · Antigravity→OneToOneSupport · DevToolchain→KillTask · DevToolchain→SmartDockGroups · KyraFiles→KyraDB · KyraFiles→electron-fixo · OneToOneSupport→electron-fixo (14 documentos + 1 script/configuração: a regra "Electron só o de electron-fixo") · OneToOneSupport→ai-orchestrator-kit · PDFReader→KillTask.

## Consequências para a spec

1. Referências de construção entre projetos não existem hoje; a detecção delas é obrigatória (vão existir), mas **o sinal de hoje é textual**.
2. Por isso o eixo da tela é o **nível de prova**, e a menção por nome fica **escondida por padrão** (AC-5, AC-19).
3. Ferramenta citada por muitos projetos precisa de **agrupamento** (AC-18) e de **silenciar** (AC-17).
4. Um caso de "Veio de" por renomeação (`KillTask`, remoto `Assistent`) existe, mas é um só: fora de escopo (seção 6 da spec).
5. Achado fora do escopo: a listagem de projetos do painel tem a cópia de trabalho `AppDevelopmentControl-spec-004-filtros-facetados` como projeto e **não tem** o `AppDevelopmentControl` principal (campo `parent_project` vazio para todos). Registrado como DISCOVERY; a detecção precisa tratar cópia como principal (FR-013).
