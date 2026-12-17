# SPEC-0022 — Diretório base dinâmico e pastas monitoradas configuráveis

Status: RASCUNHO (revisado após auditoria da Claude em 08/12/2026; aguarda aprovação do Alexandre e respostas dos `[NEEDS CLARIFICATION]`).
ID: SPEC-0022. Pontos: 5 (Fibonacci: reestimado de 3 para 5 após inclusão de proteção contra perda de dados, desambiguação de nomes, guarda de rotas e validação de raízes seguras). Papel: Autônoma.
Fonte da verdade do **comportamento**. Sem tecnologia, arquivo, função ou rota aqui: isso é do `plan.md`.

## 1. Por quê

Hoje o caminho de varredura e a raiz autorizada vêm fixos para uma única pasta de projetos. Se o painel for movido para outro diretório, outro drive ou outro computador, ele não descobre os projetos irmãos nem permite ajustar as pastas monitoradas sem alterar o código.

Pedido do Alexandre (07/12/2026): remover o caminho engessado usando **ambos**:
1. fallback automático para a pasta onde o próprio painel está instalado (pasta pai);
2. configuração editável na interface e por configuração externa.

## 2. Histórias de usuário

- **US1 (P1)** Como Alexandre, quero que o painel descubra os projetos a partir da pasta onde ele próprio está instalado (pasta pai) quando nenhuma pasta extra estiver configurada ou disponível e essa pasta pai atender às regras de segurança, para rodar em qualquer computador sem editar código.
- **US2 (P1)** Como Alexandre, quero poder configurar uma ou mais pastas base monitoradas por configuração externa ou diretamente pela interface do painel, com efeito imediato sem reiniciar o servidor.
- **US3 (P1)** Como Alexandre, quero que meus propósitos escritos à mão e dados salvos nunca sejam apagados se uma pasta base estiver temporariamente indisponível (ex.: drive desconectado) ou ao trocar de computador.
- **US4 (P2)** Como Alexandre, quero que o dossiê exportado e os textos da tela exibam as pastas realmente configuradas em vez de um caminho fixo.

## 3. Cenários de aceite

| ID | Dado | Quando | Então |
|---|---|---|---|
| AC-1 | nenhuma pasta configurada e a pasta pai do painel atende às regras de segurança | o painel inicia | usa a pasta pai do próprio painel como pasta base padrão |
| AC-1b | nenhuma pasta configurada e a pasta pai do painel viola as regras de segurança (ex.: painel instalado direto na raiz de unidade ou na raiz do perfil do usuário) | o painel inicia | recusa a pasta pai, não ativa nenhuma pasta base automática, não libera a pasta proibida para escrita e exibe aviso claro na tela |
| AC-2 | configuração externa com uma ou mais pastas | o painel varre (ver `[NEEDS CLARIFICATION]` 1) | varre todas as pastas válidas listadas e atualiza a área permitida de escrita |
| AC-3 | o painel aberto no próprio computador onde roda | o usuário adiciona ou remove uma pasta base válida na tela | a configuração é salva, passa a valer na hora sem reiniciar o servidor, e a lista de projetos reflete a mudança |
| AC-4 | tentativa de salvar raiz de unidade, pasta do sistema, caminho de rede, pasta inexistente ou pasta aninhada a outra já listada | tenta salvar na configuração | o painel recusa com motivo claro e mantém a configuração anterior intacta |
| AC-5 | requisição vinda de outro site ou de outro computador da rede | tenta alterar pastas configuradas ou registrar projeto manualmente | o painel recusa a alteração por segurança |
| AC-6 | uma pasta configurada fica indisponível (drive desligado/removido), é removida pelo usuário e adicionada de novo depois, ou não existe no computador atual (inclusive projeto registrado manualmente em drive desligado) | o painel varre ou inicia | os propósitos manuais salvos (inclusive os já existentes antes da atualização) não são apagados e voltam intactos quando a pasta ou projeto reaparecer; se nenhuma pasta salva existir neste computador, o painel tenta o fallback da pasta pai (sujeito ao FR-005, como no AC-1/AC-1b) e avisa quais pastas salvas não existem aqui (ver `[NEEDS CLARIFICATION 3]` para troca de disco/computador e conflito com homônimo durante indisponibilidade) |
| AC-7 | duas pastas base distintas contêm subpastas com o mesmo nome (ex.: `BaseA/App` e `BaseB/App`, ou `BaseA/Foo` e `BaseB/Foo-extra`, ou duas bases com o mesmo nome final, ou projeto registrado manualmente com nome repetido) | o painel varre as bases, inclusive na primeira varredura após a atualização ou após reordenar/desligar uma das bases | quem já possui o nome registrado pelo seu caminho (incluindo projetos já existentes antes da atualização e comparação sem diferenciar maiúsculas/minúsculas no Windows) mantém o nome estável independentemente da ordem ou da disponibilidade da outra base; o outro recebe identificador único e persistente sem sobrescrever o anterior nem herdar ligações, marcações ou histórico; cópias paralelas (`Foo-extra`) só se vinculam a projetos da mesma pasta base (ver `[NEEDS CLARIFICATION 3]` quando o caminho antigo não existe mais) |
| AC-8 | geração do dossiê e abertura do modal de novo projeto | o usuário visualiza o texto | exibe as pastas configuradas no momento, sem caminho fixo |

