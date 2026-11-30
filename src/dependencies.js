// SPEC-0018: grafo de dependencias entre specs de um projeto, so com o que o controle de producao ja registra (FR-001).
// Aresta = provedora -> consumidora (a consumidora depende da provedora).

const TOKEN_RE = /\b[A-Za-z]{1,6}-?\d+[A-Za-z]?\b/g;
// Tipos em que "from" depende de "to" (provedora = to). O resto (finish_to_start, blocks, ...) e from -> to.
const FROM_DEPENDS = new Set(['depends_on', 'validates', 'requires', 'blocked_by']);

export function groupOfSpec(s) {
  const st = s.state;
  if (st === 'completed' || st === 'done') return 'done';
  if (st === 'cancelled' || st === 'invalid') return 'cancelled';
  if (s.category === 'dependendo_alexandre' || st === 'awaiting_alexandre') return 'waiting';
  if (st === 'blocked' || st === 'suspended' || s.category === 'impedidas') return 'impeded';
  return 'open';
}

// specs: [{ id, title, state, category, points, legacy_ids, dependencies }]; topDeps: control.dependencies
export function buildDependencyGraph(specs, topDeps = []) {
  const byId = new Map(specs.map((s) => [s.id, s]));
  const byAlias = new Map();
  for (const s of specs) for (const a of s.legacy_ids || []) byAlias.set(String(a).toLowerCase(), s.id);

  const unresolved = [];
  const resolve = (ref) => {
    const text = typeof ref === 'string' ? ref : (ref && (ref.id || ref.ref || ref.spec_id || ref.depends_on)) || '';
    if (byId.has(text)) return text;
    for (const tok of String(text).match(TOKEN_RE) || []) {
      if (byId.has(tok.toUpperCase())) return tok.toUpperCase();
      if (byAlias.has(tok.toLowerCase())) return byAlias.get(tok.toLowerCase());
    }
    return null;
  };
  const edges = [];
  const seen = new Set();
  const ghost = (raw) => {
    const label = String(raw || '?').trim();
    const id = `?${label}`;
    if (!unresolved.some((u) => u.id === id)) unresolved.push({ id, label });
    return id;
  };
  const add = (provider, consumer, type, source) => {
    const key = `${provider}>${consumer}`;
    if (provider === consumer || seen.has(key)) return;
    seen.add(key);
    edges.push({ from: provider, to: consumer, type, source });
  };
  for (const s of specs) {
    for (const d of Array.isArray(s.dependencies) ? s.dependencies : []) {
      const id = resolve(d);
      add(id || ghost(typeof d === 'string' ? d : JSON.stringify(d)), s.id, 'depends_on', 'spec');
    }
  }
  for (const d of Array.isArray(topDeps) ? topDeps : []) {
    if (!d || typeof d !== 'object') continue;
    const from = resolve(d.from) || ghost(d.from);
    const to = resolve(d.to) || ghost(d.to);
    const type = String(d.type || 'finish_to_start');
    if (FROM_DEPENDS.has(type)) add(to, from, type, 'control');
    else add(from, to, type, 'control');
  }

  const linked = new Set(edges.flatMap((e) => [e.from, e.to]));
  const nodes = [...linked].map((id) => {
    const s = byId.get(id);
    if (!s) return { id, title: unresolved.find((u) => u.id === id)?.label || id, group: 'missing', points: 0 };
    return { id, title: s.title || id, group: groupOfSpec(s), state: s.state, points: Number(s.points) || 0 };
  });
  const cycles = findCycles(nodes.map((n) => n.id), edges);
  const loose = specs.filter((s) => !linked.has(s.id)).length;
  return { nodes, edges, unresolved, cycles, loose, unlock: bestUnlock(nodes, edges) };
}

// Ciclos (cada um como lista de ids), por busca em profundidade.
export function findCycles(ids, edges) {
  const out = new Map(ids.map((id) => [id, []]));
  for (const e of edges) out.get(e.from)?.push(e.to);
  const color = new Map();
  const stack = [];
  const cycles = [];
  const visit = (u) => {
    color.set(u, 1);
    stack.push(u);
    for (const v of out.get(u) || []) {
      if (color.get(v) === 1) {
        const cyc = stack.slice(stack.indexOf(v));
        const key = [...cyc].sort().join('|');
        if (!cycles.some((c) => [...c].sort().join('|') === key)) cycles.push(cyc);
      } else if (!color.get(v)) visit(v);
    }
    stack.pop();
    color.set(u, 2);
  };
  for (const id of ids) if (!color.get(id)) visit(id);
  return cycles;
}

// Spec aberta que destrava mais specs abertas (e pontos) adiante (AC-3).
export function bestUnlock(nodes, edges) {
  const node = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) out.get(e.from)?.push(e.to);
  const isOpen = (n) => n && !['done', 'cancelled', 'missing'].includes(n.group);
  let best = null;
  for (const n of nodes) {
    if (!isOpen(n)) continue;
    const seen = new Set();
    const todo = [...(out.get(n.id) || [])];
    while (todo.length) {
      const v = todo.pop();
      if (seen.has(v) || v === n.id) continue;
      seen.add(v);
      todo.push(...(out.get(v) || []));
    }
    const opened = [...seen].map((v) => node.get(v)).filter(isOpen);
    const count = opened.length;
    const points = opened.reduce((a, x) => a + (x.points || 0), 0);
    if (count && (!best || count > best.count || (count === best.count && points > best.points))) {
      best = { id: n.id, count, points, decide: n.group === 'waiting' };
    }
  }
  return best;
}
