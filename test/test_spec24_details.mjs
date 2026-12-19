// SPEC-0024 T2: dados por pasta (AC-9, NFR-001) e banco antigo do painel em uso.
import assert from 'node:assert/strict';
import path from 'node:path';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { makeFixture, initRepo, commit, git, samePath } from './spec24-fixture.mjs';

const fx = makeFixture();
const main = path.join(fx.base, 'Alfa');
const squashed = path.join(fx.outside, 'squashed');
const pending = path.join(fx.outside, 'pending');
let db;
const folder = dir => db.getProjectByName('Alfa').worktrees.find(w => samePath(w.path, dir));

try {
  initRepo(main);
  git(['worktree', 'add', '-q', '-b', 'claude/squashed', squashed], main);
  git(['worktree', 'add', '-q', '-b', 'claude/pending', pending], main);
  commit(squashed, 'feat: igual na principal', { 'a.txt': 'mesmo\n' });
  commit(pending, 'feat: so aqui', { 'b.txt': 'so na branch\n' });
  commit(main, 'squash da outra branch', { 'a.txt': 'mesmo\n' });

  // Banco como o do painel em uso: user_version 3 e sem as colunas novas.
  const dbFile = path.join(fx.root, 'old.db');
  db = new AppDb(dbFile);
  const have = new Set(db.db.prepare('PRAGMA table_info(project_worktrees)').all().map(c => c.name));
  for (const col of ['comparison_head', 'status_hash']) if (have.has(col)) db.db.exec(`ALTER TABLE project_worktrees DROP COLUMN ${col}`);
  db.db.exec('PRAGMA user_version = 3');
  db.close();
  db = new AppDb(dbFile);

  const scanner = new ProjectScanner(db, fx.base);
  assert.equal(scanner.scanAll().length, 1, 'banco antigo: o projeto com paralelas e gravado');
  assert.equal(db.getProjectByName('Alfa')?.worktrees.length, 2, 'banco antigo: as duas pastas sao gravadas');
  await scanner.enrichWorktrees();
  console.log('PASS [0024] banco antigo (user_version 3) ganha as colunas novas');

  assert.equal(folder(squashed).ahead, 1, 'AC-9: commit fora da principal');
  assert.equal(folder(squashed).integration, 'integrated', 'AC-9: conteudo igual na principal (squash)');
  assert.equal(folder(pending).integration, 'ahead', 'AC-9: conteudo que so existe na branch');
  assert.equal(folder(pending).last_commit_message, 'feat: so aqui', 'AC-9: ultimo commit');
  console.log('PASS [0024:AC-9] "conteudo ja na principal" so quando verificado');

  // origin/main na frente da main local: e com ela que se compara.
  git(['update-ref', 'refs/remotes/origin/main', git(['rev-parse', 'claude/pending'], main)], main);
  scanner.scanAll();
  await scanner.enrichWorktrees();
  assert.equal(folder(pending).ahead, 0, 'AC-9: compara com origin/main quando existe');
  assert.equal(folder(pending).integration, 'integrated', 'AC-9: ja esta na principal remota');
  console.log('PASS [0024:AC-9] compara com a principal remota quando existe');

  assert.equal(git(['status', '--porcelain'], pending), '', 'NFR-001: pasta monitorada intacta');
} finally {
  db?.close();
  fx.dispose();
}
