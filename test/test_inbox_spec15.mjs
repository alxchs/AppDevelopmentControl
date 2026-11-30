// SPEC-0015: caixa de entrada "Esperando voce" sem falso positivo, com marcacoes que sobrevivem a sincronizacao
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { createServer } from '../src/server.js';
import { pendingDecisionAt, actionHints, isPlaceholderLine } from '../src/actions.js';

console.log('=== SPEC-0015: Caixa de entrada Esperando voce ===');

const tmpRoot = path.join(os.tmpdir(), 'claude', crypto.randomUUID(), 'spec15-tests');
const baseDir = path.join(tmpRoot, 'repos');
fs.mkdirSync(baseDir, { recursive: true });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore', windowsHide: true });
function makeRepo(name, files) {
  const dir = path.join(baseDir, name);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@local');
  git(dir, 'config', 'user.name', 'Tester');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

const TEMPLATE = '# Decisoes\n\n## PENDING DECISION\n\n(Duvidas que o executor encontrar com o arquiteto ausente: contexto, opcoes, a escolha que faria e por que.)\n\n- Nenhuma ainda.\n\n## D-001 — Algo decidido\n\n- **Decision:** feito.\n';
const REAL = '# Decisoes\n\n## PENDING DECISION\n\n(Duvidas que o executor encontrar.)\n\n- PD-01: qual banco usar no servidor caseiro?\n- O que voce precisa fazer: escolher entre SQLite e Postgres.\n- Destrava: SPEC-0009 e o deploy.\n\n## D-001 — Outra\n\nTexto com `PENDING DECISION` citado como exemplo.\n';

makeRepo('Terminado', {
  'DECISIONS.md': TEMPLATE,
  'docs/specs/001-a/spec.md': '# A\n\nO painel destaca decisoes (`PENDING DECISION`) e itens `Aguardando Alexandre` citados como exemplo.\n',
  'docs/specs/001-a/tasks.md': '- [x] T1\n'
});
const realDir = makeRepo('ComDecisao', { 'DECISIONS.md': REAL });
git(realDir, 'worktree', 'add', '-q', '-b', 'feature/wt', path.join(baseDir, 'ComDecisao-wt'));

const db = new AppDb(path.join(tmpRoot, 'test.db'));
const scanner = new ProjectScanner(db, baseDir, { now: () => '2026-11-29T12:00:00.000Z' });
const server = createServer({ db, scanner, allowedRoots: [baseDir] });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const req = (method, p, body) => new Promise((resolve, reject) => {
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({ hostname: '127.0.0.1', port, path: p, method, headers: data ? { 'Content-Type': 'application/json' } : {} }, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => { let json = null; try { json = JSON.parse(d); } catch (e) {} resolve({ status: res.statusCode, json }); });
  });
  r.on('error', reject);
  if (data) r.write(data);
  r.end();
});

