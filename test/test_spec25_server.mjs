// SPEC-0025 T4 (FR-001, FR-004; AC-1, AC-2, AC-4, AC-5, AC-6, AC-8, AC-9): varredura fora do caminho dos pedidos.
import assert from 'node:assert/strict';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { createServer } from '../src/server.js';
import { runScanJob } from '../src/scan-runner.js';
import { makeFixture, initRepo, commit, write } from './spec24-fixture.mjs';

const fake = fileURLToPath(new URL('./spec25-fakegit.mjs', import.meta.url));
const stallWorker = new URL('./spec25-stallworker.mjs', import.meta.url);
const fx = makeFixture();
const alfa = path.join(fx.base, 'Alfa');
const lento = path.join(fx.base, 'Lento');
const extra = path.join(fx.outside, 'Extra');
const db = new AppDb(path.join(fx.root, 'app.db'));
const scanner = new ProjectScanner(db, fx.base);
const fakeGit = rule => [process.execPath, fake, path.join(fx.root, 'git.log'), rule];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const servers = [];
let failNext = false;

async function start(extraDeps = {}) {
  const server = createServer({
    db, scanner, allowedRoots: [fx.root], searchLinks: async () => ({}),
    runScanJob: job => (failNext ? Promise.reject(new Error('disco sumiu')) : runScanJob(job)),
    ...extraDeps
  });
  servers.push(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = async (route, method = 'GET', body) => {
    const start = performance.now();
    const res = await fetch(url + route, { method, body: body && JSON.stringify(body), headers: body && { 'Content-Type': 'application/json' } });
    return { status: res.status, body: await res.json(), ms: performance.now() - start };
  };
  const scanning = async () => {
    for (let i = 0; i < 200; i++) {
      if ((await call('/api/status')).body.isScanning) return;
      await sleep(20);
    }
    throw new Error('a varredura nao comecou');
  };
  return { server, call, scanning };
}

try {
  initRepo(alfa);
  initRepo(lento);
  write(extra, 'README.md', '# Extra\n');
  const { server, call, scanning } = await start();

  const first = await call('/api/scan', 'POST');
  assert.equal(first.status, 200);
  assert.equal(first.body.count, 2);
  const previousAt = (await call('/api/status')).body.lastScanAt;
  assert.ok(previousAt);

  commit(alfa, 'alfa anda', { 'a.txt': '1\n' });
  scanner.gitCommand = fakeGit('Lento|--reverse|4000'); // o trabalhador fica preso num git lento
  const slow = call('/api/scan', 'POST');
  await scanning();
  await sleep(1200);
  const status = await call('/api/status');
  assert.equal(status.body.isScanning, true);
  assert.ok(status.ms < 1000, `AC-1: situacao em ${Math.round(status.ms)} ms`);
  assert.ok(status.body.scanStartedAt, 'quando comecou');
  assert.equal(status.body.lastScanAt, previousAt, 'hora dos dados mostrados: a ultima aplicada');
  const list = await call('/api/projects');
  const detail = await call('/api/projects/Alfa');
  const search = await call('/api/search?q=alfa');
  for (const [name, r] of Object.entries({ lista: list, projeto: detail, busca: search })) {
    assert.equal(r.status, 200, name);
    assert.ok(r.ms < 2000, `AC-2: ${name} em ${Math.round(r.ms)} ms`);
  }
  assert.equal(detail.body.last_commit_message, 'initial', 'AC-4: dados da ultima varredura completa');
  assert.equal(list.body.length, 2);
  console.log(`PASS [0025:AC-1][AC-2] respostas durante a varredura: ${[status, list, detail, search].map(r => Math.round(r.ms)).join(', ')} ms`);

  const again = await call('/api/scan', 'POST');
  assert.equal(again.body.alreadyRunning, true, 'AC-6: nao comeca uma segunda');
  assert.ok(again.ms < 1000);
  console.log('PASS [0025:AC-6] segundo pedido responde na hora que ja esta em andamento');

  const purpose = await call('/api/projects/Alfa/purpose', 'PUT', { purpose: 'escrito no meio' });
  assert.equal(purpose.status, 200);
  const registered = await call('/api/projects/register', 'POST', { path: extra, label: 'Extra' });
  assert.equal(registered.status, 200);
  assert.equal(registered.body.project.name, 'Extra');
  assert.equal((await call('/api/status')).body.isScanning, true, 'o registro respondeu com a varredura em andamento');
  assert.equal((await slow).status, 200);
  const after = (await call('/api/projects/Alfa')).body;
  assert.equal(after.last_commit_message, 'alfa anda', 'a varredura entrou');
  assert.equal(after.purpose, 'escrito no meio', 'AC-5: proposito continua');
  assert.equal((await call('/api/projects/Extra')).status, 200, 'AC-5: registro continua');
  const done = (await call('/api/status')).body;
  assert.equal(done.isScanning, false);
  assert.equal(done.scanStartedAt, null);
  assert.notEqual(done.lastScanAt, previousAt);
  assert.deepEqual(done.failedProjects, []);
  console.log('PASS [0025:AC-5] gravacoes e registro feitos durante a varredura continuam');

  const restarted = await start();
  assert.equal((await restarted.call('/api/status')).body.lastScanAt, done.lastScanAt, 'a hora dos dados sobrevive ao reinicio');
  console.log('PASS [0025:FR-004] hora da ultima varredura guardada no banco');

  // AC-8: um projeto cujo git nao termina.
  commit(alfa, 'alfa de novo', { 'b.txt': '1\n' });
  commit(lento, 'lento anda', { 'c.txt': '1\n' });
  scanner.gitCommand = fakeGit('Lento');
  scanner.gitTimeoutMs = 6000;
  assert.equal((await call('/api/scan', 'POST')).status, 200);
  const stuck = (await call('/api/status')).body;
  assert.deepEqual(stuck.failedProjects.map(f => f.name), ['Lento']);
  assert.match(stuck.failedProjects[0].reason, /não respondeu/);
  assert.equal((await call('/api/projects/Alfa')).body.last_commit_message, 'alfa de novo');
  assert.equal((await call('/api/projects/Lento')).body.last_commit_message, 'initial');
  console.log('PASS [0025:AC-8] projeto preso mantem os dados e aparece nas falhas');

  // AC-9: a varredura inteira falha.
  scanner.gitCommand = undefined;
  scanner.gitTimeoutMs = undefined;
  const good = (await call('/api/status')).body.lastScanAt;
  failNext = true;
  const failed = await call('/api/scan', 'POST');
  failNext = false;
  assert.equal(failed.status, 500);
  const broken = (await call('/api/status')).body;
  assert.equal(broken.lastScanError, 'disco sumiu');
  assert.equal(broken.lastScanAt, good);
  assert.equal(broken.isScanning, false);
  assert.equal((await call('/api/projects')).body.length, 3, 'dados anteriores disponiveis');
  console.log('PASS [0025:AC-9] falha geral mantem os dados e mostra o erro');

  // Fechar o painel no meio encerra o trabalhador e nada e aplicado.
  commit(alfa, 'nao deve entrar', { 'd.txt': '1\n' });
  scanner.gitCommand = fakeGit('Lento|--reverse|4000');
  const interrupted = server.runScan();
  interrupted.catch(() => {});
  await sleep(1000);
  server.close();
  await assert.rejects(interrupted, /interrompida/);
  assert.equal(db.getProjectByName('Alfa').last_commit_message, 'alfa de novo');
  console.log('PASS [0025:AC-10] fechar o painel interrompe a varredura sem aplicar');

  // Executor: projeto que para de dar sinal e pulado; depois de 3 repeticoes a varredura falha.
  const names = ['a', 'b', 'c', 'd', 'e'];
  const job = stuckNames => runScanJob({ workerUrl: stallWorker, stallMs: 700, options: { names, stuck: stuckNames } });
  assert.deepEqual((await job(['b', 'd'])).skip.map(s => s.name), ['b', 'd']);
  await assert.rejects(job(['a', 'b', 'c', 'd']), /travou 4 vezes/);
  await assert.rejects(runScanJob({ workerUrl: stallWorker, options: { names, stuck: [], crash: true } }), /trabalhador quebrou/);
  console.log('PASS [0025:FR-005] trabalhador preso recomeca sem o projeto; 4 travas derrubam a varredura');
} finally {
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
    await server.waitForLinkSearch();
  }
  await sleep(300);
  db.close();
  try { fx.dispose(); } catch { /* um git encerrado pode segurar a pasta por instantes */ }
}
