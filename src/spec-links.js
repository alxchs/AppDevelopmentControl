// SPEC-0024 (FR-002, FR-003): liga uma pasta de trabalho as specs dela, sempre dizendo de onde veio a ligacao.
// So leitura. Sem indicio, devolve lista vazia: o painel nao adivinha.
import fs from 'fs';
import path from 'path';

const readText = file => { try { return fs.readFileSync(file, 'utf8').replace(/^﻿/, ''); } catch { return ''; } };
const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function listSpecDirs(folder) {
  try {
    return fs.readdirSync(path.join(folder, 'docs', 'specs'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  } catch {
    return [];
  }
}

function headingOf(specDir) {
  const title = readText(path.join(specDir, 'spec.md')).match(/^#\s*(.+?)\s*$/m)?.[1];
  return title ? title.replace(/\s+[—–-]\s+SPEC$/i, '') : null;
}

function stateFromTasks(specDir) {
  const text = readText(path.join(specDir, 'tasks.md'));
  const done = (text.match(/^\s*[-*]\s+\[[xX]\]/gm) || []).length;
  const open = (text.match(/^\s*[-*]\s+\[ \]/gm) || []).length;
  if (done && !open) return 'done';
  return done ? 'in_progress' : 'pending';
}

function controlSpecs(folder) {
  try {
    const specs = JSON.parse(readText(path.join(folder, 'docs', 'production', 'production-control.json'))).specs;
    return Array.isArray(specs) ? specs.filter(s => s && s.id) : [];
  } catch {
    return [];
  }
}

// Catalogo das specs DAQUELA pasta (AC-7); "known" acrescenta as que so existem no indice do projeto.
export function buildCatalog(folder, known = []) {
  const dirs = listSpecDirs(folder);
  const byLower = new Map(dirs.map(d => [d.toLowerCase(), d]));
  const catalog = [];
  const used = new Set();
  for (const spec of controlSpecs(folder)) {
    const ids = [spec.id, ...(Array.isArray(spec.legacy_ids) ? spec.legacy_ids : [])].map(String);
    let dir = null;
    for (const file of spec.source_files || []) {
      const match = String(file).replace(/\\/g, '/').match(/docs\/specs\/([^/]+)\//i);
      if (match && byLower.has(match[1].toLowerCase())) { dir = byLower.get(match[1].toLowerCase()); break; }
    }
    for (const id of ids) {
      if (dir) break;
      const low = id.toLowerCase();
      dir = byLower.get(low) || dirs.find(d => d.toLowerCase().startsWith(`${low}-`)) || null;
    }
    if (dir) used.add(dir);
    catalog.push({ id: String(spec.id), title: spec.title || (dir && headingOf(path.join(folder, 'docs', 'specs', dir))) || String(spec.id), state: spec.state || null, folder: dir, ids });
  }
  for (const dir of dirs) {
    if (used.has(dir)) continue;
    const specDir = path.join(folder, 'docs', 'specs', dir);
    const id = dir.match(/^([A-Za-z]+-?\d+[a-z]?|\d+[a-z]?)(?=[-_]|$)/)?.[1] || dir;
    catalog.push({ id, title: headingOf(specDir) || dir, state: stateFromTasks(specDir), folder: dir, ids: [id] });
  }
  const present = new Set(catalog.flatMap(e => [...e.ids, e.folder].filter(Boolean).map(v => v.toLowerCase())));
  for (const s of known) {
    const id = String(s.id);
    if (!present.has(id.toLowerCase())) catalog.push({ id, title: s.title || id, state: s.state || null, folder: null, ids: [id] });
  }
  return catalog;
}

// Uma unica expressao por spec, para a mesma citacao nao contar duas vezes.
function patternFor(entry, { isBranch }) {
  const parts = new Set();
  for (const id of entry.ids) {
    const match = id.match(/^([A-Za-z]+)[-_]?0*(\d+)([a-z]?)$/);
    if (match) parts.add(`(?<![A-Za-z0-9])${match[1]}[-_ ]?0*${match[2]}${match[3]}(?![A-Za-z0-9])`);
  }
  const numeric = [entry.folder, ...entry.ids].map(v => v?.match(/^(\d+)(?=[-_]|$)/)?.[1]).find(Boolean);
  if (numeric) {
    parts.add(`(?<![A-Za-z0-9])spec[-_ ]?0*${Number(numeric)}(?![0-9])`);
    // "004" sozinho so vale como inicio de um trecho do nome da branch (nunca em texto corrido).
    if (isBranch && numeric.length >= 3) parts.add(`(?<=^|/)${numeric}(?=[-_]|$)`);
  }
  if (entry.folder && entry.folder.length >= 5 && /[A-Za-z]/.test(entry.folder)) {
    parts.add(`(?<![A-Za-z0-9])${escapeRe(entry.folder)}(?![A-Za-z0-9])`);
  }
  return parts.size ? new RegExp([...parts].join('|'), 'gi') : null;
}

const countIn = (entry, text, options = {}) => {
  const pattern = text && patternFor(entry, options);
  return pattern ? (text.match(pattern) || []).length : 0;
};

// Ordem da FR-002: a primeira fonte que der resultado vale; dentro dela, a spec mais citada primeiro.
export function linkSpecs({ catalog, branch = '', changedFiles = [], subjects = [], context = '' }) {
  const named = branch && !/^(main|master)$|^detached/.test(branch) ? branch : '';
  const sources = [
    ['branch', e => countIn(e, named, { isBranch: true })],
    ['files', e => (e.folder ? changedFiles.filter(f => f.startsWith(`docs/specs/${e.folder}/`)).length : 0)],
    ['commits', e => subjects.reduce((sum, subject) => sum + countIn(e, subject), 0)],
    ['context', e => countIn(e, context)]
  ];
  for (const [source, count] of sources) {
    const hits = catalog.map(entry => ({ entry, n: count(entry) })).filter(h => h.n > 0);
    if (hits.length) {
      return hits.sort((a, b) => b.n - a.n || a.entry.id.localeCompare(b.entry.id))
        .map(({ entry }) => ({ id: entry.id, title: entry.title, state: entry.state, folder: entry.folder, source }));
    }
  }
  return [];
}

// Contexto escrito na pasta: so vale se declarar a mesma branch.
export function readBranchContext(folder, branch) {
  const text = readText(path.join(folder, 'AGENT_CONTEXT.md'));
  const declared = text.match(/^[\s>*-]*CURRENT BRANCH[*\s:]+`?([^\s`*]+)/im)?.[1];
  if (!declared || declared !== branch) return '';
  return (text.match(/^[\s>*-]*(?:CURRENT PHASE|CURRENT TASK|OBJECTIVE)\b.*$/gim) || []).join('\n');
}
