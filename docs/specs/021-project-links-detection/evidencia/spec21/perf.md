# Medição de Desempenho (T11) — SPEC-0021

**Data:** 09/12/2026  
**Ambiente:** Windows (`win32`), Node.js `v26.13.1`, Chrome headless (`cdp.mjs`, sem janela visível e sem roubo de foco), branch `agy/spec-0021-impl` (base `71d0f73`).  
**Script:** `tools/perf/spec21-search.mjs` (modos `--baseline`, `--walk`, `--walk <dir>`, `--fixture-nfr`, `--scale`, `--real`).

---

## 1. Resumo Executivo (Alvos vs. Medido)

| Requisito | Alvo | Cenário Medido | Valor Medido | Situação |
|---|---|---|---|---|
| **NFR-001** | Busca incremental ≤ **10%** da varredura | Fixture 30 projetos (`--fixture-nfr`) | **1,83%** (mediana **314,60 ms** vs varredura **17.182,90 ms**; fria **4,39%**) | **PASSA** na fixture |
| **NFR-001** | Busca incremental ≤ **10%** da varredura | Portfólio real `c:\desenv\utils` (`--real`, somente leitura) | **18,78%** (mediana **5.368,84 ms** vs varredura **28.587,25 ms**; fria **58,78%** / **16.802,29 ms**) | **NÃO PASSA — ITEM ABERTO** |
| **NFR-002** | Tela Sugestões abrir em ≤ **300 ms** (100 projetos, 500 sugestões) | `GET /api/link-suggestions` (`--scale`, 306,9 KB) | Mediana **18,85 ms** (fria **51,14 ms**, máx quente **34,49 ms**) | **PASSA** (API) |
| **NFR-002** | Tela Sugestões abrir em ≤ **300 ms** (100 projetos, 500 sugestões) | Troca de rota `#/` → `#/links` (Chrome headless, 370 cartões = 500 sugestões) | Mediana **249,90 ms** (`368,20 / 249,90 / 79,20 ms`; 1ª troca > 300 ms) | **PARCIAL — ITEM ABERTO** (1ª troca **368,20 ms**) |
| **NFR-002** | Tela Sugestões abrir em ≤ **300 ms** (100 projetos, 500 sugestões) | Carga fria completa `/?_cold=1#/links` (Chrome headless) | **656,29 ms** (in-page **647,20 ms**) | **NÃO PASSA — ITEM ABERTO** |
| **NFR-003** | "Procurar de novo neste projeto" ≤ **3 s** em projeto típico | Fixture 30 projetos (`ProjPerf01`, 12 arquivos) | **44,22 ms** direto · **76,51 ms** via HTTP `POST /api/link-suggestions/rescan` | **PASSA** |
| **NFR-003** | "Procurar de novo neste projeto" ≤ **3 s** em projeto típico | Portfólio real, projeto típico (`Kyra Solar Control`, 36 arquivos) | **94,33 ms** direto · **112,32 ms** via HTTP `POST /api/link-suggestions/rescan` | **PASSA** |
| **NFR-003** (borda extrema) | Projeto maior do portfólio (fora do tamanho típico) | Portfólio real, `winmerge` (2.887 arquivos) | **5.446,55 ms** direto (`onlyProject`) | **Acima de 3 s — ITEM ABERTO (caso extremo)** |

---

## 2. Repetição dos Comandos do T0 (`--baseline` e `--walk`)

### Comandos

```powershell
node tools/perf/spec21-search.mjs --baseline
node tools/perf/spec21-search.mjs --walk
node tools/perf/spec21-search.mjs --walk "c:\desenv\utils"
```

### Saídas reais

```json
{"mode":"baseline","projects":30,"ms":16816.56}
{"mode":"walk-fixture","files":360,"dirs":60,"skippedLarge":0,"projects":30,"ms":27.02}
{"mode":"walk-target","target":"c:\\desenv\\utils","files":13862,"dirs":6257,"skippedLarge":27,"projects":52,"ms":2225.07}
```

Comparação com T0 (`baseline.md`, 08/12/2026):
- `--baseline` (30 projetos em `%TEMP%`): `30.966,80 ms` (T0) → `16.816,56 ms` (T11).
- `--walk` (fixture): `22,16 ms` (T0) → `27,02 ms` (T11).
- `--walk "c:\desenv\utils"` (somente leitura): `3.783,26 ms` / 16.709 arquivos / 55 pastas (T0) → `2.225,07 ms` / 13.862 arquivos / 52 pastas (T11; diferença reflete remoção/alteração de pastas em `c:\desenv\utils` entre 08/12 e 09/12).

---

## 3. Fixture de 30 Projetos — NFR-001 e NFR-003 (`--fixture-nfr`)

### Comando

```powershell
node tools/perf/spec21-search.mjs --fixture-nfr
```

### Saída real

