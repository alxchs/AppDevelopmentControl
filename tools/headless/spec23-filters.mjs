// SPEC-0023: filtros na tela, em Chrome sem janela e banco de teste (projetos sinteticos).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { createServer } from '../../src/server.js';
import { seedDb } from '../perf/fixture-spec23.mjs';

const out = path.resolve(process.argv[2] || 'docs/specs/023-faceted-filters-and-saved-views/evidencia');
fs.mkdirSync(out, { recursive: true });
const tmp = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
fs.mkdirSync(tmp, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let db; let server; let b;

const until = async (expr, ms = 20000) => {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await b.eval(`!!(${expr})`)) return; await sleep(100); }
  throw new Error(`tempo esgotado: ${expr}\n${await b.eval('document.body.innerText.slice(0, 600)')}`);
};
const rows = () => b.eval(`[...document.querySelectorAll('.ux-row[data-project]')].map((r) => r.dataset.project).sort()`);
const count = () => b.eval(`Number(document.getElementById('filtered-count').innerText)`);
const click = (selector) => b.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
const type = (text) => b.eval(`(() => { const i = document.getElementById('search-input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const option = (g, v) => `#filter-panel [data-g="${g}"][data-v="${v}"]`;
const shots = async (name, theme) => {
  await b.eval(`document.documentElement.setAttribute('data-theme', '${theme}')`);
  for (const [width, height] of [[1440, 900], [400, 860]]) {
    await b.viewport(width, height);
    await sleep(400);
    assert.ok(await b.eval('document.documentElement.scrollWidth <= window.innerWidth'), `${name}: sem rolagem lateral em ${width} px`);
    await b.shot(`${out}/${name}-${width}.png`);
  }
  await b.viewport(1440, 900);
};

try {
  db = new AppDb(path.join(tmp, 'telas.db'));
  seedDb(db, 24);
  // "Sincronizar" de teste: nao varre pasta nenhuma; troca a stack de todos os projetos Python.
  let rescans = 0;
  const scanner = {
    scanAll: () => { rescans++; db.db.prepare("UPDATE projects SET stack = 'Node.js' WHERE stack = 'Python'").run(); return db.getAllProjects(); },
    scanSingleProject: () => null
  };
  server = createServer({ db, scanner, searchLinks: async () => ({}) });
  server.keepAliveTimeout = 60000;
  const requests = [];
  server.on('request', (req) => requests.push(req.url));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  b = await launch();
  await b.goto(url, 500);
  await until(`document.querySelectorAll('.ux-row[data-project]').length === 24`);
  const hero = await b.eval(`document.getElementById('ux-hero-title').innerText + document.getElementById('ux-waiting-count').innerText`);
  const loaded = requests.length;

  // AC-11: botoes atuais continuam e marcam o grupo novo
  await click('[data-filter="health-blocked"]');
  const blocked = await rows();
  assert.equal(blocked.length, 4);
  assert.equal(await b.eval(`document.querySelector('[data-filter="health-blocked"]').getAttribute('aria-selected')`), 'true');
  assert.match(await b.eval(`document.getElementById('filter-tags').innerText`), /Saúde: Bloqueados/);
  await click('[data-filter="health-paused"]');
  assert.equal((await rows()).length, 8, '"Pausados" inclui os em risco');
  await click('[data-filter="all"]');
  assert.equal((await rows()).length, 24);
  console.log('PASS [0023:AC-11] botoes atuais viram atalhos');

  // AC-3 e AC-6: painel pelo teclado
  await b.eval(`document.getElementById('btn-filters').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(`!document.getElementById('filter-panel').hidden`);
  const expected = Number(await b.eval(`document.querySelector('${option('sujo', 'sim')} span').innerText`));
  await b.eval(`document.querySelector('${option('sujo', 'sim')}').focus()`);
  await b.press('Enter', 'Enter', 13);
  assert.equal(await count(), expected, 'AC-3: a lista tem o numero que a opcao prometeu');
  assert.equal(await b.eval(`document.activeElement.dataset.v`), 'sim', 'o foco fica na opcao marcada');
  const zero = await b.eval(`(() => { const z = [...document.querySelectorAll('#filter-panel .ux-opt.zero')][0]; return z ? { g: z.dataset.g, v: z.dataset.v, off: z.disabled } : null; })()`);
  assert.ok(zero && !zero.off, 'AC-3: opcao com 0 fica esmaecida e clicavel');
  await shots('ac3-painel', 'ocean');
  await shots('ac3-painel-claro', 'linen');
  await click(option(zero.g, zero.v));
  await until(`!document.getElementById('filter-empty').hidden`);
  await click('#filter-tags .ux-tag-clear');
  assert.equal((await rows()).length, 24, 'AC-6: "Limpar tudo" devolve a lista');
  assert.equal(await b.eval(`document.getElementById('filter-tags').hidden`), true);
  await b.eval(`document.querySelector('${option('stack', 'Python')}').focus()`);
  await b.press('Escape', 'Escape', 27);
  assert.equal(await b.eval(`document.getElementById('filter-panel').hidden`), true, 'Esc fecha o painel');
  assert.equal(await b.eval(`document.activeElement.id`), 'btn-filters');
  console.log('PASS [0023:AC-3][0023:AC-6][0023:NFR-4] painel, contagens, etiquetas e teclado');

  // AC-4 na tela
  await type('stack:.net sujo:sim');
  assert.equal(await b.eval(`document.querySelectorAll('#filter-tags .ux-tag').length`), 2);
  await click('#filter-tags .ux-tag[data-g="sujo"]');
  assert.equal(await b.eval(`document.getElementById('search-input').value`), 'stack:.net', 'tirar a etiqueta tira o trecho do texto');
  await type('foo:bar');
  assert.match(await b.eval(`document.getElementById('filter-warnings').innerText`), /não reconhecido: foo/);
  console.log('PASS [0023:AC-4][0023:AC-5] operadores na tela');

  // AC-10 e AC-12: os cinco modos mostram o mesmo conjunto
  await type('sujo:sim');
  const dirty = await rows();
  await click('#btn-view-table');
  assert.equal(await b.eval(`document.querySelectorAll('#projects-table-body tr').length`), dirty.length);
  await click('#btn-view-pipeline');
  assert.equal(await b.eval(`[...document.querySelectorAll('#pipeline-columns-grid [data-project]')].map((e) => e.dataset.project).filter((v, i, a) => a.indexOf(v) === i).length`), dirty.length);
  await click('#btn-view-radar');
  await until(`document.querySelector('#projects-radar-container figure, #projects-radar-container p')`);
  const radar = await b.eval(`[...document.querySelectorAll('#projects-radar-container .ux-rd-b')].map((e) => e.dataset.project)`);
  assert.ok(radar.every((n) => dirty.includes(n)), 'radar so com os filtrados');
  await click('#btn-view-timeline');
  await until(`document.querySelector('#projects-timeline-container .ux-tl-h')`);
  assert.match(await b.eval(`document.getElementById('projects-timeline-container').innerText`), /Projetos filtrados/i);
  const afterTimeline = requests.filter((u) => u.startsWith('/api/timeline')).length;
  await type('sujo:nao');
  await type('sujo:sim');
  await sleep(300);
  assert.equal(requests.filter((u) => u.startsWith('/api/timeline')).length, afterTimeline, 'NFR-3: filtrar na linha do tempo nao pede de novo');
  assert.equal(await b.eval(`document.getElementById('ux-hero-title').innerText + document.getElementById('ux-waiting-count').innerText`), hero, 'topo continua do portfolio inteiro');
  console.log('PASS [0023:AC-12] cinco modos com o mesmo conjunto');

  await type('zzzqqq');
  for (const view of ['list', 'table', 'pipeline', 'radar', 'timeline']) {
    await click(`#btn-view-${view}`);
    assert.equal(await b.eval(`!document.getElementById('filter-empty').hidden && ['ux-groups','projects-table-container','projects-pipeline-container','projects-radar-container','projects-timeline-container'].every((id) => document.getElementById(id).hidden)`), true, `AC-10 em ${view}`);
  }
  await shots('ac10-vazio', 'ocean');
  await click('#filter-empty button');
  await click('#btn-view-list');
  assert.equal((await rows()).length, 24);
  console.log('PASS [0023:AC-10] lista vazia com "Limpar filtros" em todos os modos');

  const api = requests.slice(loaded).filter((u) => u.startsWith('/api/') && !u.startsWith('/api/status'));
  assert.deepEqual([...new Set(api)], ['/api/timeline'], `NFR-3: so a linha do tempo, ao ser aberta, pede dados (${api.join(', ')})`);
  console.log('PASS [0023:NFR-3] filtrar nao faz pedido ao servidor');

  // AC-14: depois de sincronizar os filtros continuam, mesmo que a opcao tenha sumido
  await click('#btn-filters');
  await click(option('stack', 'Python'));
  assert.ok((await rows()).length > 0);
  await click('#btn-rescan');
  await until(`!document.getElementById('filter-empty').hidden`);
  assert.equal(rescans, 1);
  assert.match(await b.eval(`document.getElementById('filter-tags').innerText`), /Stack: Python/);
  console.log('PASS [0023:AC-14] filtros continuam depois de sincronizar');
  await click('#filter-tags .ux-tag-clear');
  await click('#btn-filters');

  // AC-8 e AC-15: o endereco leva o estado, sobrevive a pagina do projeto e a outra aba
  await type('relatorios');
  await click('[data-filter="tree-dirty"]');
  await click('#btn-view-table');
  await b.eval(`(() => { const s = document.getElementById('sort-select'); s.value = 'name'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const query = await b.eval('location.search');
  assert.match(query, /q=relatorios/);
  assert.match(query, /view=table/);
  assert.match(query, /sort=name/);
  assert.match(query, /f=sujo%3Asim/);
  const shown = await count();
  assert.ok(shown > 0, 'o roteiro precisa de uma lista com itens');
  const state = `[document.getElementById('search-input').value, document.getElementById('sort-select').value,
    document.getElementById('btn-view-table').getAttribute('aria-pressed'), document.getElementById('filtered-count').innerText].join('|')`;
  const before = await b.eval(state);
  for (const page of ['#/p/Projeto%20001', '#/inbox', '#/links']) {
    await b.eval(`location.hash = '${page}'`);
    await sleep(500);
    await b.eval(`location.hash = '#/'`);
    await sleep(500);
    assert.equal(await b.eval(state), before, `AC-15: voltou de ${page}`);
    assert.equal(await b.eval('location.search'), query);
  }
  console.log('PASS [0023:AC-15] pagina do projeto, caixa de entrada e ligacoes mantem os filtros');

  await b.eval('window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }');
  await click('#btn-copy-lan');
  await until('window.__copied');
  assert.ok((await b.eval('window.__copied')).endsWith(`/${query}`), 'AC-8: "Copiar link LAN" leva os filtros');
  await b.goto('about:blank', 200);
  await b.goto(url + query + '&open=Projeto%20001', 800);
  await until(`document.querySelectorAll('#projects-table-body tr [data-project]').length > 0 && Number(document.getElementById('filtered-count').innerText) === ${shown}`);
  assert.equal(await b.eval(state), before, 'AC-8: outra aba restaura a mesma tela');
  assert.match(await b.eval('location.search'), /open=Projeto/, 'o parametro open fica');
  await b.goto('about:blank', 200);
  await b.goto(url + '?f=nada:1&view=xyz&sort=zzz&f=%E0%A4%A', 800);
  await until(`document.querySelectorAll('.ux-row[data-project]').length === 24`);
  console.log('PASS [0023:AC-8] endereco restaura a tela e ignora o que esta corrompido');

  // AC-7: salvar, recarregar, abrir, renomear, excluir
  await type('relatorios');
  await click('[data-filter="health-blocked"]');
  await click('#btn-view-table');
  const saved = await b.eval(state);
  const savedQuery = await b.eval('location.search');
  await click('#btn-views');
  const name = (value) => b.eval(`(() => { document.getElementById('view-name').value = ${JSON.stringify(value)}; document.querySelector('#view-save button[type=submit]').click(); })()`);
  const message = () => b.eval(`document.getElementById('view-message').innerText`);
  await name('  ');
  assert.match(await message(), /Dê um nome/);
  await name('Travados');
  assert.match(await message(), /salva/);
  await name('travados');
  assert.match(await message(), /Já existe/);
  assert.equal(await b.eval(`document.getElementById('btn-view-replace').hidden`), false);
  await b.eval(`document.getElementById('views-panel').scrollIntoView({ block: 'center' })`);
  await shots('ac7-visoes', 'ocean');
  await b.goto('about:blank', 200);
  await b.goto(url, 800);
  await until(`document.querySelectorAll('.ux-row[data-project]').length === 24`);
  await click('#btn-views');
  await click('.ux-view-open');
  assert.equal(await b.eval(state), saved, 'AC-7: a visao restaura filtros, busca, ordem e modo depois de recarregar');
  assert.equal(await b.eval('location.search'), savedQuery);
  await click('[data-rename]');
  await b.eval(`(() => { const i = document.querySelector('.ux-view-rename input'); i.value = 'Impedidos'; i.form.requestSubmit(); })()`);
  assert.equal(await b.eval(`document.querySelector('.ux-view-open').innerText`), 'Impedidos');
  await click('[data-remove]');
  assert.equal(await b.eval(`document.querySelectorAll('.ux-view-open').length`), 0);
  await b.eval(`document.getElementById('view-name').focus()`);
  await b.press('Escape', 'Escape', 27);
  assert.equal(await b.eval(`document.getElementById('views-panel').hidden`), true);
  console.log('PASS [0023:AC-7] visoes salvas');

  // AC-9: o arquivo baixado tem so a lista filtrada, na ordem da tela
  await type('');
  await click('[data-filter="health-blocked"]');
  await click('#btn-view-list');
  await b.eval(`window.__files = []; URL.createObjectURL = (blob) => { window.__blob = blob; return 'blob:teste'; }; URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = function () { window.__files.push({ name: this.download, blob: window.__blob }); };`);
  await click('#btn-export-csv');
  await click('#btn-export-json');
  const files = await b.eval(`Promise.all(window.__files.map(async (f) => ({ name: f.name, bytes: [...new Uint8Array(await f.blob.slice(0, 3).arrayBuffer())], text: await f.blob.text() })))`);
  const onScreen = await b.eval(`[...document.querySelectorAll('.ux-row[data-project]')].map((r) => r.dataset.project)`);
  assert.match(files[0].name, /^projetos-filtrados-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.deepEqual(files[0].bytes, [239, 187, 191], 'CSV com BOM');
  assert.deepEqual(files[0].text.trim().split('\r\n').slice(1).map((l) => l.split(';')[0]), onScreen);
  assert.deepEqual(JSON.parse(files[1].text).map((r) => r.nome), onScreen);
  console.log('PASS [0023:AC-9] exportacao da lista filtrada');

  assert.deepEqual(b.logs, [], 'sem erro no console');
} finally {
  await b?.close();
  server?.closeAllConnections();
  server?.close();
  db?.close();
  try { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); } catch { /* o Chrome pode segurar por instantes */ }
}
