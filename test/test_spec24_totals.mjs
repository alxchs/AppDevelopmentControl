// SPEC-0024 T4: specs e pendencias das pastas paralelas sem repetir (AC-3, AC-10, AC-11).
import assert from 'node:assert/strict';
import path from 'node:path';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { listProjectSpecs, readSpecDoc } from '../src/spec-reader.js';
import { makeFixture, initRepo, commit, git, write, samePath } from './spec24-fixture.mjs';

const fx = makeFixture();
const main = path.join(fx.base, 'Alfa');
const dir = name => path.join(fx.outside, name);
const index = (total, points) => '```json\n' + JSON.stringify({ metricas: { total_specs: total, total_pontos: points, finalizadas: { quantidade: 0, pontos: 0 } } }) + '\n```\n';
const TOTALS = ['total_specs', 'done_specs', 'total_points', 'done_points', 'changes_total', 'alexandre_pending_count'];
let db;

try {
  initRepo(main, {
    'docs/specs/SPECS.md': index(1, 3),
    'docs/specs/001-alfa/spec.md': '# Spec Um\n',
    'docs/specs/001-alfa/tasks.md': '- [ ] fazer\n',
    'FILA.md': '- [BLOQUEADO] Q1 aguarda Alexandre\n'
  });
  db = new AppDb(path.join(fx.root, 'totals.db'));
  const scanner = new ProjectScanner(db, fx.base);
  scanner.scanAll();
  const alone = db.getProjectByName('Alfa');

  // Parada no tempo: guarda o bloqueio antigo, que a principal ja resolveu.
  git(['worktree', 'add', '-q', '-b', 'claude/parada', dir('parada')], main);
  commit(main, 'resolve o bloqueio', { 'FILA.md': 'nada pendente\n' });
  scanner.scanAll();
  assert.equal(db.getProjectByName('Alfa').alexandre_pending_count, 0, 'AC-11: arquivo que a pasta nao mudou nao vira pendencia');
  const base = db.getProjectByName('Alfa');
  assert.equal(base.total_specs, alone.total_specs, 'AC-3: specs');

  for (const name of ['nova', 'gemea', 'rascunho']) git(['worktree', 'add', '-q', '-b', `claude/${name}`, dir(name)], main);
  for (const name of ['nova', 'gemea']) {
    commit(dir(name), 'feat: nova', {
      'docs/specs/SPECS.md': index(9, 40),
      'docs/specs/002-nova/spec.md': '# Spec da Branch\n',
      'docs/specs/002-nova/tasks.md': '- [ ] a\n',
      'FILA.md': '- [BLOQUEADO] Q2 aguarda Alexandre\n'
    });
  }
  write(dir('rascunho'), 'docs/specs/003-rascunho/spec.md', '# Rascunho sem commit\n');
  scanner.scanAll();
  const after = db.getProjectByName('Alfa');

  for (const key of TOTALS.filter(k => k !== 'alexandre_pending_count' && k !== 'changes_total')) assert.equal(after[key], base[key], `AC-3: ${key}`);
  assert.equal(after.changes_total, base.changes_total, 'AC-3: commits');
  assert.deepEqual(after.specs.map(s => s.spec_id).sort(), base.specs.map(s => s.spec_id).sort(), 'AC-10: spec so da branch fora das specs do projeto');
  console.log('PASS [0024:AC-3] totais iguais aos de um projeto sem paralelas');

  assert.equal(after.alexandre_pending_count, 1, 'AC-11: o mesmo texto em duas pastas conta uma vez');
  console.log('PASS [0024:AC-11] so o arquivo mudado vira pendencia, uma vez');

  const list = listProjectSpecs(db, 'Alfa');
  assert.deepEqual(list.specs.map(s => s.id), base.specs.map(s => s.spec_id), 'AC-10: fora dos grupos e dos totais');
  const only = Object.fromEntries(list.branch_only.map(s => [s.id, s]));
  assert.deepEqual(Object.keys(only).sort(), ['002-nova', '003-rascunho'], 'AC-10: marcadas, inclusive a sem commit');
  assert.deepEqual(only['002-nova'].branches.sort(), ['claude/gemea', 'claude/nova'], 'AC-10: so em <branch>');
  assert.equal(only['002-nova'].title, 'Spec da Branch', 'AC-10: titulo');
  assert.match(readSpecDoc(db, 'Alfa', '003-rascunho', 'spec').content, /Rascunho sem commit/, 'AC-10: documento lido na pasta de origem');
  console.log('PASS [0024:AC-10] spec so da branch aparece marcada e nao soma');

  // Principal sem indice: o da paralela ainda vale (D-006) e uma pasta monitorada que e paralela nao vira projeto.
  db.addMonitoredPath(dir('nova'), 'nova-monitorada');
  assert.equal(scanner.scanAll().length, 1, 'AC-1: caminho monitorado que e paralela entra no principal');
  console.log('PASS [0024:AC-1] pasta monitorada paralela nao vira projeto');
  assert.ok(db.getProjectByName('Alfa').worktrees.some(w => samePath(w.path, dir('nova'))));
} finally {
  db?.close();
  fx.dispose();
}
