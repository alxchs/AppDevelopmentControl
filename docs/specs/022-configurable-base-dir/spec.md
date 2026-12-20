# SPEC-0022 — Diretório base dinâmico e pastas monitoradas configuráveis

Status: APROVADA (Alexandre, 18/12/2026: "sim"). Alterada em 18/12/2026: AC-7 e FR-007 alinhados à SPEC-0024 (pasta paralela segue o vínculo do git).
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
| AC-2 | configuração externa com uma ou mais pastas e nenhuma pasta salva na tela | o painel varre | varre todas as pastas válidas listadas e atualiza a área permitida de escrita |
| AC-2b | pastas salvas na tela e configuração externa apontando para outra pasta | o painel varre | valem as pastas salvas na tela; a configuração externa serve só de padrão inicial |
| AC-3 | o painel aberto no próprio computador onde roda | o usuário adiciona ou remove uma pasta base válida na tela | a configuração é salva, passa a valer na hora sem reiniciar o servidor, e a lista de projetos reflete a mudança |
| AC-4 | tentativa de salvar raiz de unidade, pasta do sistema, caminho de rede, pasta inexistente ou pasta aninhada a outra já listada | tenta salvar na configuração | o painel recusa com motivo claro e mantém a configuração anterior intacta |
| AC-5 | requisição vinda de outro site ou de outro computador da rede | tenta alterar pastas configuradas ou registrar projeto manualmente | o painel recusa a alteração por segurança |
| AC-6 | uma pasta configurada fica indisponível (drive desligado/removido), é removida pelo usuário e adicionada de novo depois, ou não existe no computador atual (inclusive projeto registrado manualmente em drive desligado) | o painel varre ou inicia | os propósitos manuais salvos (inclusive os já existentes antes da atualização) não são apagados e voltam intactos quando a pasta ou projeto reaparecer; se nenhuma pasta salva existir neste computador, o painel tenta a configuração externa e depois a pasta pai (sujeitas ao FR-005, como no AC-1/AC-1b) e avisa quais pastas salvas não existem aqui (única exceção à preservação: AC-9) |
| AC-7 | duas pastas base distintas contêm subpastas com o mesmo nome (ex.: `BaseA/App` e `BaseB/App`, ou `BaseA/Foo` e `BaseB/Foo-extra`, ou duas bases com o mesmo nome final, ou projeto registrado manualmente com nome repetido) | o painel varre as bases, inclusive na primeira varredura após a atualização ou após reordenar/desligar uma das bases | quem já possui o nome registrado pelo seu caminho (incluindo projetos já existentes antes da atualização e comparação sem diferenciar maiúsculas/minúsculas no Windows) mantém o nome estável independentemente da ordem ou da disponibilidade da outra base; o outro recebe identificador único e persistente sem sobrescrever o anterior nem herdar ligações, marcações ou histórico; pasta paralela reconhecida pelo git fica no projeto dela mesmo que esteja em outra pasta base (SPEC-0024); o vínculo só pelo nome (pasta sobrando, `Foo-extra`) vale apenas dentro da mesma pasta base (quando o caminho antigo não existe mais, vale o AC-9) |
| AC-8 | geração do dossiê e abertura do modal de novo projeto | o usuário visualiza o texto | exibe as pastas configuradas no momento, sem caminho fixo |
| AC-9 | um projeto cujo caminho salvo não existe mais e um projeto de mesmo nome em outra pasta monitorada | o painel varre | havendo um único registro antigo ausente e um único candidato novo com esse nome, é o mesmo projeto: mantém propósito, ligações, marcações e histórico. Se os dois caminhos existirem, ou houver mais de um candidato, os novos entram como novos, com sufixo, e o registro antigo fica intacto. Consequência aceita: se o antigo estava só desligado, o homônimo herda os dados e o original volta depois como projeto novo, com sufixo |
| AC-10 | uma pasta fora das pastas monitoradas e fora das raízes definidas em configuração externa | o usuário tenta registrá-la em "Novo projeto" | o painel recusa e diz que é preciso incluir a pasta nas monitoradas |

## 4. Requisitos

