// SPEC-0025 T3 (FR-002, FR-003; AC-4, AC-5): a varredura le sem gravar e aplica de uma vez.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { collectScan } from '../src/scan-recorder.js';
import { applyScan } from '../src/scan-apply.js';
import { linkKey } from '../src/project-links.js';
import { makeProject, validControlMin, createdEvents, validBaseline } from './fixtures-production.mjs';
import { makeFixture, initRepo, commit, git, write } from './spec24-fixture.mjs';

const NOW = '2026-05-04T12:00:00.000Z';
const fake = fileURLToPath(new URL('./spec25-fakegit.mjs', import.meta.url));
const fx = makeFixture();
const opts = { baseDir: fx.base, now: NOW };
const open = [];
const newDb = name => {
  const db = new AppDb(path.join(fx.root, `${name}.db`));
  db.addMonitoredPath(path.join(fx.outside, 'Gama'), 'Gama');
  open.push(db);
  return db;
};

// Colunas que sao a hora em que se gravou, ou o numero da linha.
const VOLATILE = new Set(['id', 'detected_at', 'imported_at', 'last_modified', 'created_at', 'updated_at', 'marked_at', 'date_relative', 'last_scanned_at']);
const TABLES = ['projects', 'project_worktrees', 'project_specs', 'alexandre_actions', 'project_recent_commits', 'project_daily_commits',
  'projects_fts', 'production_imports', 'production_specs', 'production_events', 'production_issues', 'portfolio_snapshots'];
function dump(db) {
  return Object.fromEntries(TABLES.map(table => {
    let rows = [];
    try { rows = db.db.prepare(`SELECT * FROM ${table}`).all(); } catch { /* tabela ainda nao criada */ }
    return [table, rows.map(r => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !VOLATILE.has(k))))).sort()];
  }));
}

async function direct(db) {
  const scanner = new ProjectScanner(db, fx.base, { now: () => NOW });
  scanner.scanAll();
  await scanner.enrichWorktrees();
}
// structuredClone: o resultado atravessa a fronteira da outra linha de execucao.
const collect = async (db, extra = {}) => structuredClone(await collectScan(db.getScanSnapshot(), { ...opts, ...extra }));
const recorded = async db => applyScan(db, await collect(db), { meta: { at: NOW } });

