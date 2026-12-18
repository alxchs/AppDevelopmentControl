// SPEC-0021 T7: Seção Sugestões na tela Ligações (#/links).
import { escapeHtml } from './markdown.js';
import { showToast } from './toast.js';
import {
  KIND_DESCRIPTIONS,
  STRENGTH_DESCRIPTIONS,
  SUGGESTIONS_HELP,
  SUGGESTION_LEVELS,
} from './links-help.js';

const LEVEL_NAMES = Object.fromEntries(
  Object.entries(SUGGESTION_LEVELS).map(([k, v]) => [k, v.label]),
);

const RATE_LEVEL_ORDER = [
  { key: 'confirmed_in_code', label: SUGGESTION_LEVELS.confirmed_in_code.label },
  { key: 'cited_in_doc', label: SUGGESTION_LEVELS.cited_in_doc.label },
  { key: 'name_only', label: SUGGESTION_LEVELS.name_only.label },
];

function formatDateTime(iso) {
  if (!iso) return 'Ainda não executada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSuggestedKind(kind, strength) {
  const kLabel = KIND_DESCRIPTIONS[kind]?.label || kind || 'Relacionado';
  if (kind === 'depends_on') {
    const sLabel = STRENGTH_DESCRIPTIONS[strength || 'soft']?.short || 'Referência';
    return `${kLabel} (${sLabel})`;
  }
  return kLabel;
}

function pairId(from, to) {
  return `${String(from || '')}\0${String(to || '')}`;
}

function renderProofsHtml(proofs = []) {
  if (!Array.isArray(proofs) || proofs.length === 0) return '';
  return `<ul class="ux-sg-proofs">
    ${proofs.slice(0, 3).map((p) => {
      const loc = `${p.file || ''}${p.line ? `:${p.line}` : ''}`;
      return `<li class="ux-sg-proof">
        <div class="ux-sg-proof-file"><code>${escapeHtml(loc)}</code></div>
        <pre class="ux-sg-proof-snippet">${escapeHtml(p.snippet || '')}</pre>
      </li>`;
    }).join('')}
  </ul>`;
}

function renderCardHtml(item, state) {
  const id = pairId(item.from, item.to);
  const isRejecting = state.rejectingPair === id;
  const levelText = item.levelNote
    ? `${item.levelLabel} (${item.levelNote})`
    : (item.levelLabel || LEVEL_NAMES[item.level] || item.level);
  const kindText = formatSuggestedKind(item.suggestedKind, item.suggestedStrength);

  const rejectBox = isRejecting
    ? `<form class="ux-sg-reject-form" data-sg-reject-form data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}">
        <label class="ux-sg-reject-label">
          <span>Motivo da recusa (opcional)</span>
          <input type="text" class="ux-lk-input ux-sg-reason-input" maxlength="500" placeholder="Ex.: apenas referência em documentação" value="${escapeHtml(state.rejectReason || '')}">
        </label>
        <div class="ux-sg-reject-actions">
          <button type="submit" class="ux-btn ux-primary">Confirmar recusa</button>
          <button type="button" class="ux-btn ux-ghost" data-sg-action="cancel-reject">Cancelar</button>
        </div>
      </form>`
    : '';

  return `<article class="ux-sg-card${item.level === 'name_only' ? ' is-name-only' : ''}" data-sg-card data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}" data-level="${escapeHtml(item.level)}">
    <div class="ux-sg-card-meta">
      <span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(levelText)}</span>
      <span class="ux-sg-badge ux-sg-badge-kind">Sugestão: ${escapeHtml(kindText)}</span>
      ${item.reappeared ? `<span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(item.reappearedLabel || 'Reapareceu com prova nova')}</span>` : ''}
    </div>
    <h3 class="ux-sg-phrase">${escapeHtml(item.phrase || '')}</h3>
    ${renderProofsHtml(item.proofs)}
    <div class="ux-sg-card-actions">
      <button type="button" class="ux-btn ux-primary" data-sg-action="accept" data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}">Ligar...</button>
      <button type="button" class="ux-btn ux-ghost" data-sg-action="start-reject" data-from="${escapeHtml(item.from)}" data-to="${escapeHtml(item.to)}">Não é uma ligação</button>
      <button type="button" class="ux-btn ux-ghost" data-sg-action="silence" data-project="${escapeHtml(item.to)}">Ignorar este projeto como alvo</button>
    </div>
    ${rejectBox}
  </article>`;
}

const COMMON_SEL_STORAGE_KEY = 'adc-sg-common-sel';

function loadSavedCommonSelections() {
  const map = new Map();
  try {
    const raw = sessionStorage.getItem(COMMON_SEL_STORAGE_KEY);
    if (!raw) return map;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') {
      for (const [k, arr] of Object.entries(obj)) {
        if (Array.isArray(arr)) {
          map.set(String(k).toLowerCase(), new Set(arr.map(String)));
        }
      }
    }
  } catch {}
  return map;
}

function saveCommonSelections(map) {
  try {
    const obj = {};
    for (const [k, set] of map.entries()) {
      obj[k] = [...set];
    }
    sessionStorage.setItem(COMMON_SEL_STORAGE_KEY, JSON.stringify(obj));
  } catch {}
}

