// SPEC-0015: caixa de entrada "Esperando voce" (#/inbox e aba da pagina do projeto).
// Lista a esquerda, detalhe a direita; "visto" desce para o fim e continua contando, "nao e pendencia" sai da contagem.
import { escapeHtml } from './markdown.js';
import { enterPage, leavePage, setPageTitle } from './views.js';
import { registerProjectTab, pageHref } from './project-page.js';

let actions = null;
const listeners = new Set();

export function setInboxActions(list) { actions = Array.isArray(list) ? list : []; }
export function onInboxChange(fn) { listeners.add(fn); }

async function ensureActions() {
  if (actions) return actions;
  const res = await fetch('/api/alexandre-actions?all=1');
  actions = res.ok ? await res.json() : [];
  return actions;
}

export const inboxHref = (fp) => `#/inbox${fp ? `/${encodeURIComponent(fp)}` : ''}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const firstLine = (s) => String(s || '').split('\n').map((l) => l.replace(/^[-*+]\s+/, '').replace(/^\[[ xX]\]\s*/, '').replace(/[*_`#]/g, '').trim()).find(Boolean) || '';

// Pendentes: sem marcacao primeiro (mais antigos no topo), depois os vistos.
export function sortOpen(list) {
  return list.filter((a) => a.mark !== 'dismissed').sort((a, b) =>
    (a.mark === 'seen') - (b.mark === 'seen') || (b.days_waiting || 0) - (a.days_waiting || 0) || a.project_name.localeCompare(b.project_name));
}

