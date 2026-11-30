// SPEC-0018: mapa de dependencias de um projeto (aba "Dependencias" da pagina do projeto).
// Colunas da esquerda (provedoras) para a direita (consumidoras); SVG proprio, sem biblioteca (NFR-002).
import { escapeHtml } from './markdown.js';
import { registerProjectTab, pageHref } from './project-page.js';

const BOX_W = 210, BOX_H = 50, COL_GAP = 70, ROW_GAP = 14, PAD = 16;
const GROUP_LABEL = { done: 'entregue', waiting: 'espera você', impeded: 'impedida', open: 'aberta', cancelled: 'cancelada', missing: 'não encontrada' };

// Esconde (FR-002) os componentes em que tudo ja foi entregue, se pedido.
export function visibleGraph(graph, showDone) {
  if (showDone) return graph;
  const adj = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) { adj.get(e.from)?.push(e.to); adj.get(e.to)?.push(e.from); }
  const group = new Map(graph.nodes.map((n) => [n.id, n.group]));
  const keep = new Set();
  const seen = new Set();
  for (const n of graph.nodes) {
    if (seen.has(n.id)) continue;
    const comp = [];
    const todo = [n.id];
    while (todo.length) { const v = todo.pop(); if (seen.has(v)) continue; seen.add(v); comp.push(v); todo.push(...(adj.get(v) || [])); }
    if (comp.some((id) => !['done', 'cancelled'].includes(group.get(id)))) comp.forEach((id) => keep.add(id));
  }
  return { ...graph, nodes: graph.nodes.filter((n) => keep.has(n.id)), edges: graph.edges.filter((e) => keep.has(e.from) && keep.has(e.to)), hiddenDone: graph.nodes.length - keep.size };
}

