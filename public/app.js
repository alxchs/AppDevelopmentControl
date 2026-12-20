// AppDevelopmentControl - Executive Frontend Logic (Modular & Offline)
import { showToast } from './js/toast.js';
import { api } from './js/api.js';
import { FRONTEND_VERSION } from './js/version.js';
import { initThemeMenu } from './js/theme.js';
import { initProjectPage, pageHref } from './js/project-page.js';
import { renderRadar } from './js/radar.js';
import { initPalette } from './js/palette.js';
import { initDepMap } from './js/depmap.js';
import { initTimeline, renderPortfolioTimeline, invalidateTimeline } from './js/timeline.js';
import { initInboxPage, setInboxActions, onInboxChange, inboxHref, sortOpen } from './js/inbox.js';
import { initLinksPage } from './js/links.js';
import { initLinksWizard } from './js/links-wizard.js';
import { startSyncFeedback, syncErrorMessage } from './js/sync-button.js';
import { createScanWatch } from './js/scan-watch.js';
import { setupBaseDirs } from './js/base-dirs.js';
import { initWorktrees, parallelsOf, summaryText } from './js/worktrees.js';
import { effectiveFilters, applyFilters, chooseChip, activeChip, serializeState, readState } from './js/filters.js';
import { isPageHash } from './js/views.js';
import { setupFilterPanel } from './js/filter-panel.js';

let allProjects = [];
let allAlexandreActions = [];
let kpiData = null;
let filterFacets = {}; // SPEC-0023: marcados no painel e nos botoes; os operadores ficam no texto da busca
let currentSort = 'priority';
let currentViewMode = 'list'; // 'list', 'pipeline', 'table' ou 'radar'
let showAllWaiting = false;
let selectedProject = null;
let drawerReturnFocus = null;
let linksPage = null;
let filterPanel = null;
let lastFiltered = []; // a lista que esta na tela, na ordem da tela (exportacao)
let firstSyncPending = false; // SPEC-0025 (AC-7): ainda sem dados, com a primeira varredura por terminar

const ALERT_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';

const scanWatch = createScanWatch({
  getStatus: () => api.getStatus(),
  reload: () => loadAllData(),
  render: renderScanView,
  projectCount: () => allProjects.length,
  notify: status => showToast(
    status.lastScanError ? `A sincronização falhou: ${status.lastScanError}` : `Sincronização concluída: ${status.lastScanCount} projetos.`,
    status.lastScanError ? 'warning' : 'success'
  )
});

const UX_GROUPS = [
  { key: 'blocked', label: 'Bloqueados' },
  { key: 'active', label: 'Em tração' },
  { key: 'incubating', label: 'Em incubação' },
  { key: 'stable', label: 'Estáveis' },
  { key: 'paused', label: 'Pausados', also: ['stale'] }
];

function groupOf(p) {
  const g = UX_GROUPS.find(x => x.key === p.health_status || (x.also || []).includes(p.health_status));
  return g ? g.key : 'paused';
}

// Inicialização
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  initThemeMenu();
  initWorktrees();
  initTimeline();
  initDepMap();
  initInboxPage({ onShow: () => { closeDrawer(); closeModal(); } });
  const linksWizard = initLinksWizard();
  linksPage = initLinksPage({ onShow: () => { closeDrawer(); closeModal(); }, getWizard: () => linksWizard });
  const palette = initPalette({ commands: [
    { id: 'sync', label: 'Sincronizar', keywords: 'varrer atualizar scan', run: () => document.getElementById('btn-rescan').click() },
    { id: 'briefing', label: 'Baixar briefing', keywords: 'notebooklm exportar', run: () => document.getElementById('btn-export-notebooklm').click() },
    { id: 'new', label: 'Novo projeto', keywords: 'adicionar pasta registrar', run: () => document.getElementById('btn-add-project').click() },
    { id: 'inbox', label: 'Abrir caixa de entrada', keywords: 'esperando voce pendencias', run: () => { location.hash = '#/inbox'; } },
    { id: 'links', label: 'Ligar projetos', keywords: 'ligar ligacao dependencia mapa projetos', run: () => { location.hash = '#/links'; } },
    { id: 'links-suggestions', label: 'Sugestões de ligações', keywords: 'sugestoes automatico ligar projetos', run: () => { location.hash = '#/links'; } },
    { id: 'links-manual', label: 'Manual de ligações', keywords: 'manual ajuda como ligar projetos', run: () => { location.hash = '#/links/manual'; } },
    { id: 'radar', label: 'Ver radar do portfólio', keywords: 'grafico bolhas', run: () => { location.hash = '#/'; setViewMode('radar'); } },
    { id: 'timeline', label: 'Ver linha do tempo do portfólio', keywords: 'calendario ritmo commits', run: () => { location.hash = '#/'; setViewMode('timeline'); } },
    { id: 'home', label: 'Voltar ao painel', keywords: 'inicio lista', run: () => { location.hash = '#/'; } }
  ] });
  const btnSearch = document.getElementById('btn-search');
  if (btnSearch) btnSearch.addEventListener('click', () => palette.open());
  initProjectPage({ onShow: () => { closeDrawer(); closeModal(); } });
  onInboxChange(({ project, open_count }) => {
    const p = allProjects.find(x => x.name === project);
    if (p && typeof open_count === 'number') p.alexandre_pending_count = open_count;
    renderHero(kpiData);
    renderWaiting();
    applyFilterAndRender();
  });
  renderVersions(null);
  restoreState(location.search); // SPEC-0023: filtros, ordem e modo vem do endereco
  window.addEventListener('popstate', () => {
    if (isPageHash()) return;
    restoreState(location.search);
    applyFilterAndRender();
  });
  await loadAllData();
  lucide.createIcons();
  const openParam = new URLSearchParams(location.search).get('open');
  if (openParam) openDrawer(openParam);
});

