// SPEC-0016: radar do portfolio. Cada projeto e uma bolha: commits em 30 dias (horizontal) x pontos pendentes (vertical),
// tamanho = itens esperando o Alexandre, cor = situacao. SVG proprio, sem biblioteca (NFR-002); cores pelos tokens do tema.
import { escapeHtml } from './markdown.js';
import { pageHref } from './project-page.js';

export const RADAR_LIMITS = { commits: 10, points: 40 };
export const QUADRANTS = {
  traction: 'Em tração', // muitos commits, muitos pontos
  heavy: 'Pesado e parado', // poucos commits, muitos pontos
  finishing: 'Terminando', // muitos commits, poucos pontos
  quiet: 'Quieto' // poucos commits, poucos pontos
};

// Situacao da cor (FR-003): "espera voce" separado de "impedido de verdade".
export function radarTone(p) {
  if ((p.alexandre_pending_count || 0) > 0) return 'waiting';
  if (p.health_status === 'blocked') return 'impeded';
  return ['active', 'incubating', 'stable'].includes(p.health_status) ? p.health_status : 'paused';
}
export const TONE_LABEL = { waiting: 'espera você', impeded: 'impedido', active: 'em tração', incubating: 'em incubação', stable: 'estável', paused: 'pausado' };

export function quadrantOf(commits, points, limits = RADAR_LIMITS) {
  const busy = commits >= limits.commits;
  const heavy = points >= limits.points;
  return busy ? (heavy ? 'traction' : 'finishing') : (heavy ? 'heavy' : 'quiet');
}

// Escala que comprime valores altos (AC-5): raiz quadrada sobre o maximo, com o limite sempre dentro do grafico.
const scale = (v, max) => Math.sqrt(Math.max(0, v)) / Math.sqrt(Math.max(1, max));