async function postMark(item, mark) {
  const res = await fetch('/api/actions/mark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: item.project_name, fingerprint: item.fingerprint, mark })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  item.mark = mark;
  item.marked_at = mark ? new Date().toISOString() : null;
  listeners.forEach((fn) => fn({ project: item.project_name, open_count: body.open_count, actions }));
}

// Uma caixa de entrada desenhada dentro de `root` (pagina inteira ou aba de projeto).
export class InboxView {
  constructor(root, { project = null, selected = null, onSelect = () => {}, showProject = !project } = {}) {
    Object.assign(this, { root, project, selected, onSelect, showProject, view: 'open', busy: false });
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('keydown', (e) => this.onKey(e));
  }

  items() {
    const mine = (actions || []).filter((a) => !this.project || a.project_name === this.project);
    return this.view === 'open' ? sortOpen(mine) : mine.filter((a) => a.mark).sort((a, b) => String(b.marked_at || '').localeCompare(String(a.marked_at || '')));
  }

  counts() {
    const mine = (actions || []).filter((a) => !this.project || a.project_name === this.project);
    return { open: mine.filter((a) => a.mark !== 'dismissed').length, marked: mine.filter((a) => a.mark).length };
  }

  render({ focusList = false } = {}) {
    const items = this.items();
    if (!items.some((a) => a.fingerprint === this.selected)) this.selected = items[0] ? items[0].fingerprint : null;
    const c = this.counts();
    this.root.innerHTML = `
      <div class="ux-ib">
        <div class="ux-ib-tabs" role="tablist" aria-label="Filtro da caixa de entrada">
          <button type="button" role="tab" class="ux-pp-tab" data-ib-view="open" aria-selected="${this.view === 'open'}">Pendentes <span>${c.open}</span></button>
          <button type="button" role="tab" class="ux-pp-tab" data-ib-view="marked" aria-selected="${this.view === 'marked'}">Marcados <span>${c.marked}</span></button>
          <span class="ux-ib-keys ux-muted ux-small">J/K andam · V visto · N não é pendência · U desfaz</span>
        </div>
        <div class="ux-ib-body">
          <ol class="ux-ib-list" role="listbox" aria-label="Itens">${items.length ? items.map((a) => this.itemHtml(a)).join('') :
            `<li class="ux-pp-empty">${this.view === 'open' ? 'Nada espera por você aqui.' : 'Nenhum item marcado.'}</li>`}</ol>
          <article class="ux-ib-detail" aria-live="polite">${this.detailHtml(items.find((a) => a.fingerprint === this.selected))}</article>
        </div>
      </div>`;
    if (focusList) this.focusSelected();
  }

  itemHtml(a) {
    const on = a.fingerprint === this.selected;
    return `<li role="option" aria-selected="${on}" class="ux-ib-item${on ? ' selected' : ''}${a.mark === 'seen' ? ' seen' : ''}" data-fp="${escapeHtml(a.fingerprint)}" tabindex="${on ? 0 : -1}">
      <span class="ux-ib-item-top">${this.showProject ? `<b>${escapeHtml(a.project_name)}</b>` : `<code>${escapeHtml(a.file_path)}</code>`}<span>${a.days_waiting != null ? plural(a.days_waiting, 'dia', 'dias') : ''}</span></span>
      <span class="ux-ib-item-text">${escapeHtml(firstLine(a.hints?.todo || a.body || a.snippet || a.title).slice(0, 140))}</span>
      ${a.mark ? `<span class="ux-ib-tag">${a.mark === 'seen' ? 'visto' : 'não é pendência'}</span>` : ''}
    </li>`;
  }

  detailHtml(a) {
    if (!a) return '<div class="ux-pp-reader-empty"><p>Escolha um item.</p></div>';
    const h = a.hints || {};
    const where = `${escapeHtml(a.file_path)}${a.line ? `:${a.line}` : ''}`;
    const todo = h.todo || firstLine(a.body || a.snippet || a.title);
    return `
      <p class="ux-pp-reader-id"><a href="${pageHref(a.project_name)}" class="ux-ib-project">${escapeHtml(a.project_name)}</a> · <code>${where}</code>${a.source_worktree ? ` <span class="ux-muted ux-small">(worktree ${escapeHtml(a.source_worktree)})</span>` : ''}</p>
      <h2 class="ux-pp-reader-title" tabindex="-1">${escapeHtml(a.title)}</h2>
      <dl class="ux-ib-facts">
        <div><dt>O que você precisa fazer</dt><dd>${escapeHtml(todo)}</dd></div>
        ${h.unlocks ? `<div><dt>Destrava</dt><dd>${escapeHtml(h.unlocks)}</dd></div>` : ''}
        <div><dt>Dono</dt><dd>${escapeHtml(h.owner || 'Alexandre')}</dd></div>
        <div><dt>Parado há</dt><dd>${a.days_waiting != null ? plural(a.days_waiting, 'dia', 'dias') : '—'}</dd></div>
      </dl>
      <h3 class="ux-ib-h">Trecho do arquivo</h3>
      <pre class="ux-ib-snippet">${escapeHtml(a.body || a.snippet || '')}</pre>
      <div class="ux-ib-actions">
        ${a.mark !== 'seen' ? '<button type="button" class="ux-btn ux-ghost" data-ib-mark="seen">Visto <kbd>V</kbd></button>' : ''}
        ${a.mark !== 'dismissed' ? '<button type="button" class="ux-btn ux-ghost" data-ib-mark="dismissed">Não é pendência <kbd>N</kbd></button>' : ''}
        ${a.mark ? '<button type="button" class="ux-btn ux-ghost" data-ib-mark="undo">Desfazer <kbd>U</kbd></button>' : ''}
      </div>`;
  }

  focusSelected() {
    const el = this.root.querySelector('.ux-ib-item.selected');
    if (el) el.focus();
  }

  select(fp, { focus = true } = {}) {
    this.selected = fp;
    this.onSelect(fp);
    this.render({ focusList: focus });
  }

  move(delta) {
    const items = this.items();
    if (!items.length) return;
    const i = Math.max(0, items.findIndex((a) => a.fingerprint === this.selected));
    this.select(items[Math.max(0, Math.min(items.length - 1, i + delta))].fingerprint);
  }

  async mark(kind) {
    const items = this.items();
    const i = items.findIndex((a) => a.fingerprint === this.selected);
    const item = items[i];
    if (!item || this.busy) return;
    const mark = kind === 'undo' ? null : kind;
    if (mark === item.mark || (kind === 'undo' && !item.mark)) return;
    this.busy = true;
    try {
      await postMark(item, mark);
      // Proximo item da mesma lista fica selecionado (o atual pode ter saido dela).
      const after = this.items();
      if (!after.some((a) => a.fingerprint === item.fingerprint) || mark === 'seen') {
        const next = items.slice(i + 1).find((a) => after.some((b) => b.fingerprint === a.fingerprint) && a.fingerprint !== item.fingerprint);
        this.selected = next ? next.fingerprint : (after[0] && after[0].fingerprint);
        this.onSelect(this.selected);
      }
    } catch (e) {
      this.root.querySelector('.ux-ib-detail')?.insertAdjacentHTML('beforeend', `<p class="ux-pp-warn">Não foi possível marcar: ${escapeHtml(e.message)}</p>`);
      this.busy = false;
      return;
    }
    this.busy = false;
    this.render({ focusList: true });
  }

  onClick(e) {
    const tab = e.target.closest('[data-ib-view]');
    if (tab) { this.view = tab.dataset.ibView; this.selected = null; this.render({ focusList: true }); return; }
    const m = e.target.closest('[data-ib-mark]');
    if (m) { this.mark(m.dataset.ibMark); return; }
    const it = e.target.closest('.ux-ib-item');
    if (it) this.select(it.dataset.fp);
  }

  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches && e.target.matches('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    const handled = { j: () => this.move(1), arrowdown: () => this.move(1), k: () => this.move(-1), arrowup: () => this.move(-1),
      v: () => this.mark('seen'), n: () => this.mark('dismissed'), u: () => this.mark('undo'),
      enter: () => { if (e.target.classList.contains('ux-ib-item')) { this.select(e.target.dataset.fp, { focus: false }); this.root.querySelector('.ux-ib-detail .ux-pp-reader-title')?.focus(); } } }[k];
    if (handled) { e.preventDefault(); e.stopPropagation(); handled(); }
  }
}