function setupEventListeners() {
  // Sincronizar
  document.getElementById('btn-rescan').addEventListener('click', handleRescan);

  // Exportar NotebookLM
  document.getElementById('btn-export-notebooklm').addEventListener('click', () => {
    window.location.href = '/api/export/notebooklm';
  });

  // Copiar link LAN
  document.getElementById('btn-copy-lan').addEventListener('click', () => {
    const base = document.getElementById('lan-primary-url').innerText;
    const query = serializeState(currentState());
    const text = query ? `${base.replace(/\/$/, '')}/?${query}` : base;
    navigator.clipboard.writeText(text).then(() => {
      showToast(`Link LAN copiado: ${text}`, 'success');
    }).catch(() => {
      showToast(`Link LAN: ${text}`, 'info');
    });
  });

  // Event delegation para acoes em lista, tabela, pipeline, gaveta e waiting
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const projectName = btn.dataset.project;
    if (action === 'open-modal' && projectName) {
      closeDrawer();
      openProjectModal(projectName);
    } else if (action === 'open-inbox') {
      location.hash = inboxHref(btn.dataset.fp);
    } else if (action === 'open-page') {
      // link comum (#/p/...): o navegador troca o hash e a pagina do projeto abre
    } else if (action === 'open-drawer' && projectName) {
      openDrawer(projectName, btn);
    } else if (action === 'clear-filters') {
      setFilterState({ search: '', facets: {} });
      document.getElementById('search-input').focus();
    } else if (action === 'show-all-waiting') {
      showAllWaiting = true;
      renderWaiting();
    } else if (action === 'copy-cmd' && btn.dataset.cmd) {
      copyCommandToClipboard(btn.dataset.cmd);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modalProj = document.getElementById('modal-project');
      const modalAdd = document.getElementById('modal-add-project');
      if (modalProj && !modalProj.classList.contains('hidden')) {
        closeModal();
      } else if (modalAdd && !modalAdd.classList.contains('hidden')) {
        modalAdd.classList.add('hidden');
      } else {
        closeDrawer();
      }
      return;
    }
    if (e.key === 'Enter' && e.target.matches('.ux-waiting-item')) {
      location.hash = inboxHref(e.target.dataset.fp);
      return;
    }
    if (e.key === 'Enter' && e.target.matches('.ux-row')) {
      const name = e.target.dataset.project;
      if (name) openDrawer(name, e.target);
    }
  });

  const scrim = document.getElementById('ux-scrim');
  if (scrim) scrim.addEventListener('click', closeDrawer);

  // Busca Inteligente
  const searchInput = document.getElementById('search-input');
  const btnClear = document.getElementById('btn-clear-search');
  searchInput.addEventListener('input', (e) => {
    if (e.target.value.trim()) {
      btnClear.classList.remove('hidden');
    } else {
      btnClear.classList.add('hidden');
    }
    applyFilterAndRender();
  });

  btnClear.addEventListener('click', () => {
    searchInput.value = '';
    btnClear.classList.add('hidden');
    applyFilterAndRender();
  });

  // View Switcher (Lista vs Pipeline vs Tabela)
  const btnViewList = document.getElementById('btn-view-list');
  if (btnViewList) {
    btnViewList.addEventListener('click', () => {
      setViewMode('list');
    });
  }
  const btnViewPipeline = document.getElementById('btn-view-pipeline');
  if (btnViewPipeline) {
    btnViewPipeline.addEventListener('click', () => {
      setViewMode('pipeline');
    });
  }
  document.getElementById('btn-view-table').addEventListener('click', () => {
    setViewMode('table');
  });
  const btnViewRadar = document.getElementById('btn-view-radar');
  if (btnViewRadar) btnViewRadar.addEventListener('click', () => setViewMode('radar'));
  const btnViewTimeline = document.getElementById('btn-view-timeline');
  if (btnViewTimeline) btnViewTimeline.addEventListener('click', () => setViewMode('timeline'));

  filterPanel = setupFilterPanel({
    getState: filterState, setState: setFilterState, getProjects: () => allProjects, escapeHtml,
    getFiltered: () => lastFiltered,
    getViewQuery: () => serializeState(currentState()),
    applyView: (query) => { restoreState(query); applyFilterAndRender(); }
  });

  // Filtros rápidos (delegação)
  const filterChips = document.getElementById('filter-chips');
  if (filterChips) {
    filterChips.addEventListener('click', (e) => {
      const target = e.target.closest('[data-filter]');
      if (!target) return;
      setFilterState(chooseChip(filterState(), target.dataset.filter));
    });
  }

  // Ordenação
  document.getElementById('sort-select').addEventListener('change', (e) => {
    currentSort = e.target.value;
    applyFilterAndRender();
  });

  // Modal Fechar
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-project').addEventListener('click', (e) => {
    if (e.target.id === 'modal-project') closeModal();
  });

  // Modal Salvar Propósito
  document.getElementById('modal-save-purpose').addEventListener('click', handleSavePurpose);

  // Modal Tabs Navegação
  document.querySelectorAll('.modal-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const tabTarget = e.currentTarget.dataset.tab;
      switchModalTab(tabTarget);
    });
  });

  // Modal Adicionar Projeto
  const addModal = document.getElementById('modal-add-project');
  const baseDirs = setupBaseDirs({
    escapeHtml,
    alertIcon: ALERT_ICON,
    onSaved: async () => {
      showToast('Pastas atualizadas. Sincronizando os projetos.', 'success');
      scanWatch.expectScan();
      scanWatch.waitForEnd();
      await scanWatch.poll();
    }
  });
  document.getElementById('btn-add-project').addEventListener('click', () => {
    document.getElementById('add-project-path').value = '';
    document.getElementById('add-project-label').value = '';
    document.getElementById('add-project-error').classList.add('hidden');
    baseDirs.refresh();
    addModal.classList.remove('hidden');
  });

  document.getElementById('modal-add-close').addEventListener('click', () => addModal.classList.add('hidden'));
  document.getElementById('btn-cancel-add').addEventListener('click', () => addModal.classList.add('hidden'));
  document.getElementById('btn-submit-add').addEventListener('click', handleRegisterProject);
}

function setViewMode(mode) {
  showViewMode(mode);
  applyFilterAndRender();
}

function showViewMode(mode) {
  currentViewMode = mode;
  const btnList = document.getElementById('btn-view-list');
  const btnPipeline = document.getElementById('btn-view-pipeline');
  const btnTable = document.getElementById('btn-view-table');
  const listSection = document.getElementById('ux-groups');
  const pipelineSection = document.getElementById('projects-pipeline-container');
  const tableSection = document.getElementById('projects-table-container');

  if (btnList) btnList.setAttribute('aria-pressed', mode === 'list' ? 'true' : 'false');
  if (btnPipeline) btnPipeline.setAttribute('aria-pressed', mode === 'pipeline' ? 'true' : 'false');
  if (btnTable) btnTable.setAttribute('aria-pressed', mode === 'table' ? 'true' : 'false');
  const btnRadar = document.getElementById('btn-view-radar');
  const radarSection = document.getElementById('projects-radar-container');
  if (btnRadar) btnRadar.setAttribute('aria-pressed', mode === 'radar' ? 'true' : 'false');
  if (radarSection) radarSection.classList.toggle('hidden', mode !== 'radar');
  const btnTimeline = document.getElementById('btn-view-timeline');
  const timelineSection = document.getElementById('projects-timeline-container');
  if (btnTimeline) btnTimeline.setAttribute('aria-pressed', mode === 'timeline' ? 'true' : 'false');
  if (timelineSection) timelineSection.classList.toggle('hidden', mode !== 'timeline');

  if (mode === 'list') {
    if (listSection) listSection.classList.remove('hidden');
    if (pipelineSection) pipelineSection.classList.add('hidden');
    tableSection.classList.add('hidden');
  } else if (mode === 'pipeline') {
    if (listSection) listSection.classList.add('hidden');
    if (pipelineSection) pipelineSection.classList.remove('hidden');
    tableSection.classList.add('hidden');
  } else if (mode === 'radar' || mode === 'timeline') {
    if (listSection) listSection.classList.add('hidden');
    if (pipelineSection) pipelineSection.classList.add('hidden');
    tableSection.classList.add('hidden');
  } else {
    if (listSection) listSection.classList.add('hidden');
    if (pipelineSection) pipelineSection.classList.add('hidden');
    tableSection.classList.remove('hidden');
  }
}

function switchModalTab(tabId) {
  document.querySelectorAll('.modal-tab-btn').forEach(btn => {
    if (btn.dataset.tab === tabId) {
      btn.className = 'modal-tab-btn active py-3 px-3.5 text-indigo-400 border-b-2 border-indigo-500 transition flex items-center gap-1.5';
    } else {
      btn.className = 'modal-tab-btn py-3 px-3.5 text-slate-400 hover:text-slate-200 border-b-2 border-transparent transition flex items-center gap-1.5';
    }
  });

  document.querySelectorAll('.modal-tab-content').forEach(content => {
    if (content.id === tabId) {
      content.classList.remove('hidden');
    } else {
      content.classList.add('hidden');
    }
  });
  lucide.createIcons();
}

