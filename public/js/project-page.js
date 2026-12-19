// SPEC-0013: pagina do projeto (#/p/<projeto>) e leitor de specs (#/p/<projeto>/s/<spec>/<spec|plan|tasks>).
// Navegacao por hash: o endereco copiado abre a mesma pagina e a mesma spec (AC-6).
import { renderMarkdown, escapeHtml } from './markdown.js';
import { enterPage, leavePage, setPageTitle } from './views.js';

const KINDS = [
  { key: 'spec', label: 'Spec', missing: 'Esta spec ainda não tem o arquivo da spec' },
  { key: 'plan', label: 'Plano', missing: 'Esta spec ainda não tem plano' },
  { key: 'tasks', label: 'Tarefas', missing: 'Esta spec ainda não tem tarefas' }
];
const PHASES = [
  ['development', 'Desenvolvimento'],
  ['test_validation', 'Teste'],
  ['integration', 'Integração'],
  ['documentation', 'Documentação']
];
const HEALTH = { active: 'Em tração', blocked: 'Bloqueado', incubating: 'Em incubação', stable: 'Estável', paused: 'Pausado', stale: 'Pausado' };
const STATE_LABEL = {
  in_validation: 'Em validação', awaiting_alexandre: 'Esperando você', in_progress: 'Em andamento', reopened: 'Reaberta',
  not_started: 'Na fila', pending: 'Na fila', blocked: 'Impedida', suspended: 'Suspensa', completed: 'Entregue', done: 'Entregue',
  cancelled: 'Cancelada', invalid: 'Inválida'
};

// Abas extras da pagina (FR-002): outras specs registram; aparecem so quando existem.
const extraTabs = [];
// Ordem da FR-002 da SPEC-0013: Linha do tempo (10), Dependencias (20), Esperando voce (30).
export function registerProjectTab(tab) { extraTabs.push(tab); extraTabs.sort((a, b) => (a.order ?? 99) - (b.order ?? 99)); }

export const pageHref = (project, spec, kind = 'spec') =>
  `#/p/${encodeURIComponent(project)}${spec ? `/s/${encodeURIComponent(spec)}/${kind}` : ''}`;

export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] !== 'p' || !parts[1]) return null;
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return null; } };
  const route = { project: dec(parts[1]), spec: null, kind: 'spec', tab: 'specs' };
  if (!route.project) return null;
  if (parts[2] === 's' && parts[3]) {
    route.spec = dec(parts[3]);
    route.kind = KINDS.some((k) => k.key === parts[4]) ? parts[4] : 'spec';
  } else if (parts[2] === 't' && parts[3]) {
    route.tab = dec(parts[3]) || 'specs';
  }
  return route;
}

const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
const pts = (n) => (n == null ? '—' : `${fmt(n)} pt${Number(n) === 1 ? '' : 's'}`);
const pctOf = (s) => {
  if (s.progress) {
    const v = PHASES.map(([k]) => Number(s.progress[k]) || 0);
    return Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  }
  if (s.tasks && s.tasks.total) return Math.round((s.tasks.done / s.tasks.total) * 100);
  return s.group === 'done' ? 100 : 0;
};

