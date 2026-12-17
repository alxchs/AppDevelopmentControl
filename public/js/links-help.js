// Ajuda curta por passo e mensagens traduzidas do assistente de ligações (SPEC-0020 T5).
// Regra de ouro: máximo 3 linhas por ajuda, português simples e sem jargão técnico.

export const WIZARD_HELP = {
  step1: {
    title: 'Escolher o outro projeto',
    lines: [
      'Escolha com qual projeto este se relaciona.',
      'Digite parte do nome para filtrar rapidamente.',
      'Ligar é opcional: você pode cancelar a qualquer momento.',
    ],
    example: 'Exemplo: em "Vivere", escolha "KyraDB" para mostrar que um usa o outro.',
  },
  step2: {
    title: 'Escolher o tipo de relação',
    lines: [
      'Diga qual papel o outro projeto tem nesta ligação.',
      'Se escolher "Depende de", marque se uma falha no outro para este.',
    ],
    example: 'Exemplo: "Depende de" quando usa o banco ou biblioteca; "Veio de" quando foi copiado dele.',
  },
  strength: {
    title: 'Força da dependência',
    lines: [
      'Forte: se o outro quebrar ou mudar, este projeto quebra junto.',
      'Referência: este apenas consulta ou aproveita algo do outro, sem parar se ele mudar.',
    ],
    example: 'Exemplo: motor de dados principal = forte; ferramenta auxiliar = referência.',
  },
  step3: {
    title: 'Revisar e escolher onde salvar',
    lines: [
      'Confira a frase da ligação e veja exatamente o que vai mudar no arquivo do projeto.',
      'Nada é gravado até você clicar em "Gravar no projeto".',
    ],
    example: 'Exemplo: se não puder gravar agora, salve "Só no painel por enquanto" e grave depois.',
  },
};

export const KIND_DESCRIPTIONS = {
  depends_on: {
    label: 'Depende de',
    verb: 'depende de',
    phrase: 'Este projeto usa ou precisa do outro para funcionar.',
    example: 'Ex.: Vivere depende de KyraDB.',
  },
  derived_from: {
    label: 'Veio de',
    verb: 'veio de',
    phrase: 'Nasceu a partir do outro (cópia, renomeação ou substituição).',
    example: 'Ex.: KyraFiles veio de FilesApp.',
  },
  part_of: {
    label: 'Faz parte de',
    verb: 'faz parte de',
    phrase: 'Integra uma mesma suíte ou família de projetos.',
    example: 'Ex.: SmartDockGroups faz parte de DevToolchain.',
  },
  related: {
    label: 'Relacionado',
    verb: 'é relacionado a',
    phrase: 'Têm afinidade ou assunto em comum, sem dependência direta.',
    example: 'Ex.: KillTask é relacionado a OneToOneSupport.',
  },
};

export const STRENGTH_DESCRIPTIONS = {
  hard: {
    label: 'Se o outro quebrar, este quebra (forte)',
    short: 'Forte',
  },
  soft: {
    label: 'Apenas referência (fraca)',
    short: 'Referência',
  },
};

export const STATE_LABELS = {
  in_project: {
    label: 'No projeto',
    hint: 'Salva no controle do projeto e confirmada no histórico.',
  },
  awaiting_commit: {
    label: 'No projeto · aguardando commit',
    hint: 'Gravada no arquivo do projeto, aguardando confirmação (commit) no histórico do projeto. O painel nunca faz commit sozinho.',
  },
  draft: {
    label: 'Rascunho (só no painel)',
    hint: 'Salva apenas neste painel; grave no projeto para não perder se o banco for recriado.',
  },
  missing_in_project: {
    label: 'sumiu do projeto',
    hint: 'Foi gravada pelo painel antes, mas não aparece mais no arquivo do projeto.',
  },
  target_missing: {
    label: 'projeto não encontrado',
    hint: 'O projeto de destino não está mais no portfólio (renomeado ou removido).',
  },
};

