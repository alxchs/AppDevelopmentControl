# Evidência de Performance — SPEC-0012 (AC-7)

Medição feita com servidor oculto (`src/server.js`) e Chrome `--headless=new --window-size=1440,900 --virtual-time-budget=8000`.

## Resumo Comparativo

| Métrica | `main` | `feature/visual-refresh` | Diferença |
|---|---|---|---|
| Soma de bytes (`/` + scripts + CSS) | 1.143.346 B (1116.5 KB) | 912.481 B (891.1 KB) | -230865 B (-20.2%) |
| Tempo Chrome headless (mediana de 3) | 4698 ms (43536, 4237, 4698 ms) | 4409 ms (4409, 4041, 4423 ms) | -289 ms |

## Detalhamento de Bytes Transferidos

| Recurso | `main` (B) | `feature/visual-refresh` (B) |
|---|---|---|
| `/` | 34759 | 21544 |
| `/styles.css` | 410 | 13300 |
| `/vendor/tailwindcss.min.js` | 451214 | 451214 |
| `/vendor/lucide.min.js` | 357808 | 357808 |
| `/vendor/chart.umd.min.js` | 205909 | removido (0) |
| `/production-ui.js` | 10265 | 10265 |
| `/app.js` | 80069 | 55440 |
| `/js/api.js` | 1424 | 1424 |
| `/js/toast.js` | 1340 | 1340 |
| `/js/version.js` | 148 | 146 |
