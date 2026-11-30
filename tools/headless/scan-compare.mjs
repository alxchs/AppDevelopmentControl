// Compara o tempo da sincronizacao completa (POST /api/scan) entre dois servidores, rodadas intercaladas.
// Uso: node tools/headless/scan-compare.mjs <url-A> <url-B> [rodadas=3]
// Espera a varredura inicial de cada servidor terminar antes de medir.
const [A, B] = [process.argv[2], process.argv[3]];
const N = Number(process.argv[4] || 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function idle(url) {
  for (let i = 0; i < 300; i++) {
    const s = await (await fetch(url + '/api/status')).json();
    if (!s.isScanning && s.lastScanAt) return;
    await sleep(1000);
  }
  throw new Error(`varredura inicial de ${url} nao terminou`);
}
await idle(A);
await idle(B);
const res = { [A]: [], [B]: [] };
for (let i = 0; i < N; i++) {
  for (const url of i % 2 ? [B, A] : [A, B]) {
    const t = Date.now();
    const r = await (await fetch(url + '/api/scan', { method: 'POST' })).json();
    res[url].push({ wall: Date.now() - t, count: r.scanState ? r.scanState.lastScanCount : null });
  }
}
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const out = {};
for (const url of [A, B]) out[url] = { runs: res[url].map((x) => x.wall), median_ms: median(res[url].map((x) => x.wall)), projects: res[url][0].count };
out.diff_percent = +(((out[B].median_ms - out[A].median_ms) / out[A].median_ms) * 100).toFixed(1);
console.log(JSON.stringify(out, null, 1));
