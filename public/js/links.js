// SPEC-0020: tela Ligações (#/links), manual (#/links/manual) e aba Ligações na página do projeto.
import { escapeHtml, renderMarkdown } from './markdown.js';
import { enterPage, leavePage, setPageTitle } from './views.js';
import { registerProjectTab, pageHref } from './project-page.js';
import { layoutGraph } from './depmap.js';
import { KIND_DESCRIPTIONS, STRENGTH_DESCRIPTIONS, STATE_LABELS } from './links-help.js';

const BOX_W = 210, BOX_H = 50;

export function linksHref(sub = '') {
  return sub ? `#/links/${sub}` : '#/links';
}

export function buildLinksFooter(data) {
  const parts = [];
  if (data?.mostUsed && data.mostUsed.count > 0) {
    parts.push(`${data.mostUsed.project} é usado por ${data.mostUsed.count} projeto(s)`);
  }
  const iso = Number(data?.isolatedCount ?? 0);
  parts.push(`${iso} projeto(s) sem ligação (normal)`);
  return parts.join(' · ');
}

export function renderLinksSvg(data) {
  const nodes = Array.isArray(data?.nodes) ? data.nodes : [];
  const edges = Array.isArray(data?.edges) ? data.edges : [];
  if (nodes.length === 0) return '';

  // Reaproveita layoutGraph (D-10) usando as arestas direcionadas
  const directed = edges.filter((e) => !e.bidirectional);
  const L = layoutGraph(nodes, directed.length ? directed : edges);

  const cycleEdges = new Set();
  for (const c of data?.cycles || []) {
    c.forEach((id, i) => cycleEdges.add(`${id}>${c[(i + 1) % c.length]}`));
  }

  const paths = edges.map((e) => {
    const a = L.pos.get(e.from);
    const b = L.pos.get(e.to);
    if (!a || !b) return '';
    const x1 = a.x + BOX_W, y1 = a.y + BOX_H / 2;
    const x2 = b.x, y2 = b.y + BOX_H / 2;
    const back = x2 <= x1;
    const d = back
      ? `M${x1},${y1} C${x1 + 50},${y1 - 60} ${x2 - 50},${y2 - 60} ${x2},${y2}`
      : `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 2},${y2}`;
    const isCycle = !e.bidirectional && cycleEdges.has(`${e.from}>${e.to}`);
    const cls = [
      'ux-lk-edge',
      `kind-${e.kind}`,
      e.strength ? `strength-${e.strength}` : '',
      e.state === 'draft' ? 'is-draft ux-flag-draft' : '',
      isCycle ? 'cycle' : '',
    ].filter(Boolean).join(' ');
    const marker = e.bidirectional ? '' : ' marker-end="url(#ux-lk-arrow)"';
    const titleText = `${e.sourceProject || e.to} — ${KIND_DESCRIPTIONS[e.kind]?.label || e.kind} — ${e.targetProject || e.from}`;
    return `<path class="${cls}" d="${d}"${marker} data-link-key="${escapeHtml(e.link_key || '')}"><title>${escapeHtml(titleText)}</title></path>`;
  }).join('');

  // Rascunhos ligam com contorno tracejado nos nós que só têm rascunho
  const nonDraftNodes = new Set();
  for (const e of edges) {
    if (e.state !== 'draft') {
      nonDraftNodes.add(e.from);
      nonDraftNodes.add(e.to);
    }
  }

  const boxes = nodes.map((n) => {
    const p = L.pos.get(n.id);
    if (!p) return '';
    const isDraftOnly = !n.missing && !nonDraftNodes.has(n.id);
    const cls = [
      'ux-lk-box',
      n.missing ? 'missing' : '',
      isDraftOnly ? 'is-draft ux-flag-draft' : '',
    ].filter(Boolean).join(' ');
    const label = n.missing ? 'projeto não encontrado' : (isDraftOnly ? 'rascunho' : '');
    const hrefAttr = n.missing ? '' : ` data-project="${escapeHtml(n.name)}"`;
    const roleAttr = n.missing ? '' : ' tabindex="0" role="link"';
    return `<g class="ux-lk-node"${hrefAttr}${roleAttr} aria-label="${escapeHtml(n.name)}">
      <rect class="${cls}" x="${p.x}" y="${p.y}" width="${BOX_W}" height="${BOX_H}" rx="8"/>
      <text class="ux-lk-name" x="${p.x + 12}" y="${p.y + 22}">${escapeHtml(n.name.slice(0, 24))}</text>
      ${label ? `<text class="ux-lk-sub" x="${p.x + 12}" y="${p.y + 39}">${escapeHtml(label)}</text>` : ''}
    </g>`;
  }).join('');

  return `<svg class="ux-dm-svg" width="${Math.max(400, L.width)}" height="${Math.max(140, L.height)}" viewBox="0 0 ${Math.max(400, L.width)} ${Math.max(140, L.height)}" role="img" aria-label="Mapa de ligações entre projetos">
    <defs><marker id="ux-lk-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" class="ux-dm-head"/></marker></defs>
    ${paths}${boxes}
  </svg>`;
}