try {
  const alfa = path.join(fx.base, 'Alfa');
  const paralela = path.join(fx.outside, 'paralela');
  initRepo(alfa, {
    'README.md': '# Alfa\nProjeto alfa.\n',
    'DECISIONS.md': '# Decisoes\n\nPENDING DECISION: escolher o banco do alfa\n',
    'docs/specs/001-um/spec.md': '# SPEC-001 Um\nStatus: APROVADA\n',
    'docs/specs/001-um/tasks.md': '- [ ] T1\n- [x] T2\n'
  });
  const control = validControlMin();
  makeProject(fx.base, 'Alfa', { control, events: createdEvents(control.specs), baseline: validBaseline() });
  commit(alfa, 'controle v2');
  git(['worktree', 'add', '-q', '-b', 'claude/paralela', paralela], alfa);
  commit(paralela, 'feat: spec nova', { 'docs/specs/002-dois/spec.md': '# SPEC-002 Dois\n' });
  write(path.join(fx.base, 'Beta'), 'README.md', '# Beta\nSem git.\n');
  initRepo(path.join(fx.outside, 'Gama'));

  const a = newDb('direto');
  const b = newDb('gravado');
  await direct(a);
  await recorded(b);
  assert.equal(b.getAllProjects().length, 3);
  assert.deepEqual(dump(b), dump(a), 'banco vazio: recolher e aplicar = scanAll + detalhamento');
  commit(paralela, 'feat: mais um', { 'x.txt': '1\n' });
  commit(path.join(fx.outside, 'Gama'), 'gama anda', { 'g.txt': '1\n' });
  fs.rmSync(path.join(fx.base, 'Beta'), { recursive: true, force: true });
  await direct(a);
  await recorded(b);
  assert.equal(b.getProjectByName('Beta'), null, 'projeto apagado do disco sai');
  assert.deepEqual(dump(b), dump(a), 'banco cheio: recolher e aplicar = scanAll + detalhamento');
  assert.deepEqual(b.getSetting('last_scan'), { at: NOW });
  console.log('PASS [0025:FR-002] recolher e aplicar da o mesmo banco que a varredura direta');

  // Recolher nao grava nada.
  write(path.join(fx.base, 'Beta'), 'README.md', '# Beta\nVoltou.\n');
  const before = dump(b);
  const pending = await collect(b);
  assert.deepEqual(dump(b), before, 'ate aplicar, o banco fica como estava (AC-4)');

  // O usuario grava entre recolher e aplicar (AC-5).
  const action = b.getAllAlexandreActions().find(x => x.project_name === 'Alfa');
  assert.ok(action, 'fixture tem pendencia');
  assert.equal(b.getProjectByName('Alfa').pipeline_stage, 'validation');
  b.updatePurposeOverride('Alfa', 'proposito escrito durante a varredura');
  b.setActionMark('Alfa', action.fingerprint, 'dismissed');
  const delta = path.join(fx.outside, 'Delta');
  write(delta, 'README.md', '# Delta\n');
  b.addMonitoredPath(delta, 'Delta');
  new ProjectScanner(b, fx.base).scanSingleProject(delta, 'Delta', true);
  const link = { from: 'Alfa', to: 'Gama', kind: 'usa', link_key: linkKey('Alfa', 'usa', 'Gama') };
  b.markLinkWritten(link);
  applyScan(b, pending, { keep: new Set(['Delta']), skipImport: new Set(['Alfa']) });
  const after = b.getProjectByName('Alfa');
  assert.equal(after.purpose, 'proposito escrito durante a varredura', 'proposito continua');
  assert.equal(after.alexandre_pending_count, 0, 'marcacao conta');
  assert.notEqual(after.pipeline_stage, 'validation', 'estagio recalculado com a marcacao de agora');
  assert.ok(b.getAllAlexandreActions({ includeDismissed: true }).some(x => x.fingerprint === action.fingerprint && x.mark === 'dismissed'));
  assert.ok(b.getProjectByName('Delta'), 'registro feito durante a varredura continua');
  assert.ok(b.getProjectByName('Beta'), 'e a varredura entrou');
  const imported = b.db.prepare("SELECT external_links_json FROM production_imports WHERE project_name = 'Alfa'").get();
  assert.match(imported.external_links_json, /Gama/, 'ligacao gravada durante a varredura continua');
  console.log('PASS [0025:AC-5] proposito, marcacao, registro e ligacao feitos no meio continuam');

  // Lista vazia de projetos nunca apaga o resto.
  applyScan(b, { purge: [], snapshotAt: null, projects: [], failures: [] }, { keep: new Set(['Delta']) });
  assert.ok(b.getProjectByName('Alfa'));

  // Erro no meio da aplicacao nao muda nada (AC-4, AC-9).
  commit(alfa, 'alfa anda', { 'a2.txt': '1\n' });
  const broken = await collect(b);
  const untouched = dump(b);
  const original = b.saveRecentCommits.bind(b);
  b.saveRecentCommits = (name, commits) => {
    if (name === 'Gama') throw new Error('disco cheio');
    return original(name, commits);
  };
  assert.throws(() => applyScan(b, broken, { meta: { at: 'novo' } }), /disco cheio/);
  b.saveRecentCommits = original;
  assert.deepEqual(dump(b), untouched, 'nada muda');
  assert.equal(b.db.isTransaction, false);
  console.log('PASS [0025:AC-4] erro no meio da aplicacao nao muda nada');

  // Projeto que falha na leitura perde o grupo: os dados anteriores ficam.
  const message = () => b.getProjectByName('Alfa').last_commit_message;
  const old = message();
  const hung = await collect(b, { gitTimeoutMs: 8000, gitCommand: [process.execPath, fake, path.join(fx.root, 'git.log'), 'Alfa'] });
  assert.ok(!hung.projects.some(p => p.name === 'Alfa'));
  assert.deepEqual(hung.failures.map(f => f.name), ['Alfa']);
  applyScan(b, hung);
  assert.equal(message(), old);
  const skipped = await collect(b, { skip: [{ name: 'Alfa', reason: 'travou' }] });
  assert.deepEqual(skipped.failures, [{ name: 'Alfa', reason: 'travou' }]);
  applyScan(b, skipped);
  assert.equal(message(), old, 'projeto pulado nao e apagado');
  console.log('PASS [0025:AC-8] projeto com falha mantem os dados anteriores');

  // Falha no detalhamento de um projeto nao derruba os outros.
  const scanner = new ProjectScanner(a, fx.base);
  scanner.scanAll();
  const enrich = scanner.enrichProject.bind(scanner);
  const seen = [];
  scanner.enrichProject = project => {
    seen.push(project.name);
    if (project.name === 'Alfa') throw new Error('pasta ilegivel');
    return enrich(project);
  };
  await scanner.enrichWorktrees();
  assert.deepEqual(seen, ['Alfa', 'Gama']);
  assert.deepEqual(scanner.failures, [{ name: 'Alfa', reason: 'pasta ilegivel' }]);
  console.log('PASS [0025:AC-8] falha no detalhamento de um projeto nao derruba os outros');
} finally {
  for (const db of open) db.close();
  fx.dispose();
}