function renderCommonToolCardHtml(item, state) {
  const members = Array.isArray(item.items) ? item.items : [];
  const targetLow = String(item.to || '').toLowerCase();
  const selectedSet = state.commonSelections.get(targetLow) ?? new Set(members.map((m) => m.from));
  const levelText = item.levelNote
    ? `${item.levelLabel} (${item.levelNote})`
    : (item.levelLabel || LEVEL_NAMES[item.level] || item.level);
  const kindText = formatSuggestedKind(item.suggestedKind, item.suggestedStrength);

  const memberRows = members.map((m) => {
    const checked = selectedSet.has(m.from);
    const id = pairId(m.from, m.to);
    const isRejecting = state.rejectingPair === id;
    const firstProof = m.proofs?.[0];
    const rejectBox = isRejecting
      ? `<form class="ux-sg-reject-form" data-sg-reject-form data-from="${escapeHtml(m.from)}" data-to="${escapeHtml(m.to)}">
          <label class="ux-sg-reject-label">
            <span>Motivo da recusa (opcional)</span>
            <input type="text" class="ux-lk-input ux-sg-reason-input" maxlength="500" placeholder="Ex.: apenas referência em documentação" value="${escapeHtml(state.rejectReason || '')}">
          </label>
          <div class="ux-sg-reject-actions">
            <button type="submit" class="ux-btn ux-primary">Confirmar recusa</button>
            <button type="button" class="ux-btn ux-ghost" data-sg-action="cancel-reject">Cancelar</button>
          </div>
        </form>`
      : '';

    return `<li class="ux-sg-member" data-from="${escapeHtml(m.from)}" data-to="${escapeHtml(m.to)}">
      <div class="ux-sg-member-head">
        <label class="ux-sg-member-check">
          <input type="checkbox" data-sg-member-toggle data-target="${escapeHtml(m.to)}" data-from="${escapeHtml(m.from)}"${checked ? ' checked' : ''}>
          <strong>${escapeHtml(m.from)}</strong>
        </label>
        <span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(m.levelLabel || m.level)}</span>
        <span class="ux-muted">${escapeHtml(`${m.fileCount || 0} arquivo(s)`)}</span>
      </div>
      ${firstProof ? `<div class="ux-sg-member-proof"><code>${escapeHtml(`${firstProof.file || ''}${firstProof.line ? `:${firstProof.line}` : ''}`)}</code> — <span>${escapeHtml(firstProof.snippet || '')}</span></div>` : ''}
      <div class="ux-sg-member-actions">
        <button type="button" class="ux-btn ux-ghost" data-sg-action="accept" data-from="${escapeHtml(m.from)}" data-to="${escapeHtml(m.to)}">Ligar...</button>
        <button type="button" class="ux-btn ux-ghost" data-sg-action="start-reject" data-from="${escapeHtml(m.from)}" data-to="${escapeHtml(m.to)}">Não é uma ligação</button>
      </div>
      ${rejectBox}
    </li>`;
  }).join('');

  return `<article class="ux-sg-card ux-sg-card-common" data-sg-card data-common-target="${escapeHtml(item.to)}" data-level="${escapeHtml(item.level)}">
    <div class="ux-sg-card-meta">
      <span class="ux-sg-badge ux-sg-badge-info">Ferramenta comum · ${escapeHtml(levelText)}</span>
      <span class="ux-sg-badge ux-sg-badge-kind">Sugestão: ${escapeHtml(kindText)}</span>
      ${item.reappeared ? '<span class="ux-sg-badge ux-sg-badge-info">Reapareceu com prova nova</span>' : ''}
    </div>
    <h3 class="ux-sg-phrase">${escapeHtml(item.phrase || '')}</h3>
    <ul class="ux-sg-member-list">${memberRows}</ul>
    <div class="ux-sg-card-actions">
      <button type="button" class="ux-btn ux-primary" data-sg-action="accept-common" data-target="${escapeHtml(item.to)}">Ligar selecionados (${selectedSet.size})...</button>
      <button type="button" class="ux-btn ux-ghost" data-sg-action="silence" data-project="${escapeHtml(item.to)}">Ignorar este projeto como alvo</button>
    </div>
  </article>`;
}

function renderRatesHtml(rates) {
  const byLevel = rates?.byLevel || {};
  const chips = RATE_LEVEL_ORDER.map(({ key, label }) => {
    const b = byLevel[key] || { accepted: 0, decided: 0 };
    return `<span class="ux-sg-rate-chip">${escapeHtml(`${label}: aceitas ${b.accepted || 0} de ${b.decided || 0} decididas`)}</span>`;
  }).join('');
  return `<div class="ux-sg-rates" aria-label="Taxa de acerto das sugestões">${chips}</div>`;
}

