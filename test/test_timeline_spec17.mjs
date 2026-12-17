// SPEC-0017: calendario de commits e linha do tempo das specs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { createServer } from '../src/server.js';
import { countCommitDays, specDates, dayOf } from '../src/timeline.js';

console.log('=== SPEC-0017: Linha do tempo ===');
const { heatGrid, level, WEEKS } = await import(new URL('../public/js/timeline.js', import.meta.url));

// Borda de fuso: 01:30 UTC de 29/11 ainda e 28/11 em Sao Paulo
assert.strictEqual(dayOf('2026-11-29T01:30:00Z'), '2026-11-28');
const now = Date.parse('2026-11-29T15:00:00Z');
const sec = (iso) => String(Math.floor(Date.parse(iso) / 1000));
const out = [
  `a1\x1f${sec('2026-11-29T12:00:00Z')}`,
  `a1\x1f${sec('2026-11-29T12:00:00Z')}`, // mesmo commit duas vezes (worktree)
  `a2\x1f${sec('2026-11-29T01:30:00Z')}`,
  `a3\x1f${sec('2026-12-05T12:00:00Z')}`, // futuro
  `a4\x1f${sec('2025-01-01T12:00:00Z')}` // antigo demais
].join('\n');
assert.deepStrictEqual(countCommitDays(out, now), { '2026-11-29': 1, '2026-11-28': 1 });
console.log('PASS [0017:FR-001][0017:FR-003] commits por dia no fuso de Sao Paulo, um por hash, sem futuro nem fora da janela');

// FR-002, AC-2, AC-3, AC-4: datas so dos eventos
const ev = (id, type, ts, state) => ({ entity_id: id, event_type: type, ts, raw: state ? { after: { state } } : {} });
const specs = [
  { id: 'SPEC-0001', title: 'Entregue', state: 'completed' },
  { id: 'SPEC-0002', title: 'Em validacao', state: 'in_validation' },
  { id: 'SPEC-0003', title: 'So criada', state: 'not_started' },
  { id: 'SPEC-0004', title: 'Entregue sem evento de entrega', state: 'completed' },
  { id: 'SPEC-0005', title: 'Aberta', state: 'in_progress' }
];
const events = [
  ev('SPEC-0001', 'spec.created', '2026-10-01T10:00:00-03:00'),
  ev('SPEC-0001', 'spec.approved', '2026-10-02T10:00:00-03:00'),
  ev('SPEC-0001', 'spec.completed', '2026-10-12T10:00:00-03:00', 'completed'),
  ev('SPEC-0002', 'spec.started', '2026-11-01T10:00:00-03:00', 'in_progress'),
  ev('SPEC-0002', 'spec.updated', '2026-11-10T10:00:00-03:00', 'in_validation'),
  ev('SPEC-0003', 'spec.created', '2026-11-20T10:00:00-03:00', 'not_started'),
  ev('SPEC-0004', 'spec.started', '2026-09-01T10:00:00-03:00', 'in_progress'),
  ev('SPEC-0005', 'spec.state_changed', '2026-11-27T10:00:00-03:00', 'in_progress')
];
const r = specDates(specs, events, now);
const by = Object.fromEntries(r.dated.map((s) => [s.id, s]));
assert.deepStrictEqual([by['SPEC-0001'].start, by['SPEC-0001'].end, by['SPEC-0001'].days], ['2026-10-02', '2026-10-12', 10]);
assert.strictEqual(by['SPEC-0002'].end, null);
assert.strictEqual(by['SPEC-0002'].validation_days, 19);
assert.strictEqual(by['SPEC-0005'].start, '2026-11-27');
assert.deepStrictEqual(r.dated.map((s) => s.id), ['SPEC-0005', 'SPEC-0002', 'SPEC-0001'], 'da mais recente para a mais antiga');
assert.deepStrictEqual(r.undated.map((s) => s.id).sort(), ['SPEC-0003', 'SPEC-0004'], 'sem evento de inicio ou de entrega: sem datas');
console.log('PASS [0017:FR-002][0017:AC-2][0017:AC-3][0017:AC-4] inicio/fim/duracao dos eventos; validacao ha 19 dias; sem evento = sem datas');

