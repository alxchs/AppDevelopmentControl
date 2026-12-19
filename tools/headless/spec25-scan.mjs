// SPEC-0025 (AC-3, AC-6, AC-7, AC-8): tela num Chrome sem janela, com repositorios de mentira e git lento.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { createServer } from '../../src/server.js';
import { makeFixture, initRepo, commit } from '../../test/spec24-fixture.mjs';

const out = path.resolve(process.argv[2] || 'evidencia/spec25');
fs.mkdirSync(out, { recursive: true });
const fake = fileURLToPath(new URL('../../test/spec25-fakegit.mjs', import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (b, expr, ms = 30000) => {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await b.eval(`!!(${expr})`)) return; await sleep(100); }
  throw new Error(`tempo esgotado: ${expr}\n${await b.eval('document.body.innerText.slice(0, 600)')}`);
};
const pill = `document.getElementById('scan-status-pill').textContent`;
const shots = async (b, name) => {
  for (const [width, height] of [[1440, 900], [400, 860]]) {
    await b.viewport(width, height);
    await sleep(400);
    assert.ok(await b.eval('document.documentElement.scrollWidth <= window.innerWidth'), `${name}: sem rolagem lateral em ${width} px`);
    assert.ok(await b.eval(`document.getElementById('scan-status-pill').getBoundingClientRect().width > 0`), `AC-3: situacao visivel em ${width} px (${name})`);
    await b.shot(`${out}/${name}-${width}.png`);
  }
  await b.viewport(1440, 900);
};

const fx = makeFixture();
const alfa = path.join(fx.base, 'Alfa');
let db; let server; let b;
try {
  initRepo(alfa, { 'README.md': '# Alfa\nProjeto de teste.\n' });
  initRepo(path.join(fx.base, 'Beta'), { 'README.md': '# Beta\nOutro projeto.\n' });
  db = new AppDb(path.join(fx.root, 'headless.db'));
  const scanner = new ProjectScanner(db, fx.base);
  const slow = rule => [process.execPath, fake, path.join(fx.root, 'git.log'), rule];
  server = createServer({ db, scanner, allowedRoots: [fx.base], searchLinks: async () => ({}) });
  server.keepAliveTimeout = 60000;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  b = await launch();

  // AC-7: primeira vez, sem dados.
  scanner.gitCommand = slow('Beta|--reverse|9000');
  const first = server.runScan();
  await b.goto(`${BASE}/`, 1500);
  await until(b, `${pill}.startsWith('Primeira sincronização em andamento')`, 5000);
  assert.match(await b.eval(`document.getElementById('ux-hero-title').textContent`), /Primeira sincronização em andamento/);
  assert.ok(!(await b.eval('document.body.innerText')).includes('Nenhum projeto corresponde'), 'AC-7: nao diz "nenhum projeto"');
  await b.eval('window.__semRecarregar = true');
  await shots(b, 'ac7-primeira');
  await first;
  await until(b, `document.querySelector('.ux-row[data-project="Alfa"]') && ${pill}.startsWith('Atualizado')`);
  assert.equal(await b.eval('window.__semRecarregar'), true, 'AC-3: a lista aparece sem recarregar a pagina');
  console.log('PASS [0025:AC-7] primeira sincronizacao na tela, e a lista entra sozinha');

  // AC-3 e AC-6: varredura em andamento.
  commit(alfa, 'feat: entrou na segunda', { 'a.txt': '1\n' });
  scanner.gitCommand = slow('Beta|--reverse|20000');
  const second = server.runScan();
  await until(b, `/^Sincronizando há \\d+ s · dados de \\d\\d\\/\\d\\d \\d\\d:\\d\\d$/.test(${pill})`, 18000);
  await b.eval(`document.getElementById('btn-rescan').click()`);
  await until(b, `document.body.innerText.includes('Já há uma sincronização em andamento')`, 5000);
  assert.ok(!(await b.eval('document.body.innerText')).includes('Sincronização concluída'), 'AC-6: nada de concluida antes da hora');
  assert.equal(await b.eval(`document.getElementById('btn-rescan').disabled`), false);
  await shots(b, 'ac3-sincronizando');
  await second;
  await until(b, `document.body.innerText.includes('Sincronização concluída: 2 projetos.')`, 10000);
  await until(b, `${pill}.startsWith('Atualizado')`);
  assert.equal(await b.eval('window.__semRecarregar'), true);
  console.log('PASS [0025:AC-3][AC-6] sincronizando com tempo e data; aviso no fim');

  // AC-8: um projeto preso.
  scanner.gitCommand = slow('Beta');
  scanner.gitTimeoutMs = 5000;
  await server.runScan();
  await until(b, `!document.getElementById('scan-notice').hidden`, 20000);
  assert.match(await b.eval(`document.getElementById('scan-notice').innerText`), /Beta: o git não respondeu no limite de 5 s/);
  assert.match(await b.eval(pill), /1 projeto com falha/);
  assert.equal(await b.eval(`!!document.querySelector('.ux-row[data-project="Beta"]')`), true, 'o projeto continua na lista');
  await shots(b, 'ac8-falha');
  console.log('PASS [0025:AC-8] a tela diz qual projeto falhou e por que');
  assert.deepEqual(b.logs, [], 'sem erro no console');
} finally {
  await b?.close();
  server?.close();
  server?.closeAllConnections();
  await server?.waitForLinkSearch();
  db?.close();
  try { fx.dispose(); } catch { /* um git encerrado pode segurar a pasta por instantes */ }
}
