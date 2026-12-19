// SPEC-0025 T2 (FR-005, FR-007): limite de tempo do git por projeto.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { GitBudget, gitSync, gitAsync, projectTimeoutMs, hideGitWindow } from '../src/git-run.js';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { makeFixture, initRepo, commit, git, samePath } from './spec24-fixture.mjs';

const fake = fileURLToPath(new URL('./spec25-fakegit.mjs', import.meta.url));
const fx = makeFixture();
const log = path.join(fx.root, 'git.log');
const fakeGit = rule => [process.execPath, fake, log, rule];
const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map(JSON.parse) : []);
const callsIn = folder => calls().filter(c => path.basename(c.cwd) === folder);
let db;

try {
  assert.equal(projectTimeoutMs({}), 60_000, 'limite padrao: 60 s por projeto');
  assert.equal(projectTimeoutMs({ ADC_PROJECT_TIMEOUT_MS: '1500' }), 1500);
  assert.equal(projectTimeoutMs({ ADC_PROJECT_TIMEOUT_MS: 'x' }), 60_000);

  assert.equal(hideGitWindow({}), true, 'FR-007: por padrao cada chamada se oculta');
  assert.equal(hideGitWindow({ ADC_SHARED_CONSOLE: '1' }), false);
  assert.match(fs.readFileSync(new URL('../start-silent.ps1', import.meta.url), 'utf8'), /ADC_SHARED_CONSOLE = '1'/);

  const [exe] = new GitBudget().command;
  assert.ok(!/[\\/]cmd[\\/]git(\.exe)?$/i.test(exe), `o limite encerra o git de verdade, nao o atalho: ${exe}`);
  assert.match(gitSync(['--version'], fx.root), /^git version/);

  for (const [label, run] of [['sincrono', gitSync], ['assincrono', gitAsync]]) {
    fs.rmSync(log, { force: true });
    const budget = new GitBudget(700, fakeGit(path.basename(fx.root)));
    const start = performance.now();
    assert.equal(await run(['status'], fx.root, budget), null, `${label}: comando que nao termina devolve null`);
    assert.ok(performance.now() - start < 10_000, `${label}: cortado no limite`);
    assert.equal(budget.expired, true, `${label}: orcamento estourado`);
    assert.equal(await run(['status'], fx.root, budget), null);
    assert.equal(calls().length, 1, `${label}: nenhuma chamada nova depois de estourar`);
  }
  console.log('PASS [0025:FR-005] comando que nao termina e cortado e nada mais e chamado');

  const alfa = path.join(fx.base, 'Alfa');
  const preso = path.join(fx.base, 'Preso');
  const paralela = path.join(fx.outside, 'paralela');
  initRepo(alfa);
  initRepo(preso);
  git(['worktree', 'add', '-q', '-b', 'claude/paralela', paralela], preso);
  commit(paralela, 'feat: na paralela', { 'p.txt': 'p\n' });
  db = new AppDb(path.join(fx.root, 'app.db'));
  const before = new ProjectScanner(db, fx.base);
  before.scanAll();
  await before.enrichWorktrees();
  const message = name => db.getProjectByName(name).last_commit_message;
  const folder = () => db.getProjectByName('Preso').worktrees.find(w => samePath(w.path, paralela));
  assert.equal(folder().ahead, 1);

  commit(alfa, 'alfa anda', { 'a.txt': '1\n' });
  commit(preso, 'preso anda', { 'b.txt': '1\n' });
  fs.rmSync(log, { force: true });
  const stuck = new ProjectScanner(db, fx.base, { gitTimeoutMs: 8000, gitCommand: fakeGit('Preso') });
  const results = stuck.scanAll();
  assert.deepEqual(results.map(p => p.name), ['Alfa'], 'o projeto preso fica fora do resultado');
  assert.equal(message('Alfa'), 'alfa anda', 'os outros sao atualizados');
  assert.equal(message('Preso'), 'initial', 'o preso mantem os dados anteriores');
  assert.equal(folder().ahead, 1, 'e o detalhe das pastas dele');
  assert.equal(stuck.failures.length, 1);
  assert.equal(stuck.failures[0].name, 'Preso');
  assert.match(stuck.failures[0].reason, /limite de 8 s/);
  assert.equal(callsIn('Preso').length, 1, 'nenhuma chamada nova para o projeto');
  await stuck.enrichWorktrees();
  assert.equal(callsIn('Preso').length, 1, 'nem no detalhamento');
  console.log('PASS [0025:AC-8] projeto preso vira falha, os outros atualizam');

  // Estouro so no detalhamento: nada do detalhamento desse projeto entra.
  commit(paralela, 'feat: segundo', { 'p2.txt': 'p\n' });
  git(['switch', '-q', '-c', 'claude/principal'], preso);
  fs.rmSync(log, { force: true });
  const late = new ProjectScanner(db, fx.base, { gitTimeoutMs: 8000, gitCommand: fakeGit('paralela|rev-list') });
  late.scanAll();
  assert.equal(late.failures.length, 0);
  await late.enrichWorktrees();
  assert.deepEqual(late.failures.map(f => f.name), ['Preso']);
  assert.equal(db.getProjectByName('Preso').main_branch, 'main', 'a pasta principal tambem nao e gravada pela metade');
  console.log('PASS [0025:FR-005] estouro no detalhamento nao grava dado parcial');
} finally {
  db?.close();
  fx.dispose();
}
