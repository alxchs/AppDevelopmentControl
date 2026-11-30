# PLAN — SPEC-0014: Temas claros e escuros com troca na hora

Status: APROVADO (Claude, 29/11/2026). Branch: `feature/spec-0014-themes`.

## Arquitetura lida no código (CONFIRMED em 29/11/2026)

- `public/index.html` carrega `vendor/tailwindcss.min.js` (play CDN local) e define `tailwind.config` inline, com cores fixas em hex para `slate` (850/900/950), `navy`, `emerald`, `amber`, `indigo`, `cyan`. `<html class="dark">`, mas nenhum `dark:` é usado (`grep -c "dark:"` = 0 nos 3 arquivos).
- Classes de cor do Tailwind espalhadas em `index.html`, `app.js` e `production-ui.js`: `slate-*` (200 a 950), `indigo-*` (300 a 950), `emerald-*` (300 a 500), `amber-*` (200 a 500), `cyan-*`, `sky-*`, `white`. Sem nenhuma classe de vermelho.
- `public/styles.css`: tokens `--ux-bg`, `--ux-surface`, `--ux-surface-2`, `--ux-line`, `--ux-text`, `--ux-text-2`, `--ux-muted`, `--ux-accent`, `--ux-done`, `--ux-attention` em `:root` (SPEC-0012). Hex soltos: barra de rolagem (`#090d16`, `#1e293b`, `#334155`), `.filter-chip.active` (`#4f46e5`, `#ffffff`, `#6366f1`) e `.ux-btn.ux-primary { color: #0d1320 }`.
- `text-white` aparece 11 vezes: títulos dos modais (`index.html:190`, `:378`), botões sobre `bg-indigo-600` (`:234`, `:406`), hovers (`:196`, `:382`, `:405`, `app.js:742`) e títulos em `app.js:967`, `:1197`. `selection:text-white` no `<body>`.
- Testes que restringem o CSS: `test/test_visual_spec12.mjs` exige que `var(--ux-attention)` só apareça em seletores de pendência/aviso (`ux-meta-warn|ux-waiting-item|ux-w-count|ux-dot.blocked|ux-flag`). Os nomes `--ux-*` ficam iguais.

## Decisões de implementação

1. **Uma fonte de cor por tema: trincas RGB.** Cada tema define `--ux-<papel>-rgb: R G B`. Os tokens atuais passam a ser `--ux-bg: rgb(var(--ux-bg-rgb))` etc. Assim o CSS próprio e o Tailwind leem o mesmo valor.
2. **Tailwind lê os tokens, as classes não mudam.** No `tailwind.config`, cada tom usado aponta para um papel: `'rgb(var(--ux-surface-rgb) / <alpha-value>)'`. As ~170 classes existentes passam a seguir o tema sem editar cada uma. Mapeamento na tabela abaixo. Risco: `<alpha-value>` exige Tailwind ≥ 3.1 (ver Riscos).
3. **`white` não é remapeado.** Os 11 `text-white` são trocados um a um: títulos e hovers → `text-slate-200` (vira texto do tema); texto sobre botão de acento → nova cor `on-accent` (`text-on-accent`). `selection:text-white` → `selection:text-on-accent`.
4. **Tema no `<html data-theme="...">`.** Script inline curto no `<head>`, antes do Tailwind e do CSS, lê `localStorage['adc-theme']` dentro de `try/catch`, valida contra a lista e grava `data-theme`. Sem valor válido: `ocean`.
5. **Temas em CSS puro:** `:root, [data-theme="ocean"] { ... }` e um bloco por tema. Temas claros também definem `color-scheme: light`; escuros, `color-scheme: dark` (barras de rolagem e campos nativos acompanham).
6. **Seletor:** botão `#theme-button` no cabeçalho, ao lado de "Sincronizar", abre `#theme-menu` (`role="menu"`, itens `role="menuitemradio"` com `aria-checked`), em dois grupos "Escuros" e "Claros", cada item com 4 bolinhas (fundo, superfície, acento, entregue). Setas movem, Enter escolhe, Esc fecha e devolve o foco. Código num módulo novo `public/js/theme.js` (lista de temas, `applyTheme`, `initThemeMenu`), importado por `app.js`.
7. **Violeta para impedido/erro** ganha papel próprio (`--ux-danger`); ainda não usado pelas telas atuais além de onde a SPEC-0012 já usa violeta. Nada de vermelho.