export const WRITER_ERROR_MESSAGES = {
  no_project: {
    what: 'Projeto de origem não encontrado.',
    why: 'Ele não aparece na lista atual do portfólio.',
    action: 'Sincronize o painel e tente novamente.',
  },
  worktree_only: {
    what: 'Não foi possível gravar neste projeto.',
    why: 'O controle de produção dele existe apenas em uma pasta paralela (worktree).',
    action: 'Integre a pasta paralela na pasta principal do projeto antes de gravar.',
  },
  outside_roots: {
    what: 'Gravação bloqueada por segurança.',
    why: 'O caminho do arquivo aponta para fora das pastas monitoradas.',
    action: 'Verifique se não há atalhos apontando para fora e tente novamente.',
  },
  no_control: {
    what: 'Este projeto ainda não tem arquivo de controle de produção.',
    why: 'O painel nunca cria um controle novo sozinho.',
    action: 'Salve como rascunho ou copie o trecho para colar quando o projeto tiver controle.',
  },
  invalid_control: {
    what: 'O arquivo de controle do projeto está inválido.',
    why: 'Gravar sobre um arquivo com erro pode agravar o problema.',
    action: 'Corrija os erros do controle no projeto, sincronize e tente de novo.',
  },
  dirty_files: {
    what: 'Há alterações ainda não confirmadas no controle do projeto.',
    why: 'O painel evita misturar a gravação dele com trabalho em andamento.',
    action: 'Confirme ou descarte as alterações pendentes no projeto antes de gravar.',
  },
  file_changed: {
    what: 'O arquivo mudou depois da pré-visualização.',
    why: 'Para não gravar às cegas sobre mudanças recentes, a operação foi cancelada.',
    action: 'Gere a pré-visualização novamente e confira antes de confirmar.',
  },
  edit_failed: {
    what: 'Não foi possível preparar a edição do arquivo.',
    why: 'A estrutura do arquivo não permitiu inserir o trecho com segurança.',
    action: 'Use "Copiar trecho" e cole manualmente no projeto.',
  },
  write_failed: {
    what: 'A gravação no arquivo falhou.',
    why: 'O arquivo pode estar aberto por outro programa ou sem permissão de escrita.',
    action: 'Feche programas que estejam usando o arquivo e tente novamente; o original ficou intacto.',
  },
  event_write_failed: {
    what: 'Não foi possível registrar a gravação no histórico do projeto.',
    why: 'Houve erro ao gravar o arquivo de eventos, então o controle foi restaurado como estava.',
    action: 'Verifique permissões da pasta de produção do projeto e tente novamente.',
  },
  remove_failed: {
    what: 'Não foi possível localizar a ligação para remover do arquivo.',
    why: 'Ela pode já ter sido removida ou editada manualmente.',
    action: 'Sincronize o painel para atualizar a lista.',
  },
  no_undo_record: {
    what: 'Não há gravação recente disponível para desfazer.',
    why: 'Esta ligação não foi gravada por este painel recentemente.',
    action: 'Use "Remover ligação" para tirar do arquivo com pré-visualização.',
  },
  undo_invalid_json: {
    what: 'Não foi possível desfazer automaticamente.',
    why: 'Remover o trecho antigo deixaria o arquivo inconsistente.',
    action: 'Revise o arquivo do projeto manualmente ou use "Remover ligação".',
  },
  remote_client: {
    what: 'Gravar no projeto está desligado neste computador.',
    why: 'Você abriu o painel pela rede local, e alterações em arquivos só rodam no computador principal.',
    action: 'Abra o painel no computador onde ele roda para gravar, ou use "Só no painel" / "Copiar trecho".',
  },
  invalid_token: {
    what: 'A confirmação expirou ou já foi usada.',
    why: 'Cada pré-visualização gera uma autorização única válida por 2 minutos.',
    action: 'Clique para ver a pré-visualização novamente e confirmar.',
  },
};

export const SUGGESTIONS_HELP = {
  title: 'Sobre sugestões',
  lines: [
    'Sugestões são hipóteses com prova à vista — nunca são ligações confirmadas nem entram em alertas ou notas.',
    'Nada é gravado em nenhum projeto sem você abrir o assistente e confirmar no último passo.',
    'Recusas e projetos silenciados ficam salvos apenas neste painel.',
  ],
};

export const SUGGESTION_LEVELS = {
  confirmed_in_code: {
    label: 'Confirmada no código',
    note: '',
    hint: 'Referência em arquivo de construção, dependências ou submódulos, ou caminho em script ou configuração.',
  },
  cited_in_doc: {
    label: 'Citada em documento',
    note: 'pode ser só uma citação',
    hint: 'Caminho completo de outro projeto encontrado em documento ou texto.',
  },
  git_remote: {
    label: 'Mesmo repositório',
    note: 'pode ser cópia ou renomeação',
    hint: 'Dois projetos apontam para o mesmo endereço remoto.',
  },
  name_only: {
    label: 'Só o nome',
    note: 'pode ser coincidência de nome',
    hint: 'Apenas o nome de outro projeto citado em documento principal (escondida por padrão).',
  },
};

export function formatWriterError(code, fallbackReason) {
  const m = WRITER_ERROR_MESSAGES[code];
  if (!m) return fallbackReason || 'Não foi possível concluir a operação. Tente novamente.';
  return `${m.what} ${m.why} ${m.action}`;
}
