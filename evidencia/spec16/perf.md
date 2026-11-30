# Evidência — SPEC-0016 (radar do portfólio)

Medido em 29/11/2026 pela Claude no Chrome headless (sem janela), servidor oculto na porta 3399 sobre a cópia do banco real (32 projetos). Comando: `node tools/headless/spec16-radar.mjs evidencia/spec16 http://127.0.0.1:3399`; saída em `headless-radar.json`.

| AC | Resultado |
|---|---|
| AC-1 | Botão "Radar": 20 bolhas, quadrantes Pesado e parado, Em tração, Quieto, Terminando; lista escondida. `radar-ocean.png` |
| NFR-001 | Clique até o desenho pronto: ~10 ms com 20 bolhas (limite 100 ms com 50). Cálculo com 50 projetos: 0,09 ms (teste) |
| AC-2 | Mouse sobre o Vivere: "104 commits em 30 dias, 114 pontos pendentes, 3 esperando você, Em tração · espera você". `radar-hover.png` |
| AC-3 | Clique no Vivere abre `#/p/Vivere` |
| AC-4 | Linho, Névoa e Meia-noite: cores das bolhas pelos tokens, nenhuma com matiz vermelho. `radar-linen.png` |
| AC-5 | Todas as bolhas dentro do gráfico; nenhuma em posição idêntica a outra (antes do espalhamento havia 7 pares sobrepostos) |
| AC-6 | "12 projetos quietos fora do radar" |
| AC-7 | Tabela com 20 linhas, uma por bolha; cada bolha tem `aria-label` com os números |
| 400 px | `scrollWidth` 400 na lista, no radar e com a tabela aberta. `radar-400.png` |

A lista inicial não muda (o radar só é desenhado ao escolher o modo). Bytes a mais: `radar.js` (~9 KB) e CSS do radar.

Console do navegador: sem erros.
