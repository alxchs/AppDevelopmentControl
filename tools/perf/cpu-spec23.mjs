// SPEC-0023 (NFR-2): tempo de CPU da propria aba (nao sofre com a carga de outros processos), main x branch alternados.
// Uso: node tools/perf/cpu-spec23.mjs <raiz-base> <raiz-nova> [--rounds=20]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { seedDb } from './fixture-spec23.mjs';
import { launch } from '../headless/cdp.mjs';

const rounds = Number((process.argv.find(a => a.startsWith('--rounds=')) || '=20').split('=')[1]);
const roots = process.argv.slice(2).filter(a => !a.startsWith('--')).map(r => path.resolve(r));
const tmp = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
fs.mkdirSync(tmp, { recursive: true });
const median = v => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const KEYS = ['TaskDuration', 'ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration'];
const sides = [];
let b;
try {
  for (const [i, root] of roots.entries()) {
    const { AppDb } = await import(pathToFileURL(path.join(root, 'src/db.js')));
    const { createServer } = await import(pathToFileURL(path.join(root, 'src/server.js')));
    const db = new AppDb(path.join(tmp, `lado-${i}.db`));
    seedDb(db);
    const server = createServer({ db, searchLinks: async () => ({}) });
    server.keepAliveTimeout = 60000;
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    sides.push({ root, db, server, url: `http://127.0.0.1:${server.address().port}/`, load: [], chip: [], chip2: [], type: [] });
  }
  b = await launch();
  await b.send('Performance.enable', { timeDomain: 'threadTicks' });
  const read = async () => Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const delta = (a, z) => Object.fromEntries(KEYS.map(k => [k, (z[k] - a[k]) * 1000]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let n = 0; n < rounds; n++) {
    for (const s of n % 2 ? [...sides].reverse() : sides) {
      await b.goto('about:blank', 200);
      const start = await read();
      await b.goto(s.url, 0);
      for (let i = 0; i < 300 && !(await b.eval(`document.querySelectorAll('.ux-row[data-project]').length >= 200`).catch(() => false)); i++) await sleep(50);
      await sleep(600);
      const loaded = await read();
      s.load.push(delta(start, loaded));
      await b.eval(`(() => { document.querySelector('[data-filter="health-blocked"]').click(); document.body.offsetHeight; })()`);
      await sleep(300);
      const clicked = await read();
      s.chip.push(delta(loaded, clicked));
      await b.eval(`document.querySelector('[data-filter="all"]').click()`);
      await sleep(400);
      // Segundo clique no mesmo filtro: separa o custo de primeira vez do custo de todo clique.
      const again = await read();
      await b.eval(`(() => { document.querySelector('[data-filter="health-blocked"]').click(); document.body.offsetHeight; })()`);
      await sleep(300);
      s.chip2.push(delta(again, await read()));
      await b.eval(`document.querySelector('[data-filter="all"]').click()`);
      await sleep(400);
      const before = await read();
      await b.eval(`(() => { const i = document.getElementById('search-input'); i.value = 'sincroniza'; i.dispatchEvent(new Event('input', { bubbles: true })); document.body.offsetHeight; })()`);
      await sleep(400);
      s.type.push(delta(before, await read()));
    }
  }
  for (const s of sides) {
    console.log(s.root);
    for (const [label, v] of [['carga', s.load], ['primeiro clique num filtro', s.chip], ['clique seguinte', s.chip2], ['palavra na busca', s.type]]) {
      console.log(`  ${label}: ${KEYS.map(k => `${k.replace('Duration', '')} ${median(v.map(x => x[k])).toFixed(1)}`).join(' · ')} ms`);
    }
  }
} finally {
  await b?.close();
  for (const s of sides) { s.server.closeAllConnections(); s.server.close(); s.db.close(); }
  try { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); } catch { /* o Chrome pode segurar por instantes */ }
}