```json
{
  "mode": "fixture-nfr",
  "projects": 30,
  "scanMs": 17182.9,
  "coldSearchMs": 755.07,
  "coldPctOfScan": 4.39,
  "coldStats": {
    "projectsScanned": 30,
    "filesRead": 360,
    "filesCached": 0,
    "skippedLarge": 0,
    "skippedDirs": 30,
    "skippedLinks": 0,
    "errors": 0,
    "fullRescan": true,
    "durationMs": 753.51
  },
  "warmRunsMs": [
    292.21,
    314.6,
    350.28
  ],
  "warmMedianMs": 314.6,
  "warmPctOfScan": 1.83,
  "warmStats": {
    "projectsScanned": 30,
    "filesRead": 0,
    "filesCached": 360,
    "skippedLarge": 0,
    "skippedDirs": 30,
    "skippedLinks": 0,
    "errors": 0,
    "fullRescan": false,
    "durationMs": 349.08
  },
  "rescanProject": "ProjPerf01",
  "rescanDirectMs": 44.22,
  "rescanDirectFilesRead": 12,
  "rescanHttpStatus": 200,
  "rescanHttpMs": 76.51,
  "rescanHttpFilesRead": 12,
  "nfr001Pass": true,
  "nfr003Pass": true
}
```

---

## 4. Escala: 100 Projetos e 500 Sugestões — NFR-002 (`--scale`)

Nota de modelagem da fixture: com 100 projetos e o limite `COMMON_TOOL_MIN_ORIGINS = 5`, o máximo de pares sem agrupamento é 400 (100 × 4). Para representar **500 sugestões** reais em **100 projetos**, a fixture semeou 90 alvos com 4 origens cada (360 cartões individuais) + 10 alvos com 14 origens cada (10 cartões `common_tool` agrupando 140 pares), totalizando **500 sugestões distintas** e **370 cartões renderizados** na seção `#ux-lk-suggestions` (payload HTTP de **306.915 bytes**).

### Comando

```powershell
node tools/perf/spec21-search.mjs --scale
```

### Saída real

```json
{
  "mode": "scale",
  "projects": 100,
  "pairsSeeded": 500,
  "payload": {
    "status": 200,
    "bytes": 306915,
    "renderedCards": 370,
    "totalPairs": 500,
    "commonToolCards": 10
  },
  "apiColdMs": 51.14,
  "apiWarmRunsMs": [
    16.9,
    18.85,
    34.49,
    13.92,
    19.82
  ],
  "apiWarmMedianMs": 18.85,
  "apiWarmMaxMs": 34.49,
  "routeSwitchRunsMs": [
    368.2,
    249.9,
    79.2
  ],
  "routeSwitchMedianMs": 249.9,
  "coldPageLoadMs": 656.29,
  "coldNavInPageMs": 647.2,
  "domCardsRendered": 370,
  "domBadge": "370 sugestões pendentes",
  "browserErrors": [],
  "nfr002ApiPass": true,
  "nfr002ScreenSwitchPass": true,
  "nfr002ColdPagePass": false
}
```

---

## 5. Portfólio Real `c:\desenv\utils` (SOMENTE LEITURA) — NFR-001, NFR-003 e AC-24

> **AVISO (SOMENTE LEITURA):** A medição sobre `c:\desenv\utils` usou um banco SQLite temporário em `%TEMP%\agy\<GUID>\desenv\utils\AppDevelopmentControl\real-perf.db` (removido ao término) e **não gravou nem alterou nenhum arquivo em nenhum projeto do portfólio** nem no banco do servidor oficial.

### Comando

```powershell
node tools/perf/spec21-search.mjs --real "c:\desenv\utils"
```

### Saída real (métricas de tempo e AC-24)

```json
{
  "projectsScannedByScanner": 37,
  "canonicalProjectsSearched": 34,
  "scanMs": 28587.25,
  "coldSearchMs": 16802.29,
  "coldPctOfScan": 58.78,
  "coldStats": {
    "projectsScanned": 34,
    "filesRead": 7151,
    "filesCached": 0,
    "skippedLarge": 18,
    "skippedDirs": 246,
    "skippedLinks": 354,
    "errors": 0,
    "fullRescan": true,
    "durationMs": 16800.33
  },
  "warmRunsMs": [
    5586.21,
    5286.75,
    5368.84
  ],
  "warmMedianMs": 5368.84,
  "warmPctOfScan": 18.78,
  "warmStats": {
    "projectsScanned": 34,
    "filesRead": 0,
    "filesCached": 7151,
    "skippedLarge": 18,
    "skippedDirs": 246,
    "skippedLinks": 354,
    "errors": 0,
    "fullRescan": false,
    "durationMs": 5366.76
  },
  "typicalProject": {
    "name": "Kyra Solar Control",
    "filesRead": 36,
    "directMs": 94.33,
    "httpMs": 112.32,
    "httpStatus": 200,
    "httpFilesRead": 36
  },
  "largestProject": {
    "name": "winmerge",
    "filesRead": 2887,
    "directMs": 5446.55,
    "directFilesRead": 2887
  },
  "apiGetSuggestionsMs": 39.51,
  "apiGetSuggestionsCount": 14,
  "nfr001Pass": false,
  "nfr003TypicalPass": true,
  "nfr003LargestPass": false
}
```

