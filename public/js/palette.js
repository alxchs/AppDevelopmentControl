// SPEC-0019: procurar tudo com Ctrl+K. Projetos, specs, pendencias, commits e acoes numa caixa so.
import { escapeHtml } from './markdown.js';
import { searchAll, highlight, GROUPS } from './search.js';
import { pageHref } from './project-page.js';
import { inboxHref } from './inbox.js';
import { THEMES, applyTheme } from './theme.js';

const INDEX_TTL_MS = 60 * 1000;

export function initPalette({ commands = [] } = {}) {
  const state = { index: null, loadedAt: 0, open: false, active: 0, flat: [], returnFocus: null, timer: null, lastMs: null };
  const allCommands = [
    ...commands,
    ...THEMES.map((t) => ({ id: `theme-${t.id}`, label: `Tema: ${t.name}`, keywords: `tema cor ${t.group}`, run: () => applyTheme(t.id) }))
  ];

  const scrim = document.createElement('div');
  scrim.className = 'ux-k-scrim';
  scrim.hidden = true;
  scrim.innerHTML = `
    <div class="ux-k" role="dialog" aria-modal="true" aria-label="Procurar tudo">
      <div class="ux-k-head">
        <input class="ux-k-input" type="text" role="combobox" aria-expanded="true" aria-controls="ux-k-list" aria-autocomplete="list"
          placeholder="Procurar projetos, specs, pendências, commits ou ações" autocomplete="off" spellcheck="false">
        <button type="button" class="ux-k-close" aria-label="Fechar">Esc</button>
      </div>
      <div class="ux-k-list" id="ux-k-list" role="listbox" aria-label="Resultados"></div>
      <div class="ux-k-foot ux-muted ux-small">↑ ↓ andam · Enter abre · Esc fecha</div>
    </div>`;
  document.body.appendChild(scrim);
  const input = scrim.querySelector('.ux-k-input');
  const list = scrim.querySelector('.ux-k-list');

  async function loadIndex() {
    if (state.index && Date.now() - state.loadedAt < INDEX_TTL_MS) return;
    try {
      const res = await fetch('/api/search-index');
      if (res.ok) { state.index = await res.json(); state.loadedAt = Date.now(); }
    } catch (e) { /* sem servidor: busca so nas acoes */ }
  }

  function itemHtml(r, i) {
    const it = r.item;
    const hl = (field, text) => highlight(text, r.ranges[field], escapeHtml);
    let main = '';
    let sub = '';
    if (r.kind === 'specs') { main = hl('title', it.title); sub = `${hl('id', it.id)} · ${hl('project', it.project)}`; }
    else if (r.kind === 'projects') { main = hl('title', it.name); sub = r.ranges.folders ? `Pastas: ${hl('folders', it.folders)}` : (r.ranges.purpose ? hl('purpose', it.purpose) : escapeHtml((it.purpose || it.stack || '').slice(0, 120))); }
    else if (r.kind === 'actions') { main = hl('title', it.text || it.title); sub = `${hl('project', it.project)} · ${hl('file', it.file || '')}${it.mark === 'seen' ? ' · visto' : ''}`; }
    else if (r.kind === 'commits') { main = hl('title', it.message); sub = `${hl('project', it.project)} · ${hl('hash', it.hash)}${it.date ? ` · ${escapeHtml(it.date.slice(0, 10))}` : ''}`; }
    else { main = hl('title', it.label); }
    return `<div class="ux-k-item" role="option" id="ux-k-opt-${i}" data-i="${i}" aria-selected="${i === state.active}">
      <span class="ux-k-main">${main}</span>${sub ? `<span class="ux-k-sub">${sub}</span>` : ''}</div>`;
  }

  function render() {
    const q = input.value.trim();
    const t0 = performance.now();
    let groups;
    if (!q) {
      groups = [{ key: 'commands', label: 'Ações', total: allCommands.length, results: allCommands.slice(0, 8).map((c) => ({ kind: 'commands', item: c, ranges: {} })) }];
    } else {
      groups = searchAll(q, { ...(state.index || {}), commands: allCommands });
    }
    state.flat = groups.flatMap((g) => g.results);
    // Os grupos ficam na ordem fixa (AC-2); a selecao comeca no resultado que bateu melhor, em qualquer grupo.
    if (state.pickBest && q) {
      let best = 0;
      state.flat.forEach((r, i) => { if ((r.score || 0) > (state.flat[best].score || 0)) best = i; });
      state.active = best;
    }
    state.pickBest = false;
    state.active = Math.min(state.active, Math.max(0, state.flat.length - 1));
    let i = 0;
    list.innerHTML = state.flat.length
      ? groups.map((g) => `<div class="ux-k-group" role="group" aria-label="${g.label}">
          <div class="ux-k-gtitle" aria-hidden="true">${g.label}${g.total > g.results.length ? ` <span>${g.results.length} de ${g.total}</span>` : ''}</div>
          ${g.results.map((r) => itemHtml(r, i++)).join('')}</div>`).join('')
      : `<p class="ux-k-empty">Nada encontrado para “${escapeHtml(q)}”. Se for algo novo, use Sincronizar e procure de novo.</p>`;
    input.setAttribute('aria-activedescendant', state.flat.length ? `ux-k-opt-${state.active}` : '');
    state.lastMs = performance.now() - t0;
    scrim.dataset.lastMs = state.lastMs.toFixed(1);
  }

  function setActive(n) {
    if (!state.flat.length) return;
    state.active = (n + state.flat.length) % state.flat.length;
    list.querySelectorAll('.ux-k-item').forEach((el) => el.setAttribute('aria-selected', String(Number(el.dataset.i) === state.active)));
    input.setAttribute('aria-activedescendant', `ux-k-opt-${state.active}`);
    list.querySelector(`#ux-k-opt-${state.active}`)?.scrollIntoView({ block: 'nearest' });
  }

  function choose(i = state.active) {
    const r = state.flat[i];
    if (!r) return;
    const it = r.item;
    close(false);
    if (r.kind === 'specs') location.hash = pageHref(it.project, it.id);
    else if (r.kind === 'projects') location.hash = pageHref(it.name);
    else if (r.kind === 'actions') location.hash = inboxHref(it.fingerprint);
    else if (r.kind === 'commits') location.hash = pageHref(it.project);
    else it.run();
  }

  async function open() {
    if (state.open) { input.select(); return; }
    state.open = true;
    state.returnFocus = document.activeElement;
    scrim.hidden = false;
    document.body.classList.add('ux-k-open');
    input.value = '';
    state.active = 0;
    render();
    input.focus();
    await loadIndex();
    if (state.open) render();
  }

  function close(returnFocus = true) {
    if (!state.open) return;
    state.open = false;
    scrim.hidden = true;
    document.body.classList.remove('ux-k-open');
    if (returnFocus && state.returnFocus && typeof state.returnFocus.focus === 'function') state.returnFocus.focus();
  }

  input.addEventListener('input', () => {
    clearTimeout(state.timer);
    state.active = 0;
    state.pickBest = true;
    state.timer = setTimeout(() => { state.timer = null; render(); }, 40);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(state.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(state.active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (state.timer) { clearTimeout(state.timer); state.timer = null; render(); } choose(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') { e.preventDefault(); setActive(state.active + (e.shiftKey ? -1 : 1)); }
  });
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const el = e.target.closest('.ux-k-item'); if (el) choose(Number(el.dataset.i)); });
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  scrim.querySelector('.ux-k-close').addEventListener('click', () => close());

  // Ctrl+K (ou Cmd+K) em qualquer lugar do painel, ate dentro de campo de texto (borda da spec).
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      e.stopPropagation();
      open();
    }
  }, true);

  return { open, close, get lastMs() { return state.lastMs; } };
}

export { GROUPS };
