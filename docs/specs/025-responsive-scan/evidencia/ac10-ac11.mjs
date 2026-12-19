// AC-10 e AC-11 de ponta a ponta, numa copia do projeto em %TEMP%, porta propria.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const repo = path.resolve(import.meta.dirname, '../../../..');
const port = 3399;
const root = path.join(os.tmpdir(), 'claude', randomUUID());
const copy = path.join(root, 'copy');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (file, args, cwd) => spawnSync(file, args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const ok = (label, r) => { if (r.status !== 0) throw new Error(`${label}: ${r.stdout}\n${r.stderr}`); return r.stdout.trim(); };
// Saida em arquivo: o painel iniciado herda os canais, e um pipe nunca fecharia.
const pwsh = (args, cwd = copy) => {
  const file = path.join(os.tmpdir(), 'claude', `ps-${randomUUID()}.log`);
  const fd = fs.openSync(file, 'w');
  const r = spawnSync('pwsh', ['-NoProfile', ...args], { cwd, windowsHide: true, stdio: ['ignore', fd, fd], timeout: 120000 });
  fs.closeSync(fd);
  const stdout = fs.readFileSync(file, 'utf8');
  try { fs.rmSync(file); } catch { /* o painel ainda segura o arquivo */ }
  logs.push(file);
  return { status: r.status, stdout, stderr: '' };
};
const logs = [];
const processes = () => JSON.parse(ok('cim', pwsh(['-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress'], root)));
const tree = pid => { const all = processes(); const out = []; const walk = p => { for (const c of all.filter(x => x.ParentProcessId === p)) { out.push(c); walk(c.ProcessId); } }; walk(pid); return out; };
const listener = () => Number(pwsh(['-Command', `(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue).OwningProcess`], root).stdout.trim()) || null;
const api = async (route, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${route}`, { method })).json();
const shape = async () => JSON.stringify((await api('/api/projects')).map(p => [p.name, p.last_commit_message, p.total_points]));
fs.mkdirSync(root, { recursive: true });
try {
  if (listener()) throw new Error(`porta ${port} ocupada`);
  ok('clone', run('git', ['clone', '-q', repo, copy], root));
  ok('main', run('git', ['branch', '-q', 'main', 'origin/main'], copy));
  // AC-11: publicar; o painel novo ja esta na primeira varredura quando a versao e conferida.
  let started = Date.now();
  const published = pwsh(['-File', 'tools/publish.ps1', '-Port', String(port)]);
  console.log(`AC-11 publish exit ${published.status} em ${Date.now() - started} ms\n${published.stdout.trim()}`);
  const first = await api('/api/status');
  console.log('AC-11 situacao logo apos publicar: isScanning', first.isScanning, 'lastScanAt', first.lastScanAt, 'projetos', (await api('/api/projects')).length);
  let status;
  for (;;) { status = await api('/api/status'); if (status.lastScanAt && !status.isScanning) break; await sleep(2000); }
  const before = { at: status.lastScanAt, shape: await shape() };
  console.log('primeira varredura:', status.lastScanCount, 'projetos em', status.lastScanDurationMs, 'ms; falhas', JSON.stringify(status.failedProjects));
  // AC-10: matar no meio da varredura.
  const oldPid = listener();
  fetch(`http://127.0.0.1:${port}/api/scan`, { method: 'POST' }).catch(() => {});
  await sleep(3000);
  const children = [];
  for (let i = 0; i < 6; i++) children.push(...tree(oldPid));
  const mid = await api('/api/status');
  console.log('AC-10 no meio da varredura:', mid.isScanning, '| processos filhos vistos:', children.length, [...new Set(children.map(c => c.Name))].join(','));
  ok('restart', pwsh(['-File', 'start-silent.ps1', '-Restart', '-Port', String(port)]));
  const after = processes();
  const seen = new Set([oldPid, ...children.map(c => c.ProcessId)]);
  const leftovers = after.filter(p => seen.has(p.ProcessId) && /node|git|sh\.exe/i.test(p.Name));
  const orphans = after.filter(p => p.ParentProcessId === oldPid);
  console.log('AC-10 processos da arvore antiga ainda vivos:', leftovers.length, JSON.stringify(leftovers), '| orfaos do painel antigo:', orphans.length, JSON.stringify(orphans));
  let back;
  for (let i = 0; i < 60; i++) { try { back = await api('/api/status'); break; } catch { await sleep(300); } }
  console.log('AC-10 painel de volta: lastScanAt igual', back.lastScanAt === before.at, '| dados iguais', (await shape()) === before.shape);
} finally {
  const pid = listener();
  if (pid) run('taskkill', ['/T', '/F', '/PID', String(pid)], root);
  await sleep(1500);
  fs.rmSync(root, { recursive: true, force: true });
  for (const f of logs) { try { fs.rmSync(f, { force: true }); } catch {} }
  console.log('copia apagada; porta', port, listener() ? 'OCUPADA' : 'livre');
}