// Modelo puro (testavel no Node): quem entra, posicoes em 0..1, raio e quadrante.
export function radarModel(projects, limits = RADAR_LIMITS) {
  const inRadar = projects.filter((p) => (p.changes_30d || 0) > 0 || (p.total_specs || 0) > 0);
  const out = projects.length - inRadar.length;
  const maxC = Math.max(limits.commits * 2, ...inRadar.map((p) => p.changes_30d || 0));
  const maxP = Math.max(limits.points * 2, ...inRadar.map((p) => p.pending_points || 0));
  const bubbles = inRadar.map((p) => {
    const commits = p.changes_30d || 0;
    const points = p.pending_points || 0;
    const waiting = p.alexandre_pending_count || 0;
    return {
      name: p.name, commits, points, waiting, tone: radarTone(p),
      quadrant: quadrantOf(commits, points, limits),
      x: scale(commits, maxC), y: scale(points, maxP),
      r: 7 + Math.min(14, Math.sqrt(waiting) * 5)
    };
  }).sort((a, b) => b.r - a.r || a.name.localeCompare(b.name));
  // Mesma posicao exata (ex.: varios projetos com 0 commits e os mesmos pontos): espalha em roda, para todos ficarem alcancaveis.
  const groups = new Map();
  for (const b of bubbles) {
    const k = `${b.x.toFixed(4)}|${b.y.toFixed(4)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.forEach((b, i) => {
      const a = (i / g.length) * 2 * Math.PI;
      b.x = Math.min(1, Math.max(0, b.x + Math.cos(a) * 0.022));
      b.y = Math.min(1, Math.max(0, b.y + Math.sin(a) * 0.04));
    });
  }
  return { bubbles, out, maxC, maxP, limitX: scale(limits.commits, maxC), limitY: scale(limits.points, maxP), limits };
}

const W = 920, H = 520, PAD = { l: 56, r: 24, t: 24, b: 48 };
const IN = 16; // folga interna: bolha no zero nao fica cortada pelo eixo
const px = (x) => PAD.l + IN + x * (W - PAD.l - PAD.r - 2 * IN);
const py = (y) => H - PAD.b - IN - y * (H - PAD.t - PAD.b - 2 * IN);

export function renderRadar(container, projects) {
  const m = radarModel(projects);
  if (!m.bubbles.length) {
    container.innerHTML = '<p class="ux-pp-empty">Nenhum projeto com specs ou commits nos últimos 30 dias.</p>';
    return m;
  }
  const lx = px(m.limitX), ly = py(m.limitY);
  // Nome so nas maiores bolhas que nao colidem com um nome ja posto (borda de sobreposicao).
  const circles = m.bubbles.map((b) => ({ n: b.name, x1: px(b.x) - b.r, x2: px(b.x) + b.r, y1: py(b.y) - b.r, y2: py(b.y) + b.r }));
  const placed = [];
  const labels = [];
  for (const b of m.bubbles) {
    const cx = px(b.x), cy = py(b.y);
    const box = { x1: cx + b.r + 3, x2: cx + b.r + 3 + b.name.length * 7, y1: cy - 8, y2: cy + 8 };
    const hits = (q) => !(box.x2 < q.x1 || box.x1 > q.x2 || box.y2 < q.y1 || box.y1 > q.y2);
    if (box.x2 > W - 4 || circles.some((q) => q.n !== b.name && hits(q)) || placed.some((q) => !(box.x2 < q.x1 || box.x1 > q.x2 || box.y2 < q.y1 || box.y1 > q.y2))) continue;
    placed.push(box);
    labels.push(b.name);
  }
  const ticksC = [0, m.limits.commits, Math.round(m.maxC / 2), m.maxC].filter((v, i, a) => a.indexOf(v) === i);
  const ticksP = [0, m.limits.points, Math.round(m.maxP / 2), m.maxP].filter((v, i, a) => a.indexOf(v) === i);
  container.innerHTML = `
    <figure class="ux-radar">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="ux-radar-title ux-radar-desc" preserveAspectRatio="xMidYMid meet">
        <title id="ux-radar-title">Radar do portfólio</title>
        <desc id="ux-radar-desc">Cada bolha é um projeto: commits em 30 dias na horizontal, pontos pendentes na vertical; a tabela abaixo tem os mesmos números.</desc>
        <rect class="ux-rd-q" x="${PAD.l}" y="${PAD.t}" width="${lx - PAD.l}" height="${ly - PAD.t}"></rect>
        <rect class="ux-rd-q" x="${lx}" y="${ly}" width="${W - PAD.r - lx}" height="${H - PAD.b - ly}"></rect>
        <line class="ux-rd-limit" x1="${lx}" y1="${PAD.t}" x2="${lx}" y2="${H - PAD.b}"></line>
        <line class="ux-rd-limit" x1="${PAD.l}" y1="${ly}" x2="${W - PAD.r}" y2="${ly}"></line>
        <line class="ux-rd-axis" x1="${PAD.l}" y1="${H - PAD.b}" x2="${W - PAD.r}" y2="${H - PAD.b}"></line>
        <line class="ux-rd-axis" x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${H - PAD.b}"></line>
        ${ticksC.map((v) => `<text class="ux-rd-tick" x="${px(scale(v, m.maxC))}" y="${H - PAD.b + 16}" text-anchor="middle">${v}</text>`).join('')}
        ${ticksP.map((v) => `<text class="ux-rd-tick" x="${PAD.l - 8}" y="${py(scale(v, m.maxP)) + 4}" text-anchor="end">${v}</text>`).join('')}
        <text class="ux-rd-axis-label" x="${(PAD.l + W - PAD.r) / 2}" y="${H - 8}" text-anchor="middle">commits em 30 dias →</text>
        <text class="ux-rd-axis-label" transform="translate(14 ${(PAD.t + H - PAD.b) / 2}) rotate(-90)" text-anchor="middle">pontos pendentes →</text>
        <text class="ux-rd-qlabel" x="${PAD.l + 10}" y="${PAD.t + 20}">${QUADRANTS.heavy}</text>
        <text class="ux-rd-qlabel" x="${W - PAD.r - 10}" y="${PAD.t + 20}" text-anchor="end">${QUADRANTS.traction}</text>
        <text class="ux-rd-qlabel" x="${PAD.l + 10}" y="${H - PAD.b - 10}">${QUADRANTS.quiet}</text>
        <text class="ux-rd-qlabel" x="${W - PAD.r - 10}" y="${H - PAD.b - 10}" text-anchor="end">${QUADRANTS.finishing}</text>
        ${m.bubbles.map((b) => {
          const cx = px(b.x), cy = py(b.y);
          return `<a href="${pageHref(b.name)}" class="ux-rd-b" data-project="${escapeHtml(b.name)}" aria-label="${escapeHtml(`${b.name}: ${b.commits} commits em 30 dias, ${b.points} pontos pendentes, ${b.waiting} esperando você`)}">
            <circle class="ux-rd-dot ${b.tone === 'waiting' ? 'ux-flag-waiting' : b.tone}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${b.r.toFixed(1)}"></circle>
            ${labels.includes(b.name) ? `<text class="ux-rd-name" x="${(cx + b.r + 4).toFixed(1)}" y="${(cy + 4).toFixed(1)}">${escapeHtml(b.name)}</text>` : ''}
          </a>`;
        }).join('')}
      </svg>
      <div class="ux-rd-tip" role="status" hidden></div>
      <figcaption class="ux-rd-legend">
        ${['waiting', 'impeded', 'active', 'incubating', 'stable', 'paused'].filter((t) => m.bubbles.some((b) => b.tone === t)).map((t) => `<span><i class="ux-rd-key ${t === 'waiting' ? 'ux-flag-waiting' : t}"></i>${TONE_LABEL[t]}</span>`).join('')}
        <span class="ux-muted">Bolha maior = mais itens esperando você. Limites: ${m.limits.commits} commits e ${m.limits.points} pontos.</span>
        ${m.out ? `<span class="ux-muted">${m.out} ${m.out === 1 ? 'projeto quieto fora' : 'projetos quietos fora'} do radar.</span>` : ''}
      </figcaption>
    </figure>
    <details class="ux-rd-table">
      <summary>Ver como tabela</summary>
      <table class="md-table">
        <caption class="ux-rd-sr">Radar do portfólio em tabela</caption>
        <thead><tr><th scope="col">Projeto</th><th scope="col">Quadrante</th><th scope="col">Commits em 30 dias</th><th scope="col">Pontos pendentes</th><th scope="col">Esperando você</th><th scope="col">Situação</th></tr></thead>
        <tbody>${[...m.bubbles].sort((a, b) => a.name.localeCompare(b.name)).map((b) => `<tr><th scope="row"><a href="${pageHref(b.name)}">${escapeHtml(b.name)}</a></th><td>${QUADRANTS[b.quadrant]}</td><td>${b.commits}</td><td>${b.points}</td><td>${b.waiting}</td><td>${TONE_LABEL[b.tone]}</td></tr>`).join('')}</tbody>
      </table>
    </details>`;

  const tip = container.querySelector('.ux-rd-tip');
  const fig = container.querySelector('.ux-radar');
  const show = (a) => {
    const b = m.bubbles.find((x) => x.name === a.dataset.project);
    if (!b) return;
    tip.innerHTML = `<b>${escapeHtml(b.name)}</b><span>${b.commits} commits em 30 dias</span><span>${b.points} pontos pendentes</span><span>${b.waiting} esperando você</span><span class="ux-muted">${QUADRANTS[b.quadrant]} · ${TONE_LABEL[b.tone]}</span>`;
    const r = a.querySelector('circle').getBoundingClientRect();
    const f = fig.getBoundingClientRect();
    tip.hidden = false;
    const left = Math.min(f.width - tip.offsetWidth - 4, Math.max(4, r.left - f.left + r.width / 2 - tip.offsetWidth / 2));
    const top = r.top - f.top - tip.offsetHeight - 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top < 0 ? r.bottom - f.top + 8 : top}px`;
  };
  let tipFor = null;
  let lastPointer = 'mouse';
  const hide = () => { tip.hidden = true; tipFor = null; };
  container.querySelectorAll('.ux-rd-b').forEach((a) => {
    // Toque: o primeiro mostra os numeros, o segundo abre a pagina (AC-2, AC-3).
    a.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; });
    a.addEventListener('click', (e) => {
      if (lastPointer === 'touch' && tipFor !== a.dataset.project) { e.preventDefault(); show(a); tipFor = a.dataset.project; }
    });
    a.addEventListener('mouseenter', () => show(a));
    a.addEventListener('focus', () => show(a));
    a.addEventListener('mouseleave', hide);
    a.addEventListener('blur', hide);
  });
  return m;
}