## Paletas (hex; converter para trincas RGB)

| Papel | Oceano profundo (padrão) | Meia-noite índigo | Grafite e ciano | Névoa | Gelo e menta | Linho |
|---|---|---|---|---|---|---|
| `id` | `ocean` | `midnight` | `graphite` | `fog` | `ice` | `linen` |
| bg | #06121e | #0b0f19 | #0c0d0e | #f4f6fb | #f2f7f7 | #f6f4ef |
| surface | #0b1b2c | #111727 | #141617 | #ffffff | #ffffff | #fffdf9 |
| surface-2 | #0f2338 | #161d30 | #1a1d1e | #eceff6 | #e7f0f0 | #eeebe3 |
| line | #18324c | #1f2740 | #262a2c | #d9dfeb | #d3e2e2 | #e0dbd0 |
| line-strong | #24486a | #2c3656 | #353a3d | #c3cbdc | #b7cccc | #cbc4b5 |
| text | #e2edf8 | #e6e9f2 | #ededed | #111827 | #0e1f22 | #1d1b17 |
| text-2 | #b3c6d9 | #b8bfd1 | #c2c7c9 | #364153 | #2f4447 | #3f3b33 |
| text-3 | #93abc2 | #9aa2b8 | #a3aaad | #4b5567 | #43595c | #524d44 |
| muted | #7e9ab4 | #8b93a9 | #8f9799 | #5d6779 | #56696c | #645e54 |
| muted-2 | #5f7d99 | #646d85 | #697174 | #808a9c | #7a8c8f | #888174 |
| accent | #5aa9ff | #7c83ff | #22d3ee | #4f56d6 | #0b7f8f | #2f62c9 |
| accent-text | #8cc4ff | #a9adff | #67e8f9 | #3f46c4 | #086d7a | #2553b0 |
| accent-weak | #0d2a47 | #1b1f45 | #0b2a30 | #e6e8fd | #d9f1f3 | #e3ebfa |
| on-accent | #04111d | #0b0d1a | #041316 | #ffffff | #ffffff | #ffffff |
| done | #2dd4bf | #34d399 | #34d399 | #0b8a63 | #0f7f52 | #187a55 |
| attention | #f6c35b | #f5b544 | #fbbf24 | #8f5a00 | #8a5700 | #855400 |
| danger (violeta) | #c08bff | #b392ff | #c4a1ff | #7444c4 | #7546bf | #6f43b8 |
| info | #93c5fd | #60a5fa | #7dd3fc | #1d64c8 | #1f63b8 | #1f6fa8 |

## Mapeamento Tailwind → papel

| Classe usada hoje | Papel |
|---|---|
| `slate-950` | bg |
| `slate-900`, `navy-900`, `navy-950` | surface |
| `slate-850`, `navy-800` | surface-2 |
| `slate-800` | line |
| `slate-700`, `slate-600` | line-strong |
| `slate-500` | muted-2 |
| `slate-400` | muted |
| `slate-300` | text-3 |
| `slate-200`, `slate-100` | text |
| `indigo-300`, `indigo-400` | accent-text |
| `indigo-500`, `indigo-600`, `indigo-700` | accent |
| `indigo-950` | accent-weak |
| `emerald-300`, `emerald-400`, `emerald-500`, `emerald-600` | done |
| `amber-200`, `amber-300`, `amber-400`, `amber-500`, `amber-600` | attention |
| `cyan-*`, `sky-*` | info |
| nova `on-accent` | on-accent |