function stateBadgeHtml(state) {
  const info = STATE_LABELS[state] || { label: state, hint: '' };
  return `<span class="ux-lk-badge state-${escapeHtml(state)}${state === 'awaiting_commit' ? ' ux-flag-waiting' : ''}" title="${escapeHtml(info.hint)}">${escapeHtml(info.label)}</span>`;
}

function renderLinkRow(l, opts = {}) {
  const k = KIND_DESCRIPTIONS[l.kind]?.label || l.kind;
  const st = l.kind === 'depends_on' && l.strength ? ` (${STRENGTH_DESCRIPTIONS[l.strength]?.short || l.strength})` : '';
  const dirLabel = opts.perspective === 'incoming'
    ? `<a class="ux-lk-proj-link" href="${pageHref(l.from)}">${escapeHtml(l.from)}</a>`
    : `<a class="ux-lk-proj-link" href="${pageHref(l.to)}">${escapeHtml(l.to)}</a>`;
  return `<li class="ux-lk-row" data-link-key="${escapeHtml(l.link_key)}">
    <div class="ux-lk-row-main">
      ${opts.showBoth ? `<a class="ux-lk-proj-link" href="${pageHref(l.from)}">${escapeHtml(l.from)}</a> <span class="ux-muted">${escapeHtml(KIND_DESCRIPTIONS[l.kind]?.verb || k)}</span> <a class="ux-lk-proj-link" href="${pageHref(l.to)}">${escapeHtml(l.to)}</a>` : `${dirLabel}`}
      <span class="ux-lk-kind-tag">${escapeHtml(k + st)}</span>
      ${stateBadgeHtml(l.state)}
    </div>
    <div class="ux-lk-row-actions">
      <button type="button" class="ux-btn ux-ghost ux-lk-detail-btn" data-action="link-detail" data-key="${escapeHtml(l.link_key)}">Detalhes</button>
    </div>
  </li>`;
}

