// BUG-0001: retorno visual do botao Sincronizar. A varredura leva dezenas de segundos;
// o navegador mostra sozinho que ela esta em andamento, sem depender de resposta do servidor.
export function startSyncFeedback({
  button,
  pill,
  now = () => Date.now(),
  setInterval = (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval = (id) => globalThis.clearInterval(id)
}) {
  const label = button.innerHTML;
  const previous = pill ? { text: pill.textContent, className: pill.className } : null;
  const startedAt = now();

  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="ux-spinner" aria-hidden="true"></span>Sincronizando…';

  const render = () => {
    if (!pill) return;
    pill.textContent = `Sincronizando há ${Math.floor((now() - startedAt) / 1000)} s`;
    pill.className = 'ux-meta-warn';
  };
  render();
  const timer = setInterval(render, 1000);

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.innerHTML = label;
      if (previous) {
        pill.textContent = previous.text;
        pill.className = previous.className;
      }
    }
  };
}

export function syncErrorMessage(error) {
  // fetch lanca TypeError quando nao consegue falar com o servidor.
  if (error instanceof TypeError) return 'O painel não respondeu: o servidor parece estar parado.';
  return `Erro na sincronização: ${error.message}`;
}
