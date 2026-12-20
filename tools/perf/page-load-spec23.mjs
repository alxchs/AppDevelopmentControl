// SPEC-0023 (NFR-2): tempo ate a lista aparecer com 200 projetos, em Chrome sem janela.
// Uso: node tools/perf/page-load-spec23.mjs <raiz-base> [raiz-nova] [--rounds=5]
// Com duas raizes, cada rodada mede as duas, invertendo a ordem (base/nova, nova/base...). Use rodadas pares.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { seedDb } from './fixture-spec23.mjs';
import { launch } from '../headless/cdp.mjs';

const rounds = Number((process.argv.find(a => a.startsWith('--rounds=')) || '=5').split('=')[1]);
const roots = process.argv.slice(2).filter(a => !a.startsWith('--')).map(r => path.resolve(r));
if (!roots.length) roots.push(process.cwd());
const tmp = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
fs.mkdirSync(tmp, { recursive: true });
const at = (v, q) => [...v].sort((a, b) => a - b)[Math.floor(v.length * q)];
const median = v => at(v, 0.5);
const sides = [];
let b;
try {
  for (const [i, root] of roots.entries()) {
    const load = f => import(pathToFileURL(path.join(root, f)));
    const { AppDb } = await load('src/db.js');
    const { createServer } = await load('src/server.js');
    const db = new AppDb(path.join(tmp, `lado-${i}.db`));
    seedDb(db);
    const server = createServer({ db, searchLinks: async () => ({}) });
    server.keepAliveTimeout = 60000;
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    sides.push({ root, db, server, url: `http://127.0.0.1:${server.address().port}/`, load: [], scripts: [], chip: [], type: [], found: new Set() });
  }
  b = await launch();
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    new MutationObserver((_, o) => { if (document.querySelectorAll('.ux-row[data-project]').length >= 200) { window.__listAt = performance.now(); o.disconnect(); } })
      .observe(document, { childList: true, subtree: true });` });
  for (let n = 0; n < rounds; n++) {
    // A ordem se inverte a cada rodada: quem e medido em segundo lugar tem vies (medido em 20/12/2026).
    for (const s of n % 2 ? [...sides].reverse() : sides) {
      await b.goto('about:blank', 100);
      await b.goto(s.url, 0);
      let at = null;
      for (let i = 0; i < 300 && !at; i++) {
        await new Promise(r => setTimeout(r, 100));
        at = await b.eval('window.__listAt || null').catch(() => null);
      }
      if (!at) throw new Error(`a lista nao apareceu em ${s.root}`);
      s.load.push(at);
      // Ate os modulos da pagina terem rodado (antes de pedir os dados).
      s.scripts.push(await b.eval(`performance.getEntriesByType('navigation')[0].domContentLoadedEventStart`));
      await new Promise(r => setTimeout(r, 500));
      // Interacao: um botao de filtro e uma palavra na busca (desenho sincrono). A palavra nao tem acento:
      // a busca antiga nao ignorava acento, e uma lista vazia de um lado tornaria a comparacao falsa.
      s.chip.push(await b.eval(`(() => { const t = performance.now(); document.querySelector('[data-filter="health-blocked"]').click(); document.body.offsetHeight; return performance.now() - t; })()`));
      await b.eval(`document.querySelector('[data-filter="all"]').click()`);
      s.type.push(await b.eval(`(() => { const i = document.getElementById('search-input'); const t = performance.now(); i.value = 'sincroniza'; i.dispatchEvent(new Event('input', { bubbles: true })); document.body.offsetHeight; return performance.now() - t; })()`));
      s.found.add(await b.eval(`document.getElementById('filtered-count').innerText`));
    }
  }
  for (const s of sides) {
    console.log(`${s.root} (a busca acha ${[...s.found].join('/')})`);
    // Minimo e quartil inferior sofrem menos com outra carga na maquina que a mediana.
    for (const [label, v] of [['lista aparece', s.load], ['scripts prontos', s.scripts], ['clique num filtro', s.chip], ['palavra na busca', s.type]]) {
      console.log(`  ${label}: mediana ${median(v).toFixed(1)} · quartil ${at(v, 0.25).toFixed(1)} · minimo ${Math.min(...v).toFixed(1)} ms`);
    }
  }
} finally {
  await b?.close();
  for (const s of sides) { s.server.closeAllConnections(); s.server.close(); s.db.close(); }
  try { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); } catch { /* o Chrome pode segurar por instantes */ }
}
