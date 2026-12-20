// SPEC-0025 (NFR-001/002/003): mede de fora quanto o painel demora a responder enquanto varre.
// Uso: node tools/perf/probe-scan.mjs <pasta do codigo> [pasta base] [rotulo]
// Sobe o painel da <pasta do codigo> em outro processo, porta propria e banco em %TEMP%. Uma varredura de
// aquecimento (banco vazio) e depois a medida (banco cheio), com situacao, lista, projeto e busca a cada 200 ms.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const INTERVAL_MS = 200;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function host([codeDir, baseDir, dbPath]) {
  const load = file => import(pathToFileURL(path.join(codeDir, 'src', file)));
  const [{ AppDb }, { ProjectScanner }, { createServer }] = await Promise.all([load('db.js'), load('scanner.js'), load('server.js')]);
  const db = new AppDb(dbPath);
  const scanner = new ProjectScanner(db, baseDir || undefined) /* vazio: o padrao do codigo medido */;
  const server = createServer({ db, scanner, allowedRoots: [baseDir] });
  server.listen(0, '127.0.0.1', () => process.send({ type: 'ready', port: server.address().port }));

  process.on('message', async message => {
    if (message === 'quit') {
      server.close();
      server.closeAllConnections();
      await server.waitForLinkSearch();
      db.close();
      process.exit(0);
    }
    const cpu = process.cpuUsage();
    const start = performance.now();
    const result = await server.runScan();
    // Versao antiga: o detalhamento das pastas paralelas roda depois, na linha principal. Entra na duracao.
    await new Promise(resolve => setImmediate(resolve));
    if (scanner.enrichmentQueue) await scanner.enrichmentQueue;
    const used = process.cpuUsage(cpu);
    process.send({
      type: 'scanned',
      total_ms: Math.round(performance.now() - start),
      scan_ms: server.getScanState().lastScanDurationMs,
      cpu_ms: Math.round((used.user + used.system) / 1000),
      peak_rss_mb: Math.round(process.resourceUsage().maxRSS / 1024),
      projects: result.count
    });
    await server.waitForLinkSearch();
    process.send({ type: 'idle' });
  });
}

function summary(samples) {
  const times = samples.map(s => s.ms).sort((a, b) => a - b);
  return {
    requests: times.length,
    errors: samples.filter(s => !s.ok).length,
    median_ms: times.length ? Math.round(times[Math.floor(times.length / 2)]) : null,
    worst_ms: times.length ? Math.round(times.at(-1)) : null
  };
}

async function main([codeDir, baseDir = 'C:\\desenv\\utils', label = 'atual']) {
  if (!codeDir) throw new Error('Uso: node tools/perf/probe-scan.mjs <pasta do codigo> [pasta base, ou "" para o padrao do codigo] [rotulo]');
  const tempRoot = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
  fs.mkdirSync(tempRoot, { recursive: true });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--host', path.resolve(codeDir), baseDir, path.join(tempRoot, 'probe.db')], {
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true,
    env: { ...process.env, ADC_SHARED_CONSOLE: '1' } // como o start-silent.ps1 sobe o painel
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
  const inbox = [];
  const waiting = new Map();
  child.on('message', m => (waiting.get(m.type) || (x => inbox.push(x)))(m));
  child.on('exit', code => { if (code) { console.error(`host saiu com ${code}\n${stderr}`); process.exit(1); } });
  const receive = type => new Promise(resolve => {
    const at = inbox.findIndex(m => m.type === type);
    if (at >= 0) return resolve(inbox.splice(at, 1)[0]);
    waiting.set(type, m => { waiting.delete(type); resolve(m); });
  });

  try {
    const { port } = await receive('ready');
    const url = `http://127.0.0.1:${port}`;

    child.send('scan');
    const warmup = await receive('scanned');
    await receive('idle');

    const projects = await (await fetch(`${url}/api/projects`)).json();
    const target = [...projects].sort((a, b) => b.worktrees.length - a.worktrees.length)[0]?.name;
    const endpoints = {
      status: '/api/status',
      list: '/api/projects',
      project: `/api/projects/${encodeURIComponent(target)}`,
      search: '/api/search?q=spec'
    };

    const samples = Object.fromEntries(Object.keys(endpoints).map(k => [k, []]));
    let polling = true;
    const pollers = Object.entries(endpoints).map(async ([name, route]) => {
      while (polling) {
        const start = performance.now();
        let ok = false;
        try {
          const res = await fetch(url + route);
          await res.arrayBuffer();
          ok = res.ok;
        } catch { /* conta como erro */ }
        const end = performance.now();
        samples[name].push({ start, end, ms: end - start, ok });
        await sleep(Math.max(0, INTERVAL_MS - (end - start)));
      }
    });

    await sleep(2000);
    const scanStart = performance.now();
    child.send('scan');
    const measured = await receive('scanned');
    const scanEnd = performance.now();
    polling = false;
    await Promise.all(pollers);

    // So os pedidos que se sobrepoem a varredura.
    const during = name => samples[name].filter(s => s.end >= scanStart && s.start <= scanEnd);
    const before = name => samples[name].filter(s => s.end < scanStart);
    delete measured.type;
    delete warmup.type;
    console.log(JSON.stringify({
      label,
      code: path.resolve(codeDir),
      when: new Date().toISOString(),
      empty_db: warmup,
      scan: measured,
      during: Object.fromEntries(Object.keys(endpoints).map(k => [k, summary(during(k))])),
      idle: Object.fromEntries(Object.keys(endpoints).map(k => [k, summary(before(k))]))
    }));
    await receive('idle');
  } finally {
    const gone = new Promise(resolve => child.once('exit', resolve));
    if (child.connected) child.send('quit');
    await Promise.race([gone, sleep(15000).then(() => child.kill())]);
    fs.rmSync(path.dirname(tempRoot), { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
if (args[0] === '--host') await host(args.slice(1));
else await main(args);
