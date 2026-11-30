# Evidência — SPEC-0018 (mapa de dependências)

Medido em 29/11/2026 pela Claude no Chrome headless (sem janela), servidor oculto na porta 3399 sobre a cópia do banco real, depois de uma sincronização com a versão nova (para importar a lista `dependencies` dos controles). Comando: `node tools/headless/spec18-depmap.mjs evidencia/spec18 http://127.0.0.1:3399 <projeto>`.

| AC | AgyPool (`headless-agypool.json`) | Vivere (`headless-vivere.json`) |
|---|---|---|
| AC-1 | 6 caixas, 6 setas, provedoras à esquerda. `deps-AgyPool.png` | 4 caixas, 2 setas (referências em texto livre "SPEC Q41-pendencias (AC-11)" → "Q42" resolvidas pelo apelido) |
| AC-2 | espera você = âmbar `rgb(246,195,91)`, impedida = violeta tracejado `rgb(192,139,255)`; nada vermelho | — |
| AC-3 | "Decidir SPEC-0007 destrava 3 specs (18 pontos)." | "Entregar SPEC-0014 destrava 1 spec (5 pontos)." |
| AC-4 | Clique na caixa abre `#/p/AgyPool/s/SPEC-0007/spec` com a spec no leitor | — |
| AC-5 | PDFReader: "Nenhuma dependência registrada no controle de produção deste projeto." | — |
| AC-6, AC-7 | Sem referência quebrada nem ciclo nos dados reais; provados no teste (`test_depmap_spec18.mjs`) | — |
| Borda | "4 specs sem dependência ficam fora do mapa." | "127 specs sem dependência ficam fora do mapa." |
| 400 px | página 400 px; o mapa (1.082 px) rola dentro da caixa de 362 px. `deps-400.png` | — |
| NFR-001 | desenho 8,6 ms | 6,8 ms; no teste, grafo e camadas de 150 specs em 2,2 ms |

Abas da página do projeto: "Specs 10 | Dependências | Esperando você".

Console do navegador: sem erros.