Atenção: `slate-200` como texto é o tom mais usado em títulos; num tema claro ele vira escuro, que é o esperado. Os fundos translúcidos (`bg-slate-950/50`, `bg-amber-500/15`) continuam funcionando porque o `<alpha-value>` é preservado.

## Requisito → código

| Requisito | Onde |
|---|---|
| FR-001, FR-005 | `public/styles.css` (6 blocos de tema) e `public/js/theme.js` (lista com id, nome, grupo) |
| FR-002 | `public/index.html` (`#theme-button`, `#theme-menu`), `public/js/theme.js` |
| FR-003, AC-4 | script inline no `<head>` de `index.html` + `applyTheme` |
| FR-004, AC-5 | `tailwind.config` em `index.html`, hex soltos de `styles.css`, 11 `text-white` |
| NFR-002, AC-6, AC-7 | `test/test_themes_spec14.mjs` (lê os blocos de tema do CSS e calcula contraste WCAG) |

## Arquivos

- Mexer: `public/index.html`, `public/styles.css`, `public/app.js` (só import, init e os 3 `text-white`), `public/production-ui.js` (só se houver hex ou `text-white`), `public/js/theme.js` (novo), `public/js/version.js` (1.2.0 → 1.3.0), `test/test_themes_spec14.mjs` (novo), `package.json` (incluir o teste novo em `npm test`).
- **Não mexer:** `src/` inteiro (backend), `public/vendor/`, lógica de `app.js` (render, filtros, gaveta), nomes dos tokens `--ux-*`, testes existentes.

## Riscos

- **Versão do Tailwind local.** Se `vendor/tailwindcss.min.js` for anterior à 3.1, `<alpha-value>` não funciona. Verificar primeiro (T1). Plano B: funções `({ opacityValue }) => ...` no config, suportadas desde a 2.x.
- **Piscar ao abrir.** O script inline precisa rodar antes do CSS; não pode ser módulo nem `defer`.
- **Cor fixa em JS.** Se algum `style="...#hex"` aparecer em `app.js`/`production-ui.js` (hoje: 0 ocorrências), trocar por classe ou token.
- **Desempenho.** Trocar `data-theme` recalcula estilos uma vez; o Tailwind play CDN pode reprocessar classes. Medir NFR-001 de verdade.

## Teste por AC

| AC | Como |
|---|---|
| AC-1, AC-4 | `test_themes_spec14.mjs`: o `<head>` tem script inline antes de `tailwindcss.min.js` que lê `adc-theme` com `try` e cai em `ocean`. Navegador headless (CDP, como na SPEC-0012): abrir sem armazenamento → `data-theme="ocean"`; gravar `linen`, recarregar → `linen` no primeiro quadro. |
| AC-2, AC-8 | headless: clicar `#theme-button`, contar 6 `menuitemradio` em 2 grupos; navegação só por teclado (Tab, Enter, setas, Esc) com foco final no botão. |
| AC-3, NFR-001 | headless: com busca preenchida e gaveta aberta, trocar tema e medir `performance.now()` até o próximo `requestAnimationFrame`; ≤ 100 ms; busca e gaveta continuam. |
| AC-5 | capturas headless em Névoa, Gelo e menta e Linho: lista, gaveta, Painel Completo (4 abas), Novo projeto, aviso. Salvar em `evidencia/spec14/`. |
| AC-6, NFR-002 | teste calcula contraste WCAG de text, text-2, muted, attention e accent-text sobre bg e surface, nos 6 temas; todos ≥ 4,5. |
| AC-7 | teste: nenhum valor de tema com matiz entre 345° e 15° e saturação > 40% (vermelho), e nenhuma classe `red-`/`rose-` nos arquivos de `public/`. |
| NFR-003 | `tools/perf` / mesmo método de `evidencia/perf.md` da SPEC-0012, antes e depois. |
