import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';

const root = path.join(os.tmpdir(), 'codex', randomUUID(), 'AppDevelopmentControl');
const base = path.join(root, 'portfolio');
const main = path.join(base, 'AppDevelopmentControl');
const outside = path.join(root, 'outside', 'branch with spaces');
const inside = path.join(base, 'unrelated name');
const missing = path.join(root, 'outside', 'deleted worktree');
const leftover = path.join(base, 'AppDevelopmentControl-old');
const solo = path.join(base, 'Solo');
const soloWorktree = path.join(root, 'outside', 'solo-worktree');
let db;

function git(args, cwd) {
  const result = spawnSync('git', args, {
    cwd, encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_SYSTEM: 'NUL' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

try {
  fs.mkdirSync(main, { recursive: true });
  git(['init', '-b', 'main'], main);
  git(['config', 'user.name', 'Fixture'], main);
  git(['config', 'user.email', 'fixture@example.invalid'], main);
  fs.writeFileSync(path.join(main, 'README.md'), '# Fixture\n');
  git(['add', 'README.md'], main);
  git(['commit', '-m', 'initial'], main);
  git(['worktree', 'add', '-b', 'codex/spec-0024', outside], main);
  git(['worktree', 'add', '-b', 'codex/inside', inside], main);
  git(['worktree', 'add', '-b', 'codex/missing', missing], main);
  fs.rmSync(missing, { recursive: true, force: true });
  fs.mkdirSync(leftover);
  fs.mkdirSync(solo);
  git(['init', '-b', 'main'], solo);
  git(['config', 'user.name', 'Fixture'], solo);
  git(['config', 'user.email', 'fixture@example.invalid'], solo);
  fs.writeFileSync(path.join(solo, 'README.md'), '# Solo\n');
  git(['add', 'README.md'], solo);
  git(['commit', '-m', 'initial'], solo);

  db = new AppDb(path.join(root, 'fixture.db'));
  const scanner = new ProjectScanner(db, base);
  scanner.scanAll();
  assert(db.getProjectByName('AppDevelopmentControl').worktrees.filter(w => w.type === 'worktree').every(w => w.ahead === null), 'NFR-002: scanAll nao calcula historico');
  await scanner.enrichWorktrees();
  const projects = db.getAllProjects();
  assert.deepEqual(projects.map(p => p.name), ['AppDevelopmentControl', 'Solo'], 'AC-1: projetos principais únicos');
  const entries = projects[0].worktrees;
  const key = p => path.resolve(p).replaceAll('/', '\\').toLowerCase();
  assert.equal(entries.filter(w => w.type === 'main').length, 0, 'AC-1: principal fora da tabela de paralelas');
  assert.equal(projects[0].worktrees_count, 2, 'AC-1: só paralelas existentes contam');
  assert.equal(projects[1].worktrees.length, 0, 'AC-1: projeto sem paralelas tem lista vazia');
  assert.equal(projects[1].worktrees_count, 0, 'AC-1: projeto sem paralelas tem contagem zero');
  assert.equal(db.getKpis().totalWorktrees, 2, 'AC-1: KPI não conta principal, sobra nem apagada');
  assert.equal(db.getLinkInputs().projetos.find(p => p.name === 'AppDevelopmentControl')?.worktrees?.length, 2, 'AC-1: vínculos só usam paralelas existentes');
  const linkedPaths = db.getLinkInputs().projetos.find(p => p.name === 'AppDevelopmentControl').worktrees.map(w => path.normalize(w.path));
  assert(!linkedPaths.includes(path.normalize(leftover)) && !linkedPaths.includes(path.normalize(missing)), 'AC-1: diagnósticos fora das raízes de leitura');
  assert.equal(projects[0].changes_total, 1, 'AC-1: historico principal sem multiplicar commits');
  assert.equal(projects[0].specs?.length ?? 0, 0, 'AC-1: worktrees sem specs nao inflacionam total');
  assert.equal(new Set(entries.map(w => key(w.path))).size, entries.length, 'AC-1: caminhos unicos');
  assert(entries.every(w => !w.branch?.startsWith('refs/heads/')), 'AC-3: branch legivel');
  assert(entries.filter(w => w.type === 'worktree').every(w => w.ahead === 0 && w.behind === 0 && w.integration === 'integrated'), `AC-9: pastas sem commits proprios verificadas ${JSON.stringify(entries.map(w => ({ type: w.type, ahead: w.ahead, behind: w.behind, integration: w.integration, head: w.head, comparison_head: w.comparison_head })))}`);
  assert(entries.some(w => key(w.path) === key(outside) && w.creator === 'codex'), 'AC-3: criador codex');
  assert(projects[0].worktrees.some(w => path.normalize(w.path) === path.normalize(outside)), 'AC-2: pasta fora da base ligada pelo Git');
  assert(projects[0].worktrees.some(w => path.normalize(w.path) === path.normalize(inside)), 'AC-2: nome sem vínculo textual ligado pelo Git');
  assert(projects[0].worktrees.some(w => path.normalize(w.path) === path.normalize(leftover) && w.type === 'leftover'), 'AC-12: pasta sobrando vira aviso');
  assert(projects[0].worktrees.some(w => path.normalize(w.path) === path.normalize(missing) && ['gone', 'missing'].includes(w.type)), 'AC-13: pasta apagada registrada no Git');
  fs.writeFileSync(path.join(outside, 'feature.txt'), 'branch only\n');
  git(['add', 'feature.txt'], outside);
  git(['commit', '-m', 'feat: own work'], outside);
  const gitBefore = git(['status', '--porcelain'], outside);
  scanner.scanAll();
  assert.equal(db.getProjectByName('AppDevelopmentControl').worktrees.find(w => key(w.path) === key(outside)).ahead, null, 'NFR-002: historico novo fora do scanAll');
  await scanner.enrichWorktrees();
  const changed = db.getProjectByName('AppDevelopmentControl').worktrees.find(w => key(w.path) === key(outside));
  assert.equal(changed.ahead, 1, 'AC-9: commit fora da principal');
  assert.equal(changed.integration, 'ahead', 'AC-9: conteudo que so existe na branch');
  assert.equal(changed.last_commit_message, 'feat: own work', 'AC-9: ultimo commit');
  assert.equal(changed.last_commit_author, 'Fixture', 'AC-9: autor');
  assert.equal(git(['status', '--porcelain'], outside), gitBefore, 'NFR-001: scan nao modifica worktree');
  scanner.scanAll();
  await scanner.enrichWorktrees();
  assert.equal(db.getProjectByName('AppDevelopmentControl').worktrees.find(w => key(w.path) === key(outside)).ahead, 1, 'AC-9: cache preserva dados');
  git(['worktree', 'add', '-b', 'codex/solo', soloWorktree], solo);
  scanner.scanAll();
  assert.equal(db.getAllProjects().find(p => p.name === 'Solo').worktrees_count, 1, 'AC-1: uma paralela conta uma vez');
  assert.equal(db.getKpis().totalWorktrees, 3, 'AC-1: KPI acompanha uma paralela nova');
  console.log('PASS [0024:AC-1/AC-2/AC-12/AC-13] fixture Git real com pasta fora da base, sobrando e ausente');
} finally {
  db?.close();
  fs.rmSync(root, { recursive: true, force: true });
}