try {
  // Funcoes puras
  assert(isPlaceholderLine('(Duvidas que o executor encontrar.)') && isPlaceholderLine('- Nenhuma ainda.') && isPlaceholderLine('*(Nenhuma duvida pendente no momento.)*') && !isPlaceholderLine('- PD-01: qual banco?'));
  assert.strictEqual(pendingDecisionAt(TEMPLATE.split('\n'), 2), null);
  assert.strictEqual(pendingDecisionAt(['- ações abertas (`PENDING DECISION` ou caixas)'], 0), null, 'mencao entre crases nao conta');
  assert.deepStrictEqual(actionHints('- O que voce precisa fazer: escolher entre SQLite e Postgres.\n- Destrava: SPEC-0009 e o deploy.'),
    { todo: 'escolher entre SQLite e Postgres.', unlocks: 'SPEC-0009 e o deploy.', owner: null });

  await req('POST', '/api/scan');
  // AC-1: titulo-modelo sem decisao nao vira pendencia
  let list = (await req('GET', '/api/alexandre-actions?all=1')).json;
  assert.strictEqual(list.filter((a) => a.project_name === 'Terminado').length, 0, 'titulo-modelo nao vira pendencia');
  const terminado = db.getProjectByName('Terminado');
  assert.strictEqual(terminado.alexandre_pending_count, 0);
  assert.notStrictEqual(terminado.health_status, 'blocked', 'projeto sem pendencia real nao fica bloqueado');
  console.log('PASS [0015:AC-1][0015:FR-001] PENDING DECISION so com texto-modelo e mencao entre crases nao viram pendencia');

  // AC-2, AC-3, FR-002 e borda de worktree: uma pendencia, com trecho real, linha, dicas e dias
  const mine = list.filter((a) => a.project_name === 'ComDecisao');
  assert.strictEqual(mine.length, 1, `mesmo texto no principal e na worktree vira 1 item (veio ${mine.length})`);
  const item = mine[0];
  assert.strictEqual(item.file_path, 'DECISIONS.md');
  assert.strictEqual(item.line, 3);
  assert(item.body.includes('PD-01: qual banco usar') && !item.body.includes('Duvidas que o executor'), 'trecho real, sem o texto-modelo');
  assert.match(item.fingerprint, /^[0-9a-f]{20}$/);
  assert.strictEqual(item.hints.unlocks, 'SPEC-0009 e o deploy.');
  assert.strictEqual(item.hints.todo, 'escolher entre SQLite e Postgres.');
  assert.strictEqual(typeof item.days_waiting, 'number');
  assert.strictEqual(db.getProjectByName('ComDecisao').health_status, 'blocked');
  console.log('PASS [0015:AC-2][0015:AC-3][0015:FR-002] pendencia real com arquivo, linha, trecho, o que fazer, destrava e dias; worktree nao duplica');

  // FR-002: primeira vez vista sobrevive a nova sincronizacao
  db.db.prepare("UPDATE alexandre_actions SET detected_at = '2026-11-01T00:00:00.000Z' WHERE fingerprint = ?").run(item.fingerprint);
  await req('POST', '/api/scan');
  list = (await req('GET', '/api/alexandre-actions?all=1')).json;
  assert.strictEqual(list.find((a) => a.fingerprint === item.fingerprint).detected_at, '2026-11-01T00:00:00.000Z');
  console.log('PASS [0015:FR-002] data da primeira deteccao mantida entre sincronizacoes');

  // AC-4, FR-003, FR-004: "nao e pendencia" sai da contagem e nao volta depois de sincronizar
  const kpiBefore = (await req('GET', '/api/kpis')).json.alexandreActionsCount;
  const bad = await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: item.fingerprint, mark: 'apagar' });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual((await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: '0000000000000000dead', mark: 'seen' })).status, 404);
  const dis = await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: item.fingerprint, mark: 'dismissed' });
  assert.strictEqual(dis.status, 200);
  assert.strictEqual(dis.json.open_count, 0);
  await req('POST', '/api/scan');
  assert.strictEqual((await req('GET', '/api/alexandre-actions')).json.filter((a) => a.project_name === 'ComDecisao').length, 0, 'lista padrao sem os descartados');
  const withAll = (await req('GET', '/api/alexandre-actions?all=1')).json.find((a) => a.fingerprint === item.fingerprint);
  assert.strictEqual(withAll.mark, 'dismissed', 'marcacao sobrevive a sincronizacao');
  assert.strictEqual((await req('GET', '/api/kpis')).json.alexandreActionsCount, kpiBefore - 1, 'contagem do cabecalho cai');
  const after = db.getProjectByName('ComDecisao');
  assert.strictEqual(after.alexandre_pending_count, 0);
  assert.notStrictEqual(after.health_status, 'blocked', 'sem pendencia real o projeto deixa de ser bloqueado');
  console.log('PASS [0015:AC-4][0015:FR-003][0015:FR-004] "nao e pendencia" fica gravado, some da contagem e da situacao bloqueado apos sincronizar');

  // "visto" continua contando
  await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: item.fingerprint, mark: 'seen' });
  await req('POST', '/api/scan');
  assert.strictEqual(db.getProjectByName('ComDecisao').alexandre_pending_count, 1, 'visto continua contando');
  // AC-5: desfazer
  await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: item.fingerprint, mark: null });
  assert.strictEqual((await req('GET', '/api/alexandre-actions?all=1')).json.find((a) => a.fingerprint === item.fingerprint).mark, null);
  console.log('PASS [0015:AC-5] visto continua contando; desfazer devolve o item sem marcacao');

  // AC-6: texto mudou depois da marcacao -> volta como novo
  await req('POST', '/api/actions/mark', { project: 'ComDecisao', fingerprint: item.fingerprint, mark: 'dismissed' });
  fs.writeFileSync(path.join(realDir, 'DECISIONS.md'), REAL.replace('qual banco usar', 'qual banco e qual porta usar'));
  await req('POST', '/api/scan');
  const changed = (await req('GET', '/api/alexandre-actions')).json.filter((a) => a.project_name === 'ComDecisao');
  assert(changed.some((a) => a.fingerprint !== item.fingerprint && !a.mark && a.body.includes('qual porta')), 'texto novo volta como item novo, sem marcacao');
  assert(db.db.prepare('SELECT COUNT(*) n FROM action_marks WHERE fingerprint = ?').get(item.fingerprint).n === 1, 'marcacao antiga fica guardada (orfa)');
  console.log('PASS [0015:AC-6] texto alterado volta como novo; marcacao antiga fica guardada sem aparecer');
} finally {
  server.close();
  db.close();
  try { fs.rmSync(path.join(tmpRoot, '..'), { recursive: true, force: true }); } catch (e) {}
}
