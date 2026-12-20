// SPEC-0023: grupos de filtro, operadores da busca e contagens. Tudo puro: testado no Node.
import { matchToken } from './search.js';
import { parallelsOf, folderTerms } from './worktrees.js';

// Mesma normalizacao do Ctrl K (sem acento, minusculas), feita no texto inteiro: a do Ctrl K guarda a posicao
// de cada letra para destacar, o que a lista nao usa e custava caro na primeira tecla.
export const plain = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const opts = pairs => pairs.map(([value, label]) => ({ value, label }));
const YES_NO = opts([['sim', 'Com'], ['nao', 'Sem']]);
const UNKNOWN_STACK = 'desconhecida';

export const GROUPS = [
  { key: 'saude', label: 'Saúde', multi: true, options: opts([['blocked', 'Bloqueados'], ['active', 'Em tração'], ['incubating', 'Em incubação'], ['stable', 'Estáveis'], ['paused', 'Pausados'], ['stale', 'Em risco']]) },
  { key: 'stack', label: 'Stack', multi: true, options: null }, // opcoes saem dos projetos
  { key: 'sujo', label: 'Alterações sem commit', multi: false, options: opts([['sim', 'Com'], ['nao', 'Sem'], ['semgit', 'Sem git']]) },
  { key: 'paralelas', label: 'Pastas paralelas', multi: false, options: YES_NO },
  { key: 'pendente', label: 'Pendência do Alexandre', multi: false, options: YES_NO },
  { key: 'specs', label: 'Specs', multi: false, options: opts([['concluidas', 'Todas concluídas'], ['pendentes', 'Com pendentes'], ['sem', 'Sem specs']]) },
  { key: 'sdd', label: 'Maturidade SDD', multi: true, options: opts([['0-39', '0 a 39'], ['40-69', '40 a 69'], ['70-100', '70 a 100']]) },
  { key: 'parado', label: 'Inatividade', multi: true, options: opts([['ate7', 'até 7 dias'], ['8-30', '8 a 30 dias'], ['31-90', '31 a 90 dias'], ['90+', 'mais de 90 dias']]) },
  { key: 'tag', label: 'Tag de checkpoint', multi: false, options: opts([['tem', 'Tem'], ['nunca', 'Nunca teve'], ['semgit', 'Sem git']]) },
  { key: 'falta', label: 'Documentação', multi: true, options: opts([['agents', 'falta AGENTS.md'], ['contexto', 'falta AGENT_CONTEXT.md'], ['status', 'falta STATUS.md'], ['decisoes', 'falta DECISIONS.md']]) },
  { key: 'producao', label: 'Controle de produção', multi: true, options: opts([['absent', 'Sem controle'], ['valid', 'Válido'], ['valid_with_alerts', 'Com alertas'], ['rejected', 'Recusado']]) }
];
export const groupByKey = key => GROUPS.find(g => g.key === key);

const HEALTH = new Set(groupByKey('saude').options.map(o => o.value));
const DOCS = [['has_agents', 'agents'], ['has_agent_context', 'contexto'], ['has_status', 'status'], ['has_decisions', 'decisoes']];

// Valores de um projeto num grupo (lista: documentacao pode ter varios; dado ausente, nenhum).
export function valuesOf(p, key) {
  switch (key) {
    case 'saude': return [HEALTH.has(p.health_status) ? p.health_status : 'paused'];
    case 'stack': return [p.stack && p.stack !== 'Indefinida' ? p.stack : UNKNOWN_STACK];
    case 'sujo': return [!p.has_git ? 'semgit' : p.worktree_clean === 0 ? 'sim' : 'nao'];
    case 'paralelas': return [parallelsOf(p).length > 0 ? 'sim' : 'nao'];
    case 'pendente': return [p.alexandre_pending_count > 0 ? 'sim' : 'nao'];
    case 'specs': return [!p.total_specs ? 'sem' : !p.pending_specs ? 'concluidas' : 'pendentes'];
    case 'sdd': { const s = p.sdd_score || 0; return [s >= 70 ? '70-100' : s >= 40 ? '40-69' : '0-39']; }
    case 'parado': {
      if (!p.has_git && !p.last_commit_date && !p.days_since_last_change) return [];
      const d = p.days_since_last_change || 0;
      return [d <= 7 ? 'ate7' : d <= 30 ? '8-30' : d <= 90 ? '31-90' : '90+'];
    }
    case 'tag': return [!p.has_git ? 'semgit' : p.last_tag ? 'tem' : 'nunca'];
    case 'falta': return p.doc_health ? DOCS.filter(([field]) => !p.doc_health[field]).map(([, v]) => v) : [];
    case 'producao': return [p.production?.status || 'absent'];
    default: return [];
  }
}