Detalhes de AC-24 verificados na saída do portfólio real:
- Projetos canônicos examinados: `34` (de `37` listados pelo scanner; diferença por worktrees do mesmo grupo git).
- Arquivos lidos na fria: `7.151` (`0` erros); na incremental sem mudança: `0` lidos e `7.151` aproveitados do cache.
- Pulados: `18` arquivos > 400 KB (`skippedLarge`), `246` pastas de dependências/build (`skippedDirs`), `354` links/atalhos/junções (`skippedLinks`).

---

## 6. Itens Abertos (Alvos Não Atingidos)

1. **NFR-001 no portfólio real (`18,78%` vs alvo `≤ 10%`):**
   - Na busca incremental sem mudança sobre os 34 projetos canônicos (7.151 arquivos elegíveis), a mediana foi **5.368,84 ms** contra **28.587,25 ms** do `scanAll()` (**18,78%**). A 1ª busca fria levou **16.802,29 ms** (**58,78%**).
   - Causa observada em `src/link-search.js` (`walkProjectFiles`): além de `readdir(withFileTypes)`, cada arquivo elegível dispara `lstat`, `realpath` e `stat` assíncronos em série, além de `saveProjectSearch` por projeto gravar no SQLite a lista completa de arquivos mesmo quando `filesRead === 0`. Como a busca roda em background após devolver `/api/scan`, não bloqueia a tela, mas excede a cota de 10% de tempo da varredura.
2. **NFR-002 em carga fria da página (`656,29 ms`) e 1ª troca de rota (`368,20 ms`) vs alvo `≤ 300 ms`:**
   - Com 100 projetos e 500 sugestões (370 cartões), `GET /api/link-suggestions` ficou em **18,85 ms** (fria **51,14 ms**) e a mediana das trocas de rota `#/` → `#/links` ficou em **249,90 ms**, porém a **1ª troca de rota (`368,20 ms`)** e a **carga fria completa (`656,29 ms`)** passaram de 300 ms por renderizar todos os 370 cartões no DOM de uma vez e depender do carregamento sequencial de `fetchLinks()` antes de montar a seção `#ux-lk-suggestions`.
3. **NFR-003 em repositório muito grande (`winmerge`, 2.887 arquivos: `5.446,55 ms` vs alvo `≤ 3.000 ms`):**
   - Para projeto típico (`Kyra Solar Control`, 36 arquivos), o `rescan` levou **112,32 ms** via HTTP (**PASSA**). Para o caso extremo `winmerge` (2.887 arquivos elegíveis, código de terceiro), a releitura completa levou **5.446,55 ms**.

---

## 7. T13: otimização (17/12/2026, Claude) — BE 1.8.1, FE 1.11.1

Mesmo script (`tools/perf/spec21-search.mjs`), antes = `cae2bc6`, depois = branch `claude/spec-0021-perf`. Máquina ocupada com outras sessões durante as medições: os tempos absolutos variam muito entre rodadas (varredura do portfólio de 54 s a 110 s, contra 28 s no T11).

| Requisito | Antes (todas as rodadas) | Depois (código final) | Situação |
|---|---|---|---|
| NFR-001, busca incremental / varredura (`--real`) | 19,13% · 16,52% · 33,14% | **4,44%** (2,9 / 4,9 / 8,1 s contra 110 s) | **PASSA** (≤ 10%) |
| NFR-001 (`--fixture-nfr`) | 1,83% (T11) | 1,28% | PASSA |
| NFR-002, abrir a tela, mediana de 3 trocas de rota (`--scale`, 3 rodadas) | 594 · 526 · 501 ms | **235 · 212 · 218 ms** | **PASSA** na mediana (≤ 300 ms) |
| NFR-002, 1ª troca de rota | 644 · 807 · 653 ms | 427 · 464 · 437 ms | **NÃO PASSA** |
| NFR-002, carga fria da página inteira | 1316 · 1246 · 1127 ms | 1585 · 780 · 798 ms | **NÃO PASSA** |
| NFR-003, projeto típico | 135 a 198 ms | 126 a 689 ms | PASSA (≤ 3 s) |
| NFR-003, maior projeto (`winmerge`, fora do "tamanho típico") | 9,8 · 12,5 · 13,6 s | 7,1 s e 13,5 s | acima de 3 s; ganho não firme |

O que mudou: um `lstat` por arquivo em vez de `lstat` + `realpath` + `stat` (o `realpath` continua obrigatório antes de ler o conteúdo); projeto sem mudança só regrava o resumo da execução; expressão de caminho compilada uma vez por alvo, com filtro pelo nome da pasta; cartões fora da tela sem layout (`content-visibility`); sugestões pedidas junto com as ligações e sem descartar a primeira resposta.

Carga fria: perfil de CPU mostra o compilador Tailwind carregado no navegador (`vendor/tailwindcss.min.js`) como maior custo; a página só começa a pedir dados por volta de 600 ms, antes de qualquer código desta tela. Resolver é gerar o CSS antes (mudança no painel inteiro), fora desta spec.