// Carregar Dados da API
async function loadAllData() {
  try {
    const [lanRes, kpisRes, projectsRes, actionsRes, statusRes] = await Promise.all([
      api.getLanInfo(),
      api.getKpis(),
      api.getProjects(),
      api.getAlexandreActions(),
      api.getStatus()
    ]);

    if (lanRes) renderLanInfo(lanRes);
    renderVersions(statusRes);
    allProjects = projectsRes || [];
    linksPage?.setProjects(allProjects);
    allAlexandreActions = actionsRes || [];
    setInboxActions(allAlexandreActions);
    if (kpisRes) {
      kpiData = kpisRes;
    }

    scanWatch.loaded(statusRes);
    invalidateTimeline();
    renderHero(kpiData);
    renderWaiting();
    renderNumbers(kpiData);
    renderFilters();
    applyFilterAndRender();
  } catch (err) {
    console.error('Erro ao carregar dados:', err);
    showToast(`Erro ao carregar dados: ${err.message}`, 'warning');
  }
}

function renderVersions(status) {
  const pill = document.getElementById('version-pill');
  if (!pill) return;
  const be = status?.backendVersion;
  const fe = FRONTEND_VERSION;
  if (!be) {
    pill.textContent = `FE v${fe}`;
    pill.className = '';
    return;
  }
  const mismatch = be !== fe;
  pill.textContent = `BE v${be} · FE v${fe}`;
  pill.className = mismatch ? 'ux-meta-warn' : '';
  pill.title = mismatch
    ? `Versão do Backend (v${be}) difere do Frontend (v${fe}) — recarregue a página (Ctrl+F5)`
    : `Backend v${be} e Frontend v${fe} sincronizados`;
}

function renderScanView(view) {
  const pill = document.getElementById('scan-status-pill');
  if (pill) {
    pill.textContent = view.text;
    pill.className = view.tone === 'warn' ? 'ux-meta-warn' : view.tone === 'error' ? 'ux-meta-alert' : '';
    if (view.tone === 'error') pill.insertAdjacentHTML('afterbegin', ALERT_ICON);
  }
  const notice = document.getElementById('scan-notice');
  if (notice) {
    const html = view.alerts.map(a => `<p>${ALERT_ICON}<span>${escapeHtml(a)}</span></p>`).join('');
    if (notice.innerHTML !== html) notice.innerHTML = html;
    notice.hidden = !view.alerts.length;
  }
  if (view.firstSync !== firstSyncPending) {
    firstSyncPending = view.firstSync;
    renderHero(kpiData);
    applyFilterAndRender();
  }
}

function renderLanInfo(lan) {
  const el = document.getElementById('lan-primary-url');
  if (lan.networkUrls && lan.networkUrls.length > 0) {
    el.innerText = lan.networkUrls[0].url;
  } else {
    el.innerText = lan.localhostUrl || 'http://localhost:3333';
  }
}

