// SPEC-0019: busca aproximada local (sem IA, sem rede). Ignora acento e caixa, aceita erro de digitacao
// e devolve onde bateu para destacar. Pura: testavel no Node.

// Normaliza mantendo o mapa de cada caractere normalizado para a posicao no texto original.
export function fold(text) {
  const src = String(text ?? '');
  let out = '';
  const map = [];
  for (let i = 0; i < src.length; i++) {
    const n = src[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (const ch of n) { out += ch; map.push(i); }
  }
  return { text: out, map };
}

// Distancia de edicao com transposicao (Damerau-Levenshtein restrita), com corte.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = [];
  for (let i = 0; i <= a.length; i++) { d.push(new Array(b.length + 1).fill(0)); d[i][0] = i; }
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

const tolerance = (len) => (len >= 7 ? 2 : len >= 4 ? 1 : 0);

// Casa um termo (ja normalizado) num texto normalizado. Devolve { score, start, end } ou null.
export function matchToken(term, folded) {
  const t = folded.text;
  const at = t.indexOf(term);
  if (at >= 0) {
    const wordStart = at === 0 || /[^a-z0-9]/.test(t[at - 1]);
    return { score: wordStart ? 3 : 2, start: at, end: at + term.length };
  }
  const tol = tolerance(term.length);
  if (!tol) return null;
  let best = null;
  const re = /[a-z0-9]+/g;
  let m;
  while ((m = re.exec(t))) {
    const w = m[0];
    if (w.length + tol < term.length) continue;
    // Filtro barato antes da distancia: erro de digitacao quase nunca troca as duas primeiras letras juntas.
    if (w[0] !== term[0] && w[1] !== term[1]) continue;
    for (const len of [term.length - 1, term.length, term.length + 1]) {
      if (len < 2 || len > w.length) continue;
      const dist = editDistance(term, w.slice(0, len), tol);
      if (dist <= tol && (!best || dist < best.dist)) best = { dist, score: 1, start: m.index, end: m.index + len };
    }
  }
  return best;
}

// Todos os termos precisam bater em algum campo. Devolve { score, ranges: {campo: [[ini, fim]]} } ou null.
export function matchItem(query, fields, prefolded = null) {
  const terms = Array.isArray(query) ? query : fold(query).text.split(/[^a-z0-9]+/).filter(Boolean);
  if (!terms.length) return null;
  const folded = prefolded || Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fold(v)]));
  let score = 0;
  const ranges = {};
  for (const term of terms) {
    let best = null;
    for (const [k, f] of Object.entries(folded)) {
      const r = matchToken(term, f);
      if (r && (!best || r.score > best.r.score)) best = { k, r };
    }
    if (!best) return null;
    score += best.r.score + (best.k === Object.keys(fields)[0] ? 1 : 0);
    const f = folded[best.k];
    (ranges[best.k] = ranges[best.k] || []).push([f.map[best.r.start], f.map[best.r.end - 1] + 1]);
  }
  return { score, ranges };
}

// Destaca os trechos (no texto original) com <mark>, escapando o resto.
export function highlight(text, ranges = [], esc) {
  const src = String(text ?? '');
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let out = '';
  let pos = 0;
  for (const [s, e] of sorted) {
    if (s < pos) continue;
    out += esc(src.slice(pos, s)) + `<mark>${esc(src.slice(s, e))}</mark>`;
    pos = e;
  }
  return out + esc(src.slice(pos));
}

export const GROUPS = [
  { key: 'specs', label: 'Specs' },
  { key: 'projects', label: 'Projetos' },
  { key: 'actions', label: 'Pendências' },
  { key: 'commits', label: 'Commits' },
  { key: 'commands', label: 'Ações' }
];

// Campos de cada tipo: o primeiro e o principal (vale mais e e o titulo do resultado).
export function fieldsOf(kind, it) {
  if (kind === 'specs') return { title: it.title, id: `${it.id} ${it.alias || ''}`, project: it.project };
  if (kind === 'projects') return { title: it.name, purpose: it.purpose || '', stack: it.stack || '', folders: it.folders || '' };
  if (kind === 'actions') return { title: it.text || it.title, project: it.project, file: it.file || '' };
  if (kind === 'commits') return { title: it.message, project: it.project, hash: it.hash };
  return { title: it.label, keywords: it.keywords || '' };
}

// Campos ja normalizados ficam guardados por item (o indice so muda quando e baixado de novo).
const foldCache = new WeakMap();
function foldedOf(kind, it) {
  let f = foldCache.get(it);
  if (!f) {
    const fields = fieldsOf(kind, it);
    f = { fields, folded: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fold(v)])) };
    foldCache.set(it, f);
  }
  return f;
}

export function searchAll(query, index, { perGroup = 8 } = {}) {
  const out = [];
  const terms = fold(query).text.split(/[^a-z0-9]+/).filter(Boolean);
  if (!terms.length) return out;
  for (const g of GROUPS) {
    const list = index[g.key] || [];
    const hits = [];
    for (const it of list) {
      const f = foldedOf(g.key, it);
      const m = matchItem(terms, f.fields, f.folded);
      if (m) hits.push({ kind: g.key, item: it, ...m });
    }
    hits.sort((a, b) => b.score - a.score);
    if (hits.length) out.push({ ...g, total: hits.length, results: hits.slice(0, perGroup) });
  }
  return out;
}