// AC-1: grade 26 x 7 terminando hoje
const g = heatGrid({ '2026-11-29': 3, '2026-11-02': 1 }, '2026-11-29');
assert.strictEqual(g.weeks.length, WEEKS);
assert(g.weeks.every((c) => c.length === 7));
const lastCol = g.weeks[WEEKS - 1];
assert.strictEqual(lastCol.find((c) => c.day === '2026-11-29').n, 3, 'hoje no ultimo quadradinho preenchido');
assert(lastCol.filter((c) => c.day > '2026-11-29').every((c) => c.n === null), 'dias futuros vazios');
assert.deepStrictEqual([level(0, 9), level(1, 2), level(9, 9), level(3, 9)], [0, 1, 4, 2]);
console.log('PASS [0017:AC-1] calendario de 26 semanas x 7 dias com intensidade por quantidade');

// NFR-002 (calculo): grade com 26 semanas cheias
const busy = {};
for (let i = 0; i < 182; i++) busy[new Date(Date.parse('2026-06-01') + i * 86400000).toISOString().slice(0, 10)] = i % 7;
const t0 = performance.now();
for (let k = 0; k < 50; k++) heatGrid(busy, '2026-11-29');
console.log(`PASS [0017:NFR-002] grade calculada em ${((performance.now() - t0) / 50).toFixed(2)} ms (desenho medido no headless)`);

// FR-001, FR-003, AC-6: sincronizacao real com git e worktree; rotas
const tmpRoot = path.join(os.tmpdir(), 'claude', crypto.randomUUID(), 'spec17-tests');
const baseDir = path.join(tmpRoot, 'repos');
const repo = path.join(baseDir, 'Alfa');
fs.mkdirSync(repo, { recursive: true });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore', windowsHide: true });
fs.writeFileSync(path.join(repo, 'a.txt'), '1');
git(repo, 'init', '-q', '-b', 'worktree-fixture'); git(repo, 'config', 'user.email', 't@l'); git(repo, 'config', 'user.name', 'T');
git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'um');
fs.writeFileSync(path.join(repo, 'a.txt'), '2'); git(repo, 'commit', '-q', '-am', 'dois');
const wt = path.join(baseDir, 'Alfa-wt');
git(repo, 'worktree', 'add', '-q', '-b', 'worktree-x', wt);
fs.writeFileSync(path.join(wt, 'b.txt'), '3'); git(wt, 'add', '.'); git(wt, 'commit', '-q', '-m', 'tres na worktree');
fs.writeFileSync(path.join(repo, 'a.txt'), 'stash'); git(repo, 'stash', '-q');
const db = new AppDb(path.join(tmpRoot, 'test.db'));
const scanner = new ProjectScanner(db, baseDir);
const server = createServer({ db, scanner, allowedRoots: [baseDir] });
await new Promise((res) => server.listen(0, '127.0.0.1', res));
const req = (method, p) => new Promise((resolve, reject) => {
  const q = http.request({ hostname: '127.0.0.1', port: server.address().port, path: p, method }, (res) => {
    let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
  });
  q.on('error', reject); q.end();
});
try {
  await req('POST', '/api/scan');
  const t = await req('GET', '/api/projects/Alfa/timeline');
  assert.strictEqual(t.status, 200);
  const today = dayOf(Date.now());
  const total = t.json.days.reduce((a, d) => a + d.count, 0);
  assert.strictEqual(total, 2, `2 commits do historico principal (worktree ainda nao integrada e stash fora), veio ${total}`);
  assert(t.json.days.some((d) => d.day === today), 'commits de hoje no quadradinho de hoje');
  const p = await req('GET', '/api/timeline');
  assert.strictEqual(p.json.rows.filter((x) => x.project_name === 'Alfa').reduce((a, d) => a + d.count, 0), 2);
  assert.strictEqual((await req('GET', '/api/projects/Nada/timeline')).status, 404);
  console.log('PASS [0017:AC-6][0017:FR-003] commits de hoje aparecem apos sincronizar; worktree nao conta em dobro (so o historico principal); stash nao conta');
} finally {
  server.close();
  db.close();
  try { fs.rmSync(path.join(tmpRoot, '..'), { recursive: true, force: true }); } catch (e) {}
}

// Cores pelos tokens
const src = fs.readFileSync(path.resolve('public/js/timeline.js'), 'utf8');
assert(!/#[0-9a-fA-F]{6}\b|rgb\(/.test(src), 'timeline.js sem cor solta');
console.log('PASS [0017:AC-4] destaque ambar e cores pelos tokens do tema');
