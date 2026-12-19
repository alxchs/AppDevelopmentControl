// SPEC-0013: lista das specs de um projeto e leitura dos arquivos spec/plan/tasks.
// O cliente nunca manda caminho: so nome do projeto, id da spec e tipo. A pasta sai do banco
// e todo arquivo lido precisa estar, pelo caminho real, dentro de <projeto>/docs/specs (FR-004, AC-7).
import fs from 'fs';
import path from 'path';

export const SPEC_ID_RE = /^[A-Za-z0-9._-]{1,120}$/;
export const DOC_KINDS = ['spec', 'plan', 'tasks'];
export const MAX_DOC_BYTES = 500 * 1024;

export const SPEC_GROUPS = [
  { key: 'validation', label: 'Em validação' },
  { key: 'progress', label: 'Em andamento' },
  { key: 'queue', label: 'Na fila' },
  { key: 'blocked', label: 'Impedidas' },
  { key: 'done', label: 'Entregues' },
  { key: 'cancelled', label: 'Canceladas' }
];

const GROUP_BY_STATE = {
  in_validation: 'validation', awaiting_alexandre: 'validation',
  in_progress: 'progress', reopened: 'progress',
  not_started: 'queue', pending: 'queue',
  blocked: 'blocked', suspended: 'blocked',
  completed: 'done', done: 'done',
  cancelled: 'cancelled', invalid: 'cancelled'
};

export function groupOfState(state) {
  return GROUP_BY_STATE[state] || 'queue';
}

