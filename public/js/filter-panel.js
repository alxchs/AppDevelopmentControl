// SPEC-0023: painel "Filtros" (grupos com contagem) e etiquetas dos filtros em vigor.
import { GROUPS, optionsOf, countOptions, effectiveFilters, removeFilter, toggleOption, isSelected, exportRows, toCsv, toJson } from './filters.js';
import { createViewStore } from './saved-views.js';

export function panelHtml(projects, facets, terms, esc) {
  const counts = countOptions(projects, facets, terms);
  return GROUPS.map((g) => `<fieldset class="ux-fg"><legend>${esc(g.label)}</legend><div class="ux-fg-options">${optionsOf(g.key, projects).map((o) => {
    const n = counts[g.key][o.value] || 0;
    const on = isSelected(facets, g.key, o.value);
    return `<button type="button" class="ux-opt${n === 0 ? ' zero' : ''}" aria-pressed="${on}" data-g="${esc(g.key)}" data-v="${esc(o.value)}">${esc(o.label)}<span>${n}</span></button>`;
  }).join('')}</div></fieldset>`).join('');
}

export function tagsHtml(tags, esc) {
  if (!tags.length) return '';
  return tags.map((t) => `<button type="button" class="ux-tag" data-g="${esc(t.key)}" data-v="${esc(t.value)}" aria-label="Remover filtro ${esc(t.label)}">${esc(t.label)}<span aria-hidden="true">×</span></button>`).join('')
    + '<button type="button" class="ux-tag-clear" data-action="clear-filters">Limpar tudo</button>';
}

const REASONS = { vazio: 'Dê um nome à visão.', repetido: 'Já existe uma visão com esse nome.' };

export function viewsHtml(views, { persistent, editing }, esc) {
  const items = views.map((v) => (v.name === editing
    ? `<li><form class="ux-view-rename" data-old="${esc(v.name)}"><input class="ux-view-input" aria-label="Novo nome" value="${esc(v.name)}"><button type="submit" class="ux-btn ux-ghost">Salvar nome</button></form></li>`
    : `<li><button type="button" class="ux-view-open" data-open="${esc(v.name)}">${esc(v.name)}</button>
      <button type="button" class="ux-view-act" data-rename="${esc(v.name)}" aria-label="Renomear ${esc(v.name)}">Renomear</button>
      <button type="button" class="ux-view-act" data-remove="${esc(v.name)}" aria-label="Excluir ${esc(v.name)}">Excluir</button></li>`)).join('');
  return `${persistent ? '' : '<p class="ux-warnings">Este navegador não deixa guardar: as visões valem só até fechar a página.</p>'}
    ${views.length ? `<ul class="ux-view-list">${items}</ul>` : '<p class="ux-warnings">Nenhuma visão salva neste navegador e endereço.</p>'}`;
}

function setupViews({ getViewQuery, applyView, escapeHtml }) {
  const $ = (id) => document.getElementById(id);
  const store = createViewStore(() => window.localStorage);
  const button = $('btn-views');
  const panel = $('views-panel');
  const form = $('view-save');
  const input = $('view-name');
  const message = $('view-message');
  const list = $('view-list');
  let editing = null;

  const render = () => { list.innerHTML = viewsHtml(store.list(), { persistent: store.persistent, editing }, escapeHtml); };
  const say = (text, offerReplace = false) => {
    message.textContent = text;
    $('btn-view-replace').hidden = !offerReplace;
  };
  const setOpen = (open) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    editing = null;
    say('');
    if (open) render();
  };
  const save = (replace) => {
    const result = store.save(input.value, getViewQuery(), { replace });
    if (!result.ok) return say(REASONS[result.reason], result.reason === 'repetido');
    say(`Visão “${input.value.trim()}” salva.`);
    input.value = '';
    render();
  };

  button.addEventListener('click', () => setOpen(panel.hidden));
  [button, panel].forEach((el) => el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.stopPropagation();
    setOpen(false);
    button.focus();
  }));
  form.addEventListener('submit', (e) => { e.preventDefault(); save(false); });
  $('btn-view-replace').addEventListener('click', () => save(true));
  list.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = store.rename(e.target.dataset.old, e.target.querySelector('input').value);
    if (!result.ok) return say(REASONS[result.reason]);
    editing = null;
    say('');
    render();
  });
  list.addEventListener('click', (e) => {
    const target = e.target.closest('button');
    if (!target) return;
    const { open, rename, remove } = target.dataset;
    if (open !== undefined) {
      const view = store.list().find((v) => v.name === open);
      if (view) { applyView(view.query); say(`Visão “${open}” aberta.`); }
    } else if (rename !== undefined) {
      editing = rename;
      render();
      list.querySelector('.ux-view-rename input')?.select();
    } else if (remove !== undefined) {
      store.remove(remove);
      say(`Visão “${remove}” excluída.`);
      render();
      input.focus();
    }
  });
}