export function initLinksPage(opts = {}) {
  const el = document.getElementById('ux-links-page');
  if (!el) return;

  let cachedData = null;
  let allProjects = [];

  const getWizard = () => opts.getWizard?.() || null;

  async function fetchLinks() {
    const res = await fetch('/api/links', { cache: 'no-store' });
    if (!res.ok) throw new Error('Falha ao carregar ligações.');
    cachedData = await res.json();
    return cachedData;
  }

  function openWizardFrom(sourceProject = null) {
    const wiz = getWizard();
    if (!wiz) return;
    wiz.openCreate({
      sourceProject,
      projects: allProjects,
      existingLinks: cachedData?.links || [],
      canWrite: Boolean(cachedData?.can_write),
      onChanged: () => renderCurrentRoute(),
    });
  }

  function openLinkDetail(key) {
    const link = cachedData?.links?.find((l) => l.link_key === key);
    if (!link) return;
    const wiz = getWizard();
    if (wiz && wiz.openDetail) {
      wiz.openDetail({
        link,
        canWrite: Boolean(cachedData?.can_write),
        onChanged: () => renderCurrentRoute(),
      });
    }
  }

  async function renderManual() {
    enterPage(el);
    opts.onShow?.();
    setPageTitle('Manual de ligações');
    el.innerHTML = `<div class="ux-lk-head">
      <a href="#/links" class="ux-btn ux-ghost">← Ligações</a>
      <button type="button" class="ux-btn ux-primary" data-action="open-wizard">Ligar a outro projeto</button>
    </div>
    <article class="ux-pp-md ux-lk-manual"><p class="ux-muted">Carregando manual…</p></article>`;

    try {
      const r = await fetch('/api/manual/links', { cache: 'no-store' });
      const md = r.ok ? await r.text() : '# Manual indisponível\n\nNão foi possível abrir o manual agora.';
      const art = el.querySelector('.ux-lk-manual');
      if (art) art.innerHTML = renderMarkdown(md);
    } catch {
      const art = el.querySelector('.ux-lk-manual');
      if (art) art.innerHTML = '<p class="ux-muted">Não foi possível carregar o manual offline.</p>';
    }
  }

  async function renderMapPage() {
    enterPage(el);
    opts.onShow?.();
    setPageTitle('Ligações entre projetos');
    el.innerHTML = `<p class="ux-muted">Carregando ligações…</p>`;

    let data;
    try {
      data = await fetchLinks();
    } catch (e) {
      el.innerHTML = `<div class="ux-lk-head"><a href="#/" class="ux-btn ux-ghost">← Painel</a></div><p class="ux-lk-alert-danger">${escapeHtml(e.message)}</p>`;
      return;
    }

    const draftsBanner = data.draftsCount > 0
      ? `<div class="ux-lk-banner ux-lk-banner-warn ux-flag-waiting">
          <span><strong>${data.draftsCount} ligação(ões) ainda não gravadas nos projetos</strong> (rascunhos só no painel).</span>
          <button type="button" class="ux-btn ux-ghost" data-action="write-first-draft">Gravar rascunhos</button>
        </div>`
      : '';

    const cyclesBanner = data.cycles?.length > 0
      ? `<div class="ux-lk-banner ux-lk-banner-warn ux-flag-waiting" role="status">
          <span>Ciclo detectado entre projetos (${data.cycles.map((c) => c.join(' → ')).join('; ')}). É permitido, apenas sinalizado para atenção.</span>
        </div>`
      : '';

    const problemsBanner = data.problemas?.length > 0
      ? `<div class="ux-lk-banner ux-lk-banner-danger" role="status">
          <span>⚠ ${data.problemas.length} aviso(s) nas ligações (destino não encontrado, item sumiu do projeto ou formato inválido).</span>
        </div>`
      : '';

    const bodyHtml = data.links.length === 0
      ? `<section class="ux-lk-empty">
          <h2>Nenhuma ligação cadastrada</h2>
          <p>Ligações mostram como os projetos do portfólio se relacionam (qual usa qual, qual nasceu de qual ou faz parte de uma suíte).</p>
          <p><strong>Ligar é opcional:</strong> projetos sem ligação continuam normais, sem alertas e sem perda de pontuação.</p>
          <div class="ux-lk-empty-actions">
            <button type="button" class="ux-btn ux-primary" data-action="open-wizard">Ligar a outro projeto</button>
            <a href="#/links/manual" class="ux-btn ux-ghost">Como ligar projetos</a>
          </div>
        </section>`
      : `<div class="ux-dm-bar">
          <div class="ux-dm-legend">
            <span>Legenda:</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line hard"></i> Forte</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line soft"></i> Referência</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line derived"></i> Veio de</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line related"></i> Relacionado</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line draft ux-flag-draft"></i> Rascunho</span>
          </div>
        </div>
        <div class="ux-dm-scroll">${renderLinksSvg(data)}</div>
        <p class="ux-dm-foot">${escapeHtml(buildLinksFooter(data))}</p>
        <section class="ux-lk-list-wrap">
          <h2 class="ux-h2">Todas as ligações (${data.links.length})</h2>
          <ul class="ux-lk-list">
            ${data.links.map((l) => renderLinkRow(l, { showBoth: true })).join('')}
          </ul>
        </section>`;

    el.innerHTML = `<div class="ux-lk-head">
      <div class="ux-lk-head-left">
        <a href="#/" class="ux-btn ux-ghost">← Painel</a>
        <h1 class="ux-lk-title">Ligações entre projetos</h1>
      </div>
      <div class="ux-lk-head-actions">
        <a href="#/links/manual" class="ux-btn ux-ghost">Como ligar projetos</a>
        <button type="button" class="ux-btn ux-primary" data-action="open-wizard">Ligar a outro projeto</button>
      </div>
    </div>
    ${draftsBanner}
    ${cyclesBanner}
    ${problemsBanner}
    ${bodyHtml}`;
  }

  async function renderCurrentRoute() {
    const h = location.hash || '';
    if (h === '#/links/manual') {
      await renderManual();
    } else if (h === '#/links' || h.startsWith('#/links/')) {
      await renderMapPage();
    } else {
      leavePage(el);
    }
  }

  el.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (btn) {
      const act = btn.dataset.action;
      if (act === 'open-wizard') { openWizardFrom(null); return; }
      if (act === 'link-detail') { openLinkDetail(btn.dataset.key); return; }
      if (act === 'write-first-draft') {
        const firstDraft = cachedData?.links?.find((l) => l.state === 'draft');
        if (firstDraft) openLinkDetail(firstDraft.link_key);
        return;
      }
    }
    const node = ev.target.closest('.ux-lk-node[data-project]');
    if (node) {
      location.hash = pageHref(node.dataset.project);
    }
  });

  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      const node = ev.target.closest('.ux-lk-node[data-project]');
      if (node) {
        ev.preventDefault();
        location.hash = pageHref(node.dataset.project);
      }
    }
  });

  window.addEventListener('hashchange', renderCurrentRoute);

  // Aba Ligações na página do projeto (AC-21)
  registerProjectTab({
    id: 'links',
    label: 'Ligações',
    order: 40,
    visible: () => true,
    async render(container, { project }) {
      container.innerHTML = '<p class="ux-muted">Carregando ligações…</p>';
      try {
        const [projRes, allRes] = await Promise.all([
          fetch(`/api/projects/${encodeURIComponent(project.name)}/links`, { cache: 'no-store' }),
          fetch('/api/links', { cache: 'no-store' }),
        ]);
        const pData = await projRes.json();
        const aData = await allRes.json();
        cachedData = aData;

        const groups = [
          { title: 'Depende de', items: pData.depends_on || [], perspective: 'outgoing' },
          { title: 'Usado por', items: pData.used_by || [], perspective: 'incoming' },
          { title: 'Veio de', items: pData.derived_from || [], perspective: 'outgoing' },
          { title: 'Faz parte de', items: pData.part_of || [], perspective: 'outgoing' },
          { title: 'Relacionados', items: pData.related || [], perspective: 'both' },
        ];

        const hasAny = (pData.links || []).length > 0;
        const groupsHtml = hasAny
          ? groups
              .filter((g) => g.items.length > 0)
              .map((g) => `<div class="ux-lk-group">
                <h3>${escapeHtml(g.title)} (${g.items.length})</h3>
                <ul class="ux-lk-list">${g.items.map((l) => renderLinkRow(l, { perspective: g.perspective, showBoth: g.perspective === 'both' })).join('')}</ul>
              </div>`).join('')
          : `<p class="ux-muted">Sem ligações (isso é normal).</p>`;

        container.innerHTML = `<div class="ux-lk-tab-head">
          <button type="button" class="ux-btn ux-primary" data-action="tab-open-wizard">Ligar a outro projeto</button>
          <a href="#/links/manual" class="ux-btn ux-ghost">Como ligar projetos</a>
          <a href="#/links" class="ux-btn ux-ghost">Ver mapa completo</a>
        </div>
        ${groupsHtml}`;

        container.onclick = (ev) => {
          const actBtn = ev.target.closest('[data-action]');
          if (!actBtn) return;
          if (actBtn.dataset.action === 'tab-open-wizard') openWizardFrom(project.name);
          if (actBtn.dataset.action === 'link-detail') openLinkDetail(actBtn.dataset.key);
        };
      } catch {
        container.innerHTML = '<p class="ux-muted">Não foi possível carregar as ligações deste projeto.</p>';
      }
    },
  });

  if (location.hash.startsWith('#/links')) renderCurrentRoute();

  return {
    setProjects(list) { allProjects = Array.isArray(list) ? list : []; },
    refresh: renderCurrentRoute,
    openWizardFrom,
  };
}