const parse = (v) => { try { return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
const isSafeSegment = (s) => typeof s === 'string' && s !== '' && s !== '.' && s !== '..' && !/[\\/:\0]/.test(s);
const lower = (s) => process.platform === 'win32' ? s.toLowerCase() : s;

function realInside(target, root) {
  try {
    const t = lower(fs.realpathSync(target));
    const r = lower(fs.realpathSync(root));
    const withSep = r.endsWith(path.sep) ? r : r + path.sep;
    return t.startsWith(withSep);
  } catch (e) {
    return false;
  }
}

function listDirs(specsRoot) {
  try {
    return fs.readdirSync(specsRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch (e) {
    return [];
  }
}

// Pasta da spec dentro de specsRoot, na ordem do plano (decisao 2). Devolve o nome da pasta ou null.
export function resolveSpecFolder(specsRoot, spec, dirs = listDirs(specsRoot)) {
  if (!dirs.length) return null;
  const has = new Map(dirs.map((d) => [d.toLowerCase(), d]));
  for (const f of spec.source_files || []) {
    const m = String(f).replace(/\\/g, '/').match(/^(?:\.\/)?docs\/specs\/([^/]+)\//i);
    if (m && isSafeSegment(m[1]) && has.has(m[1].toLowerCase())) return has.get(m[1].toLowerCase());
  }
  if (isSafeSegment(spec.id) && has.has(spec.id.toLowerCase())) return has.get(spec.id.toLowerCase());
  for (const lid of spec.legacy_ids || []) {
    if (!isSafeSegment(lid)) continue;
    const l = lid.toLowerCase();
    if (has.has(l)) return has.get(l);
    const hit = dirs.filter((d) => d.toLowerCase().startsWith(l + '-'));
    if (hit.length === 1) return hit[0];
  }
  const num = String(spec.id).match(/^[A-Za-z]+-0*(\d+)$/);
  if (num) {
    const hit = dirs.filter((d) => { const m = d.match(/^0*(\d+)-/); return m && m[1] === num[1]; });
    if (hit.length === 1) return hit[0];
  }
  return null;
}

function projectRoots(db, project, sourceWorktree) {
  const roots = [{ dir: project.path, origin: null }];
  if (sourceWorktree) {
    const wt = db.prepareCached("SELECT name, path FROM project_worktrees WHERE project_name = ? AND type = 'worktree'").all(project.name)
      .find((w) => w.name === sourceWorktree);
    if (wt && wt.path) roots.push({ dir: wt.path, origin: wt.name });
  }
  return roots;
}

function locate(db, project, spec, dirCache) {
  for (const root of projectRoots(db, project, spec.source_worktree)) {
    const specsRoot = path.join(root.dir, 'docs', 'specs');
    if (!dirCache.has(specsRoot)) dirCache.set(specsRoot, listDirs(specsRoot));
    const folder = resolveSpecFolder(specsRoot, spec, dirCache.get(specsRoot));
    if (folder) return { specsRoot, folder, origin: root.origin };
  }
  return null;
}

const branchSpec = (s) => ({ id: s.id, source_worktree: s.origin, source_files: [], legacy_ids: [] });

// Une as duas fontes de spec do banco num formato unico.
function mergedSpecs(db, projectName) {
  const scanned = db.prepareCached('SELECT * FROM project_specs WHERE project_name = ? ORDER BY spec_id ASC').all(projectName);
  const prod = db.prepareCached('SELECT * FROM production_specs WHERE project_name = ? ORDER BY spec_id ASC').all(projectName);
  const byId = new Map();
  for (const s of scanned) {
    byId.set(s.spec_id, {
      id: s.spec_id,
      title: s.spec_name || s.summary || s.spec_id,
      state: s.status,
      owner: null,
      points: s.weight || null,
      points_justification: null,
      progress: null,
      tasks: s.total_tasks > 0 ? { total: s.total_tasks, done: Math.min(s.completed_tasks || 0, s.total_tasks) } : null,
      source_worktree: s.source_worktree || null,
      legacy_ids: [],
      source_files: []
    });
  }
  for (const p of prod) {
    const raw = parse(p.raw_json) || {};
    const prev = byId.get(p.spec_id) || {};
    byId.set(p.spec_id, {
      ...prev,
      id: p.spec_id,
      title: p.title || prev.title || p.spec_id,
      state: p.state || prev.state,
      owner: raw.owner || null,
      points: p.points ?? prev.points ?? null,
      points_justification: raw.points_justification || null,
      progress: parse(p.progress_json),
      tasks: prev.tasks || null,
      source_worktree: prev.source_worktree || null,
      legacy_ids: Array.isArray(raw.legacy_ids) ? raw.legacy_ids.map(String) : [],
      source_files: Array.isArray(raw.source_files) ? raw.source_files.map(String) : []
    });
  }
  return Array.from(byId.values());
}

// SPEC-0024 (AC-10): specs que so existem em pasta paralela. Aparecem marcadas e nao entram nos totais.
function branchOnlySpecs(db, projectName, knownIds) {
  const rows = db.prepareCached("SELECT name, branch, only_specs_json FROM project_worktrees WHERE project_name = ? AND type = 'worktree' ORDER BY name").all(projectName);
  const byId = new Map();
  for (const row of rows) {
    for (const s of parse(row.only_specs_json) || []) {
      if (knownIds.has(s.id)) continue;
      if (!byId.has(s.id)) byId.set(s.id, { id: s.id, title: s.title, state: s.state, origin: row.name, branches: [] });
      byId.get(s.id).branches.push(row.branch);
    }
  }
  return Array.from(byId.values());
}

export function listProjectSpecs(db, projectName) {
  const project = db.prepareCached('SELECT name, path FROM projects WHERE name = ?').get(projectName);
  if (!project) return null;
  const dirCache = new Map();
  const specs = mergedSpecs(db, projectName).map((s) => {
    const loc = locate(db, project, s, dirCache);
    const files = { spec: false, plan: false, tasks: false };
    if (loc) for (const k of DOC_KINDS) files[k] = fs.existsSync(path.join(loc.specsRoot, loc.folder, `${k}.md`));
    const { legacy_ids, source_files, ...pub } = s;
    return { ...pub, group: groupOfState(s.state), folder: loc ? `docs/specs/${loc.folder}` : null, origin: loc ? loc.origin : null, files };
  });
  const counts = Object.fromEntries(SPEC_GROUPS.map((g) => [g.key, 0]));
  for (const s of specs) counts[s.group]++;
  const branch_only = branchOnlySpecs(db, projectName, new Set(specs.map((s) => s.id))).map((s) => {
    const loc = locate(db, project, branchSpec(s), dirCache);
    const files = { spec: false, plan: false, tasks: false };
    if (loc) for (const k of DOC_KINDS) files[k] = fs.existsSync(path.join(loc.specsRoot, loc.folder, `${k}.md`));
    return { ...s, points: null, group: 'branch', folder: loc ? `docs/specs/${loc.folder}` : null, files };
  });
  return { name: project.name, groups: SPEC_GROUPS, counts, specs, branch_only };
}

// Caixas "- [x]" / "- [ ]"; sem caixas, linhas de tabela "| T1 | ..." (feita se disser FEITO, CONCLUIDO, DONE ou tiver ✅).
export function countTasks(text) {
  const done = (text.match(/^\s*[-*]\s+\[[xX]\]/gm) || []).length;
  const open = (text.match(/^\s*[-*]\s+\[ \]/gm) || []).length;
  if (done + open > 0) return { total: done + open, done };
  const rows = text.match(/^\|\s*\**T-?\d+[a-z]?\**\s*\|.*$/gim) || [];
  const rowsDone = rows.filter((r) => /\b(FEIT[OA]S?|CONCLU[IÍ]D[OA]S?|DONE)\b|✅|\[[xX]\]/i.test(r)).length;
  return { total: rows.length, done: rowsDone };
}

// Le spec.md/plan.md/tasks.md de uma spec. Erros com statusCode para a rota.
export function readSpecDoc(db, projectName, specId, kind) {
  const fail = (code, msg) => { const e = new Error(msg); e.statusCode = code; throw e; };
  if (!SPEC_ID_RE.test(specId || '')) fail(400, 'Id de spec inválido');
  if (!DOC_KINDS.includes(kind)) fail(400, 'Tipo de documento inválido');
  const project = db.prepareCached('SELECT name, path FROM projects WHERE name = ?').get(projectName);
  if (!project) fail(404, 'Projeto não encontrado');
  let spec = mergedSpecs(db, projectName).find((s) => s.id === specId);
  if (!spec) {
    const only = branchOnlySpecs(db, projectName, new Set()).find((s) => s.id === specId);
    if (only) spec = branchSpec(only);
  }
  if (!spec) fail(404, 'Spec não encontrada neste projeto');

  const base = { id: spec.id, kind, exists: false, folder: null, origin: null, content: '', truncated: false, size: 0, tasks: null };
  const loc = locate(db, project, spec, new Map());
  if (!loc) return { ...base, reason: 'folder_not_found', registered_files: spec.source_files.slice(0, 10) };
  const file = path.join(loc.specsRoot, loc.folder, `${kind}.md`);
  const res = { ...base, folder: `docs/specs/${loc.folder}`, origin: loc.origin };
  if (!fs.existsSync(file)) return { ...res, reason: 'file_not_found' };
  if (!realInside(file, loc.specsRoot)) fail(403, 'Arquivo fora da pasta de specs do projeto');
  const stat = fs.statSync(file);
  if (!stat.isFile()) return { ...res, reason: 'file_not_found' };
  let text;
  if (stat.size > MAX_DOC_BYTES) {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(MAX_DOC_BYTES);
      const n = fs.readSync(fd, buf, 0, MAX_DOC_BYTES, 0);
      text = buf.subarray(0, n).toString('utf8').replace(/�$/, '');
    } finally { fs.closeSync(fd); }
  } else {
    text = fs.readFileSync(file, 'utf8');
  }
  text = text.replace(/^﻿/, '');
  return { ...res, exists: true, content: text, truncated: stat.size > MAX_DOC_BYTES, size: stat.size, tasks: kind === 'tasks' ? countTasks(text) : null };
}
