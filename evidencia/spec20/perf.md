# Evidências de Performance — SPEC-0020 (Ligações entre projetos)

## T2 — Custo do `git status` extra na varredura (`src/scanner.js`)

- Regra: `safeGit(['status', '--porcelain', '--', 'docs/production/production-control.json'], projectPath)` roda **apenas** quando o controle declara pelo menos 1 item em `external_dependencies`. Projetos sem ligações custam 0 chamadas extras.
- Comando medido: `Measure-Command { node src/cli-scan.js | Out-Null } | Select-Object TotalMilliseconds`
- Resultado (portfólio atual, 34 projetos canônicos, 0 com `external_dependencies`): **32.723,7 ms** (~32,7 s), sem chamadas extras de `git status`.

## T3b — `applyWrite` em controle de ~1 MB (`NFR-002`)

- Comando medido: `node test/test_links_writer_spec20.mjs`
- Fixture: `production-control.json` com 2.600 specs (**979 KB**)
- Resultado: **264,1 ms** (limite NFR-002: ≤ 1.000 ms)

## T6 / T8 — Desenho do mapa SVG (`NFR-001`) e Chrome headless

- Comando medido (unidade SVG): `node test/test_links_spec20.mjs`
  - Fixture: 100 projetos e 300 ligações
  - Resultado: **5,5 ms** (limite NFR-001: ≤ 300 ms)
- Comando medido (Chrome headless): `node tools/headless/spec20-links.mjs evidencia/spec20`
  - Fluxo completo AC-1..AC-6, AC-8, AC-10, AC-12, AC-17..AC-21, AC-28, AC-30..AC-32, tema claro (`linen`), 400 px (`scrollWidth: 400`), zero erros de console (`logs: []`).
  - Capturas salvas em `evidencia/spec20/`: `ac28-vazio.png`, `ac5-assistente.png`, `ac17-mapa.png`, `ac17-mapa-linen.png`, `ac21-aba-projeto.png`, `ac30-manual.png`, `ac17-400.png`.


