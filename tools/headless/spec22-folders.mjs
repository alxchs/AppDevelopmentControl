// SPEC-0022 T3 (AC-1b, AC-3, AC-4, AC-6): pastas monitoradas na tela, em Chrome sem janela e pastas de teste.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { createServer } from '../../src/server.js';
import { makeFixture, initRepo } from '../../test/spec24-fixture.mjs';

const out = path.resolve(process.argv[2] || 'docs/specs/022-configurable-base-dir/evidencia');
fs.mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (b, expr, ms = 30000) => {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await b.eval(`!!(${expr})`)) return; await sleep(100); }
  throw new Error(`tempo esgotado: ${expr}\n${await b.eval('document.body.innerText.slice(0, 600)')}`);
};
const row = name => `document.querySelector('.ux-row[data-project="${name}"]')`;
const text = id => `document.getElementById('${id}').innerText`;

const fx = makeFixture();
const second = path.join(fx.outside, 'projetos');
const missing = path.join(fx.outside, 'drive-desligado');
let db; let server; let b;
try {
  initRepo(path.join(fx.base, 'Alfa'), { 'README.md': '# Alfa\nProjeto de teste.\n' });
  initRepo(path.join(second, 'Gama'), { 'README.md': '# Gama\nDa segunda pasta.\n' });
  db = new AppDb(path.join(fx.root, 'headless.db'));
  db.setBaseDirs([fx.base]);
  // %TEMP% fica dentro do AppData: as listas de pastas proibidas sao ficticias, so neste teste.
  const baseDirOpts = { forbiddenSubtreeDirs: [path.join(fx.root, 'Windows')], forbiddenExactDirs: [] };
  server = createServer({ db, scanner: new ProjectScanner(db, null, { baseDirOpts }), searchLinks: async () => ({}) });
  server.keepAliveTimeout = 60000;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await server.runScan();
  b = await launch();
  await b.goto(`http://127.0.0.1:${server.address().port}/`, 1500);
  await until(b, row('Alfa'));
  await b.eval('window.__semRecarregar = true');

  const shots = async (name, theme) => {
    await b.eval(`document.documentElement.setAttribute('data-theme', '${theme}')`);
    for (const [width, height] of [[1440, 900], [400, 860]]) {
      await b.viewport(width, height);
      await sleep(400);
      assert.ok(await b.eval('document.documentElement.scrollWidth <= window.innerWidth'), `${name}: sem rolagem lateral em ${width} px`);
      assert.ok(await b.eval(`(() => { const m = document.getElementById('modal-add-project'); const box = m.firstElementChild;
        return m.classList.contains('hidden') || (box.scrollWidth <= box.clientWidth && box.getBoundingClientRect().height <= window.innerHeight); })()`), `${name}: janela cabe em ${width} px`);
      await b.shot(`${out}/${name}-${width}.png`);
    }
    await b.viewport(1440, 900);
  };
  const add = value => b.eval(`(() => { document.getElementById('base-dirs-input').value = ${JSON.stringify(value)};
    document.getElementById('btn-add-base-dir').click(); })()`);

  await b.eval(`document.getElementById('btn-add-project').click()`);
  await until(b, `document.querySelector('#base-dirs-list li')`);
  assert.ok((await b.eval(text('base-dirs-list'))).includes(fx.base));

  await add(path.join(fx.base, 'Alfa'));
  await until(b, `!document.getElementById('base-dirs-error').classList.contains('hidden')`);
  assert.match(await b.eval(text('base-dirs-error')), /aninhada/i);
  assert.equal(await b.eval(`document.querySelectorAll('#base-dirs-list li').length`), 1, 'AC-4: a lista anterior fica');
  await shots('ac4-recusa', 'ocean');
  console.log('PASS [0022:AC-4] a recusa aparece com o motivo e a lista nao muda');

  await add(second);
  await until(b, `document.querySelectorAll('#base-dirs-list li').length === 2`);
  await until(b, row('Gama'));
  assert.equal(await b.eval('window.__semRecarregar'), true);
  await shots('ac3-duas-pastas', 'linen');
  console.log('PASS [0022:AC-3] pasta adicionada vale na hora, sem recarregar nem reiniciar');

  await b.eval(`document.querySelector('[data-remove-dir=${JSON.stringify(JSON.stringify(second)).slice(1, -1)}]').click()`);
  await until(b, `document.querySelectorAll('#base-dirs-list li').length === 1`);
  await until(b, `!${row('Gama')}`);
  console.log('PASS [0022:AC-3] pasta removida sai da lista de projetos');

  await b.eval(`document.getElementById('modal-add-close').click()`);
  db.setBaseDirs([fx.base, missing]);
  await server.runScan();
  await until(b, `!document.getElementById('scan-notice').hidden`, 25000);
  assert.match(await b.eval(text('scan-notice')), /ausente neste computador/);
  await shots('ac6-ausente', 'ocean');
  await b.eval(`document.getElementById('btn-add-project').click()`);
  await until(b, `document.querySelectorAll('#base-dirs-list li').length === 2`);
  assert.match(await b.eval(text('base-dirs-list')), /ausente neste computador/);
  await shots('ac6-ausente-janela', 'linen');
  console.log('PASS [0022:AC-6] pasta ausente avisada na tela e na janela');
  assert.deepEqual(b.logs.filter(l => !/400 \(Bad Request\)/.test(l)), [], 'sem erro no console');
} finally {
  await b?.close();
  server?.closeAllConnections();
  server?.close();
  await server?.waitForLinkSearch();
  db?.close();
  try { fx.dispose(); } catch { /* um git pode segurar a pasta por instantes */ }
}
