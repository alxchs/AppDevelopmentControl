# Evidência — SPEC-0019 (procurar tudo com Ctrl+K)

Medido em 29/11/2026 pela Claude no Chrome headless (sem janela), servidor oculto na porta 3399 sobre a cópia do banco real: índice com 32 projetos, 461 specs, 9 pendências e 90 commits. Comando: `node tools/headless/spec19-palette.mjs evidencia/spec19 http://127.0.0.1:3399`; saída em `headless-palette.json`.

| AC | Resultado |
|---|---|
| AC-1 | Ctrl+K com o foco no campo de busca da lista: a caixa abre com o foco no campo; vazia, mostra as Ações |
| AC-2 | "relat": Specs 8 (de 25), Projetos 2, Commits 1; trecho destacado ("Historico e **relat**orio"). `ac2-relat.png` |
| AC-3 | "relatorios cabem" + Enter: `#/p/Vivere/s/SPEC-0126/spec`, leitor com "Relatorios: tudo cabe na area visivel, sem rolar a pagina" |
| AC-4 | "relatorio" (sem acento) acha os mesmos; "vivre" acha o projeto Vivere, 8 specs, 3 pendências e 6 commits |
| AC-5 | Setas mudam a seleção; Esc fecha e devolve o foco ao título da página |
| AC-6 | Índice e busca só no servidor local e no navegador (sem chamada externa); console sem erros |
| AC-7 | 400 px: botão "Procurar" visível; a caixa ocupa 400 × 860 (tela cheia), sem rolagem lateral. `ac7-celular.png` |
| Ação | "tema linho" + Enter troca o tema para Linho |
| Vazio | "Nada encontrado para “zzzqqq”. Se for algo novo, use Sincronizar e procure de novo." |
| NFR-001 | No navegador, 6 buscas: 3,5–8,3 ms (limite 150). No teste com 31 projetos e 458 specs: até 28 ms com o índice frio |

A lista inicial não muda: a caixa só baixa o índice quando é aberta. Bytes a mais: `search.js`, `palette.js` e CSS.
