# Validação no Portfólio Real (AC-19) — SPEC-0021

**Data:** 09/12/2026  
**Escopo:** `c:\desenv\utils` (**ESTRITAMENTE SOMENTE LEITURA**).

> **AVISO (SOMENTE LEITURA):** O motor foi executado sobre `c:\desenv\utils` usando exclusivamente um banco SQLite temporário em `%TEMP%\agy\<GUID>\desenv\utils\AppDevelopmentControl\real-perf.db` (apagado ao fim). **Nenhum arquivo de nenhum projeto real foi criado, modificado ou removido**, e o banco oficial do servidor não foi tocado.

---

## 1. Comando Executado

```powershell
node tools/perf/spec21-search.mjs --real "c:\desenv\utils"
```

---

## 2. Resumo do Resultado (AC-19)

| Métrica | Padrão (`show_name_mentions = false`) | Com nomes (`show_name_mentions = true`) |
|---|---|---|
| Cartões visíveis na tela | **14** | **23** (22 individuais + 1 `common_tool`) |
| Pares totais representados | **14** | **30** |
| `confirmed_in_code` | **6** | **6** |
| `cited_in_doc` | **8** | **8** |
| `name_only` visíveis | **0** | **16** (7 dentro de `common_tool` + 9 individuais) |
| `name_only` escondidos | **16** | **0** |
| Cartões `common_tool` | **0** (ver nota abaixo) | **1** (`Antigravity`, **8** origens) |
| Arquivos lidos / pulados | 7.151 lidos · 18 > 400 KB · 246 pastas · 354 links · 0 erros | (mesma base) |
| Tempo `GET /api/link-suggestions` | **39,51 ms** | — |

### Verificação dos critérios do AC-19

1. **Poucos cartões úteis no padrão:** **CONFIRMADO** — apenas **14** cartões no padrão (contra 30 pares totais quando incluídas menções por nome).
2. **Zero cartões de "Só o nome" antes de pedir:** **CONFIRMADO** — `byLevel.name_only === 0` e `hiddenNameMentionsCount === 16` no padrão (`show_name_mentions = false`).
3. **Ferramenta comum agrupada (e observação real):**
   - Quando `show_name_mentions = true`, **`Antigravity` é agrupado automaticamente em 1 único cartão `common_tool`** reunindo **8 origens** (`AgyPool`, `ai-orchestrator-kit`, `AppDevelopmentControl-spec-0021`, `fast-fix`, `IEQ`, `LG-TV-WEBOS`, `OneToOneSupport`, `Vivere`).
   - Quando `show_name_mentions = false` (padrão), **7** dessas 8 origens são apenas menções por nome (`name_only`, escondidas) e somente **`AgyPool -> Antigravity`** tem caminho completo (`cited_in_doc`). Como o agrupamento (D-7 passo 5) conta origens **visíveis** (`>= 5`), no padrão `Antigravity` aparece apenas como 1 cartão comum (`AgyPool -> Antigravity`), sem ruído.

---

## 3. Comparação com `levantamento.md` (07/12/2026)

| Dimensão | `levantamento.md` (07/12/2026) | Motor atual (`--real`, 09/12/2026) | Explicação da diferença |
|---|---|---|---|
| Projetos examinados | 33 (worktrees do painel fora) | 37 escaneadas → **34 canônicos** buscados | Inclui `AppDevelopmentControl-spec-0021` (como canônico do grupo porque o principal `AppDevelopmentControl` é ignorado pelo `scanner.js`) e worktrees recentes. |
| Arquivos lidos | 6.954 | **7.151** | Arquivos adicionados entre 07/12 e 09/12 (ex.: SPEC-0020/0021) e `AppDevelopmentControl-spec-0021` incluído. |
| Manifestos entre projetos | 0 (`ProjectReference` 0/44, `file:` 0, submódulo 0 entre projetos) | **0** | Mesmo comportamento: todas as referências de build seguem internas ou de terceiros (`winmerge`). |
| Remoto git compartilhado | 0 | **0** | Nenhuma colisão de remoto entre grupos distintos. |
| Caminho completo em código/config (`confirmed_in_code`) | **2** pares (`OneToOneSupport→electron-fixo`, `Antigravity→XtrctImgTreat`) | **6** pares | Os **2 originais** + **4 novos** vindos de `AppDevelopmentControl-spec-0021` (`→ PDFReader`, `→ Vivere`, `→ KillTask`, `→ KyraFiles`, presentes em `test/test_all.mjs` e `test/test_production_v2.mjs` desta branch). |
| Caminho completo em documento (`cited_in_doc`) | **8** pares | **8** pares (idênticos) | Mesmos 8 pares do levantamento (`AgyPool→Antigravity`, `PDFReader→KillTask`, `DevToolchain→KillTask`, `Antigravity→OneToOneSupport`, `DevToolchain→SmartDockGroups`, `KyraFiles→electron-fixo`, `KyraFiles→KyraDB`, `OneToOneSupport→ai-orchestrator-kit`). |
| Só o nome em doc principal (`name_only`) | **15** pares | **16** pares (escondidos por padrão) | Inclui as citações novas em `STATUS.md` de `AppDevelopmentControl-spec-0021`; palavra comum (`relatorios`) e prefixos curtos continuam filtrados. |

