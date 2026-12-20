// SPEC-0017: calendario de commits (26 semanas x 7 dias) e barras das specs; calendario somado do portfolio.
import { escapeHtml } from './markdown.js';
import { registerProjectTab, pageHref } from './project-page.js';

export const WEEKS = 26;
const DAY_MS = 86400000;
const spDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const todaySP = () => spDay.format(new Date());
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Grade: colunas = semanas (domingo a sabado), a ultima termina hoje (Sao Paulo).
export function heatGrid(countsByDay, today = todaySP()) {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const lastSunday = addDays(today, -dow);
  const firstSunday = addDays(lastSunday, -(WEEKS - 1) * 7);
  const weeks = [];
  let max = 0;
  for (let w = 0; w < WEEKS; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(firstSunday, w * 7 + d);
      const n = day > today ? null : (countsByDay[day] || 0);
      if (n) max = Math.max(max, n);
      col.push({ day, n });
    }
    weeks.push(col);
  }
  return { weeks, max, first: firstSunday, today };
}

export const level = (n, max) => (!n ? 0 : max <= 4 ? Math.min(4, n) : Math.min(4, 1 + Math.floor((n / max) * 3.999)));

export function heatmapHtml(countsByDay, { label = 'Commits por dia' } = {}) {
  const g = heatGrid(countsByDay);
  const total = Object.entries(countsByDay).filter(([d]) => d >= g.first && d <= g.today).reduce((a, [, n]) => a + n, 0);
  const activeDays = Object.entries(countsByDay).filter(([d, n]) => n > 0 && d >= g.first && d <= g.today).length;
  let lastMonth = -1;
  const months = g.weeks.map((col) => {
    const m = Number(col[0].day.slice(5, 7)) - 1;
    const show = m !== lastMonth;
    lastMonth = m;
    return `<span>${show ? MONTHS[m] : ''}</span>`;
  }).join('');
  return `<figure class="ux-tl-heat" aria-label="${escapeHtml(label)}">
    <div class="ux-tl-months" aria-hidden="true">${months}</div>
    <div class="ux-tl-grid" role="grid">
      ${g.weeks.map((col) => `<div class="ux-tl-week" role="row">${col.map((c) => c.n === null
        ? '<span class="ux-tl-cell future" aria-hidden="true"></span>'
        : `<span class="ux-tl-cell l${level(c.n, g.max)}" role="gridcell" title="${plural(c.n, 'commit', 'commits')} em ${br(c.day)}" aria-label="${plural(c.n, 'commit', 'commits')} em ${br(c.day)}"></span>`).join('')}</div>`).join('')}
    </div>
    <figcaption class="ux-tl-cap">${plural(total, 'commit', 'commits')} em ${plural(activeDays, 'dia', 'dias')} nas últimas ${WEEKS} semanas
      <span class="ux-tl-scale" aria-hidden="true">menos <i class="ux-tl-cell l0"></i><i class="ux-tl-cell l1"></i><i class="ux-tl-cell l2"></i><i class="ux-tl-cell l3"></i><i class="ux-tl-cell l4"></i> mais</span></figcaption>
  </figure>`;
}

const GROUP = (s) => (s.state === 'completed' ? 'done' : s.state === 'in_validation' ? 'validation' : ['blocked', 'suspended'].includes(s.state) ? 'blocked' : 'open');

export function barsHtml(project, dated, undated) {
  if (!dated.length && !undated.length) return '<p class="ux-pp-empty">Nenhuma spec registrada.</p>';
  const today = todaySP();
  const min = dated.reduce((a, s) => (s.start < a ? s.start : a), today);
  const span = Math.max(1, (Date.parse(today) - Date.parse(min)) / DAY_MS);
  const pct = (day) => ((Date.parse(day) - Date.parse(min)) / DAY_MS / span) * 100;
  const rows = dated.map((s) => {
    const end = s.end || today;
    const left = pct(s.start);
    const width = Math.max(0.8, pct(end) - left);
    const stuck = s.validation_days != null && s.validation_days > 7;
    const g = stuck ? 'ux-flag-waiting' : GROUP(s);
    const note = s.end ? `${br(s.start)} → ${br(s.end)} · ${plural(s.days, 'dia', 'dias')}`
      : (s.state === 'in_validation' && s.validation_days != null ? `desde ${br(s.start)} · em validação há ${plural(s.validation_days, 'dia', 'dias')}` : `desde ${br(s.start)} · ${plural(s.days, 'dia', 'dias')} até hoje`);
    return `<li class="ux-tl-row">
      <a class="ux-tl-name" href="${pageHref(project, s.id)}"><code>${escapeHtml(s.id)}</code> ${escapeHtml(s.title)}</a>
      <span class="ux-tl-track"><span class="ux-tl-bar ${g}${s.end ? '' : ' open'}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></span></span>
      <span class="ux-tl-note${stuck ? ' ux-flag-waiting' : ''}">${note}</span>
    </li>`;
  }).join('');
  return `${dated.length ? `<div class="ux-tl-axis"><span>${br(min)}</span><span>hoje</span></div><ol class="ux-tl-bars">${rows}</ol>` : ''}
    ${undated.length ? `<details class="ux-tl-undated"${dated.length ? '' : ' open'}><summary>${plural(undated.length, 'spec', 'specs')} sem datas registradas</summary>
      <p class="ux-muted ux-small">Sem evento de início (ou de entrega) no controle de produção; a data não é inventada.</p>
      <ul>${undated.map((s) => `<li><a href="${pageHref(project, s.id)}"><code>${escapeHtml(s.id)}</code> ${escapeHtml(s.title)}</a></li>`).join('')}</ul></details>` : ''}`;
}