function renderExaminedHtml(summary) {
  if (!summary) {
    return `<details class="ux-sg-panel" data-sg-panel="examined">
      <summary>O que o painel examinou</summary>
      <p class="ux-muted">Nenhuma busca foi executada ainda.</p>
    </details>`;
  }
  const skippedTotal = (summary.skippedLarge || 0) + (summary.skippedDirs || 0) + (summary.skippedLinks || 0);
  return `<details class="ux-sg-panel" data-sg-panel="examined">
    <summary>O que o painel examinou</summary>
    <div class="ux-sg-panel-body">
      <p>${escapeHtml(`${summary.projectsScanned || 0} projeto(s) examinados · ${summary.filesRead || 0} arquivo(s) lidos · ${summary.filesCached || 0} sem mudança · ${Math.round(summary.durationMs || 0)} ms (${summary.fullRescan ? 'busca completa' : 'busca incremental'})`)}</p>
      <p class="ux-muted">${escapeHtml(`Pulados: ${skippedTotal} (${summary.skippedLarge || 0} grandes demais, ${summary.skippedDirs || 0} pastas de dependências/build, ${summary.skippedLinks || 0} atalhos/links) · Última busca em ${formatDateTime(summary.ranAt)}`)}</p>
    </div>
  </details>`;
}

function renderRejectedHtml(rejected = []) {
  return `<details class="ux-sg-panel" data-sg-panel="rejected">
    <summary>Recusadas (${rejected.length})</summary>
    <div class="ux-sg-panel-body">
      ${rejected.length === 0
        ? '<p class="ux-muted">Nenhuma sugestão recusada.</p>'
        : `<ul class="ux-sg-sublist">${rejected.map((r) => `<li class="ux-sg-subrow">
            <div class="ux-sg-subrow-text">
              <strong>${escapeHtml(r.from)} → ${escapeHtml(r.to)}</strong>
              <span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(LEVEL_NAMES[r.level] || r.level || '')}</span>
              <span class="ux-muted">${escapeHtml(formatDateTime(r.created_at))}</span>
              ${r.reason ? `<span class="ux-sg-reason-text">Motivo: ${escapeHtml(r.reason)}</span>` : ''}
            </div>
            <button type="button" class="ux-btn ux-ghost" data-sg-action="reopen" data-from="${escapeHtml(r.from)}" data-to="${escapeHtml(r.to)}">Desfazer</button>
          </li>`).join('')}</ul>`}
    </div>
  </details>`;
}

function renderSilencedHtml(silenced = []) {
  return `<details class="ux-sg-panel" data-sg-panel="silenced">
    <summary>Silenciados (${silenced.length})</summary>
    <div class="ux-sg-panel-body">
      ${silenced.length === 0
        ? '<p class="ux-muted">Nenhum projeto silenciado como alvo.</p>'
        : `<ul class="ux-sg-sublist">${silenced.map((s) => `<li class="ux-sg-subrow">
            <div class="ux-sg-subrow-text">
              <strong>${escapeHtml(s.project)}</strong>
              <span class="ux-muted">${escapeHtml(formatDateTime(s.created_at))}</span>
            </div>
            <button type="button" class="ux-btn ux-ghost" data-sg-action="unsilence" data-project="${escapeHtml(s.project)}">Desfazer</button>
          </li>`).join('')}</ul>`}
    </div>
  </details>`;
}