// Pagina #/inbox[/<impressao>]
export function initInboxPage({ onShow = () => {}, onHide = () => {} } = {}) {
  const page = document.getElementById('ux-inbox-page');
  if (!page) return;
  let view = null;

  async function route() {
    const m = location.hash.match(/^#\/inbox(?:\/([^/]+))?$/);
    if (!m) {
      if (!page.hidden) { onHide(); leavePage(page); }
      return;
    }
    const fp = m[1] ? decodeURIComponent(m[1]) : null;
    const entering = page.hidden;
    if (entering) {
      enterPage(page);
      onShow();
      setPageTitle('Esperando você');
      window.scrollTo(0, 0);
      page.innerHTML = `<a class="ux-pp-back" href="#/">← Painel</a>
        <h1 class="ux-pp-title">Esperando você</h1>
        <p class="ux-pp-purpose">O que depende de uma decisão ou ação sua, com o trecho real de cada arquivo.</p>
        <div id="ux-inbox-root"></div>`;
      view = new InboxView(page.querySelector('#ux-inbox-root'), {
        onSelect: (sel) => history.replaceState(null, '', inboxHref(sel))
      });
      await ensureActions();
    }
    if (fp && !(actions || []).some((a) => a.fingerprint === fp && a.mark !== 'dismissed')) view.view = (actions || []).some((a) => a.fingerprint === fp) ? 'marked' : 'open';
    view.selected = fp || view.selected;
    view.render({ focusList: true });
  }

  window.addEventListener('keydown', (e) => {
    if (page.hidden || e.key !== 'Escape') return;
    if (e.target.closest && (e.target.closest('#theme-menu') || e.target.closest('.ux-k'))) return;
    e.preventDefault();
    e.stopPropagation();
    location.hash = '#/';
  }, true);
  window.addEventListener('hashchange', route);
  if (/^#\/inbox/.test(location.hash)) route();

  // Aba da pagina do projeto (AC-8)
  registerProjectTab({
    id: 'inbox',
    label: 'Esperando você',
    order: 30,
    render: async (el, { project }) => {
      await ensureActions();
      const v = new InboxView(el, { project: project.name });
      v.render();
    }
  });
}
