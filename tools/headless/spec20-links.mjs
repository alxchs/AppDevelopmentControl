import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { createServer } from '../../src/server.js';

const out = process.argv[2] || path.resolve('evidencia/spec20');
fs.mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 6000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await b.eval(`!!(${expr})`)) return true;
    await sleep(40);
  }
  return false;
};
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));

const guid = crypto.randomUUID();
const tmpRoot = path.join(os.tmpdir(), 'agy', guid, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpRoot, 'repos');
fs.mkdirSync(reposRoot, { recursive: true });

const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function initProj(name, projectId) {
  const dir = path.join(reposRoot, name);
  fs.mkdirSync(path.join(dir, 'docs', 'production'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\nProjeto de teste.\n`);
  const ctrl = {
    schema_version: '2.0',
    project: { project_id: projectId, name, updated_at: '2026-12-07T12:00:00-03:00' },
    summary: { total_specs: 0, total_points: 0, completed_specs: 0, completed_points: 0 },
    specs: [],
    dependencies: [],
    alerts: [],
    audit: { last_reconciled_at: '2026-12-07T12:00:00-03:00' },
  };
  fs.writeFileSync(path.join(dir, 'docs', 'production', 'production-control.json'), JSON.stringify(ctrl, null, 2) + '\n');
  execFileSync('git', ['init'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['add', '.'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, env: gitEnv, windowsHide: true });
}

let db = null;
let server = null;
let b = null;

try {
  initProj('Alfa', 'PRJ-alfa');
  initProj('Beta', 'PRJ-beta');
  initProj('Gama', 'PRJ-gama');

  db = new AppDb(path.join(tmpRoot, 'headless.db'));
  const scanner = new ProjectScanner(db, reposRoot);
  scanner.scanAll();

  server = createServer({ db, scanner, allowedRoots: [reposRoot] });
  server.keepAliveTimeout = 60000;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const BASE = `http://127.0.0.1:${port}`;

  b = await launch();
  const R = {};

  // AC-28: estado vazio em #/links
  await b.goto(BASE + '/#/links', 4000);
  await until(b, `document.querySelector('.ux-lk-empty')`);
  await sleep(150);
  R.ac28 = await J(b, `{
    emptyText: document.querySelector('.ux-lk-empty')?.innerText.trim(),
    hasBannerError: !!document.querySelector('.ux-lk-banner-danger')
  }`);
  assert.ok(R.ac28.emptyText.includes('opcional'), 'AC-28: aviso opcional no estado vazio');
  assert.equal(R.ac28.hasBannerError, false);
  await b.shot(`${out}/ac28-vazio.png`);

  // AC-1 a AC-6, AC-29, NFR-003: abrir assistente, teclado, Esc cancela sem gravar
  await b.eval(`document.querySelector('[data-action="open-wizard"]').click()`);
  await until(b, `document.querySelector('#ux-links-dialog:not([hidden])')`);
  R.ac1_open = await b.eval(`document.getElementById('ux-lk-dlg-title')?.textContent`);
  // Esc fecha sem gravar
  await b.press('Escape', 'Escape', 27);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);
  R.ac6_esc = await b.eval(`document.querySelector('#ux-links-dialog').hidden`);
  assert.equal(R.ac6_esc, true);

  // Reabrir e percorrer os 3 passos
  await b.eval(`document.querySelector('[data-action="open-wizard"]').click()`);
  await until(b, `document.querySelector('#ux-lk-filter')`);
  await b.eval(`(() => { const el = document.querySelector('#ux-lk-filter'); el.value = 'Bta'; el.dispatchEvent(new Event('input', {bubbles:true})); })()`); // filtro aproximado (AC-2)
  await sleep(100);
  R.ac2_candidates = await J(b, `[...document.querySelectorAll('.ux-lk-pick-item')].map(e=>e.dataset.pick)`);
  assert.ok(R.ac2_candidates.includes('Beta'));
  await b.eval(`document.querySelector('.ux-lk-pick-item[data-pick="Beta"]').click()`);
  await until(b, `document.querySelector('input[name="ux-lk-kind"]')`);
  R.ac3_kinds = await J(b, `[...document.querySelectorAll('input[name="ux-lk-kind"]')].map(e=>e.value)`);
  assert.deepEqual(R.ac3_kinds, ['depends_on', 'derived_from', 'part_of', 'related']);
  await b.eval(`document.querySelector('input[name="ux-lk-strength"][value="hard"]').click()`);
  await b.eval(`document.querySelector('[data-wiz="next3"]').click()`);
  await until(b, `document.querySelector('[data-wiz="preview-write"]')`);
  await b.eval(`document.querySelector('[data-wiz="preview-write"]').click()`);
  await until(b, `document.querySelector('[data-wiz="confirm-write"]')`);
  await sleep(100);
  await b.shot(`${out}/ac5-assistente.png`);
  R.ac7_preview = await b.eval(`document.querySelector('.ux-lk-preview')?.textContent`);
  assert.ok(R.ac7_preview.includes('Beta'));

  // AC-8, AC-10: Gravar no projeto e ver awaiting_commit + Desfazer
  await b.eval(`document.querySelector('[data-wiz="confirm-write"]').click()`);
  await until(b, `document.querySelector('[data-wiz="undo"]')`);
  R.ac10_written = await b.eval(`document.querySelector('.ux-lk-banner-warn')?.innerText`);
  assert.ok(R.ac10_written.includes('aguardando commit'));
  await b.eval(`document.querySelector('[data-wiz="close"]').click()`);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);

  // Criar rascunho de Beta -> Gama (AC-12)
  await b.eval(`fetch('/api/links', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({from:'Beta', to:'Gama', kind:'part_of'})})`);
  await sleep(150);

  // AC-17 a AC-20: Mapa em #/links
  await b.eval(`location.reload()`);
  await until(b, `document.querySelectorAll('.ux-lk-node').length >= 3`);
  await sleep(200);
  R.ac17_map = await J(b, `{
    nodes: document.querySelectorAll('.ux-lk-node').length,
    edges: document.querySelectorAll('.ux-lk-edge').length,
    foot: document.querySelector('.ux-dm-foot')?.textContent,
    draftBanner: document.querySelector('.ux-lk-banner-warn')?.innerText
  }`);
  assert.ok(R.ac17_map.nodes >= 3);
  assert.ok(R.ac17_map.edges >= 2);
  await b.shot(`${out}/ac17-mapa.png`);

  // Tema claro linen e verificação sem vermelho
  await b.eval(`localStorage.setItem('adc-theme','linen'); document.documentElement.dataset.theme='linen';`);
  await sleep(150);
  await b.shot(`${out}/ac17-mapa-linen.png`);
  R.noRed = await b.eval(`(() => {
    const els = [...document.querySelectorAll('.ux-lk-edge, .ux-lk-box, .ux-lk-badge, .ux-lk-banner')];
    for (const el of els) {
      const cs = getComputedStyle(el);
      for (const prop of [cs.stroke, cs.color, cs.borderColor]) {
        const m = prop && prop.match(/rgb\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
        if (m && +m[1] > 180 && +m[2] < 80 && +m[3] < 80) return 'RED:' + prop;
      }
    }
    return 'OK';
  })()`);
  assert.equal(R.noRed, 'OK', 'nenhum vermelho permitido');

  // AC-20, AC-21: clicar na caixa Alfa -> abre #/p/Alfa e aba Ligações
  await b.eval(`document.querySelector('.ux-lk-node[data-project="Alfa"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))`);
  await until(b, `document.querySelector('.ux-pp-tab[data-pp-tab="links"]')`);
  await b.eval(`document.querySelector('.ux-pp-tab[data-pp-tab="links"]').click()`);
  await until(b, `document.querySelector('.ux-lk-group')`);
  await sleep(150);
  await b.shot(`${out}/ac21-aba-projeto.png`);
  R.ac21_tab = await b.eval(`document.querySelector('#ux-pp-extra')?.textContent`);
  assert.ok(R.ac21_tab.includes('Depende de') && R.ac21_tab.includes('Beta'), R.ac21_tab);

  // AC-30, AC-31: Manual na tela
  await b.goto(BASE + '/#/links/manual', 4000);
  await until(b, `document.querySelector('.ux-lk-manual h2')`);
  await sleep(150);
  await b.shot(`${out}/ac30-manual.png`);
  R.ac30_headings = await J(b, `[...document.querySelectorAll('.ux-lk-manual h2')].map(h=>h.textContent)`);
  assert.equal(R.ac30_headings.length, 8); // 7 da SPEC-0020 + Sugestões (SPEC-0021)

  // AC-32: Ctrl+K acha Ligar projetos e Manual de ligações
  await b.goto(BASE + '/', 4000);
  await until(b, `document.getElementById('btn-search')`);
  await b.eval(`document.getElementById('btn-search').click()`);
  await until(b, `document.querySelector('.ux-k-input, input[type="search"]')`);
  await b.eval(`(() => { const el = document.querySelector('.ux-k-input, input[type="search"]'); el.value = 'ligar'; el.dispatchEvent(new Event('input', {bubbles:true})); })()`);
  await sleep(150);
  R.ac32_palette = await b.eval(`document.body.innerText.includes('Ligar projetos') && document.body.innerText.includes('Manual de ligações')`);
  assert.equal(R.ac32_palette, true);
  await b.press('Escape', 'Escape', 27);

  // 400 px: sem rolagem lateral da página
  await b.viewport(400, 860);
  await b.goto(BASE + '/#/links', 4000);
  await until(b, `document.querySelector('.ux-lk-node')`);
  await sleep(200);
  R.narrow = await J(b, `{ pageScroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }`);
  assert.ok(R.narrow.pageScroll <= 405, `rolagem lateral em 400px: ${R.narrow.pageScroll}`);
  await b.shot(`${out}/ac17-400.png`);

  R.logs = b.logs;
  fs.writeFileSync(path.join(out, 'headless-links.json'), JSON.stringify(R, null, 2));
  console.log('PASS SPEC-0020 headless completo! Relatorio em:', path.join(out, 'headless-links.json'));
} finally {
  if (b) { try { await b.close(); } catch {} }
  if (server) { try { await new Promise((resolve) => server.close(resolve)); } catch {} }
  if (db) { try { db.close(); } catch {} }
  try { fs.rmSync(path.join(os.tmpdir(), 'agy', guid), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}
