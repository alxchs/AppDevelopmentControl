# Evidência — SPEC-0017 (linha do tempo)

Medido em 29/11/2026 pela Claude, servidores ocultos sobre a mesma cópia do banco: `main` com a SPEC-0018 (porta 3398) e a branch (BE 1.6.0, FE 1.9.0, porta 3399).

## Sincronização (NFR-001, limite +10%)

`node tools/headless/scan-compare.mjs http://127.0.0.1:3398 http://127.0.0.1:3399 <n>`:

| Versão | `main` (mediana) | branch (mediana) | Diferença |
|---|---|---|---|
| 1ª: `git log --all` a mais por projeto, 3 rodadas | 25.256 ms | 28.336 ms | **+12,2% (reprovado)** |
| Final: mesma leitura do histórico, 5 rodadas (`scan-compare.json`) | 40.387 ms (27.323–47.721) | 34.072 ms (25.944–46.145) | −15,6% |

O computador oscilou muito nesta medição (a própria `main` foi de 27 s a 48 s). O que garante a ausência de custo é o código: a versão final não abre nenhum processo git novo, só pede o hash junto da data na leitura que já existia.

## Conferência de tela (Chrome headless, sem janela)

`node tools/headless/spec17-timeline.mjs evidencia/spec17 http://127.0.0.1:3399 Vivere` → `headless-timeline.json`.

| AC | Resultado |
|---|---|
| AC-1 | Aba "Linha do tempo" (abas: Specs 131, Linha do tempo, Dependências, Esperando você): 26 semanas × 7 dias, intensidade por quantidade, "2 commits em 29/11/2026" no passar do mouse; "104 commits em 26 dias nas últimas 26 semanas". `projeto-Vivere.png` |
| AC-2 | 42 barras da mais recente para a mais antiga, com início, fim e duração ("28/11/2026 → 28/11/2026 · 0 dias") |
| AC-3 | "89 specs sem datas registradas" (sem evento de início no controle) |
| AC-4 | Barra âmbar: "desde 14/11/2026 · em validação há 15 dias" |
| AC-5 | Modo "Linha do tempo" na tela inicial: calendário somado (1.511 commits em 163 dias) e ritmo por projeto (KyraFiles 21 de 26 semanas, winmerge 19, OneToOneSupport 9...). `portfolio.png`, `portfolio-ice.png` |
| AC-6 | Teste: commits feitos hoje aparecem no quadradinho de hoje depois de sincronizar |
| NFR-002 | Aba do projeto desenhada em ~10 ms; portfólio em ~61 ms contando a leitura da rota |
| 400 px | `scrollWidth` 400. `projeto-400.png` |

Console do navegador: sem erros.
