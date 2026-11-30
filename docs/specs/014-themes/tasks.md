# TASKS — SPEC-0014: Temas claros e escuros com troca na hora

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0014-themes`. Executora: Claude (Alexandre, 29/11/2026). Uma tarefa = um commit. Antes de marcar `[x]`: `npm test` inteiro verde.
Contraste das 6 paletas já conferido pela Claude (menor razão: 4,72, Gelo e menta, texto sobre acento). Não altere os hex sem refazer a conta.

- [x] **T0** (Claude): specs SPEC-0013 a SPEC-0019 escritas; SPEC-0014 com spec, plan e tasks aprovados; controle de produção e `SPECS.md` atualizados.

- [x] **T1 — Versão do Tailwind e tokens em trinca RGB** (FR-005, decisão 1)
  - Feito (Claude, 29/11): Tailwind local = 3.4.16 (plano A, `<alpha-value>` suportado). `FRONTEND_VERSION` 1.2.0 → 1.3.0 já aqui, porque `test_version_spec11` exige bump em qualquer mudança de `public/`.
  - Descubra a versão de `public/vendor/tailwindcss.min.js` (procure `3.` no início do arquivo ou rode `tailwind.version` no console headless). Registre no handoff. Se < 3.1, use o plano B do `plan.md`.
  - Em `public/styles.css`, troque o bloco `:root` da SPEC-0012 por `:root, [data-theme="ocean"]` com as trincas `--ux-<papel>-rgb` de todos os papéis da tabela de paletas, e os tokens existentes passam a `--ux-bg: rgb(var(--ux-bg-rgb));` etc. Acrescente `--ux-surface-2`, `--ux-line-strong`, `--ux-text-3`, `--ux-muted-2`, `--ux-accent-text`, `--ux-accent-weak`, `--ux-on-accent`, `--ux-danger`, `--ux-info`. Mantenha os nomes já existentes.
  - Acrescente os blocos `[data-theme="midnight"]`, `graphite`, `fog`, `ice`, `linen`, só com as trincas e `color-scheme`.
  - Troque os hex soltos (barra de rolagem, `.filter-chip.active`, `.ux-btn.ux-primary`) por tokens.
  - Pronto: `npm test` verde; página idêntica no tema Oceano (só mudou o tom de fundo).

- [x] **T2 — Tailwind lendo os tokens** (FR-004, decisões 2 e 3)
  - Feito (Claude, 29/11): `slate-600` foi para `muted-2` (não `line-strong`), porque é usado como texto de estado vazio (`app.js` ~1186) e ícone; `line-strong` ficaria ilegível. Conferido headless: com `linen`, corpo `rgb(246,244,239)` e Painel Completo claro.
  - Em `index.html`, reescreva `tailwind.config.theme.extend.colors` com o mapeamento do `plan.md` (cada tom → `'rgb(var(--ux-<papel>-rgb) / <alpha-value>)'`), incluindo `sky`, `slate-100`, `slate-600` e a cor nova `on-accent`.
  - Troque os 11 `text-white` conforme a decisão 3 (lista com linhas no `plan.md`) e `selection:text-white`.
  - Pronto: `npm test` verde; `grep -n "text-white" public/` vazio; com `data-theme="linen"` posto à mão no DevTools headless, Painel Completo e Novo projeto ficam claros.

- [x] **T3 — Tema antes da primeira pintura e seletor no cabeçalho** (FR-001, FR-002, FR-003, AC-1 a AC-4, AC-8)
  - Feito (Claude, 29/11): conferido headless (Chrome, CDP): padrão `ocean`; Enter abre, setas andam, Enter troca para `linen` e grava; recarregar mantém `linen`; Esc fecha e devolve o foco sem fechar a gaveta; busca, rolagem e linhas iguais após a troca; troca em 17 ms (mediana); em 400 px o menu fica em 8–256 px e a página não rola de lado.
  - `public/js/theme.js` (novo): `THEMES = [{ id, name, group, swatch: [bg, surface, accent, done] }]` na ordem da spec; `applyTheme(id)` (valida, grava `data-theme`, salva em `localStorage['adc-theme']` com `try/catch`); `initThemeMenu()` (botão, menu, teclado, Esc devolve foco, clique fora fecha).
  - `index.html`: script inline no `<head>`, **antes** de `vendor/tailwindcss.min.js`, que aplica o tema salvo ou `ocean`. Botão `#theme-button` (ícone Lucide `palette`, rótulo "Tema" escondido em tela estreita) e `#theme-menu` no cabeçalho.
  - `app.js`: importar e chamar `initThemeMenu()` no carregamento. Não mexer em mais nada.
  - Pronto: `npm test` verde; troca de tema sem recarregar; em tela de 400 px o menu cabe sem rolagem lateral.

- [x] **T4 — Testes e evidências** (AC-1 a AC-8, NFR-001 a NFR-003)
  - Feito (Claude, 29/11): `test/test_themes_spec14.mjs` no `npm test`. Headless reprodutível em `tools/headless/` (`spec14-menu.mjs`, `spec14-light-themes.mjs`). Nos 3 temas claros, a gaveta, as 4 abas do Painel Completo, o Novo projeto e o aviso não deixam nenhum fundo escuro (só o véu `ux-scrim`, que é de propósito) e nenhum texto abaixo de 3:1. Capturas e `perf.md` em `evidencia/spec14/`. Sem regressão: load +23 ms dentro da faixa, primeira pintura −24 ms.
  - `test/test_themes_spec14.mjs` (novo, incluído em `npm test`): 6 temas presentes no CSS e em `theme.js`; contraste ≥ 4,5 nos pares do AC-6; nenhum vermelho (AC-7); script inline antes do Tailwind (AC-4); nenhum `text-white` nem hex solto em `public/*.js`.
  - Headless (CDP, como na SPEC-0012), sem trazer janela para frente: AC-1, AC-2, AC-3 com medição, AC-4, AC-8. Capturas do AC-5 nos 3 temas claros em `evidencia/spec14/`.
  - Desempenho antes/depois com o mesmo método de `evidencia/perf.md`: `evidencia/spec14/perf.md`.
  - `FRONTEND_VERSION` 1.2.0 → 1.3.0.
  - Pronto: `npm test` verde, evidências commitadas, handoff com estado por AC e `PRONTO` na caixa.
