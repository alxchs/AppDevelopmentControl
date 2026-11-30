# Evidência de desempenho — SPEC-0014 (temas)

Medido em 29/11/2026 pela Claude, mesmo computador, com dois servidores ocultos lado a lado: `main` (FE 1.2.0, porta 3398) e `feature/spec-0014-themes` (FE 1.3.0, porta 3399). Os dois usavam a mesma cópia do banco e só foram medidos depois do fim da varredura inicial (`/api/status` com `isScanning: false`).

## Método

1. **Mesmo método da SPEC-0012** (`evidencia/perf.md`): tempo de parede do Chrome com `--headless=new --window-size=1440,900 --virtual-time-budget=8000 --screenshot`, mediana de 3.
2. **Primeira pintura com conteúdo e evento load**: lidos no navegador headless via CDP (`first-contentful-paint` e `navigation.loadEventEnd`). Foram 9 rodadas por versão, intercaladas (main, branch, branch, main…) para não favorecer nenhuma.
3. **Troca de tema (AC-3)**: na própria página, mede-se do `setAttribute('data-theme')` até o quadro seguinte, com recálculo de estilo e layout forçados. Os 6 temas foram trocados 3 vezes, 18 trocas no total.

## Resultado

| Métrica | `main` | `feature/spec-0014-themes` | Diferença |
|---|---|---|---|
| Bytes (`/` + scripts + CSS) | 912.483 B | 924.513 B | +12.030 B (+1,3%) |
| Chrome headless, mediana de 3 | 4.684 ms (7.876, 4.505, 4.684) | 3.708 ms (3.300, 3.708, 4.306) | −976 ms (ruído do processo) |
| Primeira pintura, mediana de 9 | 904 ms | 880 ms | −24 ms |
| Evento load, mediana de 9 | 971 ms | 994 ms | +23 ms (+2,4%, dentro da faixa: main 906–1.470, branch 882–1.146) |
| Heap JS após carregar, mediana de 9 | 11,1 MB | 11,2 MB | +0,1 MB |
| Troca de tema (AC-3, limite 100 ms) | — | mediana 17 ms, máximo 33 ms | — |

## Bytes por recurso

| Recurso | `main` (B) | branch (B) |
|---|---|---|
| `/` | 21.544 | 22.789 |
| `/styles.css` | 13.300 | 19.278 |
| `/vendor/tailwindcss.min.js` | 451.214 | 451.214 |
| `/vendor/lucide.min.js` | 357.808 | 357.808 |
| `/production-ui.js` | 10.265 | 10.265 |
| `/app.js` | 55.440 | 55.520 |
| `/js/api.js` | 1.424 | 1.424 |
| `/js/toast.js` | 1.340 | 1.340 |
| `/js/version.js` | 148 | 146 |
| `/js/theme.js` | não existe | 4.729 |

## Conclusão

Não há regressão mensurável. As diferenças de primeira pintura e de load ficam dentro da variação entre rodadas da própria `main`. A página ficou 12 KB maior, por causa dos 6 blocos de tema e do seletor. A troca de tema leva 17 ms (mediana), abaixo do limite de 100 ms.
