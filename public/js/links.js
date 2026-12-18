// SPEC-0020: tela Ligações (#/links), manual (#/links/manual) e aba Ligações na página do projeto.
import { escapeHtml, renderMarkdown } from './markdown.js';
import { enterPage, leavePage, setPageTitle } from './views.js';
import { registerProjectTab, pageHref } from './project-page.js';
import { layoutGraph } from './depmap.js';
import { KIND_DESCRIPTIONS, STRENGTH_DESCRIPTIONS, STATE_LABELS, SUGGESTION_LEVELS } from './links-help.js';
import { mountSuggestionsSection } from './suggestions.js';
import { showToast } from './toast.js';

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

function flattenMapSuggestions(suggestions) {
  const list = Array.isArray(suggestions)
    ? suggestions
    : (Array.isArray(suggestions?.suggestions) ? suggestions.suggestions : []);
  const out = [];
  const seen = new Set();
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const items = s.type === 'common_tool' && Array.isArray(s.items) ? s.items : [s];
    for (const it of items) {
      if (!it || !it.from || !it.to) continue;
      const key = `${String(it.from).toLowerCase()}\0${String(it.to).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(it);
    }
  }
  return out;
}

function edgeCurvePath(a, b) {
  const x1 = a.x + BOX_W, y1 = a.y + BOX_H / 2;
  const x2 = b.x, y2 = b.y + BOX_H / 2;
  const back = x2 <= x1;
  return back
    ? `M${x1},${y1} C${x1 + 50},${y1 - 60} ${x2 - 50},${y2 - 60} ${x2},${y2}`
    : `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 2},${y2}`;
}

export function renderLinksSvg(data, { suggestions = null } = {}) {
  const realNodes = Array.isArray(data?.nodes) ? data.nodes : [];
  const edges = Array.isArray(data?.edges) ? data.edges : [];
  const sugList = flattenMapSuggestions(suggestions);
  if (realNodes.length === 0 && sugList.length === 0) return '';

  const allNodes = realNodes.map((n) => ({ ...n }));
  const nonMissingByLow = new Map();
  for (const n of allNodes) {
    if (!n.missing) {
      nonMissingByLow.set(String(n.id).toLowerCase(), n);
      if (n.name) nonMissingByLow.set(String(n.name).toLowerCase(), n);
    }
  }

  const sugEdges = [];
  for (const s of sugList) {
    const fromLow = String(s.from).toLowerCase();
    const toLow = String(s.to).toLowerCase();
    let fromNode = nonMissingByLow.get(fromLow);
    if (!fromNode) {
      fromNode = { id: s.from, name: s.from, missing: false, suggestionOnly: true };
      allNodes.push(fromNode);
      nonMissingByLow.set(fromLow, fromNode);
    }
    let toNode = nonMissingByLow.get(toLow);
    if (!toNode) {
      toNode = { id: s.to, name: s.to, missing: false, suggestionOnly: true };
      allNodes.push(toNode);
      nonMissingByLow.set(toLow, toNode);
    }
    if (fromNode.id === toNode.id) continue;
    const isDepends = s.suggestedKind === 'depends_on';
    sugEdges.push({
      from: s.from,
      to: s.to,
      layoutFrom: isDepends ? toNode.id : fromNode.id,
      layoutTo: isDepends ? fromNode.id : toNode.id,
      title: s.phrase || `${s.from} — sugestão — ${s.to}`,
    });
  }

  // Reaproveita layoutGraph (D-10) usando as arestas direcionadas
  const directed = edges.filter((e) => !e.bidirectional);
  const baseLayoutEdges = directed.length ? directed : edges;
  const layoutEdges = sugEdges.length
    ? [
        ...baseLayoutEdges,
        ...sugEdges.map((se) => ({ from: se.layoutFrom, to: se.layoutTo })),
      ]
    : baseLayoutEdges;
  const L = layoutGraph(allNodes, layoutEdges);

  const cycleEdges = new Set();
  for (const c of data?.cycles || []) {
    c.forEach((id, i) => cycleEdges.add(`${id}>${c[(i + 1) % c.length]}`));
  }

  const sugPaths = sugEdges.map((se) => {
    const a = L.pos.get(se.layoutFrom);
    const b = L.pos.get(se.layoutTo);
    if (!a || !b) return '';
    const d = edgeCurvePath(a, b);
    return `<path class="ux-lk-edge-suggestion" d="${d}" data-suggestion-from="${escapeHtml(se.from)}" data-suggestion-to="${escapeHtml(se.to)}"><title>${escapeHtml(se.title)}</title></path>`;
  }).join('');

  const paths = edges.map((e) => {
    const a = L.pos.get(e.from);
    const b = L.pos.get(e.to);
    if (!a || !b) return '';
    const d = edgeCurvePath(a, b);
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

  const boxes = allNodes.map((n) => {
    const p = L.pos.get(n.id);
    if (!p) return '';
    const isSuggestionOnly = Boolean(n.suggestionOnly);
    const isDraftOnly = !n.missing && !isSuggestionOnly && !nonDraftNodes.has(n.id);
    const cls = [
      'ux-lk-box',
      n.missing ? 'missing' : '',
      isDraftOnly ? 'is-draft ux-flag-draft' : '',
      isSuggestionOnly ? 'ux-lk-box-suggestion' : '',
    ].filter(Boolean).join(' ');
    const label = n.missing
      ? 'projeto não encontrado'
      : (isDraftOnly ? 'rascunho' : (isSuggestionOnly ? 'só sugestão' : ''));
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
    ${sugPaths}${paths}${boxes}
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

const LEVEL_LABELS = Object.fromEntries(
  Object.entries(SUGGESTION_LEVELS).map(([k, v]) => [k, v.label]),
);

function formatTabSuggestedKind(kind, strength) {
  const kLabel = KIND_DESCRIPTIONS[kind]?.label || kind || 'Relacionado';
  if (kind === 'depends_on') {
    const sLabel = STRENGTH_DESCRIPTIONS[strength || 'soft']?.short || 'Referência';
    return `${kLabel} (${sLabel})`;
  }
  return kLabel;
}

function collectProjectSuggestions(sData, projectName) {
  const pLow = String(projectName || '').toLowerCase();
  const out = [];
  for (const s of sData?.suggestions || []) {
    if (s.type === 'common_tool') {
      const isTarget = String(s.to || '').toLowerCase() === pLow;
      for (const m of s.items || []) {
        if (isTarget || String(m.from || '').toLowerCase() === pLow) {
          out.push(m);
        }
      }
    } else if (String(s.from || '').toLowerCase() === pLow || String(s.to || '').toLowerCase() === pLow) {
      out.push(s);
    }
  }
  return out;
}

function renderTabSuggestionsHtml(sData, sError, projectName) {
  if (sError) {
    return `<section id="ux-lk-tab-suggestions" class="ux-sg-section" aria-label="Sugestões para este projeto">
      <div class="ux-sg-head">
        <div class="ux-sg-head-left">
          <h3 class="ux-sg-tab-title">Sugestões para este projeto</h3>
          <span class="ux-sg-badge ux-sg-badge-info">Não contam nas ligações reais</span>
        </div>
        <a href="#/links" class="ux-btn ux-ghost">Ver todas em Ligações</a>
      </div>
      <p class="ux-muted">Não foi possível carregar as sugestões agora.</p>
    </section>`;
  }
  const items = collectProjectSuggestions(sData, projectName);
  const cardsHtml = items.length === 0
    ? '<p class="ux-sg-empty">Nenhuma sugestão pendente para este projeto.</p>'
    : `<div class="ux-sg-grid">${items.map((item) => {
        const levelText = item.levelNote
          ? `${item.levelLabel} (${item.levelNote})`
          : (item.levelLabel || LEVEL_LABELS[item.level] || item.level || '');
        const kindText = formatTabSuggestedKind(item.suggestedKind, item.suggestedStrength);
        const proofs = Array.isArray(item.proofs) ? item.proofs.slice(0, 3) : [];
        const proofsHtml = proofs.length > 0
          ? `<ul class="ux-sg-proofs">${proofs.map((p) => {
              const loc = `${p.file || ''}${p.line ? `:${p.line}` : ''}`;
              return `<li class="ux-sg-proof">
                <div class="ux-sg-proof-file"><code>${escapeHtml(loc)}</code></div>
                <pre class="ux-sg-proof-snippet">${escapeHtml(p.snippet || '')}</pre>
              </li>`;
            }).join('')}</ul>`
          : '';
        return `<article class="ux-sg-card${item.level === 'name_only' ? ' is-name-only' : ''}" data-tab-sg-card data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}" data-level="${escapeHtml(item.level || '')}">
          <div class="ux-sg-card-meta">
            <span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(levelText)}</span>
            <span class="ux-sg-badge ux-sg-badge-kind">Sugestão: ${escapeHtml(kindText)}</span>
            ${item.reappeared ? `<span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(item.reappearedLabel || 'Reapareceu com prova nova')}</span>` : ''}
          </div>
          <h4 class="ux-sg-phrase">${escapeHtml(item.phrase || '')}</h4>
          ${proofsHtml}
          <div class="ux-sg-card-actions">
            <button type="button" class="ux-btn ux-primary" data-tab-sg-accept data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}">Ligar...</button>
          </div>
        </article>`;
      }).join('')}</div>`;

  return `<section id="ux-lk-tab-suggestions" class="ux-sg-section" aria-label="Sugestões para este projeto">
    <div class="ux-sg-head">
      <div class="ux-sg-head-left">
        <h3 class="ux-sg-tab-title">Sugestões para este projeto (${items.length})</h3>
        <span class="ux-sg-badge ux-sg-badge-info">Não contam nas ligações reais</span>
      </div>
      <a href="#/links" class="ux-btn ux-ghost">Ver todas em Ligações</a>
    </div>
    <p class="ux-muted">Hipóteses com prova à vista — nada é gravado sem você confirmar no assistente.</p>
    ${cardsHtml}
  </section>`;
}

export function initLinksPage(opts = {}) {
  const el = document.getElementById('ux-links-page');
  if (!el) return;

  let cachedData = null;
  let cachedSuggestions = null;
  let allProjects = [];
  let suggestionsCtrl = null;
  let pendingSuggestionsFocus = false;
  let activeQueue = false;
  let showMapSuggestions = false;

  function unmountSuggestions() {
    if (suggestionsCtrl) {
      suggestionsCtrl.destroy();
      suggestionsCtrl = null;
    }
  }

  const getWizard = () => opts.getWizard?.() || null;

  // required: nomes que precisam estar na lista mesmo antes de /api/projects responder.
  function getWizardProjects(required = []) {
    const list = allProjects.length > 0 ? [...allProjects] : (cachedData?.nodes || []).map((n) => ({ name: n.name }));
    for (const name of required) {
      if (name && !list.some((p) => p.name === name)) list.push({ name });
    }
    return list;
  }

  async function fetchLinks() {
    const res = await fetch('/api/links', { cache: 'no-store' });
    if (!res.ok) throw new Error('Falha ao carregar ligações.');
    cachedData = await res.json();
    return cachedData;
  }

  function openWizardFrom(sourceProject = null, onChanged = () => renderCurrentRoute()) {
    const wiz = getWizard();
    if (!wiz) return;
    wiz.openCreate({
      sourceProject,
      projects: getWizardProjects(),
      existingLinks: cachedData?.links || [],
      canWrite: Boolean(cachedData?.can_write),
      onChanged,
    });
  }

  function openSuggestionWizard(item, { queueLabel = '', onChanged, onClose } = {}) {
    const wiz = getWizard();
    if (!wiz || !item) return;
    wiz.openCreate({
      sourceProject: null,
      projects: getWizardProjects([item.from, item.to]),
      existingLinks: cachedData?.links || [],
      canWrite: Boolean(cachedData?.can_write),
      queueLabel,
      prefill: {
        from: item.from,
        to: item.to,
        kind: item.suggestedKind || 'related',
        strength: 'soft',
        suggestion: {
          from: item.from,
          to: item.to,
          level: item.level,
          levelLabel: item.levelLabel,
          proofs: item.proofs || [],
        },
      },
      onChanged,
      onClose,
    });
  }

  function openSuggestionModalAsync(item, { queueLabel = '', onChanged } = {}) {
    return new Promise((resolve) => {
      openSuggestionWizard(item, {
        queueLabel,
        onChanged,
        onClose: ({ reason }) => resolve(reason),
      });
    });
  }

  async function acceptSuggestionQueue(items, { onChanged, onFinish } = {}) {
    if (!Array.isArray(items) || items.length === 0 || activeQueue) return;
    activeQueue = true;
    let savedCount = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        if (i > 0) {
          try { await fetchLinks(); } catch {}
        }
        const reason = await openSuggestionModalAsync(items[i], {
          queueLabel: `${i + 1} de ${items.length}`,
          onChanged: () => {
            savedCount++;
            onChanged?.();
          },
        });
        if (reason !== 'saved') break;
      }
    } finally {
      activeQueue = false;
      onFinish?.({ savedCount });
    }
  }

  async function openLinkDetail(key, onChanged = () => renderCurrentRoute()) {
    const link = cachedData?.links?.find((l) => l.link_key === key);
    if (!link) return;
    const wiz = getWizard();
    if (wiz && wiz.openDetail) {
      let alsoFound = cachedSuggestions?.alsoFoundIn?.[key] || null;
      if (!cachedSuggestions) {
        try {
          const r = await fetch('/api/link-suggestions', { cache: 'no-store' });
          if (r.ok) {
            cachedSuggestions = await r.json();
            alsoFound = cachedSuggestions?.alsoFoundIn?.[key] || null;
          }
        } catch {}
      }
      wiz.openDetail({
        link,
        canWrite: Boolean(cachedData?.can_write),
        alsoFound,
        onChanged,
      });
    }
  }

  async function renderManual() {
    unmountSuggestions();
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

  async function updateMapSuggestionsView() {
    if (!cachedData || cachedData.links.length === 0) return;
    if (showMapSuggestions && !cachedSuggestions) {
      try {
        const r = await fetch('/api/link-suggestions', { cache: 'no-store' });
        if (r.ok) cachedSuggestions = await r.json();
      } catch {}
      if (!cachedSuggestions) {
        showMapSuggestions = false;
        const cb = el.querySelector('[data-lk-map-suggestions]');
        if (cb) cb.checked = false;
        showToast('Não foi possível carregar as sugestões para o mapa.', 'info');
      }
    }
    const scrollEl = el.querySelector('.ux-dm-scroll');
    if (scrollEl) {
      scrollEl.innerHTML = renderLinksSvg(cachedData, {
        suggestions: showMapSuggestions ? (cachedSuggestions?.suggestions || []) : null,
      });
    }
    const legendEl = el.querySelector('.ux-dm-legend');
    if (legendEl) {
      const existingLeg = legendEl.querySelector('[data-lk-map-sg-legend]');
      if (showMapSuggestions && !existingLeg) {
        legendEl.insertAdjacentHTML(
          'beforeend',
          '<span class="ux-lk-leg" data-lk-map-sg-legend><i class="ux-lk-leg-line suggestion"></i> Sugestão (sem seta)</span>',
        );
      } else if (!showMapSuggestions && existingLeg) {
        existingLeg.remove();
      }
    }
  }

  async function renderMapPage() {
    unmountSuggestions();
    enterPage(el);
    opts.onShow?.();
    setPageTitle('Ligações entre projetos');
    el.innerHTML = `<p class="ux-muted">Carregando ligações…</p>`;

    // NFR-002: as sugestoes sao pedidas junto com as ligacoes, nao depois.
    const prefetched = fetch('/api/link-suggestions', { cache: 'no-store' }).catch(() => null);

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
        </section>
        <section id="ux-lk-suggestions" class="ux-sg-section" aria-label="Sugestões de ligações"></section>`
      : `<div class="ux-dm-bar">
          <div class="ux-dm-legend">
            <span>Legenda:</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line hard"></i> Forte</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line soft"></i> Referência</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line derived"></i> Veio de</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line related"></i> Relacionado</span>
            <span class="ux-lk-leg"><i class="ux-lk-leg-line draft ux-flag-draft"></i> Rascunho</span>
            ${showMapSuggestions ? '<span class="ux-lk-leg" data-lk-map-sg-legend><i class="ux-lk-leg-line suggestion"></i> Sugestão (sem seta)</span>' : ''}
          </div>
          <label class="ux-dm-toggle"><input type="checkbox" data-lk-map-suggestions${showMapSuggestions ? ' checked' : ''}> Mostrar sugestões</label>
        </div>
        <div class="ux-dm-scroll">${renderLinksSvg(data, { suggestions: showMapSuggestions ? (cachedSuggestions?.suggestions || []) : null })}</div>
        <p class="ux-dm-foot">${escapeHtml(buildLinksFooter(data))}</p>
        <section id="ux-lk-suggestions" class="ux-sg-section" aria-label="Sugestões de ligações"></section>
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

    const sgEl = el.querySelector('#ux-lk-suggestions');
    if (sgEl) {
      suggestionsCtrl = mountSuggestionsSection(sgEl, {
        prefetched,
        getProjects: () => getWizardProjects(),
        onPayload: (payload) => {
          cachedSuggestions = payload;
          if (showMapSuggestions) updateMapSuggestionsView();
        },
        consumeAutoFocus: () => {
          if (!pendingSuggestionsFocus) return false;
          const dlg = document.getElementById('ux-links-dialog');
          if (dlg && !dlg.hidden) return false;
          pendingSuggestionsFocus = false;
          return true;
        },
        onAcceptSuggestion: (item) => {
          openSuggestionWizard(item, {
            onChanged: () => {
              pendingSuggestionsFocus = true;
              renderCurrentRoute();
            },
            onClose: ({ reason }) => {
              if (reason === 'saved') pendingSuggestionsFocus = true;
              const dlg = document.getElementById('ux-links-dialog');
              if (dlg?.hidden && (document.activeElement === document.body || !el.contains(document.activeElement))) {
                suggestionsCtrl?.focusUseful?.();
              }
            },
          });
        },
        onAcceptCommon: (selectedItems) => {
          acceptSuggestionQueue(selectedItems, {
            onChanged: () => renderCurrentRoute(),
            onFinish: ({ savedCount }) => {
              if (savedCount > 0) pendingSuggestionsFocus = true;
              const dlg = document.getElementById('ux-links-dialog');
              if (dlg?.hidden && (document.activeElement === document.body || !el.contains(document.activeElement))) {
                suggestionsCtrl?.focusUseful?.();
              }
            },
          });
        },
      });
    }
  }

  async function renderCurrentRoute() {
    const h = location.hash || '';
    if (h === '#/links/manual') {
      await renderManual();
    } else if (h === '#/links' || h.startsWith('#/links/')) {
      await renderMapPage();
    } else {
      unmountSuggestions();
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

  el.addEventListener('change', (ev) => {
    const mapSugCb = ev.target.closest('[data-lk-map-suggestions]');
    if (mapSugCb) {
      showMapSuggestions = mapSugCb.checked;
      updateMapSuggestionsView();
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
      let pendingTabFocus = false;

      async function renderTab() {
        if (!container.isConnected) return;
        container.innerHTML = '<p class="ux-muted">Carregando ligações…</p>';
        try {
          const [projRes, allRes, sugRes] = await Promise.all([
            fetch(`/api/projects/${encodeURIComponent(project.name)}/links`, { cache: 'no-store' }),
            fetch('/api/links', { cache: 'no-store' }),
            fetch('/api/link-suggestions', { cache: 'no-store' }).catch(() => null),
          ]);
          const pData = await projRes.json();
          const aData = await allRes.json();
          cachedData = aData;
          let sData = null;
          let sError = false;
          if (sugRes && sugRes.ok) {
            sData = await sugRes.json().catch(() => null);
            if (sData) cachedSuggestions = sData;
            else sError = true;
          } else {
            sError = true;
          }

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

          const tabSuggestions = collectProjectSuggestions(sData, project.name);
          const tabSuggestionsHtml = renderTabSuggestionsHtml(sData, sError, project.name);

          container.innerHTML = `<div class="ux-lk-tab-head">
            <button type="button" class="ux-btn ux-primary" data-action="tab-open-wizard">Ligar a outro projeto</button>
            <a href="#/links/manual" class="ux-btn ux-ghost">Como ligar projetos</a>
            <a href="#/links" class="ux-btn ux-ghost">Ver mapa completo</a>
          </div>
          ${groupsHtml}
          ${tabSuggestionsHtml}`;

          if (pendingTabFocus) {
            const dlg = document.getElementById('ux-links-dialog');
            if (!dlg || dlg.hidden) {
              pendingTabFocus = false;
              const target = container.querySelector('[data-tab-sg-accept], [data-action="tab-open-wizard"]');
              target?.focus({ preventScroll: true });
            }
          }

          container.onclick = (ev) => {
            const acceptBtn = ev.target.closest('[data-tab-sg-accept]');
            if (acceptBtn) {
              const item = tabSuggestions.find(
                (it) => it.from === acceptBtn.dataset.from && it.to === acceptBtn.dataset.to,
              );
              if (!item) return;
              openSuggestionWizard(item, {
                onChanged: () => {
                  pendingTabFocus = true;
                  renderTab();
                },
                onClose: ({ reason }) => {
                  if (reason === 'saved') pendingTabFocus = true;
                  const dlg = document.getElementById('ux-links-dialog');
                  if (dlg?.hidden && (document.activeElement === document.body || !container.contains(document.activeElement))) {
                    const target = container.querySelector('[data-tab-sg-accept], [data-action="tab-open-wizard"]');
                    target?.focus({ preventScroll: true });
                  }
                },
              });
              return;
            }
            const actBtn = ev.target.closest('[data-action]');
            if (!actBtn) return;
            if (actBtn.dataset.action === 'tab-open-wizard') {
              openWizardFrom(project.name, () => renderTab());
            }
            if (actBtn.dataset.action === 'link-detail') {
              openLinkDetail(actBtn.dataset.key, () => renderTab());
            }
          };
        } catch {
          container.innerHTML = '<p class="ux-muted">Não foi possível carregar as ligações deste projeto.</p>';
        }
      }

      await renderTab();
    },
  });

  if (location.hash.startsWith('#/links')) renderCurrentRoute();

  return {
    setProjects(list) {
      allProjects = Array.isArray(list) ? list : [];
      suggestionsCtrl?.syncProjects?.();
      suggestionsCtrl?.refresh?.();
    },
    refresh: renderCurrentRoute,
    openWizardFrom,
  };
}