export function initProjectPage({ onShow = () => {}, onHide = () => {} } = {}) {
  const home = document.getElementById('ux-home');
  const page = document.getElementById('ux-project-page');
  if (!home || !page) return;

  const state = { project: null, info: null, list: null, route: null, homeScroll: 0, docCache: new Map(), loadSeq: 0 };

  async function getJson(url) {
    const res = await fetch(url);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  }

  function showHome() {
    if (page.hidden) return;
    onHide();
    if (!leavePage(page)) return;
    const back = state.project && document.querySelector(`.ux-row[data-project="${CSS.escape(state.project)}"]`);
    if (back) back.focus({ preventScroll: true });
  }

  function headerHtml(p, list) {
    const counts = list.counts;
    const total = list.specs.length - counts.cancelled;
    const donePts = list.specs.filter((s) => s.group === 'done').reduce((a, s) => a + (Number(s.points) || 0), 0);
    const queuePts = list.specs.filter((s) => !['done', 'cancelled'].includes(s.group)).reduce((a, s) => a + (Number(s.points) || 0), 0);
    const days = p.days_since_last_change || 0;
    return `
      <a class="ux-pp-back" href="#/" data-pp-home>← Painel</a>
      <div class="ux-pp-titlebar">
        <span class="ux-dot ${escapeHtml(p.health_status || 'paused')}" aria-hidden="true"></span>
        <h1 class="ux-pp-title" id="ux-pp-title" tabindex="-1">${escapeHtml(p.name)}</h1>
        <span class="ux-pp-health">${escapeHtml(HEALTH[p.health_status] || 'Pausado')}</span>
      </div>
      <p class="ux-pp-purpose">${escapeHtml(p.purpose || 'Propósito não documentado')}</p>
      <p class="ux-pp-meta"><code>${escapeHtml(p.path)}</code></p>
      <p class="ux-pp-meta">Último commit: ${p.last_commit_message ? `“${escapeHtml(p.last_commit_message)}”` : 'sem commits'}${p.last_commit_message ? `, há ${fmt(days)} ${days === 1 ? 'dia' : 'dias'}` : ''}</p>
      <dl class="ux-pp-stats">
        <div><dd>${fmt(counts.done)}<small>/${fmt(total)}</small></dd><dt>specs entregues</dt></div>
        <div><dd>${fmt(donePts)}<small> · ${fmt(queuePts)}</small></dd><dt>pontos entregues · na fila</dt></div>
        <div><dd>${fmt(p.changes_30d)}</dd><dt>commits em 30 dias</dt></div>
        <div><dd>${fmt(counts.validation)}</dd><dt>specs em validação</dt></div>
      </dl>`;
  }

  function listHtml(list) {
    const only = list.branch_only || [];
    if (!list.specs.length && !only.length) return '<p class="ux-pp-empty">Nenhuma spec registrada.</p>';
    // SPEC-0024 (AC-10): specs que so existem numa branch, fora das contagens e dos pontos.
    const onlyHtml = only.length ? `<div class="ux-pp-group" role="group" aria-label="Só em branch">
        <h3 class="ux-pp-group-title"><span class="ux-pp-gdot branch" aria-hidden="true"></span>Só em branch <span>${only.length}</span></h3>
        ${only.map((s) => `<a class="ux-pp-spec" href="${pageHref(list.name, s.id)}" data-spec="${escapeHtml(s.id)}" tabindex="-1">
            <span class="ux-pp-spec-top"><code>${escapeHtml(s.id)}</code></span>
            <span class="ux-pp-spec-title">${escapeHtml(s.title)}</span>
            <span class="ux-muted ux-small">só em ${escapeHtml(s.branches.join(', '))}</span>
          </a>`).join('')}
      </div>` : '';
    return list.groups.map((g) => {
      const items = list.specs.filter((s) => s.group === g.key);
      if (!items.length) return '';
      return `<div class="ux-pp-group" role="group" aria-label="${escapeHtml(g.label)}">
        <h3 class="ux-pp-group-title"><span class="ux-pp-gdot ${g.key}" aria-hidden="true"></span>${escapeHtml(g.label)} <span>${items.length}</span></h3>
        ${items.map((s) => {
          const pct = pctOf(s);
          return `<a class="ux-pp-spec" href="${pageHref(list.name, s.id)}" data-spec="${escapeHtml(s.id)}" tabindex="-1">
            <span class="ux-pp-spec-top"><code>${escapeHtml(s.id)}</code><span class="ux-pp-pts">${s.points != null ? pts(s.points) : ''}</span></span>
            <span class="ux-pp-spec-title">${escapeHtml(s.title)}</span>
            <span class="ux-meter" aria-label="${pct}% concluído"><span style="width:${pct}%"></span></span>
          </a>`;
        }).join('')}
      </div>`;
    }).join('') + onlyHtml;
  }

  function render() {
    const { info, list } = state;
    page.innerHTML = `
      <header class="ux-pp-head">${headerHtml(info, list)}</header>
      <div class="ux-pp-tabs" role="tablist" aria-label="Seções do projeto">
        <button type="button" role="tab" class="ux-pp-tab" aria-selected="${state.route.tab === 'specs'}" data-pp-tab="specs">Specs <span>${list.specs.length}</span></button>
        ${extraTabs.map((t) => `<button type="button" role="tab" class="ux-pp-tab" aria-selected="${state.route.tab === t.id}" data-pp-tab="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`).join('')}
      </div>
      <section class="ux-pp-body" id="ux-pp-body">
        <nav class="ux-pp-list" id="ux-pp-list" aria-label="Specs do projeto">${listHtml(list)}</nav>
        <article class="ux-pp-reader" id="ux-pp-reader" aria-live="polite">
          <div class="ux-pp-reader-empty"><p>Escolha uma spec para ler.</p><p class="ux-muted ux-small">J e K andam pela lista, Enter abre, Esc volta.</p></div>
        </article>
      </section>
      <section class="ux-pp-extra" id="ux-pp-extra" hidden></section>`;
    const first = page.querySelector('.ux-pp-spec');
    if (first) first.tabIndex = 0;
  }

  function readerHead(s) {
    const phases = s.progress ? `<div class="ux-pp-phases">${PHASES.map(([k, label]) => {
      const v = Math.max(0, Math.min(100, Number(s.progress[k]) || 0));
      return `<div class="ux-pp-phase"><span>${label}</span><span class="ux-meter"><span style="width:${v}%"></span></span><b>${v}%</b></div>`;
    }).join('')}</div>` : '';
    const facts = [
      `<span class="ux-pp-chip ${s.group}">${escapeHtml(STATE_LABEL[s.state] || s.state || '—')}</span>`,
      s.owner ? `<span>Dono: <b>${escapeHtml(s.owner)}</b></span>` : '',
      s.points != null ? `<span><b>${pts(s.points)}</b></span>` : '',
      s.origin ? `<span class="ux-pp-origin">da worktree ${escapeHtml(s.origin)}</span>` : '',
      s.branches ? `<span class="ux-pp-origin">só em ${escapeHtml(s.branches.join(', '))}</span>` : ''
    ].filter(Boolean).join('');
    return `
      <button type="button" class="ux-btn ux-ghost ux-pp-reader-back" data-pp-back>← Specs</button>
      <p class="ux-pp-reader-id"><code>${escapeHtml(s.id)}</code>${s.folder ? ` <span class="ux-muted ux-small">${escapeHtml(s.folder)}</span>` : ''}</p>
      <h2 class="ux-pp-reader-title" id="ux-pp-reader-title" tabindex="-1">${escapeHtml(s.title)}</h2>
      <div class="ux-pp-facts">${facts}</div>
      ${s.points_justification ? `<p class="ux-pp-why"><b>Por que ${pts(s.points)}:</b> ${escapeHtml(s.points_justification)}</p>` : ''}
      ${phases}
      <div class="ux-pp-doctabs" role="tablist" aria-label="Documentos da spec">
        ${KINDS.map((k) => `<a role="tab" class="ux-pp-doctab${s.files && !s.files[k.key] ? ' missing' : ''}" href="${pageHref(state.list.name, s.id, k.key)}" data-kind="${k.key}" aria-selected="${state.route.kind === k.key}">${k.label}</a>`).join('')}
        <span class="ux-pp-taskcount" id="ux-pp-taskcount"></span>
      </div>
      <div class="ux-pp-doc md" id="ux-pp-doc"><p class="ux-muted">Carregando…</p></div>`;
  }

  async function showSpec(specId, kind, { focus = false } = {}) {
    const reader = document.getElementById('ux-pp-reader');
    const body = document.getElementById('ux-pp-body');
    const s = [...state.list.specs, ...(state.list.branch_only || [])].find((x) => x.id === specId);
    page.querySelectorAll('.ux-pp-spec').forEach((el) => {
      const on = el.dataset.spec === specId;
      el.classList.toggle('selected', on);
      if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
      el.tabIndex = on ? 0 : -1;
    });
    if (!s) {
      reader.innerHTML = `<div class="ux-pp-reader-empty"><p>Spec <code>${escapeHtml(specId)}</code> não encontrada neste projeto.</p></div>`;
      return;
    }
    body.classList.add('reading');
    reader.innerHTML = readerHead(s);
    const t0 = performance.now();
    const seq = ++state.loadSeq;
    const key = `${state.list.name}\u0000${specId}\u0000${kind}`;
    let doc = state.docCache.get(key);
    try {
      if (!doc) {
        doc = await getJson(`/api/projects/${encodeURIComponent(state.list.name)}/specs/${encodeURIComponent(specId)}/${kind}`);
        state.docCache.set(key, doc);
      }
    } catch (e) {
      if (seq !== state.loadSeq) return;
      document.getElementById('ux-pp-doc').innerHTML = `<p class="ux-pp-warn">Não foi possível ler o arquivo: ${escapeHtml(e.message)}</p>`;
      return;
    }
    if (seq !== state.loadSeq) return;
    const box = document.getElementById('ux-pp-doc');
    const k = KINDS.find((x) => x.key === kind);
    if (doc.exists) {
      box.innerHTML = (doc.truncated ? `<p class="ux-pp-warn">Arquivo grande (${fmt(Math.round(doc.size / 1024))} KB): mostrando só o começo.</p>` : '') + renderMarkdown(doc.content);
      if (doc.tasks && doc.tasks.total) document.getElementById('ux-pp-taskcount').textContent = `${fmt(doc.tasks.done)} de ${fmt(doc.tasks.total)} tarefas feitas`;
    } else if (doc.reason === 'folder_not_found') {
      const reg = (doc.registered_files || []).length
        ? `<p class="ux-muted ux-small">Registrado no controle: ${doc.registered_files.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ')} (fora da pasta de specs; o painel só abre arquivos de <code>docs/specs</code>).</p>` : '';
      box.innerHTML = `<p class="ux-pp-warn">Arquivo da spec não encontrado em <code>docs/specs</code>. Os dados acima vêm do controle de produção.</p>${reg}`;
    } else {
      box.innerHTML = `<p class="ux-pp-missing">${k.missing}.</p>`;
    }
    page.dataset.lastOpenMs = String(Math.round(performance.now() - t0));
    if (focus) document.getElementById('ux-pp-reader-title')?.focus({ preventScroll: false });
  }

  function showList({ focus = true } = {}) {
    const body = document.getElementById('ux-pp-body');
    if (body) body.classList.remove('reading');
    const sel = page.querySelector('.ux-pp-spec.selected') || page.querySelector('.ux-pp-spec');
    if (focus && sel) sel.focus();
  }

  function showTab(tabId) {
    const body = document.getElementById('ux-pp-body');
    const tab = extraTabs.find((t) => t.id === tabId);
    page.querySelectorAll('.ux-pp-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ppTab === (tab ? tabId : 'specs'))));
    // Elemento novo a cada vez: a aba registra os proprios ouvintes sem acumular.
    const old = document.getElementById('ux-pp-extra');
    const extra = old.cloneNode(false);
    old.replaceWith(extra);
    body.hidden = !!tab;
    extra.hidden = !tab;
    if (tab) tab.render(extra, { project: state.info, specs: state.list });
  }

  async function route() {
    const r = parseRoute(location.hash);
    if (!r) { showHome(); return; }
    const sameProject = state.project === r.project && state.list && !page.hidden;
    const prevSpec = state.route && state.route.spec;
    state.route = r;
    if (page.hidden) {
      enterPage(page);
      onShow();
    }
    if (!sameProject) {
      state.project = r.project;
      state.docCache.clear();
      page.innerHTML = '<p class="ux-muted ux-pp-loading">Carregando projeto…</p>';
      window.scrollTo(0, 0);
      try {
        const [info, list] = await Promise.all([
          getJson(`/api/projects/${encodeURIComponent(r.project)}`),
          getJson(`/api/projects/${encodeURIComponent(r.project)}/specs`)
        ]);
        if (state.route !== r) return;
        state.info = info;
        state.list = list;
      } catch (e) {
        page.innerHTML = `<a class="ux-pp-back" href="#/">← Painel</a><p class="ux-pp-warn">Projeto “${escapeHtml(r.project)}” não encontrado (${escapeHtml(e.message)}).</p>`;
        return;
      }
      render();
      setPageTitle(state.info.name);
    }
    showTab(r.tab);
    if (r.spec) {
      await showSpec(r.spec, r.kind, { focus: prevSpec !== r.spec });
    } else {
      showList({ focus: false });
      if (!sameProject) document.getElementById('ux-pp-title')?.focus({ preventScroll: true });
    }
  }

  function moveInList(delta) {
    const items = Array.from(page.querySelectorAll('.ux-pp-spec'));
    if (!items.length) return;
    const cur = items.indexOf(document.activeElement);
    const base = cur >= 0 ? cur : Math.max(0, items.findIndex((el) => el.classList.contains('selected')));
    const next = items[Math.max(0, Math.min(items.length - 1, cur >= 0 ? base + delta : base))];
    items.forEach((el) => { el.tabIndex = el === next ? 0 : -1; });
    next.focus();
  }

  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-pp-back]')) { e.preventDefault(); history.replaceState(null, '', pageHref(state.list.name)); showList(); return; }
    const tab = e.target.closest('[data-pp-tab]');
    if (tab) {
      const id = tab.dataset.ppTab;
      location.hash = id === 'specs' ? pageHref(state.list.name) : `${pageHref(state.list.name)}/t/${encodeURIComponent(id)}`;
      return;
    }
  });

  // Captura na janela: roda antes do Esc global do app.js (que fecha gaveta/modal).
  window.addEventListener('keydown', (e) => {
    if (page.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const linksDlg = document.getElementById('ux-links-dialog');
    if (linksDlg && !linksDlg.hidden) return;
    if (t.closest && (t.closest('#theme-menu') || t.closest('.ux-k') || t.closest('#modal-project') || t.closest('#modal-add-project') || t.closest('#ux-links-dialog'))) return;
    const typing = t.matches && t.matches('input, textarea, select, [contenteditable="true"]');
    if (typing) return;
    const inList = t.closest && t.closest('#ux-pp-list');
    const k = e.key;
    // Aba extra aberta (ex.: Esperando voce): ela cuida das proprias teclas; aqui so o Esc volta ao painel.
    const specsHidden = document.getElementById('ux-pp-body')?.hidden;
    if (specsHidden && k !== 'Escape') return;
    if (k === 'j' || k === 'J' || (k === 'ArrowDown' && inList)) { e.preventDefault(); moveInList(1); return; }
    if (k === 'k' || k === 'K' || (k === 'ArrowUp' && inList)) { e.preventDefault(); moveInList(-1); return; }
    if (k === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const body = document.getElementById('ux-pp-body');
      if (state.route && state.route.spec && body && body.classList.contains('reading') && !inList) {
        history.replaceState(null, '', pageHref(state.list.name));
        state.route = { ...state.route, spec: null };
        showList();
      } else {
        location.hash = '#/';
      }
    }
  }, true);

  window.addEventListener('hashchange', route);
  if (parseRoute(location.hash)) route();
}