- **FR-001** O código de produção e a interface NÃO DEVEM conter caminho de pasta de projetos fixo como padrão obrigatório.
- **FR-002** A resolução das pastas base DEVE seguir esta ordem: (1) pastas salvas na tela que existam neste computador; (2) configuração externa; (3) pasta pai do painel. Todas as origens (interface, configuração externa e fallback da pasta pai) DEVEM passar pela validação do FR-005; se o fallback for recusado, nenhuma pasta base automática fica ativa e o painel exibe aviso na tela.
- **FR-003** A área permitida para registro manual e gravação em projetos DEVE derivar somente das pastas base ativas e, quando existir, da configuração explícita de raízes (a pasta avó do painel não é liberada por padrão), sendo recalculada sem precisar reiniciar o servidor.
- **FR-004** Alterar pastas monitoradas e registrar projetos manualmente DEVEM aceitar apenas requisições da mesma origem e do próprio computador onde o painel roda.
- **FR-005** O painel DEVE recusar ativar ou cadastrar como pasta base (validando pelo caminho real, inclusive através de atalhos ou junções de diretório): raízes de unidade (como a raiz de um disco), pastas do sistema operacional, a pasta raiz de usuários, a raiz do perfil do usuário atual, pastas de dados de aplicativos do perfil, caminhos de rede (inclusive unidades de rede mapeadas), caminhos inexistentes e pastas aninhadas a outra já configurada. Pastas configuradas na tela, pastas vindas de configuração externa e o fallback automático para a pasta pai DEVEM passar pela mesma validação; caso o fallback seja recusado, o painel fica sem pasta base ativa e avisa na tela.
- **FR-006** Uma pasta base temporariamente indisponível, removida e readicionada depois, ou um projeto registrado manualmente em unidade desligada NÃO DEVEM causar perda definitiva de propósitos manuais salvos (inclusive os pré-existentes); ao voltar a ficar disponível, o propósito manual reaparece intacto, com a única exceção do FR-008.
- **FR-007** Projetos de pastas base diferentes (ou registrados manualmente) com o mesmo nome NÃO DEVEM sobrescrever um ao outro nem trocar de identidade quando a ordem mudar ou uma base sair do ar: o vínculo nome-caminho (já populado na migração inicial a partir dos projetos existentes e comparado sem diferenciar maiúsculas/minúsculas no Windows) deve ser persistente (com sufixo único em caso de conflito, mesmo quando duas bases têm o mesmo nome de pasta), e o vínculo só pelo nome (pasta sobrando) DEVE ocorrer apenas dentro da mesma pasta base, sem afetar o vínculo pelo git definido na SPEC-0024 (mudança de disco ou computador: FR-008).
- **FR-008** Quando o caminho antigo de um projeto não existir mais e houver, na varredura inteira, um único registro antigo ausente e um único candidato novo com o mesmo nome, o painel DEVE tratá-los como o mesmo projeto, preservando propósito, ligações, marcações e histórico; em qualquer outro caso o candidato DEVE entrar como projeto novo, com sufixo.
- **NFR-001** Os testes novos desta spec DEVEM rodar inteiramente em pastas temporárias isoladas, sem tocar o banco real nem projetos reais.

## 5. Casos de borda

- Banco copiado para outro computador: pastas salvas que não existem lá aparecem marcadas como ausentes; se nenhuma existir, entra o fallback da pasta pai sem apagar as configurações salvas.
- Pasta base aninhada (uma pasta pai e uma subpasta dela configuradas ao mesmo tempo): recusada no cadastro para evitar varredura duplicada e conflito de cópias paralelas.
- Pasta do próprio painel dentro da pasta pai: aparece como projeto, como os demais (alterado em 19/12/2026: a SPEC-0024, AC-1, mandou o painel passar a aparecer; a redação anterior, "ignorada", vinha do rascunho antigo).
- Erro de digitação ou permissão negada ao salvar pasta: mensagem clara sem perder a lista anterior.
- Remover na tela todas as pastas salvas: o painel volta à configuração externa e, sem ela, à pasta pai.
- Projeto já registrado fora das pastas monitoradas: continua aparecendo, mas o painel não grava nele até a pasta dele ser incluída.

## 6. Fora de escopo

- Alterar o comportamento dos testes legados que já leem o banco ou pastas reais fora desta spec.
- Mudar as regras de proteção das rotas antigas não relacionadas a pastas monitoradas ou registro (já registradas em `DISCOVERY`).
- Autenticação por usuário/senha para acesso remoto pela rede.

## 7. Decisões (Alexandre, 18/12/2026)

Não há ponto em aberto.

1. **Precedência:** a pasta salva na tela vence a configuração externa, que serve de padrão inicial (FR-002, AC-2b).
2. **Área permitida:** "Novo projeto" não aceita pasta fora das monitoradas; para usar outra, inclua a pasta nas monitoradas (FR-003, AC-10).
3. **Mudança de disco ou computador:** mesmo nome em outro lugar, com o antigo ausente e um único candidato, é o mesmo projeto. Risco aceito: um homônimo diferente pode herdar os dados do que estava só desligado (FR-008, AC-9).