function cleanText(s) {
  return String(s || '')
    .replace(/[#*`>_]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmt(n) {
  return Number(n || 0).toLocaleString('pt-BR');
}

function plural(n, one, many) {
  return `${fmt(n)} ${n === 1 ? one : many}`;
}

function renderHero(kpis) {
  const titleEl = document.getElementById('ux-hero-title');
  const subEl = document.getElementById('ux-hero-sub');
  if (!titleEl || !subEl) return;

  if (firstSyncPending) {
    titleEl.textContent = 'Primeira sincronização em andamento.';
    subEl.textContent = 'Os projetos aparecem quando ela terminar; não é preciso recarregar a página.';
    return;
  }

  const openList = allAlexandreActions.filter(a => a.mark !== 'dismissed');
  const byProject = new Set(openList.map(a => a.project_name));
  const movedThisWeek = allProjects.filter(p => (p.changes_7d || 0) > 0).length;
  titleEl.innerHTML = openList.length
    ? `<b>${plural(openList.length, 'item espera', 'itens esperam')}</b> sua decisão em <b>${plural(byProject.size, 'projeto', 'projetos')}</b>. ${plural(movedThisWeek, 'projeto andou', 'projetos andaram')} nesta semana.`
    : `Nada espera por você agora. ${plural(movedThisWeek, 'projeto andou', 'projetos andaram')} nesta semana.`;

  const stalled = allProjects
    .filter(p => p.health_status === 'blocked')
    .sort((a, b) => (b.days_since_last_change || 0) - (a.days_since_last_change || 0))[0];
  const parts = [`${fmt(kpis?.commits7d)} commits nos últimos 7 dias`];
  if (stalled) {
    parts.push(`o bloqueio mais antigo é ${stalled.name}, parado há ${plural(stalled.days_since_last_change || 0, 'dia', 'dias')}`);
  }
  subEl.textContent = parts.join('; ') + '.';
}

function renderWaiting() {
  const listEl = document.getElementById('ux-waiting-list');
  const countEl = document.getElementById('ux-waiting-count');
  if (!listEl) return;

  // SPEC-0015: so o que ainda e pendencia; "visto" desce para o fim de cada projeto e projetos so com vistos vao para baixo.
  const open = sortOpen(allAlexandreActions);
  const map = new Map();
  for (const a of open) {
    if (!map.has(a.project_name)) map.set(a.project_name, []);
    map.get(a.project_name).push(a);
  }
  const unseen = (items) => items.filter(a => a.mark !== 'seen').length;
  const entries = [...map.entries()].sort((a, b) => (unseen(b[1]) > 0) - (unseen(a[1]) > 0) || b[1].length - a[1].length);
  if (countEl) {
    countEl.innerHTML = entries.length
      ? `${plural(open.length, 'item', 'itens')} · <a class="ux-w-inbox" href="${inboxHref()}">Abrir caixa de entrada</a>`
      : '';
  }

  if (!entries.length) {
    listEl.innerHTML = '<li class="ux-muted">Nenhuma decisão pendente.</li>';
    return;
  }

  const shown = showAllWaiting ? entries : entries.slice(0, 6);
  listEl.innerHTML = shown.map(([name, items]) => {
    const first = items[0];
    const text = cleanText(first.snippet || first.title).slice(0, 160);
    return `<li class="ux-waiting-item${unseen(items) ? '' : ' seen'}" data-action="open-inbox" data-fp="${escapeHtml(first.fingerprint || '')}" data-project="${escapeHtml(name)}" tabindex="0">
      <div><div class="ux-w-project">${escapeHtml(name)}</div><div class="ux-w-text">${escapeHtml(text)}</div></div>
      <span class="ux-w-count">${items.length > 1 ? plural(items.length, 'item', 'itens') : escapeHtml(first.file_path || '')}</span>
    </li>`;
  }).join('') + (!showAllWaiting && entries.length > shown.length
    ? `<li><button class="ux-waiting-more" type="button" data-action="show-all-waiting">Ver os outros ${entries.length - shown.length} projetos</button></li>`
    : '');
}

function renderNumbers(kpis) {
  const statEl = document.getElementById('ux-stat-list');
  const pctEl = document.getElementById('ux-specs-pct');
  const barEl = document.getElementById('ux-specs-bar');
  const detailEl = document.getElementById('ux-specs-detail');
  if (!statEl) return;

  const stats = [
    [fmt(kpis?.totalProjects), 'projetos'],
    [fmt(kpis?.activeProjectsMonth), 'com atividade em 30 dias'],
    [fmt(kpis?.commits7d), 'commits em 7 dias'],
    [fmt(kpis?.totalWorktrees), 'worktrees vinculadas']
  ];
  statEl.innerHTML = stats.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('');
  const pct = kpis?.totalSpecs ? Math.round((kpis.doneSpecs / kpis.totalSpecs) * 100) : 0;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (detailEl) {
    detailEl.textContent = `${fmt(kpis?.doneSpecs)} de ${fmt(kpis?.totalSpecs)} specs, ${fmt(kpis?.donePoints)} de ${fmt(kpis?.totalPoints)} pontos.`;
  }
}

// SPEC-0023: estado dos filtros (texto da busca + grupos marcados)
function filterState() {
  return { search: document.getElementById('search-input').value, facets: filterFacets };
}

function setFilterState({ search, facets }) {
  filterFacets = facets;
  document.getElementById('search-input').value = search;
  document.getElementById('btn-clear-search').classList.toggle('hidden', !search.trim());
  applyFilterAndRender();
}

const currentState = () => ({ ...filterState(), sort: currentSort, view: currentViewMode });

function writeAddress() {
  const params = new URLSearchParams(location.search);
  ['q', 'sort', 'view', 'f'].forEach(k => params.delete(k));
  for (const [k, v] of new URLSearchParams(serializeState(currentState()))) params.append(k, v);
  const query = params.toString();
  const next = location.pathname + (query ? `?${query}` : '') + location.hash;
  if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next);
}

function restoreState(query) {
  const state = readState(query);
  filterFacets = state.facets;
  document.getElementById('search-input').value = state.search;
  document.getElementById('btn-clear-search').classList.toggle('hidden', !state.search.trim());
  currentSort = state.sort;
  document.getElementById('sort-select').value = state.sort;
  showViewMode(state.view);
}

function syncFilterChips(facets) {
  const key = activeChip(facets);
  document.querySelectorAll('#filter-chips [data-filter]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.filter === key)));
}

const VIEW_SECTIONS = ['ux-groups', 'projects-pipeline-container', 'projects-table-container', 'projects-radar-container', 'projects-timeline-container'];

// Filtragem, Ordenação e Renderização
function applyFilterAndRender() {
  // 1 e 2. Grupos marcados, operadores e texto livre (SPEC-0023)
  const filters = effectiveFilters(filterState());
  const { facets, terms, tags } = filters;
  const filtered = applyFilters(allProjects, facets, terms);
  const filtering = tags.length > 0 || terms.length > 0;
  syncFilterChips(facets);
  filterPanel?.update(filters);
  writeAddress();

  // 3. Ordenação
  const priorityScore = (p) => {
    let s = 0;
    s += (p.alexandre_pending_count || 0) * 1000;
    if (p.production && p.production.status === 'rejected') s += 500;
    s += ((p.divergence_alerts && p.divergence_alerts.length) || 0) * 150;
    s += ((p.uncommitted_count || 0) + (p.worktree_dirty_count || 0)) * 20;
    s += (p.changes_7d || 0) * 10 + (p.changes_30d || 0);
    return s;
  };

  if (currentSort === 'priority') {
    filtered.sort((a, b) => priorityScore(b) - priorityScore(a) || a.name.localeCompare(b.name));
  } else if (currentSort === 'activity') {
    filtered.sort((a, b) => b.changes_30d - a.changes_30d || b.changes_7d - a.changes_7d);
  } else if (currentSort === 'sdd_score') {
    filtered.sort((a, b) => (b.sdd_score || 0) - (a.sdd_score || 0));
  } else if (currentSort === 'name') {
    filtered.sort((a, b) => a.name.localeCompare(b.name));
  } else if (currentSort === 'commits') {
    filtered.sort((a, b) => b.changes_total - a.changes_total);
  } else if (currentSort === 'specs') {
    filtered.sort((a, b) => b.total_specs - a.total_specs || b.done_specs - a.done_specs);
  } else if (currentSort === 'inactive') {
    filtered.sort((a, b) => b.days_since_last_change - a.days_since_last_change);
  }

  lastFiltered = filtered;
  document.getElementById('filtered-count').innerText = filtered.length;
  document.getElementById('total-count').innerText = allProjects.length;

  // Lista vazia por causa de filtro: um aviso so, em qualquer modo (AC-10).
  const empty = filtering && !filtered.length && allProjects.length > 0;
  document.getElementById('filter-empty').hidden = !empty;
  VIEW_SECTIONS.forEach(id => { document.getElementById(id).hidden = empty; });
  if (empty) return;

  if (currentViewMode === 'list') {
    renderProjectsList(filtered);
  } else if (currentViewMode === 'pipeline') {
    renderProjectsPipeline(filtered);
  } else if (currentViewMode === 'radar') {
    renderRadar(document.getElementById('projects-radar-container'), filtered);
  } else if (currentViewMode === 'timeline') {
    renderPortfolioTimeline(document.getElementById('projects-timeline-container'), filtered, { filtered: filtering });
  } else {
    renderProjectsTable(filtered);
  }
  lucide.createIcons();
}

function getHealthBadge(status, reason) {
  switch (status) {
    case 'active':
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30" title="${escapeHtml(reason || '')}">
        <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
        <span>EM TRAÇÃO</span>
      </span>`;
    case 'blocked':
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30" title="${escapeHtml(reason || '')}">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
        <span>BLOQUEADO</span>
      </span>`;
    case 'stable':
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700" title="${escapeHtml(reason || '')}">
        <span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
        <span>ESTÁVEL</span>
      </span>`;
    case 'stale':
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20" title="${escapeHtml(reason || '')}">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
        <span>EM RISCO</span>
      </span>`;
    case 'incubating':
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30" title="${escapeHtml(reason || '')}">
        <span class="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
        <span>INCUBAÇÃO</span>
      </span>`;
    default:
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
        <span>PAUSADO</span>
      </span>`;
  }
}

function getStackBadge(stack) {
  const s = stack || 'Indefinida';
  let color = 'bg-slate-800 text-slate-300 border-slate-700';

  if (s.includes('Delphi')) {
    color = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  } else if (s.includes('WinUI') || s.includes('.NET')) {
    color = 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  } else if (s.includes('Electron')) {
    color = 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
  } else if (s.includes('Flutter')) {
    color = 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
  } else if (s.includes('Node') || s.includes('TypeScript')) {
    color = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  } else if (s.includes('Python')) {
    color = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  }

  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${color}">
    <i data-lucide="cpu" class="w-3 h-3"></i>
    <span>${escapeHtml(s)}</span>
  </span>`;
}

function getAgentBadge(agent) {
  if (!agent) return '';
  let color = 'bg-slate-800 text-slate-300 border-slate-700';
  let icon = 'user';

  if (agent.toLowerCase().includes('claude')) {
    color = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    icon = 'bot';
  } else if (agent.toLowerCase().includes('agy') || agent.toLowerCase().includes('antigravity')) {
    color = 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
    icon = 'sparkles';
  } else if (agent.toLowerCase().includes('alexandre')) {
    color = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    icon = 'user-check';
  }

  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border ${color}" title="Último agente ativo: ${escapeHtml(agent)}">
    <i data-lucide="${icon}" class="w-3 h-3"></i>
    <span>${escapeHtml(agent)}</span>
  </span>`;
}

function renderFilters() {
  const container = document.getElementById('filter-chips');
  if (!container) return;

  const counts = Object.fromEntries(UX_GROUPS.map(g => [g.key, 0]));
  for (const p of allProjects) counts[groupOf(p)]++;
  const dirtyCount = allProjects.filter(p => p.worktree_clean === 0).length;
  const wtCount = allProjects.filter(p => parallelsOf(p).length > 0).length;

  const items = [
    { key: 'all', label: 'Todos', n: allProjects.length },
    ...UX_GROUPS.map(g => ({ key: `health-${g.key}`, label: g.label, n: counts[g.key] })),
    { key: 'tree-dirty', label: 'Com modificações', n: dirtyCount },
    { key: 'with-worktrees', label: 'Com worktrees', n: wtCount }
  ].filter(x => x.key === 'all' || x.n > 0);

  container.innerHTML = items.map(x =>
    `<button class="ux-filter" role="tab" type="button" data-filter="${x.key}" aria-selected="false">${x.label}<span>${x.n}</span></button>`
  ).join('');
  syncFilterChips(effectiveFilters(filterState()).facets);
}

function renderProjectRow(p, max30) {
  const specs = p.total_specs > 0
    ? `${p.done_specs} de ${p.total_specs} specs<div class="ux-meter"><span style="width:${Math.round((p.done_specs / p.total_specs) * 100)}%"></span></div>`
    : '<span class="ux-muted">sem specs</span>';
  const next = p.next_action
    ? `<p class="ux-next"><em>Próximo:</em> ${escapeHtml(cleanText(p.next_action))}</p>`
    : (p.current_phase ? `<p class="ux-next"><em>Fase:</em> ${escapeHtml(cleanText(p.current_phase))}</p>` : '<p class="ux-next ux-muted">Sem próxima ação registrada</p>');
  const flag = p.alexandre_pending_count > 0 ? `<span class="ux-flag">${plural(p.alexandre_pending_count, 'para você', 'para você')}</span>` : '';
  const dirty = p.uncommitted_count > 0 ? `<span class="ux-dirty">${plural(p.uncommitted_count, 'arquivo sem commit', 'arquivos sem commit')}</span>` : '';
  const prodAlerts = prodAlertCounts(p.production);
  const prodRejected = p.production?.status === 'rejected' ? prodSourceBadge(p.production) : '';
  const w = max30 ? Math.max(p.changes_30d > 0 ? 4 : 0, Math.round((p.changes_30d / max30) * 100)) : 0;

  return `<div class="ux-row" data-action="open-drawer" data-project="${escapeHtml(p.name)}" tabindex="0">
    <div class="ux-r-name"><span class="ux-dot ${escapeHtml(p.health_status)}" title="${escapeHtml(p.health_reason || '')}"></span>
      <div><a class="ux-r-link" href="${pageHref(p.name)}" data-action="open-page"><strong>${escapeHtml(p.name)}</strong></a><span class="ux-r-stack">${escapeHtml(p.stack || '')}</span></div></div>
    <div class="ux-r-what"><p>${escapeHtml(cleanText(p.purpose) || 'Propósito não documentado')}</p>${next}${summaryText(p) ? `<p class="ux-next ux-r-folders">${escapeHtml(summaryText(p))}</p>` : ''}</div>
    <div class="ux-r-act"><div class="ux-spark"><div class="ux-spark-bar"><span style="width:${w}%"></span></div>${fmt(p.changes_30d)}</div></div>
    <div class="ux-r-specs">${specs}</div>
    <div class="ux-r-flag">${flag}${dirty}${prodAlerts}${prodRejected}</div>
  </div>`;
}

function renderProjectsList(projects) {
  const container = document.getElementById('ux-groups');
  if (!container) return;

  const max30 = Math.max(0, ...allProjects.map(p => p.changes_30d || 0));
  const html = UX_GROUPS.map(g => {
    const items = projects.filter(p => groupOf(p) === g.key);
    if (!items.length) return '';
    return `<div class="ux-group"><div class="ux-group-title"><span class="ux-dot ${g.key}"></span>${g.label} <span class="ux-n">${items.length}</span></div>
      ${items.map(p => renderProjectRow(p, max30)).join('')}</div>`;
  }).join('');

  const head = '<div class="ux-row ux-head" aria-hidden="true"><div>Projeto</div><div>O que é e o que vem a seguir</div><div>Commits em 30 dias</div><div>Specs entregues</div><div class="ux-r-flag">Atenção</div></div>';
  const empty = firstSyncPending ? 'Primeira sincronização em andamento.' : 'Nenhum projeto corresponde à busca. Limpe o campo para ver todos.';
  container.innerHTML = html ? head + html : `<p class="ux-muted" style="padding:32px 0">${empty}</p>`;
}

function renderProjectsTable(projects) {
  const tbody = document.getElementById('projects-table-body');
  if (projects.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="py-12 text-center text-slate-500">
          ${firstSyncPending ? 'Primeira sincronização em andamento.' : 'Nenhum projeto encontrado para os filtros selecionados.'}
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = projects.map(p => {
    const healthBadge = getHealthBadge(p.health_status, p.health_reason);
    const stackBadge = getStackBadge(p.stack);
    const agentBadge = getAgentBadge(p.last_agent);

    const treeBadge = p.worktree_clean === 0 ? `
      <span class="text-amber-400 text-[10px] font-bold" title="${p.uncommitted_count} arquivos modificados">⚠️ ${p.uncommitted_count} uncommitted</span>
    ` : `<span class="text-slate-500 text-[10px]">✓ limpa</span>`;

    const pointsText = p.total_points > 0 ? ` <span class="text-[10px] text-indigo-300 font-mono">(${p.done_points || 0}/${p.total_points} pts)</span>` : '';
    const specsInfo = p.total_specs > 0
      ? `<span class="font-bold text-slate-200">${p.done_specs}/${p.total_specs}</span>${pointsText} <span class="text-[10px] text-emerald-400">(${Math.round((p.done_specs/p.total_specs)*100)}%)</span>`
      : `<span class="text-slate-500">—</span>`;

    const lastCommitMsg = p.last_commit_message ? escapeHtml(p.last_commit_message) : 'Sem commits';

    return `
      <tr class="hover:bg-slate-850/60 transition group">
        <!-- Projeto -->
        <td class="py-3 px-4">
          <div class="font-bold text-slate-200 group-hover:text-indigo-300 cursor-pointer text-xs" onclick="openProjectModal('${escapeHtml(p.name)}')">
            ${escapeHtml(p.name)}
          </div>
          <div class="text-[10px] text-slate-500 truncate max-w-[160px] font-mono mt-0.5">${escapeHtml(p.path)}</div>
        </td>

        <!-- Stack & Governança -->
        <td class="py-3 px-3">
          <div>${stackBadge}</div>
          <div class="mt-1">${treeBadge}</div>
          <div class="mt-1 flex items-center gap-1 flex-wrap">${prodSourceBadge(p.production)} ${prodAlertCounts(p.production)}</div>
        </td>

        <!-- Fase & Próxima Ação -->
        <td class="py-3 px-3 max-w-[220px]">
          <div class="text-[11px] text-slate-300 truncate" title="${escapeHtml(p.current_phase || '')}">
            ${p.current_phase ? `<strong class="text-indigo-400">Fase:</strong> ${escapeHtml(p.current_phase)}` : '<span class="text-slate-500">Fase não doc.</span>'}
          </div>
          <div class="text-[10px] text-slate-400 truncate mt-0.5" title="${escapeHtml(p.next_action || '')}">
            ${p.next_action ? `<strong class="text-emerald-400">Próx:</strong> ${escapeHtml(p.next_action)}` : '<span class="text-slate-500">Sem próxima ação</span>'}
          </div>
        </td>

        <!-- Último Commit / Agente -->
        <td class="py-3 px-3 max-w-[200px]">
          <div class="text-[11px] text-slate-300 truncate" title="${lastCommitMsg}">
            ${lastCommitMsg}
          </div>
          <div class="flex items-center gap-2 mt-1">
            ${agentBadge}
            <span class="text-[10px] text-slate-500 font-mono">${p.last_commit_date ? p.last_commit_date.slice(0, 10) : ''}</span>
          </div>
        </td>

        <!-- Commits -->
        <td class="py-3 px-3 text-center">
          <div class="font-bold text-slate-200">${p.changes_30d}</div>
          <div class="text-[10px] text-slate-500">tot: ${p.changes_total}</div>
        </td>

        <!-- Specs -->
        <td class="py-3 px-3 text-center">
          ${specsInfo}
        </td>

        <!-- Saúde -->
        <td class="py-3 px-3 text-center">
          ${healthBadge}
        </td>

        <!-- Ação -->
        <td class="py-3 px-4 text-right">
          <div class="flex items-center justify-end gap-1.5">
            <a href="${pageHref(p.name)}" data-action="open-page" title="Abrir página do projeto" aria-label="Abrir página de ${escapeHtml(p.name)}" class="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 transition">
              <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
            </a>
            <button data-action="open-drawer" data-project="${escapeHtml(p.name)}" title="Abrir detalhe" class="p-1.5 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 transition">
              <i data-lucide="compass" class="w-3.5 h-3.5"></i>
            </button>
            <button onclick="openProjectModal('${escapeHtml(p.name)}')" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-slate-200 text-xs font-semibold border border-slate-700 transition">
              Ver
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Modal: Abertura e Preenchimento
async function openProjectModal(projectName) {
  selectedProject = projectName;
  const modal = document.getElementById('modal-project');

  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectName)}`);
    if (!res.ok) throw new Error('Projeto não encontrado');
    const p = await res.json();

    document.getElementById('modal-title').innerText = p.name;
    document.getElementById('modal-path').innerText = p.path;
    document.getElementById('modal-stack-badge').innerText = p.stack || 'Indefinida';

    // Status da árvore
    const treeEl = document.getElementById('modal-tree-badge');
    const treeStatusVal = document.getElementById('modal-tree-status-val');
    const treeStatusBox = document.getElementById('modal-tree-status-box');

    if (p.worktree_clean === 0) {
      treeEl.className = 'px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30';
      treeEl.innerText = `⚠️ ${p.uncommitted_count} modificado(s)`;
      treeStatusVal.className = 'text-xs font-bold font-mono px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30';
      treeStatusVal.innerText = `${p.uncommitted_count} arquivo(s) modificado(s) pendentes de commit`;
      treeStatusBox.className = 'flex items-center justify-between p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5';
    } else {
      treeEl.className = 'px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
      treeEl.innerText = '✓ Árvore limpa';
      treeStatusVal.className = 'text-xs font-bold font-mono px-2.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
      treeStatusVal.innerText = 'Árvore 100% limpa (sem pendências locais)';
      treeStatusBox.className = 'flex items-center justify-between p-3.5 rounded-xl border border-slate-800 bg-slate-950';
    }

    // Propósito
    document.getElementById('modal-purpose-input').value = p.purpose || '';
    document.getElementById('modal-purpose-source').innerText = p.purpose_source ? `Fonte: ${p.purpose_source}` : '';

    // Continuidade
    document.getElementById('modal-current-phase').innerText = p.current_phase || 'Fase não documentada formalmente em AGENT_CONTEXT.md';
    document.getElementById('modal-next-action').innerText = p.next_action || 'Nenhuma próxima ação imediata documentada';

    // Saúde e SDD
    const healthBadgeContainer = document.getElementById('modal-health-badge-container') || document.getElementById('modal-health-badge');
    if (healthBadgeContainer) {
      healthBadgeContainer.innerHTML = getHealthBadge(p.health_status, p.health_reason);
    }
    document.getElementById('modal-health-reason').innerText = p.health_reason || 'Sem diagnóstico de saúde.';
    document.getElementById('modal-last-agent').innerText = p.last_agent ? `• Último agente: ${p.last_agent}` : '';

    const sddScore = p.sdd_score || 0;
    document.getElementById('modal-sdd-score-val').innerText = `${sddScore}%`;
    document.getElementById('modal-sdd-bar').style.width = `${sddScore}%`;
    document.getElementById('modal-last-tag').innerText = p.last_tag ? `Tag: ${p.last_tag}` : 'Tag: Nenhuma';
    document.getElementById('modal-tag-date').innerText = p.last_tag_date ? p.last_tag_date.slice(0, 10) : '';

    // Governança Documental (Doc Health)
    renderDocHealthGrid(p.doc_health);

    // Datas
    document.getElementById('modal-init-local').innerText = p.created_local ? p.created_local.slice(0, 10) : '—';
    document.getElementById('modal-init-github').innerText = p.created_github ? p.created_github.slice(0, 10) : (p.github_url ? 'GitHub Ativo' : 'Sem GitHub');
    document.getElementById('modal-inactive-max').innerText = `${p.max_inactive_days || 0} dias`;
    document.getElementById('modal-inactive-current').innerText = `${p.days_since_last_change || 0} dias`;

    // Commits Recentes
    renderRecentCommits(p.recent_commits);

    // Worktrees
    const wtBox = document.getElementById('modal-worktrees-box');
    const wtList = document.getElementById('modal-worktrees-list');
    const parallels = parallelsOf(p);
    if (parallels.length > 0) {
      wtBox.classList.remove('hidden');
      document.getElementById('modal-worktrees-count').innerText = parallels.length;
      wtList.innerHTML = parallels.map(w => `
        <div class="flex items-center justify-between text-xs py-1.5 px-2 bg-slate-900 rounded-lg border border-slate-800/80">
          <div class="flex items-center gap-2">
            <span class="font-bold text-slate-200">${escapeHtml(w.name)}</span>
            <span class="text-[10px] font-mono text-indigo-300 bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-500/20">${escapeHtml(w.branch)}</span>
          </div>
          <span class="text-[10px] text-slate-500 font-mono">${w.last_commit_date ? w.last_commit_date.slice(0, 10) : ''}</span>
        </div>
      `).join('');
    } else {
      wtBox.classList.add('hidden');
    }

    // Specs
    document.getElementById('modal-specs-count').innerText = p.specs ? `${p.specs.length}${p.total_points ? ` (${p.done_points || 0}/${p.total_points} pts)` : ''}` : 0;
    renderSpecsList(p.specs);
    loadProductionPanel(projectName);

    // Ações do Alexandre
    const alexActions = p.alexandre_actions || [];
    document.getElementById('modal-alexandre-count').innerText = alexActions.length;
    document.getElementById('modal-tab-actions-count').innerText = alexActions.length;
    renderModalAlexandreActions(alexActions);

    // Resetar para a primeira aba
    switchModalTab('tab-overview');

    modal.classList.remove('hidden');
    lucide.createIcons();
  } catch (e) {
    showToast(`Erro ao abrir detalhes: ${e.message}`, 'warning');
  }
}

// Painel de producao v2 do modal: busca o detalhe e desenha; falha aqui nunca impede abrir o modal.
async function loadProductionPanel(projectName) {
  const box = document.getElementById('modal-production-panel');
  if (!box) return;
  box.innerHTML = '';
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectName)}/production`);
    if (!res.ok) return;
    box.innerHTML = prodPanelHtml(await res.json());
  } catch (e) {
    box.innerHTML = '';
  }
}

function renderDocHealthGrid(docHealth) {
  const grid = document.getElementById('modal-doc-health-grid');
  if (!docHealth) {
    grid.innerHTML = '<span class="text-slate-500 col-span-full">Sem dados de governança</span>';
    return;
  }

  const items = [
    { label: 'AGENTS.md', ok: docHealth.has_agents },
    { label: 'AGENT_CONTEXT.md', ok: docHealth.has_agent_context },
    { label: 'STATUS.md', ok: docHealth.has_status },
    { label: 'DECISIONS.md', ok: docHealth.has_decisions },
    { label: 'CHANGELOG.md', ok: docHealth.has_changelog },
    { label: 'PLAYBOOK.md', ok: docHealth.has_playbook },
    { label: 'docs/specs/', ok: docHealth.has_specs }
  ];

  grid.innerHTML = items.map(item => `
    <div class="flex items-center gap-1.5 p-2 rounded-lg border ${item.ok ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-500'}">
      <i data-lucide="${item.ok ? 'check-circle-2' : 'circle-dashed'}" class="w-3.5 h-3.5 ${item.ok ? 'text-emerald-400' : 'text-slate-600'}"></i>
      <span class="font-mono text-[11px] truncate">${item.label}</span>
    </div>
  `).join('');
}

function renderRecentCommits(commits) {
  const container = document.getElementById('modal-commits-list');
  if (!commits || commits.length === 0) {
    container.innerHTML = `
      <div class="text-xs text-slate-500 py-4 text-center bg-slate-950 p-3 rounded-xl border border-slate-800">
        Nenhum commit encontrado no histórico Git recente.
      </div>
    `;
    return;
  }

  container.innerHTML = commits.map(c => {
    const agentBadge = getAgentBadge(c.agent);
    return `
      <div class="p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col gap-1.5 hover:border-slate-700 transition">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <code class="text-xs font-mono font-bold text-indigo-400 bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-500/20">${escapeHtml(c.short_hash || c.hash.slice(0, 7))}</code>
            <span class="text-xs font-semibold text-slate-200">${escapeHtml(c.author_name)}</span>
          </div>
          <div class="flex items-center gap-2">
            ${agentBadge}
            <span class="text-[11px] text-slate-500 font-mono">${escapeHtml(c.date_relative || c.date_iso?.slice(0, 10))}</span>
          </div>
        </div>
        <p class="text-xs text-slate-300 font-mono leading-relaxed mt-0.5">${escapeHtml(c.message)}</p>
      </div>
    `;
  }).join('');
}

function renderSpecsList(specs) {
  const container = document.getElementById('modal-specs-list');
  if (!specs || specs.length === 0) {
    container.innerHTML = `
      <div class="text-xs text-slate-500 py-6 text-center bg-slate-950 p-4 rounded-xl border border-slate-800">
        Nenhuma especificação SDD documentada em <code>docs/specs/</code> para este projeto.
      </div>
    `;
    return;
  }

  container.innerHTML = specs.map(s => {
    const isDone = s.status === 'done';
    const statusBadge = isDone
      ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">CONCLUÍDA</span>`
      : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">EM ANDAMENTO</span>`;

    const total = s.total_tasks || 0;
    const completed = s.completed_tasks || 0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : (isDone ? 100 : 0);

    let pendingTasksHtml = '';
    if (s.pending_tasks && Array.isArray(s.pending_tasks) && s.pending_tasks.length > 0) {
      pendingTasksHtml = `
        <div class="mt-2 pt-2 border-t border-slate-800/80">
          <span class="text-[10px] uppercase font-bold text-slate-500 block mb-1">Tarefas Pendentes:</span>
          <ul class="space-y-0.5 text-[11px] text-slate-400 font-mono list-disc list-inside">
            ${s.pending_tasks.map(t => `<li class="truncate">${escapeHtml(t)}</li>`).join('')}
          </ul>
        </div>
      `;
    }

    return `
      <div class="p-3.5 bg-slate-950 rounded-xl border border-slate-800 hover:border-slate-700 transition">
        <div class="flex items-center justify-between gap-2 mb-1.5">
          <div class="flex items-center gap-2 flex-wrap">
            <code class="text-xs font-mono font-bold text-indigo-400 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-500/20">${escapeHtml(s.spec_id)}</code>
            <strong class="text-xs text-slate-200">${escapeHtml(s.spec_name || s.summary || s.spec_id)}</strong>
            ${s.weight ? `<span class="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">Peso ${s.weight}</span>` : ''}
            ${s.category ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">${escapeHtml(s.category)}</span>` : ''}
          </div>
          ${statusBadge}
        </div>

        <div class="flex items-center justify-between text-xs text-slate-400 mt-2 mb-1">
          <span>Progresso: <strong class="text-slate-200">${completed}/${total} tarefas</strong></span>
          <span class="font-bold ${pct === 100 ? 'text-emerald-400' : 'text-slate-300'}">${pct}%</span>
        </div>
        <div class="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-slate-800">
          <div class="bg-emerald-500 h-full rounded-full transition-all" style="width: ${pct}%"></div>
        </div>

        ${pendingTasksHtml}
      </div>
    `;
  }).join('');
}

function renderModalAlexandreActions(actions) {
  const container = document.getElementById('modal-alexandre-list');
  if (!actions || actions.length === 0) {
    container.innerHTML = `
      <div class="text-xs text-slate-500 py-4 text-center">
        ✓ Nenhuma pendência aberta dependendo do Alexandre neste projeto.
      </div>
    `;
    return;
  }

  container.innerHTML = actions.map(a => `
    <div class="p-3 bg-slate-900 rounded-lg border border-amber-500/20 flex flex-col gap-1">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-amber-400"></span>
        <span class="text-xs font-bold text-amber-200">${escapeHtml(a.title)}</span>
        <span class="text-[10px] font-mono text-slate-400 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">${escapeHtml(a.file_path)}</span>
      </div>
      ${a.snippet ? `<p class="text-xs text-slate-300 italic mt-0.5">"${escapeHtml(a.snippet)}"</p>` : ''}
    </div>
  `).join('');
}

function closeModal() {
  document.getElementById('modal-project').classList.add('hidden');
  selectedProject = null;
}

// Salvar Propósito
async function handleSavePurpose() {
  if (!selectedProject) return;
  const purpose = document.getElementById('modal-purpose-input').value;
  try {
    await api.savePurpose(selectedProject, purpose);
    showToast('Propósito atualizado e fixado com sucesso!', 'success');
    await loadAllData();
  } catch (e) {
    showToast(`Erro ao salvar propósito: ${e.message}`, 'warning');
  }
}

// Sincronizar (Scan real em /api/scan)
async function handleRescan() {
  const sync = startSyncFeedback({ button: document.getElementById('btn-rescan') });
  scanWatch.expectScan();
  try {
    const result = await api.scanAll();
    sync.stop();
    if (result.alreadyRunning) {
      showToast('Já há uma sincronização em andamento; aviso quando ela terminar.', 'info');
      scanWatch.waitForEnd();
      await scanWatch.poll();
      return;
    }
    const secs = result.durationMs ? ` em ${(result.durationMs / 1000).toFixed(1)}s` : '';
    showToast(`Sincronização concluída: ${result.count} projetos${secs}.`, 'success');
    await loadAllData();
  } catch (e) {
    sync.stop();
    showToast(syncErrorMessage(e), 'warning', 8000);
    await scanWatch.poll();
  }
}

// Registrar Novo Projeto
async function handleRegisterProject() {
  const pathVal = document.getElementById('add-project-path').value.trim();
  const labelVal = document.getElementById('add-project-label').value.trim();
  const errBox = document.getElementById('add-project-error');

  if (!pathVal) {
    errBox.innerText = 'Informe o caminho da pasta.';
    errBox.classList.remove('hidden');
    return;
  }

  try {
    const res = await fetch('/api/projects/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathVal, label: labelVal })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao registrar');

    document.getElementById('modal-add-project').classList.add('hidden');
    await loadAllData();
  } catch (e) {
    errBox.innerText = e.message;
    errBox.classList.remove('hidden');
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function openDrawer(name, triggerEl) {
  const p = allProjects.find(x => x.name === name);
  if (!p) return;
  drawerReturnFocus = triggerEl || document.activeElement;
  const drawer = document.getElementById('ux-drawer');
  const inner = document.getElementById('ux-drawer-inner');
  const scrim = document.getElementById('ux-scrim');
  if (!drawer || !inner || !scrim) return;

  const pend = allAlexandreActions.filter(a => a.project_name === name && a.mark !== 'dismissed');
  const steps = (p.stepper || []).slice(-8).map(st => `<span class="ux-step ${st.status === 'done' ? 'done' : ''}" title="${escapeHtml(st.title || '')}">${escapeHtml(st.spec_id || st.id)}</span>`).join('');
  inner.innerHTML = `
    <div class="ux-d-actions">
      <a class="ux-btn ux-primary" href="${pageHref(p.name)}" data-action="open-page">Abrir página</a>
      <button class="ux-btn ux-ghost" type="button" data-action="open-modal" data-project="${escapeHtml(p.name)}">Abrir painel completo</button>
      <button class="ux-d-close" type="button" id="ux-d-close">Fechar</button>
    </div>
    <h2 class="ux-d-title">${escapeHtml(p.name)}</h2>
    <p class="ux-d-path">${escapeHtml(p.path)}</p>
    <p class="ux-d-purpose">${escapeHtml(cleanText(p.purpose) || 'Propósito não documentado')}</p>
    ${p.current_phase ? `<div class="ux-d-section"><h3>Onde está agora</h3><p>${escapeHtml(cleanText(p.current_phase))}</p></div>` : ''}
    ${p.next_action ? `<div class="ux-d-section"><h3>O que vem a seguir</h3><p>${escapeHtml(cleanText(p.next_action))}</p></div>` : ''}
    <div class="ux-d-section"><h3>Último commit</h3><p>${escapeHtml(p.last_commit_message || 'Sem commits')}</p>
      <p class="ux-muted ux-small">${p.last_agent ? escapeHtml(p.last_agent) + ', ' : ''}há ${plural(p.days_since_last_change || 0, 'dia', 'dias')}</p></div>
    ${pend.length ? `<div class="ux-d-section"><h3>Esperando você</h3><ul class="ux-d-pending">${pend.map(a =>
      `<li>${escapeHtml(cleanText(a.snippet || a.title).slice(0, 200))} <code>${escapeHtml(a.file_path)}</code></li>`).join('')}</ul></div>` : ''}
    ${steps ? `<div class="ux-d-section"><h3>Specs recentes</h3><div class="ux-steps">${steps}</div></div>` : ''}
    <div class="ux-d-section"><dl class="ux-d-facts">
      <div><dd>${fmt(p.changes_7d)}</dd><dt>commits em 7 dias</dt></div>
      <div><dd>${fmt(p.changes_30d)}</dd><dt>em 30 dias</dt></div>
      <div><dd>${p.sdd_score || 0}%</dd><dt>maturidade SDD</dt></div>
    </dl></div>`;

  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  scrim.classList.add('open');
  const closeBtn = document.getElementById('ux-d-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeDrawer);
    closeBtn.focus();
  }
}

function closeDrawer() {
  const drawer = document.getElementById('ux-drawer');
  const scrim = document.getElementById('ux-scrim');
  if (!drawer || !drawer.classList.contains('open')) return;
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  if (scrim) scrim.classList.remove('open');
  if (drawerReturnFocus && typeof drawerReturnFocus.focus === 'function') {
    drawerReturnFocus.focus();
  }
  drawerReturnFocus = null;
}

function copyCommandToClipboard(cmd) {
  navigator.clipboard.writeText(cmd).then(() => {
    showToast(`Comando copiado: ${cmd}`, 'success');
  }).catch(() => {
    showToast(`Copie manualmente: ${cmd}`, 'info');
  });
}

window.openProjectModal = openProjectModal;
window.copyCommandToClipboard = copyCommandToClipboard;

function renderProjectsPipeline(projects) {
  const container = document.getElementById('pipeline-columns-grid');
  if (!container) return;

  const stages = [
    { id: 'planning', title: '1. Planejamento & SDD', icon: 'file-text', color: 'indigo', desc: 'Rascunhos, specs e arquitetura inicial' },
    { id: 'active', title: '2. Em Desenvolvimento', icon: 'zap', color: 'emerald', desc: 'Em tração contínua e commits recentes' },
    { id: 'validation', title: '3. Validação & Bloqueio', icon: 'alert-triangle', color: 'amber', desc: 'Aguardando validação ou Alexandre' },
    { id: 'stable', title: '4. Publicado & Estável', icon: 'check-circle-2', color: 'cyan', desc: 'Versão em produção com árvore limpa' },
    { id: 'idle', title: '5. Hibernando / Pausado', icon: 'clock', color: 'slate', desc: 'Sem commits nos últimos 30 dias' }
  ];

  container.innerHTML = stages.map(stage => {
    const stageProjects = projects.filter(p => (p.pipeline_stage || 'idle') === stage.id);

    return `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col min-h-[480px]">
        <!-- Col Header -->
        <div class="pb-3 border-b border-slate-800 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-6 h-6 rounded-md bg-${stage.color}-500/20 text-${stage.color}-400 flex items-center justify-center text-xs font-bold">
              <i data-lucide="${stage.icon}" class="w-3.5 h-3.5"></i>
            </div>
            <div>
              <div class="text-xs font-bold text-slate-200">${escapeHtml(stage.title)}</div>
              <div class="text-[10px] text-slate-500">${escapeHtml(stage.desc)}</div>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700">
            ${stageProjects.length}
          </span>
        </div>

        <!-- Col Cards List -->
        <div class="flex-1 space-y-2.5 mt-3 overflow-y-auto max-h-[600px] pr-1">
          ${stageProjects.length === 0 ? `
            <div class="py-8 text-center text-slate-600 text-xs italic">
              Nenhum projeto neste estágio
            </div>
          ` : stageProjects.map(p => {
            const borderClass = 'border-slate-800 hover:border-slate-700 bg-slate-950/60';
            const stackBadge = getStackBadge(p.stack);
            const agentBadge = getAgentBadge(p.last_agent);

            return `
              <div class="p-3 rounded-xl border ${borderClass} transition cursor-pointer group shadow-sm" data-action="open-drawer" data-project="${escapeHtml(p.name)}" ondblclick="openProjectModal('${escapeHtml(p.name)}')">
                <div class="flex items-start justify-between gap-2">
                  <a class="font-bold text-xs text-slate-200 hover:text-indigo-300 transition truncate" title="Abrir página de ${escapeHtml(p.name)}" href="${pageHref(p.name)}" data-action="open-page">
                    ${escapeHtml(p.name)}
                  </a>
                  <span class="text-[10px] font-mono text-slate-500">${p.changes_30d || 0}c/30d</span>
                </div>

                <div class="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  ${stackBadge}
                  ${p.alexandre_pending_count > 0 ? `<span class="text-[10px] font-bold text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30">⚠️ ${p.alexandre_pending_count} p/ Alexandre</span>` : ''}
                </div>

                <div class="text-[11px] text-slate-300 mt-2 font-medium line-clamp-2 leading-relaxed">
                  ${escapeHtml(p.next_action || p.current_phase || p.purpose)}
                </div>

                <div class="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-500">
                  <span class="truncate max-w-[120px]">${p.last_commit_date_relative || '-'}</span>
                  ${agentBadge}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  lucide.createIcons();
}