## 4. Requisitos

- **FR-001** O código de produção e a interface NÃO DEVEM conter caminho de pasta de projetos fixo como padrão obrigatório.
- **FR-002** A resolução das pastas base DEVE seguir a ordem de precedência aprovada (ver `[NEEDS CLARIFICATION]` 1), tentando o fallback para a pasta pai do painel quando nenhuma pasta configurada existir no computador atual. Todas as origens (interface, configuração externa e fallback da pasta pai) DEVEM passar pela validação do FR-005; se o fallback for recusado, nenhuma pasta base automática fica ativa e o painel exibe aviso na tela.
- **FR-003** A área permitida para registro manual e gravação em projetos DEVE derivar das pastas base ativas e da configuração explícita de raízes, sendo recalculada sem precisar reiniciar o servidor.
- **FR-004** Alterar pastas monitoradas e registrar projetos manualmente DEVEM aceitar apenas requisições da mesma origem e do próprio computador onde o painel roda.
- **FR-005** O painel DEVE recusar ativar ou cadastrar como pasta base (validando pelo caminho real, inclusive através de atalhos ou junções de diretório): raízes de unidade (como a raiz de um disco), pastas do sistema operacional, a pasta raiz de usuários, a raiz do perfil do usuário atual, pastas de dados de aplicativos do perfil, caminhos de rede (inclusive unidades de rede mapeadas), caminhos inexistentes e pastas aninhadas a outra já configurada. Pastas configuradas na tela, pastas vindas de configuração externa e o fallback automático para a pasta pai DEVEM passar pela mesma validação; caso o fallback seja recusado, o painel fica sem pasta base ativa e avisa na tela.
- **FR-006** Uma pasta base temporariamente indisponível, removida e readicionada depois, ou um projeto registrado manualmente em unidade desligada NÃO DEVEM causar perda definitiva de propósitos manuais salvos (inclusive os pré-existentes); ao voltar a ficar disponível, o propósito manual reaparece intacto.
- **FR-007** Projetos de pastas base diferentes (ou registrados manualmente) com o mesmo nome NÃO DEVEM sobrescrever um ao outro nem trocar de identidade quando a ordem mudar ou uma base sair do ar: o vínculo nome-caminho (já populado na migração inicial a partir dos projetos existentes e comparado sem diferenciar maiúsculas/minúsculas no Windows) deve ser persistente (com sufixo único em caso de conflito, mesmo quando duas bases têm o mesmo nome de pasta), e o pareamento de cópias paralelas por prefixo DEVE ocorrer apenas dentro da mesma pasta base (sujeito à definição do `[NEEDS CLARIFICATION 3]` para mudança de disco ou computador).
- **NFR-001** Os testes novos desta spec DEVEM rodar inteiramente em pastas temporárias isoladas, sem tocar o banco real nem projetos reais.

