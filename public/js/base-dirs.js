// SPEC-0022: pastas monitoradas no modal "Novo projeto".
const SOURCE_NOTE = { env: 'padrão da configuração externa', parent: 'padrão: a pasta do painel', fixed: 'fixa' };

// Uma linha por pasta: a salva na tela (com o problema, se houver) e a que esta valendo por padrao.
export function baseDirRows(state) {
  const problems = new Map([
    ...state.missing.map(p => [p, 'ausente neste computador']),
    ...state.invalid.map(i => [i.path, i.reason])
  ]);
  const rows = state.configured.map(path => ({
    path,
    note: problems.get(path) || 'monitorada',
    problem: problems.has(path),
    removable: state.can_write
  }));
  for (const path of state.effective) {
    if (state.source !== 'saved') rows.push({ path, note: SOURCE_NOTE[state.source] || 'monitorada', problem: false, removable: false });
  }
  return rows;
}

// Lista a gravar: parte das salvas; sem nenhuma salva, das que estao valendo, para nao sumir com o que ja aparecia.
export function nextDirs(state, { add, remove } = {}) {
  const base = state.configured.length ? state.configured : state.effective;
  return add ? [...base, add] : base.filter(path => path !== remove);
}

export function setupBaseDirs({ escapeHtml, alertIcon, onSaved, fetch = (...args) => globalThis.fetch(...args) }) {
  const el = id => document.getElementById(id);
  let state = null;

  const showError = message => {
    el('base-dirs-error').textContent = message;
    el('base-dirs-error').classList.toggle('hidden', !message);
  };

  function render() {
    el('base-dirs-list').innerHTML = baseDirRows(state).map(r => `
      <li class="flex items-start justify-between gap-3 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
        <div class="min-w-0">
          <code class="text-xs text-slate-200 break-all">${escapeHtml(r.path)}</code>
          <div class="text-xs flex items-start gap-1 ${r.problem ? 'ux-meta-alert' : 'text-slate-400'}">${r.problem ? alertIcon : ''}<span>${escapeHtml(r.note)}</span></div>
        </div>
        ${r.removable ? `<button type="button" class="text-xs text-slate-400 hover:text-slate-200 shrink-0" data-remove-dir="${escapeHtml(r.path)}">Remover</button>` : ''}
      </li>`).join('');
    const warnings = [
      state.fallback_rejected && `A pasta ${state.fallback_rejected.path} não pode ser monitorada: ${state.fallback_rejected.reason}`,
      ...state.invalid_external.map(i => `Configuração externa ignorada (${i.path}): ${i.reason}`),
      !state.can_write && 'Para mudar as pastas ou registrar projetos, abra o painel no computador onde ele roda.'
    ].filter(Boolean);
    el('base-dirs-warnings').innerHTML = warnings.map(w => `<p class="text-xs ux-meta-alert">${alertIcon}<span>${escapeHtml(w)}</span></p>`).join('');
    el('base-dirs-add').classList.toggle('hidden', !state.can_write);
    el('btn-submit-add').disabled = !state.can_write;
    el('btn-submit-add').classList.toggle('opacity-50', !state.can_write);
  }

  async function refresh() {
    showError('');
    el('base-dirs-input').value = '';
    try {
      const res = await fetch('/api/settings/base-dirs');
      if (!res.ok) throw new Error(`o painel respondeu ${res.status}`);
      state = await res.json();
      render();
    } catch (e) {
      showError(`Não foi possível ler as pastas monitoradas: ${e.message}`);
    }
  }

  async function save(dirs) {
    showError('');
    try {
      const res = await fetch('/api/settings/base-dirs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dirs }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar');
      state = data;
      el('base-dirs-input').value = '';
      render();
      await onSaved();
    } catch (e) {
      showError(e.message);
    }
  }

  el('base-dirs-section').addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-dir]');
    if (remove && state) return save(nextDirs(state, { remove: remove.dataset.removeDir }));
    if (event.target.closest('#btn-add-base-dir') && state) {
      const add = el('base-dirs-input').value.trim();
      if (!add) return showError('Informe o caminho completo da pasta.');
      save(nextDirs(state, { add }));
    }
  });

  return { refresh };
}