export function optionsOf(key, projects) {
  const group = groupByKey(key);
  if (group.options) return group.options;
  const names = [...new Set(projects.flatMap(p => valuesOf(p, key)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return names.map(value => ({ value, label: value }));
}

// "~trecho" vem do operador stack: e casa parte do nome.
const matchesValue = (value, wanted) => (wanted.startsWith('~') ? plain(value).includes(plain(wanted.slice(1))) : value === wanted);
const inGroup = (p, key, wanted) => valuesOf(p, key).some(v => wanted.some(w => matchesValue(v, w)));

const HEALTH_WORDS = { blocked: 'Bloqueados', active: 'Em tração', incubating: 'Em incubação', stable: 'Estáveis', paused: 'Pausados', stale: 'Em risco Pausados' };
// Texto de cada projeto, ja normalizado, guardado enquanto o objeto existir (a lista e recarregada inteira).
const textCache = new WeakMap();
function textOf(p) {
  let texts = textCache.get(p);
  if (!texts) {
    texts = [p.name, p.stack, p.purpose, p.current_phase, p.next_action, p.path, folderTerms(p), HEALTH_WORDS[p.health_status], p.last_tag, p.last_agent]
      .map(plain).filter(Boolean);
    textCache.set(p, texts);
  }
  return texts;
}
// Todas as palavras, cada uma em algum campo. Primeiro a procura direta; o erro de digitacao so se nenhuma bater.
const matchesText = (p, terms) => {
  if (!terms.length) return true;
  const texts = textOf(p);
  return terms.every(term => texts.some(t => t.includes(term)) || texts.some(text => matchToken(term, { text })));
};

const active = facets => Object.entries(facets || {}).filter(([, v]) => v?.length);

export function applyFilters(projects, facets = {}, terms = []) {
  const groups = active(facets);
  return projects.filter(p => groups.every(([key, wanted]) => inGroup(p, key, wanted)) && matchesText(p, terms));
}

// Opcao marcada: quantos da lista atual sao dela. Nao marcada: quantos a lista teria se fosse marcada.
export function countOptions(projects, facets = {}, terms = []) {
  const groups = active(facets);
  const rows = projects.filter(p => matchesText(p, terms)).map(p => {
    const missed = groups.filter(([key, wanted]) => !inGroup(p, key, wanted)).map(([key]) => key);
    return { p, missed };
  });
  const out = {};
  for (const g of GROUPS) {
    // Projetos que passam em todos os OUTROS grupos.
    const others = rows.filter(r => r.missed.every(k => k === g.key)).map(r => ({ values: valuesOf(r.p, g.key), inside: !r.missed.length }));
    const selected = facets[g.key] || [];
    out[g.key] = {};
    for (const { value } of optionsOf(g.key, projects)) {
      const marked = selected.some(w => matchesValue(value, w));
      let n = 0;
      for (const o of others) {
        const has = o.values.includes(value);
        if (marked) n += o.inside && has ? 1 : 0;
        else if (g.multi && selected.length) n += o.inside || has ? 1 : 0;
        else n += has ? 1 : 0;
      }
      out[g.key][value] = n;
    }
  }
  return out;
}

// ---------- Operadores (FR-3) ----------
const KEYS = {
  saude: 'saude', health: 'saude', stack: 'stack', sujo: 'sujo', dirty: 'sujo', paralelas: 'paralelas', worktrees: 'paralelas',
  pendente: 'pendente', pending: 'pendente', specs: 'specs', sdd: 'sdd', parado: 'parado', idle: 'parado', tag: 'tag',
  falta: 'falta', missing: 'falta', producao: 'producao', production: 'producao'
};
const words = map => Object.fromEntries(Object.entries(map).flatMap(([value, list]) => list.split(' ').map(w => [w, value])));
const YES = words({ sim: 'sim s yes', nao: 'nao n no' });
const VALUES = {
  saude: words({ blocked: 'bloqueado bloqueados blocked', active: 'tracao em-tracao active', incubating: 'incubacao incubating', stable: 'estavel estaveis stable', paused: 'pausado pausados paused', stale: 'risco em-risco stale' }),
  sujo: { ...YES, ...words({ semgit: 'semgit sem-git nogit' }) },
  paralelas: YES,
  pendente: YES,
  specs: words({ concluidas: 'concluidas feitas done', pendentes: 'pendentes pending', sem: 'sem nenhuma none' }),
  sdd: words({ '0-39': '0-39', '40-69': '40-69', '70-100': '70-100' }),
  parado: words({ ate7: '7 ate7', '8-30': '8-30', '31-90': '31-90', '90+': '90+ 90 >90' }),
  tag: words({ tem: 'sim tem yes', nunca: 'nao nunca no never', semgit: 'semgit sem-git nogit' }),
  falta: words({ agents: 'agents agents.md', contexto: 'contexto context agent_context agent_context.md', status: 'status status.md', decisoes: 'decisoes decisions decisions.md' }),
  producao: words({ absent: 'sem absent', valid: 'valido valid', valid_with_alerts: 'alertas valid_with_alerts', rejected: 'recusado rejected' })
};

const tokensOf = text => String(text || '').match(/[^\s"]*:"[^"]*"?|"[^"]*"?|\S+/g) || [];
const unquote = s => s.replace(/^"|"$/g, '');

function parseToken(token) {
  const at = token.indexOf(':');
  // Uma letra antes dos dois pontos e unidade de disco (c:\...), nao operador.
  if (at < 2) return { term: unquote(token) };
  const key = KEYS[plain(token.slice(0, at))];
  if (!key) return { term: token, warning: `operador não reconhecido: ${token.slice(0, at)}` };
  const raw = unquote(token.slice(at + 1)).trim();
  const folded = plain(raw);
  const value = key === 'stack' ? (folded ? `~${raw.toLowerCase()}` : null) : VALUES[key][folded] || null;
  if (!value) return { term: token, warning: raw ? `valor não reconhecido: ${token}` : `falta o valor: ${token}` };
  return { key, value };
}

export function filterLabel(key, value) {
  const group = groupByKey(key);
  if (value.startsWith('~')) return `${group.label} contém ${value.slice(1)}`;
  return `${group.label}: ${group.options?.find(o => o.value === value)?.label || value}`;
}

export function parseQuery(text) {
  const out = { facets: {}, terms: [], tags: [], warnings: [] };
  for (const token of tokensOf(text)) {
    const r = parseToken(token);
    if (r.warning) out.warnings.push(r.warning);
    if (r.key) {
      const list = (out.facets[r.key] = out.facets[r.key] || []);
      if (!list.includes(r.value)) { list.push(r.value); out.tags.push({ key: r.key, value: r.value, label: filterLabel(r.key, r.value) }); }
    } else if (r.term) {
      out.terms.push(plain(r.term));
    }
  }
  return out;
}

// Filtro em vigor: o que foi marcado no painel somado aos operadores digitados.
export function effectiveFilters({ search = '', facets = {} }) {
  const q = parseQuery(search);
  const merged = {};
  for (const source of [facets, q.facets]) {
    for (const [key, values] of active(source)) merged[key] = [...new Set([...(merged[key] || []), ...values])];
  }
  const tags = active(merged).flatMap(([key, values]) => values.map(value => ({ key, value, label: filterLabel(key, value) })));
  return { facets: merged, terms: q.terms, tags, warnings: q.warnings };
}

export function removeFilter({ search = '', facets = {} }, key, value) {
  const kept = tokensOf(search).filter(t => { const r = parseToken(t); return !(r.key === key && r.value === value); });
  const next = { ...facets, [key]: (facets[key] || []).filter(v => v !== value) };
  if (!next[key].length) delete next[key];
  return { search: kept.join(' '), facets: next };
}

// ---------- Botoes de filtro que ja existiam (AC-11) ----------
export const CHIPS = {
  'health-blocked': { saude: ['blocked'] }, 'health-active': { saude: ['active'] }, 'health-incubating': { saude: ['incubating'] },
  'health-stable': { saude: ['stable'] }, 'health-paused': { saude: ['paused', 'stale'] },
  'tree-dirty': { sujo: ['sim'] }, 'with-worktrees': { paralelas: ['sim'] }
};
const CHIP_GROUPS = ['saude', 'sujo', 'paralelas'];

export function chooseChip(state, key) {
  // "Todos" limpa todos os grupos; os outros trocam so os grupos que os botoes representam. O texto livre fica.
  const drop = key === 'all' ? GROUPS.map(g => g.key) : CHIP_GROUPS;
  const search = tokensOf(state.search).filter(t => !drop.includes(parseToken(t).key)).join(' ');
  const facets = Object.fromEntries(active(state.facets).filter(([k]) => !drop.includes(k)));
  return { search, facets: { ...facets, ...(CHIPS[key] || {}) } };
}

const sameSet = (a = [], b = []) => a.length === b.length && a.every(v => b.includes(v));
export function activeChip(facets = {}) {
  if (!active(facets).length) return 'all';
  return Object.keys(CHIPS).find(key => CHIP_GROUPS.every(g => sameSet(facets[g], CHIPS[key][g]))) || null;
}

// ---------- Painel (FR-4) ----------
export const isSelected = (facets, key, value) => (facets[key] || []).some(w => matchesValue(value, w));

export function toggleOption(state, key, value) {
  const marked = isSelected(effectiveFilters(state).facets, key, value);
  // Sai o que marca esta opcao (ou, num grupo de uma escolha, tudo do grupo), venha do painel ou do texto.
  const current = effectiveFilters(state).facets[key] || [];
  const leaving = marked ? current.filter(w => matchesValue(value, w)) : groupByKey(key).multi ? [] : current;
  const next = leaving.reduce((s, w) => removeFilter(s, key, w), { search: state.search || '', facets: { ...state.facets } });
  if (!marked) next.facets = { ...next.facets, [key]: [...(next.facets[key] || []), value] };
  return next;
}

// ---------- Endereco e visoes salvas (FR-5, FR-6) ----------
export const SORTS = ['priority', 'activity', 'sdd_score', 'name', 'commits', 'specs', 'inactive'];
export const VIEWS = ['list', 'pipeline', 'table', 'radar', 'timeline'];
const KNOWN_VALUES = Object.fromEntries(GROUPS.filter(g => g.options).map(g => [g.key, new Set(g.options.map(o => o.value))]));

export function serializeState({ search = '', facets = {}, sort = 'priority', view = 'list' }) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('q', search);
  if (sort !== 'priority') params.set('sort', sort);
  if (view !== 'list') params.set('view', view);
  for (const [key, values] of active(facets)) values.forEach(v => params.append('f', `${key}:${v}`));
  return params.toString();
}

// O endereco vem de fora (link colado, visao antiga): so entra o que for reconhecido.
export function readState(query) {
  const params = new URLSearchParams(query);
  const facets = {};
  for (const item of params.getAll('f')) {
    const at = item.indexOf(':');
    const key = item.slice(0, at);
    const value = item.slice(at + 1);
    if (at < 1 || !value || !groupByKey(key) || (KNOWN_VALUES[key] && !KNOWN_VALUES[key].has(value))) continue;
    if (!(facets[key] ||= []).includes(value)) facets[key].push(value);
  }
  const sort = params.get('sort');
  const view = params.get('view');
  return { search: params.get('q') || '', facets, sort: SORTS.includes(sort) ? sort : 'priority', view: VIEWS.includes(view) ? view : 'list' };
}

// ---------- Exportacao da lista filtrada (FR-7) ----------
const HEALTH_ONE = { blocked: 'Bloqueado', active: 'Em tração', incubating: 'Em incubação', stable: 'Estável', paused: 'Pausado', stale: 'Em risco' };
const COLUMNS = [['nome', 'Nome'], ['saude', 'Saúde'], ['stack', 'Stack'], ['fase', 'Fase'], ['dias_parado', 'Dias parado'], ['specs', 'Specs'], ['sdd', 'SDD'], ['pendencias', 'Pendências']];

export const exportRows = projects => projects.map(p => ({
  nome: p.name || '',
  saude: HEALTH_ONE[valuesOf(p, 'saude')[0]],
  stack: valuesOf(p, 'stack')[0],
  fase: p.current_phase || '',
  dias_parado: valuesOf(p, 'parado').length ? p.days_since_last_change || 0 : '',
  // "3 de 5", nunca "3/5": a planilha leria como data.
  specs: p.total_specs ? `${p.done_specs || 0} de ${p.total_specs}` : 'sem specs',
  sdd: p.sdd_score || 0,
  pendencias: p.alexandre_pending_count || 0
}));

// Texto vindo dos projetos nunca vira formula na planilha (AC-16).
const cell = value => {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const toCsv = rows => '\uFEFF' + [COLUMNS.map(c => c[1]), ...rows.map(r => COLUMNS.map(c => r[c[0]]))].map(line => line.map(cell).join(';')).join('\r\n') + '\r\n';
export const toJson = rows => JSON.stringify(rows, null, 2);