## 5. Casos de borda

- Banco copiado para outro computador: pastas salvas que não existem lá aparecem marcadas como ausentes; se nenhuma existir, entra o fallback da pasta pai sem apagar as configurações salvas.
- Pasta base aninhada (uma pasta pai e uma subpasta dela configuradas ao mesmo tempo): recusada no cadastro para evitar varredura duplicada e conflito de cópias paralelas.
- Pasta do próprio painel dentro da pasta pai: ignorada na descoberta de projetos monitorados.
- Erro de digitação ou permissão negada ao salvar pasta: mensagem clara sem perder a lista anterior.

## 6. Fora de escopo

- Alterar o comportamento dos testes legados que já leem o banco ou pastas reais fora desta spec.
- Mudar as regras de proteção das rotas antigas não relacionadas a pastas monitoradas ou registro (já registradas em `DISCOVERY`).
- Autenticação por usuário/senha para acesso remoto pela rede.

## 7. Pontos em aberto (`[NEEDS CLARIFICATION]`)

1. **[NEEDS CLARIFICATION — Precedência]:** Quando houver pastas salvas pela interface **e** configuração externa definida, qual vence? Opção A: pastas salvas pela interface vencem (a configuração externa serve de padrão inicial); Opção B: configuração externa vence sempre (útil para rodar em container/atalho).
2. **[NEEDS CLARIFICATION — Regressão de raízes permitidas]:** Hoje, sem lista explícita de raízes externas, a raiz permitida padrão permite registrar projetos irmãos em toda a pasta avô do painel, não só na pasta pai imediata. Com o novo padrão dinâmico, devemos manter a raiz permitida restrita às pastas base ativas (mais seguro) ou incluir também a pasta avô quando não houver configuração externa de raízes? Nota: na opção "incluir a pasta avô", ela pode coincidir com a raiz da unidade ou com a raiz do perfil do usuário; nesses casos aplica-se o FR-005 e a pasta avô não é incluída.
3. **[NEEDS CLARIFICATION 3 — Mudança de disco ou computador]:** Projeto com o mesmo nome achado em outro lugar, com o antigo indisponível: é o mesmo (leva propósito, ligações, marcações e histórico) ou um novo?
   - **Opção A (Recomendação da Claude):** É o **mesmo** projeto quando houver um **único** registro antigo ausente do disco **e** um **único** candidato novo sem vínculo com esse nome na varredura inteira (atualiza o caminho para o novo local e preserva propósito, ligações, marcações e histórico); quando os dois caminhos coexistirem no disco ou houver mais de um candidato novo/antigo, os novos são tratados como **novos** (recebem sufixo único).
     - **Consequência e impacto no AC-6 (Opção A):** se o drive antigo estiver apenas **desligado** (e não aposentado) e aparecer um projeto **homônimo** diferente sozinho em outra base ativa, o novo homônimo herda o propósito manual, as ligações, as marcações e o histórico do antigo; quando o drive antigo for religado depois, o projeto original volta como **projeto novo, com sufixo** e sem seus dados originais. Portanto, na Opção A, o **AC-6 passa a ter exceção** nesse cenário (só preserva intacto ao religar quando não surgiu homônimo isolado enquanto o drive estava fora do ar).
   - **Opção B:** É sempre um **novo** projeto (o nome permanece preso ao caminho original; o novo caminho recebe sufixo único e começa sem propósito, ligações ou histórico do antigo).
     - **Impacto no AC-6 (Opção B):** o **AC-6 vale 100% sem exceções** mesmo que um homônimo apareça enquanto o drive antigo estiver desligado (ao religar, o projeto original recupera seu nome, propósito, ligações e marcações); em troca, ao mover de fato um projeto para outro disco ou computador, ele ganha sufixo e não herda automaticamente os dados do caminho antigo.
