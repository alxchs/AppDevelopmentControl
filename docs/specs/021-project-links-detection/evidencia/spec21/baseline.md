# Linha de Base (T0) — SPEC-0021

**Data:** 08/12/2026  
**Ambiente:** Windows (`win32`), Node.js v26.13.1, branch `agy/spec-0021-impl`.

## Comandos executados

```powershell
node tools/perf/spec21-search.mjs --baseline
node tools/perf/spec21-search.mjs --walk
node tools/perf/spec21-search.mjs --walk "c:\desenv\utils"
```

## Saídas medidas

1. **Fixture (>= 30 projetos em `%TEMP%`) — `scanAll()` completo (`--baseline`):**
   - `{"mode":"baseline","projects":30,"ms":30966.8}` (**30.966,8 ms** / ~31,0 s)
2. **Fixture (mesmos 30 projetos) — só `stat` sem ler conteúdo (`--walk`):**
   - `{"mode":"walk-fixture","files":360,"dirs":60,"skippedLarge":0,"projects":30,"ms":22.16}` (**22,16 ms**, **0,07%** do `--baseline`)
3. **Portfólio real `c:\desenv\utils` (somente leitura, sem alterar nada) — só `stat` (`--walk`):**
   - `{"mode":"walk-target","target":"c:\\desenv\\utils","files":16709,"dirs":7272,"skippedLarge":31,"projects":55,"ms":3783.26}` (**3.783,26 ms** / ~3,78 s para 55 pastas, 7.272 diretórios, 16.709 arquivos elegíveis e 31 pulados > 400 KB)

## Análise dos 10% (D-6)

- Na fixture de 30 projetos, o `--walk` levou **22,16 ms** (0,07% da varredura).
- No portfólio real (`c:\desenv\utils`, 16.709 arquivos), a varredura real registrada hoje pelo painel é **19.962 ms** (não os 32,7 s de outra sessão). Na medição de acompanhamento da Claude (`node tools/perf/spec21-search.mjs --walk "c:\desenv\utils"`), os tempos foram **2.820 / 1.022 / 979 ms**: a 1ª passada fria deu **~14%** da varredura e o incremental com cache quente ficou em **~5%**.
- **Decisão da Claude (08/12/2026) em D-6:** **NÃO adotar** o atalho por data da pasta raiz e do `.git`, pois editar um arquivo não altera a data da pasta (nem da raiz, nem da subpasta), o que perderia mudanças (FR-001). Mantém-se `stat` por arquivo; o NFR-001 será decidido no T11 com medição completa.

## O que NÃO foi medido

- Leitura do conteúdo dos 16.709 arquivos nem cálculo de cache incremental (serão medidos na T11 após T2).
- `scanAll()` completo no portfólio real nesta execução (usada como referência a medição atual de **19.962 ms** do painel).