function collectProjectNames(payload, externalProjects = []) {
  const names = new Set();
  for (const p of externalProjects || []) {
    if (p?.name) names.add(p.name);
  }
  for (const p of payload?.summary?.perProject || []) {
    if (p?.project) names.add(p.project);
  }
  for (const s of payload?.suggestions || []) {
    if (s.from) names.add(s.from);
    if (s.to) names.add(s.to);
    for (const m of s.items || []) {
      if (m.from) names.add(m.from);
      if (m.to) names.add(m.to);
    }
  }
  for (const r of payload?.rejected || []) {
    if (r.from) names.add(r.from);
    if (r.to) names.add(r.to);
  }
  for (const s of payload?.silenced || []) {
    if (s.project) names.add(s.project);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function mountSuggestionsSection(container, opts = {}) {
  if (!container) return { destroy() {}, syncProjects() {}, refresh() {} };

  const state = {
    payload: null,
    loading: true,
    notice: null,
    pollError: null,
    rejectingPair: null,
    rejectReason: '',
    rescanning: false,
    selectedProject: '',
    commonSelections: loadSavedCommonSelections(),
    pollTimer: null,
    loadSeq: 0,
    destroyed: false,
    shellMounted: false,
    lastNoticesHtml: null,
    lastRatesHtml: null,
    lastCardsHtml: null,
    lastPanelsHtml: null,
    lastProjectNamesKey: null,
  };

  function clearPoll() {
    if (state.pollTimer) {
      clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function findItem(from, to) {
    for (const s of state.payload?.suggestions || []) {
      if (s.type === 'common_tool') {
        const hit = (s.items || []).find((m) => m.from === from && m.to === to);
        if (hit) return hit;
      } else if (s.from === from && s.to === to) {
        return s;
      }
    }
    return null;
  }

  function syncCommonSelections(payload) {
    const next = new Map(state.commonSelections);
    for (const s of payload?.suggestions || []) {
      if (s.type !== 'common_tool') continue;
      const key = String(s.to || '').toLowerCase();
      const valid = new Set((s.items || []).map((m) => m.from));
      if (next.has(key)) {
        const prev = next.get(key);
        const kept = new Set([...prev].filter((n) => valid.has(n)));
        next.set(key, kept);
      } else {
        next.set(key, valid);
      }
    }
    state.commonSelections = next;
    saveCommonSelections(next);
  }

  function preserveOpenPanels() {
    const open = new Set();
    container.querySelectorAll('details[data-sg-panel][open]').forEach((d) => {
      open.add(d.dataset.sgPanel);
    });
    return open;
  }

  function restoreOpenPanels(openSet) {
    for (const key of openSet) {
      const d = [...container.querySelectorAll('details[data-sg-panel]')].find((el) => el.dataset.sgPanel === key);
      if (d) d.open = true;
    }
  }

  function captureFocusState() {
    const ae = document.activeElement;
    if (!ae || ae === document.body || !container.contains(ae)) return null;

    if (ae.matches('.ux-sg-reason-input')) {
      const form = ae.closest('[data-sg-reject-form]');
      state.rejectReason = ae.value;
      return {
        kind: 'reason-input',
        from: form?.dataset.from || '',
        to: form?.dataset.to || '',
        start: ae.selectionStart,
        end: ae.selectionEnd,
      };
    }

    if (ae.matches('[data-sg-reject-form] [type="submit"]')) {
      const form = ae.closest('[data-sg-reject-form]');
      const card = ae.closest('[data-sg-card]');
      const allCards = [...container.querySelectorAll('[data-sg-card]')];
      return {
        kind: 'reject-submit',
        from: form?.dataset.from || '',
        to: form?.dataset.to || '',
        cardIndex: card ? allCards.indexOf(card) : 0,
      };
    }

    if (ae.matches('[data-sg-action="cancel-reject"]')) {
      const form = ae.closest('[data-sg-reject-form]');
      return {
        kind: 'cancel-reject',
        from: form?.dataset.from || '',
        to: form?.dataset.to || '',
        inCommonMember: Boolean(ae.closest('.ux-sg-member')),
      };
    }

    if (ae.matches('[data-sg-action]')) {
      const card = ae.closest('[data-sg-card]');
      const allCards = [...container.querySelectorAll('[data-sg-card]')];
      return {
        kind: 'action',
        act: ae.dataset.sgAction || '',
        from: ae.dataset.from || '',
        to: ae.dataset.to || ae.dataset.target || ae.dataset.project || '',
        inCommonMember: Boolean(ae.closest('.ux-sg-member')),
        panel: ae.closest('details[data-sg-panel]')?.dataset.sgPanel || '',
        cardIndex: card ? allCards.indexOf(card) : -1,
      };
    }

    if (ae.matches('[data-sg-member-toggle]')) {
      return {
        kind: 'member-toggle',
        from: ae.dataset.from || '',
        target: ae.dataset.target || '',
      };
    }

    if (ae.matches('summary')) {
      const panel = ae.closest('details[data-sg-panel]')?.dataset.sgPanel || '';
      return { kind: 'panel-summary', panel };
    }

    if (ae.matches('[data-sg-pref]')) {
      return { kind: 'pref', pref: ae.dataset.sgPref || '' };
    }

    if (ae.matches('[data-sg-rescan-select]')) {
      return { kind: 'rescan-select' };
    }

    return { kind: 'fallback' };
  }

  function focusEl(el) {
    if (!el || typeof el.focus !== 'function') return false;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    return true;
  }

  function focusSectionFallback(preferredCardIndex = 0) {
    const cards = [...container.querySelectorAll('[data-sg-card]')];
    if (cards.length > 0) {
      const idx = Math.max(0, Math.min(preferredCardIndex, cards.length - 1));
      const targetCard = cards[idx];
      const btn = targetCard.querySelector('[data-sg-action="accept"], [data-sg-action="accept-common"], button');
      if (focusEl(btn)) return true;
    }
    const pref = container.querySelector('[data-sg-pref="show_name_mentions"]');
    if (focusEl(pref)) return true;
    return false;
  }

  function restoreFocusState(info) {
    if (!info) return;

    if (info.kind === 'reason-input') {
      const form = [...container.querySelectorAll('[data-sg-reject-form]')]
        .find((f) => f.dataset.from === info.from && f.dataset.to === info.to);
      const inp = form?.querySelector('.ux-sg-reason-input');
      if (focusEl(inp)) {
        if (typeof info.start === 'number') {
          try {
            inp.setSelectionRange(info.start, info.end ?? info.start);
          } catch {}
        }
        return;
      }
      focusSectionFallback(0);
      return;
    }

    if (info.kind === 'reject-submit') {
      const form = [...container.querySelectorAll('[data-sg-reject-form]')]
        .find((f) => f.dataset.from === info.from && f.dataset.to === info.to);
      const btn = form?.querySelector('[type="submit"]');
      if (focusEl(btn)) return;
      focusSectionFallback(info.cardIndex ?? 0);
      return;
    }

    if (info.kind === 'cancel-reject') {
      const btn = [...container.querySelectorAll('[data-sg-action="start-reject"]')]
        .find((b) => (b.dataset.from || '') === info.from
          && (b.dataset.to || '') === info.to
          && Boolean(b.closest('.ux-sg-member')) === info.inCommonMember);
      if (focusEl(btn)) return;
      focusSectionFallback(0);
      return;
    }

    if (info.kind === 'action') {
      const exact = [...container.querySelectorAll('[data-sg-action]')]
        .find((b) => (b.dataset.sgAction || '') === info.act
          && (b.dataset.from || '') === info.from
          && ((b.dataset.to || b.dataset.target || b.dataset.project || '') === info.to)
          && Boolean(b.closest('.ux-sg-member')) === info.inCommonMember
          && ((b.closest('details[data-sg-panel]')?.dataset.sgPanel || '') === info.panel));
      if (focusEl(exact)) return;

      if (info.panel) {
        const panelEl = [...container.querySelectorAll('details[data-sg-panel]')]
          .find((d) => d.dataset.sgPanel === info.panel);
        const nextRowBtn = panelEl?.querySelector('[data-sg-action]');
        if (focusEl(nextRowBtn)) return;
        const summary = panelEl?.querySelector('summary');
        if (focusEl(summary)) return;
      }

      focusSectionFallback(info.cardIndex >= 0 ? info.cardIndex : 0);
      return;
    }

    if (info.kind === 'member-toggle') {
      const cb = [...container.querySelectorAll('[data-sg-member-toggle]')]
        .find((c) => (c.dataset.from || '') === info.from && (c.dataset.target || '') === info.target);
      if (focusEl(cb)) return;
      focusSectionFallback(0);
      return;
    }

    if (info.kind === 'panel-summary') {
      const summary = [...container.querySelectorAll('details[data-sg-panel]')]
        .find((d) => d.dataset.sgPanel === info.panel)
        ?.querySelector('summary');
      if (focusEl(summary)) return;
      focusSectionFallback(0);
      return;
    }

    if (info.kind === 'pref') {
      const el = [...container.querySelectorAll('[data-sg-pref]')]
        .find((c) => c.dataset.sgPref === info.pref);
      if (focusEl(el)) return;
      focusSectionFallback(0);
      return;
    }

    if (info.kind === 'rescan-select') {
      const sel = container.querySelector('[data-sg-rescan-select]');
      if (focusEl(sel)) return;
      focusSectionFallback(0);
      return;
    }

    if (!container.contains(document.activeElement) || document.activeElement === document.body) {
      focusSectionFallback(0);
    }
  }

  function ensureShell() {
    if (state.shellMounted && container.querySelector('[data-sg-slot="cards"]')) return;
    container.innerHTML = `
      <div class="ux-sg-head">
        <div class="ux-sg-head-left">
          <h2 class="ux-h2">Sugestões</h2>
          <span class="ux-sg-badge ux-sg-badge-info" data-sg-count></span>
          <span class="ux-muted" data-sg-last-search></span>
        </div>
      </div>
      <div class="ux-sg-help" aria-label="${escapeHtml(SUGGESTIONS_HELP.title)}">
        ${SUGGESTIONS_HELP.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      </div>
      <div data-sg-slot="notices"></div>
      <div class="ux-sg-controls" data-sg-slot="controls">
        <label class="ux-sg-check">
          <input type="checkbox" data-sg-pref="show_name_mentions">
          <span data-sg-pref-label>Mostrar menções por nome</span>
        </label>
        <div class="ux-sg-rescan-box">
          <label class="ux-sg-sr-only" for="ux-sg-rescan-proj">Projeto para nova busca</label>
          <select id="ux-sg-rescan-proj" class="ux-lk-input ux-sg-select" data-sg-rescan-select></select>
          <button type="button" class="ux-btn ux-ghost" data-sg-action="rescan">Procurar de novo neste projeto</button>
        </div>
      </div>
      <div data-sg-slot="rates"></div>
      <div data-sg-slot="cards"></div>
      <div class="ux-sg-panels" data-sg-slot="panels"></div>
    `;
    state.shellMounted = true;
    state.lastNoticesHtml = null;
    state.lastRatesHtml = null;
    state.lastCardsHtml = null;
    state.lastPanelsHtml = null;
    state.lastProjectNamesKey = null;
  }

  function syncSelectOptions(projectNames) {
    const sel = container.querySelector('[data-sg-rescan-select]');
    if (!sel) return;
    const key = projectNames.join('\0');
    if (key !== state.lastProjectNamesKey) {
      sel.innerHTML = projectNames.length === 0
        ? '<option value="">Nenhum projeto</option>'
        : projectNames.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
      state.lastProjectNamesKey = key;
    }
    sel.disabled = projectNames.length === 0;
    if (projectNames.length > 0 && sel.value !== state.selectedProject) {
      sel.value = state.selectedProject;
    }
  }

  function render() {
    if (state.destroyed || !container.isConnected) {
      clearPoll();
      return;
    }

    const p = state.payload;

    if (!p && state.loading) {
      state.shellMounted = false;
      container.innerHTML = `<div class="ux-sg-head"><h2>Sugestões</h2></div><p class="ux-muted">Carregando sugestões…</p>`;
      return;
    }
    if (!p) {
      state.shellMounted = false;
      container.innerHTML = `<div class="ux-sg-head"><h2>Sugestões</h2></div><p class="ux-sg-info-note">${escapeHtml(state.notice || 'Não foi possível carregar as sugestões agora.')}</p>`;
      return;
    }

    const focusInfo = captureFocusState();
    const openPanels = preserveOpenPanels();
    ensureShell();

    const total = Number(p.totalCount ?? (p.suggestions || []).length);
    const hiddenNames = Number(p.hiddenNameMentionsCount || 0);
    const showNames = Boolean(p.prefs?.show_name_mentions);
    const lastSearchAt = formatDateTime(p.summary?.ranAt);
    const projectNames = collectProjectNames(p, opts.getProjects?.() || []);
    if (!state.selectedProject || !projectNames.includes(state.selectedProject)) {
      state.selectedProject = projectNames[0] || '';
    }

    const countLabel = `${total} ${total === 1 ? 'sugestão pendente' : 'sugestões pendentes'}`;
    const hiddenLabel = !showNames && hiddenNames > 0
      ? ` (${hiddenNames} escondida(s))`
      : '';

    const countEl = container.querySelector('[data-sg-count]');
    if (countEl && countEl.textContent !== countLabel) countEl.textContent = countLabel;
    const lastEl = container.querySelector('[data-sg-last-search]');
    const lastText = `Última busca: ${lastSearchAt}`;
    if (lastEl && lastEl.textContent !== lastText) lastEl.textContent = lastText;

    const searchingHtml = p.searching
      ? `<div class="ux-sg-status" role="status">
          <span>Buscando sugestões…${p.progress && p.progress.total ? ` (${Number(p.progress.done) || 0}/${Number(p.progress.total) || 0}${p.progress.project ? ` · ${escapeHtml(p.progress.project)}` : ''})` : ''}</span>
        </div>`
      : '';

    const lastErrorHtml = p.lastSearchError
      ? `<div class="ux-sg-info-note" role="status">Última busca registrou uma observação: ${escapeHtml(p.lastSearchError)}</div>`
      : '';

    const pollErrorHtml = state.pollError
      ? `<div class="ux-sg-info-note" data-sg-poll-error role="status">${escapeHtml(state.pollError)}</div>`
      : '';

    const noticeHtml = state.notice
      ? `<div class="ux-sg-info-note" data-sg-notice role="status">${escapeHtml(state.notice)}</div>`
      : '';

    const noticesHtml = [searchingHtml, lastErrorHtml, pollErrorHtml, noticeHtml].filter(Boolean).join('');
    const noticesSlot = container.querySelector('[data-sg-slot="notices"]');
    if (noticesSlot && noticesHtml !== state.lastNoticesHtml) {
      noticesSlot.innerHTML = noticesHtml;
      state.lastNoticesHtml = noticesHtml;
    }

    const prefCb = container.querySelector('[data-sg-pref="show_name_mentions"]');
    if (prefCb) prefCb.checked = showNames;
    const prefLabel = container.querySelector('[data-sg-pref-label]');
    const prefLabelText = `Mostrar menções por nome${hiddenLabel}`;
    if (prefLabel && prefLabel.textContent !== prefLabelText) prefLabel.textContent = prefLabelText;

    syncSelectOptions(projectNames);

    const rescanBtn = container.querySelector('[data-sg-action="rescan"]');
    if (rescanBtn) {
      rescanBtn.disabled = state.rescanning || projectNames.length === 0;
      const btnText = state.rescanning ? 'Procurando…' : 'Procurar de novo neste projeto';
      if (rescanBtn.textContent !== btnText) rescanBtn.textContent = btnText;
    }

    const ratesHtml = renderRatesHtml(p.rates);
    const ratesSlot = container.querySelector('[data-sg-slot="rates"]');
    if (ratesSlot && ratesHtml !== state.lastRatesHtml) {
      ratesSlot.innerHTML = ratesHtml;
      state.lastRatesHtml = ratesHtml;
    }

    const allCards = Array.isArray(p.suggestions) ? p.suggestions : [];
    const primaryCards = allCards.filter((s) => s.level !== 'name_only');
    const nameOnlyCards = allCards.filter((s) => s.level === 'name_only');

    const renderAnyCard = (item) => (item.type === 'common_tool'
      ? renderCommonToolCardHtml(item, state)
      : renderCardHtml(item, state));

    let cardsHtml = '';
    if (allCards.length === 0) {
      cardsHtml = `<p class="ux-sg-empty">Nenhuma sugestão pendente${!showNames && hiddenNames > 0 ? ` (${hiddenNames} menção(ões) só por nome escondida(s))` : ''}.</p>`;
    } else {
      const primaryHtml = primaryCards.length > 0
        ? `<div class="ux-sg-grid">${primaryCards.map(renderAnyCard).join('')}</div>`
        : (!showNames ? '' : '<p class="ux-muted">Nenhuma sugestão por código, documento ou repositório.</p>');
      const nameOnlyHtml = showNames && nameOnlyCards.length > 0
        ? `<div class="ux-sg-name-group">
            <h3 class="ux-sg-subhead">Menções só por nome (${nameOnlyCards.length}) — em segundo plano</h3>
            <div class="ux-sg-grid">${nameOnlyCards.map(renderAnyCard).join('')}</div>
          </div>`
        : '';
      cardsHtml = primaryHtml + nameOnlyHtml;
    }

    let domChanged = false;
    const cardsSlot = container.querySelector('[data-sg-slot="cards"]');
    if (cardsSlot && cardsHtml !== state.lastCardsHtml) {
      cardsSlot.innerHTML = cardsHtml;
      state.lastCardsHtml = cardsHtml;
      domChanged = true;
    }

    const panelsHtml = `${renderRejectedHtml(p.rejected)}${renderSilencedHtml(p.silenced)}${renderExaminedHtml(p.summary)}`;
    const panelsSlot = container.querySelector('[data-sg-slot="panels"]');
    if (panelsSlot && panelsHtml !== state.lastPanelsHtml) {
      panelsSlot.innerHTML = panelsHtml;
      state.lastPanelsHtml = panelsHtml;
      restoreOpenPanels(openPanels);
      domChanged = true;
    }

    if (domChanged || (focusInfo && !container.contains(document.activeElement))) {
      restoreFocusState(focusInfo);
    }
  }

  async function load({ keepNotice = true } = {}) {
    if (state.destroyed || !container.isConnected) return;
    clearPoll();
    const seq = ++state.loadSeq;
    state.loading = true;
    try {
      const early = opts.prefetched;
      opts.prefetched = null;
      const res = (early && await early) || await fetch('/api/link-suggestions', { cache: 'no-store' });
      if (!res.ok) throw new Error('Falha ao carregar sugestões.');
      const data = await res.json();
      if (seq !== state.loadSeq || state.destroyed || !container.isConnected) return;
      state.payload = data;
      state.pollError = null;
      if (!keepNotice) state.notice = null;
      syncCommonSelections(data);
      opts.onPayload?.(data);
      render();
      if (opts.consumeAutoFocus?.()) {
        focusSectionFallback(0);
      }
      if (data.searching && !state.destroyed && container.isConnected) {
        state.pollTimer = setTimeout(() => load({ keepNotice: true }), 1500);
      }
    } catch (e) {
      if (seq !== state.loadSeq || state.destroyed || !container.isConnected) return;
      const msg = e?.message ? `Falha ao atualizar sugestões (${e.message}).` : 'Falha ao atualizar sugestões.';
      state.pollError = msg;
      if (!state.payload) {
        state.notice = msg;
      }
      render();
      if (state.payload?.searching && !state.destroyed && container.isConnected) {
        state.pollTimer = setTimeout(() => load({ keepNotice: true }), 1500);
      }
    } finally {
      if (seq === state.loadSeq) {
        state.loading = false;
      }
    }
  }

  async function postJson(url, body) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {}
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return {
        ok: false,
        status: 0,
        networkError: true,
        data: { error: e?.message ? `Falha de comunicação com o painel (${e.message}).` : 'Falha de comunicação com o painel.' },
      };
    }
  }

  container.addEventListener('input', (ev) => {
    const reasonInput = ev.target.closest('.ux-sg-reason-input');
    if (reasonInput) {
      state.rejectReason = reasonInput.value;
    }
  });

  container.addEventListener('change', async (ev) => {
    const prefEl = ev.target.closest('[data-sg-pref="show_name_mentions"]');
    if (prefEl) {
      const r = await postJson('/api/link-suggestions/prefs', { show_name_mentions: prefEl.checked });
      if (!r.ok) {
        state.notice = r.data.error || 'Não foi possível salvar a preferência.';
        showToast(state.notice, 'info');
        if (r.networkError) {
          render();
          return;
        }
      } else {
        state.notice = null;
      }
      await load({ keepNotice: Boolean(state.notice) });
      return;
    }

    const sel = ev.target.closest('[data-sg-rescan-select]');
    if (sel) {
      state.selectedProject = sel.value;
      return;
    }

    const memberToggle = ev.target.closest('[data-sg-member-toggle]');
    if (memberToggle) {
      const targetLow = String(memberToggle.dataset.target || '').toLowerCase();
      const from = memberToggle.dataset.from;
      const set = state.commonSelections.get(targetLow) || new Set();
      if (memberToggle.checked) set.add(from);
      else set.delete(from);
      state.commonSelections.set(targetLow, set);
      saveCommonSelections(state.commonSelections);
      const card = memberToggle.closest('[data-common-target]');
      const btn = card?.querySelector('[data-sg-action="accept-common"]');
      if (btn) btn.textContent = `Ligar selecionados (${set.size})...`;
      state.lastCardsHtml = container.querySelector('[data-sg-slot="cards"]')?.innerHTML ?? state.lastCardsHtml;
    }
  });

  container.addEventListener('submit', async (ev) => {
    const form = ev.target.closest('[data-sg-reject-form]');
    if (!form) return;
    ev.preventDefault();
    const from = form.dataset.from;
    const to = form.dataset.to;
    const reason = form.querySelector('.ux-sg-reason-input')?.value || '';
    const r = await postJson('/api/link-suggestions/reject', { from, to, reason });
    if (!r.ok) {
      const msg = r.data.error || 'Não foi possível recusar esta sugestão.';
      state.notice = msg;
      showToast(msg, 'info');
      if (r.networkError) {
        render();
        return;
      }
      state.rejectingPair = null;
      state.rejectReason = '';
      await load({ keepNotice: true });
      return;
    }
    state.rejectingPair = null;
    state.rejectReason = '';
    state.notice = null;
    showToast('Sugestão recusada e lembrada neste painel.', 'info');
    await load({ keepNotice: false });
  });

  container.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-sg-action]');
    if (!btn) return;
    const act = btn.dataset.sgAction;

    if (act === 'start-reject') {
      state.rejectingPair = pairId(btn.dataset.from, btn.dataset.to);
      state.rejectReason = '';
      render();
      container.querySelector('.ux-sg-reason-input')?.focus();
      return;
    }

    if (act === 'cancel-reject') {
      state.rejectingPair = null;
      state.rejectReason = '';
      render();
      return;
    }

    if (act === 'accept') {
      const item = findItem(btn.dataset.from, btn.dataset.to);
      if (!item) return;
      if (typeof opts.onAcceptSuggestion === 'function') {
        opts.onAcceptSuggestion(item);
      }
      return;
    }

    if (act === 'accept-common') {
      const target = btn.dataset.target || '';
      const set = state.commonSelections.get(target.toLowerCase()) || new Set();
      if (set.size === 0) {
        const msg = 'Marque ao menos um projeto da lista para ligar.';
        state.notice = msg;
        showToast(msg, 'info');
        render();
        return;
      }
      const card = (state.payload?.suggestions || []).find((s) => s.type === 'common_tool' && s.to === target);
      const selectedItems = (card?.items || []).filter((m) => set.has(m.from));
      if (typeof opts.onAcceptCommon === 'function') {
        opts.onAcceptCommon(selectedItems, target);
      }
      return;
    }

    if (act === 'silence') {
      const project = btn.dataset.project;
      const r = await postJson('/api/link-suggestions/silence', { project });
      if (!r.ok) {
        const msg = r.data.error || 'Não foi possível silenciar o projeto.';
        state.notice = msg;
        showToast(msg, 'info');
        if (r.networkError) {
          render();
          return;
        }
        await load({ keepNotice: true });
        return;
      }
      state.notice = null;
      showToast(`${project} silenciado como alvo.`, 'info');
      await load({ keepNotice: false });
      return;
    }

    if (act === 'reopen') {
      const r = await postJson('/api/link-suggestions/reopen', { from: btn.dataset.from, to: btn.dataset.to });
      if (!r.ok) {
        const msg = r.data.error || 'Não foi possível desfazer a recusa.';
        state.notice = msg;
        showToast(msg, 'info');
        if (r.networkError) {
          render();
          return;
        }
        await load({ keepNotice: true });
        return;
      }
      state.notice = null;
      showToast('Recusa desfeita.', 'info');
      await load({ keepNotice: false });
      return;
    }

    if (act === 'unsilence') {
      const r = await postJson('/api/link-suggestions/unsilence', { project: btn.dataset.project });
      if (!r.ok) {
        const msg = r.data.error || 'Não foi possível reativar o projeto.';
        state.notice = msg;
        showToast(msg, 'info');
        if (r.networkError) {
          render();
          return;
        }
        await load({ keepNotice: true });
        return;
      }
      state.notice = null;
      showToast(`${btn.dataset.project} voltou a aparecer nas sugestões.`, 'info');
      await load({ keepNotice: false });
      return;
    }

    if (act === 'rescan') {
      if (state.rescanning) return;
      const sel = container.querySelector('[data-sg-rescan-select]');
      const project = sel?.value || state.selectedProject;
      if (!project) return;
      const rescanWasFocused = document.activeElement === btn;
      state.selectedProject = project;
      state.rescanning = true;
      render();
      let r;
      try {
        r = await postJson('/api/link-suggestions/rescan', { project });
      } finally {
        state.rescanning = false;
      }
      const restoreRescanFocus = () => {
        if (!rescanWasFocused || state.destroyed || !container.isConnected) return;
        const curBtn = container.querySelector('[data-sg-action="rescan"]');
        if (!curBtn || curBtn.disabled) return;
        const ae = document.activeElement;
        if (!ae || ae === document.body || ae === btn || ae === curBtn) {
          focusEl(curBtn);
        }
      };
      if (!r.ok) {
        const msg = r.data.error || 'Não foi possível reexaminar este projeto.';
        state.notice = msg;
        showToast(msg, 'info');
        if (r.networkError) {
          render();
          restoreRescanFocus();
          return;
        }
        await load({ keepNotice: true });
        restoreRescanFocus();
        return;
      }
      const projStat = Array.isArray(r.data.projectStats)
        ? r.data.projectStats.find((x) => x.project === project) || r.data.projectStats[0]
        : r.data.projectStats;
      const filesRead = r.data.stats?.filesRead ?? projStat?.filesRead ?? 0;
      state.notice = `Busca em ${project} concluída (${filesRead} arquivo(s) lido(s)).`;
      showToast(state.notice, 'info');
      await load({ keepNotice: true });
      restoreRescanFocus();
    }
  });

  load();

  return {
    // A primeira carga ainda em voo ja vai trazer o quadro atual: nao a descarte.
    refresh: () => (!state.payload && state.loading ? undefined : load({ keepNotice: true })),
    focusUseful() {
      if (state.destroyed || !container.isConnected) return false;
      return focusSectionFallback(0);
    },
    syncProjects() {
      if (!state.payload || !state.shellMounted || state.destroyed || !container.isConnected) return;
      const projectNames = collectProjectNames(state.payload, opts.getProjects?.() || []);
      if (!state.selectedProject || !projectNames.includes(state.selectedProject)) {
        state.selectedProject = projectNames[0] || '';
      }
      syncSelectOptions(projectNames);
      const rescanBtn = container.querySelector('[data-sg-action="rescan"]');
      if (rescanBtn) rescanBtn.disabled = state.rescanning || projectNames.length === 0;
    },
    destroy() {
      state.destroyed = true;
      clearPoll();
    },
  };
}
