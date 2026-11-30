import { launch } from './cdp.mjs';
// Compara a carga da lista inicial entre dois servidores (ex.: main e branch), rodadas intercaladas.
// Uso: node tools/headless/perf-compare.mjs <url-A> <url-B> [rodadas=9]
// Mede: primeira pintura (FCP), evento load, heap JS apos carregar e bytes transferidos (/ + scripts + CSS).
const [A, B] = [process.argv[2], process.argv[3]];
const N = Number(process.argv[4] || 9);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const res = { [A]: [], [B]: [] };
const order = [];
for (let i = 0; i < N; i++) order.push(...(i % 2 ? [B, A] : [A, B]));
for (const url of order) {
  const b = await launch();
  await b.goto(url + '/', 4000);
  const m = JSON.parse(await b.eval(`JSON.stringify((()=>{const n=performance.getEntriesByType('navigation')[0];const f=performance.getEntriesByName('first-contentful-paint')[0];const r=performance.getEntriesByType('resource').filter(x=>!x.name.includes('/api/'));return {fcp:f?f.startTime:null, load:n.loadEventEnd, heap:performance.memory?performance.memory.usedJSHeapSize:null, bytes:n.decodedBodySize+r.reduce((t,x)=>t+(x.decodedBodySize||0),0), rows:document.querySelectorAll('.ux-row:not(.ux-head)').length};})())`));
  res[url].push(m);
  await b.close();
}
const out = {};
for (const url of [A, B]) {
  const l = res[url];
  out[url] = {
    rounds: l.length,
    fcp_ms: Math.round(median(l.map((x) => x.fcp))),
    load_ms: Math.round(median(l.map((x) => x.load))),
    load_range: [Math.round(Math.min(...l.map((x) => x.load))), Math.round(Math.max(...l.map((x) => x.load)))],
    heap_mb: +(median(l.map((x) => x.heap)) / 1048576).toFixed(1),
    bytes: median(l.map((x) => x.bytes)),
    rows: median(l.map((x) => x.rows))
  };
}
console.log(JSON.stringify(out, null, 1));