---

## 4. Lista Completa dos Pares Detectados (Saída Real)

### Padrão (`show_name_mentions = false` — 14 cartões)

| # | Origem | Alvo | Nível | Arquivos | 1º arquivo encontrado |
|---|---|---|---|---|---|
| 1 | `OneToOneSupport` | `electron-fixo` | `confirmed_in_code` | 15 | `tests/electron-bin.test.ts` |
| 2 | `Antigravity` | `XtrctImgTreat` | `confirmed_in_code` | 8 | `DashBoardACC/discovery-out/report-extensao-contaI.json` |
| 3 | `AppDevelopmentControl-spec-0021` | `PDFReader` | `confirmed_in_code` | 4 | `test/test_production_v2.mjs` |
| 4 | `AppDevelopmentControl-spec-0021` | `Vivere` | `confirmed_in_code` | 4 | `test/test_all.mjs` |
| 5 | `AppDevelopmentControl-spec-0021` | `KillTask` | `confirmed_in_code` | 2 | `test/test_all.mjs` |
| 6 | `AppDevelopmentControl-spec-0021` | `KyraFiles` | `confirmed_in_code` | 1 | `test/test_all.mjs` |
| 7 | `AgyPool` | `Antigravity` | `cited_in_doc` | 5 | `DECISIONS.md` |
| 8 | `PDFReader` | `KillTask` | `cited_in_doc` | 4 | `docs/specs/007-visual-killtask-correcoes/plan.md` |
| 9 | `DevToolchain` | `KillTask` | `cited_in_doc` | 2 | `docs/specs/001-padronizacao-temporarios-compilador/plan.md` |
| 10 | `Antigravity` | `OneToOneSupport` | `cited_in_doc` | 1 | `DashBoardACC/discovery-out/07-descoberta-endpoints-v5-teste.md` |
| 11 | `DevToolchain` | `SmartDockGroups` | `cited_in_doc` | 1 | `STATUS.md` |
| 12 | `KyraFiles` | `electron-fixo` | `cited_in_doc` | 1 | `docs/agents/handoffs/2026-11-06_1900_claude_passagem-para-outra-maquina.md` |
| 13 | `KyraFiles` | `KyraDB` | `cited_in_doc` | 1 | `docs/agents/FILA-KYRAFILES.md` |
| 14 | `OneToOneSupport` | `ai-orchestrator-kit` | `cited_in_doc` | 1 | `docs/CHEFE.md` |

### Adicionais quando `show_name_mentions = true` (+16 pares `name_only` → +9 cartões)

- **Cartão agrupado `common_tool` → `Antigravity` (8 origens):** `AgyPool` (`cited_in_doc`), `ai-orchestrator-kit`, `AppDevelopmentControl-spec-0021`, `fast-fix`, `IEQ`, `LG-TV-WEBOS`, `OneToOneSupport`, `Vivere`.
- **9 cartões individuais `name_only`:**
  - `AgyPool → OneToOneSupport` (2 arquivos, `DECISIONS.md`)
  - `AAAD-2.8.5 → CarStream` (1 arquivo, `README.md`)
  - `AAAD-2.8.5 → Fermata` (1 arquivo, `README.md`)
  - `ai-orchestrator-kit → OneToOneSupport` (1 arquivo, `README.md`)
  - `AppDevelopmentControl-spec-0021 → DevToolchain` (1 arquivo, `STATUS.md`)
  - `AppDevelopmentControl-spec-0021 → FolderOrganAIzer` (1 arquivo, `STATUS.md`)
  - `AppDevelopmentControl-spec-0021 → OneToOneSupport` (1 arquivo, `STATUS.md`)
  - `AppDevelopmentControl-spec-0021 → SmartDockGroups` (1 arquivo, `STATUS.md`)
  - `Kyra Solar Control → Vivere` (1 arquivo, `STATUS.md`)
