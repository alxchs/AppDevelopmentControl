// SPEC-0025 T6 (AC-3, AC-6 a AC-9): o que a tela mostra, com relogio falso.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createScanWatch, describeScan, dataTime, POLL_IDLE_MS, POLL_SCANNING_MS } from '../public/js/scan-watch.js';

const at = new Date(2026, 11, 19, 10, 30, 5).toISOString();
const later = new Date(2026, 11, 19, 10, 41, 9).toISOString();
const now = new Date(2026, 11, 19, 10, 45, 0).getTime();
assert.equal(dataTime(at), '19/12 10:30');

assert.equal(describeScan({ isScanning: true, lastScanAt: at }, { elapsedMs: 12_400, projectCount: 3 }).text, 'Sincronizando há 12 s · dados de 19/12 10:30');
assert.equal(describeScan({ lastScanAt: at, lastScanDurationMs: 36_100 }, { projectCount: 3, now }).text, 'Atualizado às 10:30:05 (36.1s)');
assert.equal(describeScan({ lastScanAt: at }, { projectCount: 3, now: now + 86_400_000 }).text, 'Atualizado em 19/12 às 10:30');
console.log('PASS [0025:AC-3] sincronizando, ha quanto tempo e de quando sao os dados');

for (const status of [{ isScanning: true }, {}]) {
  const view = describeScan(status, { projectCount: 0 });
  assert.equal(view.firstSync, true);
  assert.match(view.text, /^Primeira sincronização em andamento/);
}
assert.equal(describeScan({ lastScanAt: at }, { projectCount: 0, now }).firstSync, false, 'pasta vazia ja varrida nao e primeira vez');
assert.equal(describeScan({}, { projectCount: 3 }).text, 'Cache local', 'banco antigo sem hora guardada');
console.log('PASS [0025:AC-7] primeira sincronizacao e dita como tal');

const failed = describeScan({ lastScanAt: at, failedProjects: [{ name: 'Beta', reason: 'o git não respondeu no limite de 60 s' }] }, { projectCount: 3, now });
assert.equal(failed.tone, 'error');
assert.match(failed.text, /1 projeto com falha/);
assert.match(failed.alerts[0], /^Beta: o git não respondeu no limite de 60 s\./);
const broken = describeScan({ lastScanAt: at, lastScanError: 'disco sumiu' }, { projectCount: 3 });
assert.equal(broken.text, 'Falha na sincronização · dados de 19/12 10:30');
assert.match(broken.alerts[0], /disco sumiu.*continuam/);
console.log('PASS [0025:AC-8][AC-9] diz qual projeto falhou e por que, e que os dados continuam');

// Relogio e servidor de mentira.
let clock = 0;
let ids = 0;
const timers = new Map();
const run = async ms => {
  const until = clock + ms;
  for (;;) {
    const next = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    timers.delete(next[0]);
    clock = next[1].at;
    await next[1].fn();
  }
  clock = until;
};
let server = { isScanning: false, lastScanAt: at };
let reloads = 0;
let asked = 0;
let view;
const notices = [];
const watch = createScanWatch({
  getStatus: async () => { asked++; if (!server) throw new TypeError('fora do ar'); return { ...server }; },
  reload: async () => { reloads++; watch.loaded({ ...server }); },
  render: v => { view = v; },
  notify: s => notices.push(s),
  projectCount: () => 3,
  now: () => clock,
  setTimeout: (fn, ms) => { timers.set(++ids, { fn, at: clock + ms }); return ids; },
  clearTimeout: id => timers.delete(id)
});

watch.loaded({ ...server });
await run(POLL_IDLE_MS);
assert.equal(asked, 1, 'parado, consulta a cada 15 s');
server = { isScanning: true, lastScanAt: at, scanElapsedMs: 4000 };
await run(POLL_IDLE_MS);
assert.match(view.text, /^Sincronizando há 4 s/);
const before = asked;
await run(1000);
assert.match(view.text, /há 5 s/, 'o tempo avanca sem consultar');
await run(POLL_SCANNING_MS * 3);
assert.ok(asked - before >= 3, 'varrendo, consulta a cada 2 s');
assert.equal(reloads, 0, 'nada recarrega enquanto os dados sao os mesmos');
server = { isScanning: false, lastScanAt: later };
await run(POLL_SCANNING_MS);
assert.equal(reloads, 1, 'terminou: a lista se atualiza sozinha');
assert.match(view.text, /^Atualizado/);
await run(POLL_IDLE_MS * 2);
assert.equal(reloads, 1, 'uma vez so');
console.log('PASS [0025:AC-3] consulta, contagem e atualizacao da lista ao terminar');

// Clique com varredura ja em andamento: avisa so quando ela terminar.
server = { isScanning: true, lastScanAt: later, scanElapsedMs: 1000 };
watch.expectScan();
watch.waitForEnd();
await watch.poll();
assert.equal(notices.length, 0, 'nao anuncia conclusao antes da hora');
server = { isScanning: false, lastScanAt: at, lastScanCount: 36 };
await run(POLL_SCANNING_MS);
assert.equal(notices.length, 1);
assert.equal(notices[0].lastScanCount, 36);
console.log('PASS [0025:AC-6] o aviso de conclusao vem no fim');

server = null;
await watch.poll();
assert.equal(view.text, 'Painel sem resposta');
watch.stop();
assert.equal(timers.size, 0);

const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const rules = css.split('\n').filter(l => /ux-meta-alert|ux-scan-notice/.test(l)).join('\n');
assert.match(rules, /--ux-danger/);
assert.doesNotMatch(rules, /red|#[ef][0-9a-f]{1}[0-4][0-9a-f]{3}/i, 'nunca vermelho');
console.log('PASS [0025] falhas em violeta, sem vermelho');