// Baixa a lista filtrada, na ordem da tela, sem pedir nada ao servidor.
function setupExport(getFiltered) {
  const download = (extension, type, content) => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `projetos-filtrados-${day}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.getElementById('btn-export-csv').addEventListener('click', () => download('csv', 'text/csv;charset=utf-8', toCsv(exportRows(getFiltered()))));
  document.getElementById('btn-export-json').addEventListener('click', () => download('json', 'application/json', toJson(exportRows(getFiltered()))));
}

export function setupFilterPanel({ getState, setState, getProjects, getFiltered, getViewQuery, applyView, escapeHtml }) {
  const $ = (id) => document.getElementById(id);
  const button = $('btn-filters');
  const panel = $('filter-panel');
  const tags = $('filter-tags');
  const warnings = $('filter-warnings');
  let last = { facets: {}, terms: [], tags: [] };

  // Redesenhar nao pode tirar o foco de quem esta no teclado.
  const keepFocus = (box, draw) => {
    const el = box.contains(document.activeElement) ? document.activeElement : null;
    const key = el && { g: el.dataset.g, v: el.dataset.v };
    draw();
    if (key?.g) [...box.querySelectorAll('[data-g]')].find((b) => b.dataset.g === key.g && b.dataset.v === key.v)?.focus();
  };

  function renderPanel() {
    if (panel.hidden) return;
    keepFocus(panel, () => { panel.innerHTML = panelHtml(getProjects(), last.facets, last.terms, escapeHtml); });
  }

  function update(filters = effectiveFilters(getState())) {
    last = filters;
    button.textContent = last.tags.length ? `Filtros (${last.tags.length})` : 'Filtros';
    tags.hidden = !last.tags.length;
    tags.innerHTML = tagsHtml(last.tags, escapeHtml);
    warnings.hidden = !last.warnings?.length;
    warnings.textContent = (last.warnings || []).join(' · ');
    renderPanel();
  }

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    renderPanel();
  }

  button.addEventListener('click', () => setOpen(panel.hidden));
  [button, panel].forEach((el) => el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.stopPropagation();
    setOpen(false);
    button.focus();
  }));
  panel.addEventListener('click', (e) => {
    const option = e.target.closest('[data-g]');
    if (option) setState(toggleOption(getState(), option.dataset.g, option.dataset.v));
  });
  tags.addEventListener('click', (e) => {
    const tag = e.target.closest('[data-g]');
    if (!tag) return;
    const index = [...tags.children].indexOf(tag);
    setState(removeFilter(getState(), tag.dataset.g, tag.dataset.v));
    // O foco vai para a etiqueta que ocupou o lugar, ou para o botao "Filtros".
    (tags.querySelectorAll('[data-g]')[index] || button).focus();
  });

  setupViews({ getViewQuery, applyView, escapeHtml });
  setupExport(getFiltered);
  return { update };
}