// Camadas pelo caminho mais longo a partir das provedoras; arestas de ciclo nao contam (AC-7).
export function layoutGraph(nodes, edges) {
  const ids = nodes.map((n) => n.id);
  const out = new Map(ids.map((id) => [id, []]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) { if (out.has(e.from) && indeg.has(e.to)) { out.get(e.from).push(e.to); indeg.set(e.to, indeg.get(e.to) + 1); } }
  const layer = new Map(ids.map((id) => [id, 0]));
  const queue = ids.filter((id) => indeg.get(id) === 0);
  const deg = new Map(indeg);
  const done = new Set();
  while (queue.length) {
    const u = queue.shift();
    done.add(u);
    for (const v of out.get(u)) {
      layer.set(v, Math.max(layer.get(v), layer.get(u) + 1));
      deg.set(v, deg.get(v) - 1);
      if (deg.get(v) === 0) queue.push(v);
    }
  }
  // Quem sobrou esta em ciclo: fica uma coluna depois do maior antecessor ja posto.
  for (const id of ids) if (!done.has(id)) {
    const preds = edges.filter((e) => e.to === id && done.has(e.from)).map((e) => layer.get(e.from) + 1);
    layer.set(id, preds.length ? Math.max(...preds) : 0);
  }
  const cols = new Map();
  for (const id of ids) { const l = layer.get(id); if (!cols.has(l)) cols.set(l, []); cols.get(l).push(id); }
  const pos = new Map();
  let maxRows = 0;
  for (const [l, list] of [...cols.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort();
    list.forEach((id, r) => pos.set(id, { col: l, row: r, x: PAD + l * (BOX_W + COL_GAP), y: PAD + r * (BOX_H + ROW_GAP) }));
    maxRows = Math.max(maxRows, list.length);
  }
  const ncols = cols.size ? Math.max(...cols.keys()) + 1 : 0;
  return { pos, width: PAD * 2 + ncols * BOX_W + Math.max(0, ncols - 1) * COL_GAP, height: PAD * 2 + maxRows * BOX_H + Math.max(0, maxRows - 1) * ROW_GAP };
}

function svgHtml(project, g) {
  const L = layoutGraph(g.nodes, g.edges);
  const cycleEdges = new Set();
  for (const c of g.cycles || []) c.forEach((id, i) => cycleEdges.add(`${id}>${c[(i + 1) % c.length]}`));
  const arrows = g.edges.map((e) => {
    const a = L.pos.get(e.from), b = L.pos.get(e.to);
    if (!a || !b) return '';
    const x1 = a.x + BOX_W, y1 = a.y + BOX_H / 2, x2 = b.x, y2 = b.y + BOX_H / 2;
    const back = x2 <= x1;
    const d = back
      ? `M${x1},${y1} C${x1 + 50},${y1 - 60} ${x2 - 50},${y2 - 60} ${x2},${y2}`
      : `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 2},${y2}`;
    return `<path class="ux-dm-edge${cycleEdges.has(`${e.from}>${e.to}`) ? ' cycle' : ''}" d="${d}" marker-end="url(#ux-dm-arrow)"><title>${escapeHtml(`${e.to} depende de ${e.from} (${e.type})`)}</title></path>`;
  }).join('');
  const boxes = g.nodes.map((n) => {
    const p = L.pos.get(n.id);
    const cls = n.group === 'waiting' ? 'ux-flag-waiting' : n.group;
    const title = n.title.length > 30 ? `${n.title.slice(0, 29)}…` : n.title;
    const body = `<rect class="ux-dm-box ${cls}" x="${p.x}" y="${p.y}" width="${BOX_W}" height="${BOX_H}" rx="8"></rect>
      <text class="ux-dm-id" x="${p.x + 10}" y="${p.y + 19}">${escapeHtml(n.group === 'missing' ? n.title.slice(0, 26) : n.id)}${n.points ? ` · ${n.points} pts` : ''}</text>
      <text class="ux-dm-title" x="${p.x + 10}" y="${p.y + 37}">${escapeHtml(n.group === 'missing' ? 'não encontrada' : title)}</text>`;
    const label = `${n.id}: ${n.title} (${GROUP_LABEL[n.group]})`;
    return n.group === 'missing'
      ? `<g class="ux-dm-node" aria-label="${escapeHtml(label)}"><title>${escapeHtml(label)}</title>${body}</g>`
      : `<a class="ux-dm-node" href="${pageHref(project, n.id)}" aria-label="${escapeHtml(label)}"><title>${escapeHtml(label)}</title>${body}</a>`;
  }).join('');
  return `<div class="ux-dm-scroll"><svg class="ux-dm-svg" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}" role="img" aria-label="Mapa de dependências">
    <defs><marker id="ux-dm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ux-dm-head"></path></marker></defs>
    ${arrows}${boxes}</svg></div>`;
}

export function renderDepMap(el, project, graph, { showDone = false } = {}) {
  if (!graph.edges.length) {
    el.innerHTML = `<p class="ux-pp-empty">Nenhuma dependência registrada no controle de produção deste projeto.</p>`;
    return;
  }
  const g = visibleGraph(graph, showDone);
  const u = graph.unlock;
  const t0 = performance.now();
  el.innerHTML = `
    <div class="ux-dm">
      <div class="ux-dm-bar">
        <span class="ux-dm-legend"><i class="ux-dm-key done"></i>entregue <i class="ux-dm-key ux-flag-waiting"></i>espera você <i class="ux-dm-key impeded"></i>impedida <i class="ux-dm-key open"></i>aberta</span>
        ${graph.nodes.length !== g.nodes.length || showDone ? `<label class="ux-dm-toggle"><input type="checkbox" data-dm-done ${showDone ? 'checked' : ''}> mostrar entregues${g.hiddenDone ? ` (${g.hiddenDone} escondidas)` : ''}</label>` : ''}
      </div>
      ${g.nodes.length ? svgHtml(project, g) : '<p class="ux-pp-empty">Todas as specs ligadas já foram entregues.</p>'}
      <div class="ux-dm-foot">
        ${u ? `<p class="ux-dm-unlock"><b>${u.decide ? 'Decidir' : 'Entregar'} <a href="${pageHref(project, u.id)}">${escapeHtml(u.id)}</a></b> destrava ${u.count} ${u.count === 1 ? 'spec' : 'specs'} (${u.points} pontos).</p>` : '<p class="ux-muted">Nenhuma spec aberta destrava outra.</p>'}
        ${graph.cycles.length ? `<p class="ux-pp-warn">Dependência circular: ${graph.cycles.map((c) => escapeHtml([...c, c[0]].join(' → '))).join('; ')}.</p>` : ''}
        ${graph.unresolved.length ? `<p class="ux-pp-warn">Referência para spec que não existe: ${graph.unresolved.map((x) => `<code>${escapeHtml(x.label)}</code>`).join(', ')}.</p>` : ''}
        ${graph.loose ? `<p class="ux-muted ux-small">${graph.loose} ${graph.loose === 1 ? 'spec sem dependência fica' : 'specs sem dependência ficam'} fora do mapa.</p>` : ''}
      </div>
    </div>`;
  el.dataset.drawMs = (performance.now() - t0).toFixed(1);
  const box = el.querySelector('[data-dm-done]');
  if (box) box.addEventListener('change', () => renderDepMap(el, project, graph, { showDone: box.checked }));
}

export function initDepMap() {
  registerProjectTab({
    id: 'deps',
    label: 'Dependências',
    order: 20,
    render: async (el, { project }) => {
      el.innerHTML = '<p class="ux-muted">Carregando dependências…</p>';
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(project.name)}/dependencies`);
        const graph = await res.json();
        if (!res.ok) throw new Error(graph.error || `HTTP ${res.status}`);
        renderDepMap(el, project.name, graph);
      } catch (e) {
        el.innerHTML = `<p class="ux-pp-warn">Não foi possível ler as dependências: ${escapeHtml(e.message)}</p>`;
      }
    }
  });
}
