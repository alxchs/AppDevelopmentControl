// SPEC-0024 (AC-4, AC-8, AC-10, AC-14, AC-15, NFR-003): tela num Chrome sem janela, com repositorios de mentira.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { createServer } from '../../src/server.js';
import { makeFixture, initRepo, commit, git, write } from '../../test/spec24-fixture.mjs';

const out = path.resolve(process.argv[2] || 'evidencia/spec24');
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 8000) => {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await b.eval(`!!(${expr})`)) return; await sleep(50); }
  throw new Error(`tempo esgotado: ${expr}`);
};

const fx = makeFixture();
const main = path.join(fx.base, 'Alfa');
const parallel = path.join(fx.outside, 'Alfa-nova');
let db; let server; let b;
try {
  initRepo(main, { 'README.md': '# Alfa\nProjeto de teste.\n', 'docs/specs/001-um/spec.md': '# Spec Um\n' });
  git(['worktree', 'add', '-q', '-b', 'claude/spec-001-ajuste', parallel], main);
  commit(parallel, 'feat(spec-001): ajuste', { 'docs/specs/002-dois/spec.md': '# Spec Dois da branch\n' });
  write(parallel, 'rascunho.txt', 'nao gravado\n');
  initRepo(path.join(fx.base, 'Beta'), { 'README.md': '# Beta\n' });
  fs.mkdirSync(path.join(fx.base, 'Alfa-velha'));

  db = new AppDb(path.join(fx.root, 'headless.db'));
  const scanner = new ProjectScanner(db, fx.base);
  scanner.scanAll();
  await scanner.enrichWorktrees();
  server = createServer({ db, scanner, allowedRoots: [fx.base] });
  server.keepAliveTimeout = 60000;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const BASE = `http://127.0.0.1:${server.address().port}`;

  b = await launch();
  await b.goto(`${BASE}/`, 3000);
  await until(b, `document.querySelector('.ux-row[data-project="Alfa"] .ux-r-folders')`);
  const row = await b.eval(`document.querySelector('.ux-row[data-project="Alfa"] .ux-r-folders').textContent`);
  assert.match(row, /1 pasta paralela · 1 com alterações não gravadas · última atividade/, 'AC-14');
  assert.equal(await b.eval(`document.querySelectorAll('.ux-row[data-project]').length`), 2, 'AC-1: paralela e sobrando nao viram projeto');
  await b.shot(`${out}/ac14-lista.png`);

  await b.goto(`${BASE}/#/p/Alfa/t/folders`, 2000);
  await until(b, `document.querySelector('.ux-wt-row.worktree')`);
  const text = await b.eval(`document.getElementById('ux-pp-extra').innerText`);
  for (const piece of ['Alfa', 'Alfa-nova', 'claude/spec-001-ajuste', 'criada por claude', 'Spec Um', 'pelo nome da branch', '1 alteração não gravada', '1 commit fora da principal', 'pasta sobrando']) {
    assert.ok(text.includes(piece), `AC-4: falta "${piece}" em:\n${text}`);
  }
  await b.shot(`${out}/ac4-pastas.png`);

  await b.goto(`${BASE}/#/p/Alfa/s/002-dois/spec`, 2000);
  await until(b, `document.getElementById('ux-pp-doc')?.innerText.includes('Spec Dois da branch')`);
  assert.ok((await b.eval(`document.getElementById('ux-pp-list').innerText`)).toLowerCase().includes('só em branch'), 'AC-10');
  await b.shot(`${out}/ac10-so-em-branch.png`);

  await b.goto(`${BASE}/#/p/Beta/t/folders`, 2000);
  await until(b, `document.querySelector('.ux-wt-row.main')`);
  assert.match(await b.eval(`document.getElementById('ux-pp-extra').innerText`), /main[\s\S]*sem spec identificada/, 'AC-8');

  await b.goto(`${BASE}/`, 3000);
  await b.press('k', 'KeyK', 75, 2);
  await until(b, `document.querySelector('.ux-k-input')`);
  await sleep(600);
  await b.eval(`(() => { const el = document.querySelector('.ux-k-input'); el.value = 'claude/spec-001'; el.dispatchEvent(new Event('input', {bubbles:true})); })()`);
  await until(b, `[...document.querySelectorAll('.ux-k-group[aria-label="Projetos"] .ux-k-main')].some(e => e.textContent === 'Alfa')`);
  await b.shot(`${out}/ac15-busca.png`);

  await b.press('Escape', 'Escape', 27);
  await b.viewport(400, 860);
  await b.goto(`${BASE}/#/p/Alfa/t/folders`, 2500);
  await until(b, `document.querySelector('.ux-wt-row')`);
  const overflow = await b.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  assert.ok(overflow <= 0, `400 px sem rolagem lateral (sobram ${overflow}px)`);
  await b.shot(`${out}/ac4-pastas-400px.png`);

  assert.deepEqual(b.logs, [], `erros no console: ${b.logs.join(' | ')}`);
  console.log('PASS spec24-folders (AC-1, AC-4, AC-8, AC-10, AC-14, AC-15, 400 px)');
} finally {
  if (b) await b.close();
  if (server) server.close();
  db?.close();
  fx.dispose();
}