// Faixa semanal compacta (26 barras) para a visao do portfolio.
export function weeklyStrip(countsByDay) {
  const g = heatGrid(countsByDay);
  const weeks = g.weeks.map((col) => col.reduce((a, c) => a + (c.n || 0), 0));
  const max = Math.max(1, ...weeks);
  return { weeks, html: `<span class="ux-tl-strip" aria-hidden="true">${weeks.map((n) => `<i style="height:${n ? Math.max(12, Math.round((n / max) * 100)) : 4}%" class="${n ? '' : 'zero'}"></i>`).join('')}</span>` };
}

// SPEC-0023: os dados ficam guardados ate a proxima carga de projetos (filtrar nao pede nada ao servidor),
// e um desenho atrasado nao passa por cima de um mais novo.
let portfolioRows = null;
let portfolioDraw = 0;
export const invalidateTimeline = () => { portfolioRows = null; };
const loadRows = () => (portfolioRows ||= fetch('/api/timeline')
  .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
  .then((body) => body.rows || [])
  .catch(() => { portfolioRows = null; return []; }));

export async function renderPortfolioTimeline(container, projects, { filtered = false } = {}) {
  const draw = ++portfolioDraw;
  if (!portfolioRows) container.innerHTML = '<p class="ux-muted">Carregando…</p>';
  const t0 = performance.now();
  const rows = await loadRows();
  if (draw !== portfolioDraw) return;
  const names = new Set(projects.map((p) => p.name));
  const sum = {};
  const per = new Map();
  for (const r of rows) {
    if (!names.has(r.project_name)) continue;
    sum[r.day] = (sum[r.day] || 0) + r.count;
    if (!per.has(r.project_name)) per.set(r.project_name, {});
    per.get(r.project_name)[r.day] = r.count;
  }
  const lines = projects.map((p) => ({ p, strip: weeklyStrip(per.get(p.name) || {}) }))
    .map((x) => ({ ...x, activeWeeks: x.strip.weeks.filter(Boolean).length, total: x.strip.weeks.reduce((a, b) => a + b, 0) }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.activeWeeks - a.activeWeeks || b.total - a.total);
  container.innerHTML = `<div class="ux-tl">
    <h3 class="ux-tl-h">${filtered ? 'Projetos filtrados' : 'Portfólio inteiro'}</h3>
    ${heatmapHtml(sum, { label: 'Commits por dia, somando os projetos' })}
    <h3 class="ux-tl-h">Ritmo por projeto <span class="ux-muted ux-small">(semanas com commit nas últimas ${WEEKS})</span></h3>
    ${lines.length ? `<ol class="ux-tl-projects">${lines.map((x) => `<li><a href="${pageHref(x.p.name)}/t/timeline">${escapeHtml(x.p.name)}</a>${x.strip.html}<span class="ux-muted ux-small">${x.activeWeeks} de ${WEEKS} semanas · ${plural(x.total, 'commit', 'commits')}</span></li>`).join('')}</ol>` : '<p class="ux-pp-empty">Nenhum commit nas últimas 26 semanas.</p>'}
    ${projects.length - lines.length ? `<p class="ux-muted ux-small">${plural(projects.length - lines.length, 'projeto', 'projetos')} sem commit no período.</p>` : ''}
  </div>`;
  container.dataset.drawMs = (performance.now() - t0).toFixed(1);
}

export function initTimeline() {
  registerProjectTab({
    id: 'timeline',
    label: 'Linha do tempo',
    order: 10,
    render: async (el, { project }) => {
      el.innerHTML = '<p class="ux-muted">Carregando linha do tempo…</p>';
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(project.name)}/timeline`);
        const t = await res.json();
        if (!res.ok) throw new Error(t.error || `HTTP ${res.status}`);
        const t0 = performance.now();
        const days = Object.fromEntries((t.days || []).map((d) => [d.day, d.count]));
        el.innerHTML = `<div class="ux-tl">
          ${t.has_git ? heatmapHtml(days) : '<p class="ux-pp-warn">Projeto sem git: não há commits para mostrar.</p>'}
          <h3 class="ux-tl-h">Specs, da mais recente para a mais antiga</h3>
          ${barsHtml(project.name, t.dated || [], t.undated || [])}
        </div>`;
        el.dataset.drawMs = (performance.now() - t0).toFixed(1);
      } catch (e) {
        el.innerHTML = `<p class="ux-pp-warn">Não foi possível ler a linha do tempo: ${escapeHtml(e.message)}</p>`;
      }
    }
  });
}
