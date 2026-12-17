import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AppDb } from '../src/db.js';
import { generateNotebookLmDoc } from '../src/notebooklm.js';
import { ProjectScanner } from '../src/scanner.js';
import { createServer } from '../src/server.js';

console.log('=== SPEC-0021: Testes HTTP do gancho pós-varredura e rotas de sugestões (T5) ===');

const guid = crypto.randomUUID();
const tmpBase = path.join(os.tmpdir(), 'agy', guid, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpBase, 'repos');
fs.mkdirSync(reposRoot, { recursive: true });

const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function runGit(args, cwd) {
  return execFileSync('git', args, { cwd, env: gitEnv, windowsHide: true, stdio: 'pipe', encoding: 'utf8' });
}

function httpReq(port, reqPath, method = 'GET', body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body == null
      ? null
      : (typeof body === 'string' ? body : JSON.stringify(body));
    const reqHeaders = { ...headers };
    if (payload != null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload != null) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers: reqHeaders }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = data ? JSON.parse(data) : null; } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body: data, json });
      });
    });
    req.on('error', reject);
    if (payload != null) req.write(payload);
    req.end();
  });
}

let db = null;
let server = null;
let dbMock = null;
let serverMock = null;
let dbIso = null;
let serverIso = null;

try {
  const dirA = path.join(reposRoot, 'ProjAlfa');
  const dirB = path.join(reposRoot, 'ProjBeta');
  const dirC = path.join(reposRoot, 'ProjGamma');
  const dirD = path.join(reposRoot, 'ProjDelta');
  const dirTemp = path.join(reposRoot, 'ProjTemp');
  fs.mkdirSync(path.join(dirA, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirB, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirC, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirD, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirTemp, 'src'), { recursive: true });

  // Worktrees reais fora da lista principal de projetos (AC-7 / D-4)
  const dirAwt = path.join(reposRoot, 'ProjAlfa-wt');
  const dirBwt = path.join(reposRoot, 'ProjBeta-copia');

  fs.writeFileSync(path.join(dirA, 'README.md'), '# ProjAlfa\nIntegra com ProjGamma eventualmente.\n');
  fs.writeFileSync(path.join(dirA, 'src', 'run.ps1'), `Write-Host "${dirB}"\n`);
  fs.writeFileSync(path.join(dirB, 'README.md'), `# ProjBeta\nVeja ${dirC} para detalhes.\n`);
  fs.writeFileSync(path.join(dirC, 'README.md'), '# ProjGamma\nProjeto utilitário.\n');
  fs.writeFileSync(path.join(dirD, 'README.md'), '# ProjDelta\n');
  fs.writeFileSync(path.join(dirD, 'src', 'use-wt.ps1'), `Write-Host "${dirBwt}"\n`);
  fs.writeFileSync(path.join(dirTemp, 'README.md'), `# ProjTemp\nUsa ${dirA}\n`);

  for (const d of [dirA, dirB, dirC, dirD, dirTemp]) {
    runGit(['init', '-b', 'worktree-fixture'], d);
    runGit(['add', '.'], d);
    runGit(['commit', '-m', 'init'], d);
  }

  runGit(['worktree', 'add', '-b', 'worktree-x', dirAwt], dirA);
  fs.writeFileSync(path.join(dirAwt, 'src', 'ref.ps1'), `Write-Host "${dirA}"\n`);
  runGit(['worktree', 'add', '-b', 'worktree-y', dirBwt], dirB);

  const dbPath = path.join(tmpBase, 't5.db');
  db = new AppDb(dbPath);
  const scanner = new ProjectScanner(db, reposRoot);
  server = createServer({ db, scanner, allowedRoots: [reposRoot] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // 1. POST /api/scan dispara busca de sugestões sem bloquear a resposta da varredura
  const scanRes = await httpReq(port, '/api/scan', 'POST');
  assert.equal(scanRes.status, 200);
  assert.equal(scanRes.json.success, true);
  assert.ok(scanRes.json.count >= 3);

  await server.waitForLinkSearch();

  // 2. GET /api/link-suggestions sem CORS e com quadro inicial esperado
  const sug1 = await httpReq(port, '/api/link-suggestions');
  assert.equal(sug1.status, 200);
  assert.equal(sug1.headers['access-control-allow-origin'], undefined, 'GET /api/link-suggestions nunca libera CORS');
  assert.equal(sug1.json.searching, false);
  assert.equal(sug1.json.hiddenNameMentionsCount, 1, 'ProjAlfa -> ProjGamma (name_only) escondida por padrão');
  const deltaToBeta = sug1.json.suggestions.find((s) => s.from === 'ProjDelta' && s.to === 'ProjBeta');
  assert.ok(deltaToBeta && deltaToBeta.level === 'confirmed_in_code', 'citação ao caminho da worktree ProjBeta-copia (fora da lista) deve sugerir ProjDelta -> ProjBeta');
  const activeProjNames = db.getLinkInputs().projetos.map((p) => p.name);
  assert.equal(activeProjNames.includes('ProjBeta-copia'), false, 'ProjBeta-copia deve estar fora da lista de projetos');
  assert.equal(sug1.json.suggestions.length, 4, 'confirmed (Alfa->Beta, Delta->Beta) e cited (Beta->Gamma, Temp->Alfa)');
  assert.equal(sug1.json.suggestions[0].from, 'ProjAlfa');
  assert.equal(sug1.json.suggestions[0].to, 'ProjBeta');
  assert.equal(sug1.json.suggestions[0].level, 'confirmed_in_code');
  assert.equal(sug1.json.suggestions[1].from, 'ProjDelta');
  assert.equal(sug1.json.suggestions[1].to, 'ProjBeta');
  assert.equal(sug1.json.suggestions[1].level, 'confirmed_in_code');
  assert.ok(sug1.json.suggestions.some((s) => s.from === 'ProjBeta' && s.to === 'ProjGamma' && s.level === 'cited_in_doc'));
  assert.ok(sug1.json.summary && sug1.json.summary.projectsScanned >= 4 && sug1.json.summary.filesRead > 0, 'O que o painel examinou preenchido');
  console.log('PASS [0021:AC-1][0021:AC-7][0021:AC-24][0021:FR-001] POST /api/scan dispara busca, inclui worktrees fora da lista e GET /api/link-suggestions entrega quadro');

  // 3. OPTIONS e guarda de origem / Host / limite 16 KB / validação de projeto e booleano
  const optRoot = await httpReq(port, '/api/link-suggestions', 'OPTIONS');
  assert.equal(optRoot.status, 403);
  assert.equal(optRoot.headers['access-control-allow-origin'], undefined, 'OPTIONS /api/link-suggestions nunca libera CORS');

  const optReject = await httpReq(port, '/api/link-suggestions/reject', 'OPTIONS');
  assert.equal(optReject.status, 403);
  assert.equal(optReject.headers['access-control-allow-origin'], undefined);

  const evilOrigin = await httpReq(port, '/api/link-suggestions/reject', 'POST', { from: 'ProjBeta', to: 'ProjGamma' }, {
    Origin: 'http://evil.example',
  });
  assert.equal(evilOrigin.status, 403, 'Origin de outro site recusada');

  const evilHost = await httpReq(port, '/api/link-suggestions/reject', 'POST', { from: 'ProjBeta', to: 'ProjGamma' }, {
    Host: 'attacker.example:3333',
    Origin: `http://127.0.0.1:${port}`,
  });
  assert.equal(evilHost.status, 403, 'Host estranho (DNS rebinding) recusado');

  const bigBody = JSON.stringify({ from: 'ProjBeta', to: 'ProjGamma', reason: 'x'.repeat(17 * 1024) });
  const tooLarge = await httpReq(port, '/api/link-suggestions/reject', 'POST', bigBody);
  assert.equal(tooLarge.status, 413, 'corpo > 16 KB recusado');

  const badProj = await httpReq(port, '/api/link-suggestions/reject', 'POST', { from: 'Inexistente', to: 'ProjGamma' });
  assert.equal(badProj.status, 400, 'projeto fora do portfólio recusado');

  const badSilence = await httpReq(port, '/api/link-suggestions/silence', 'POST', { project: 'Inexistente' });
  assert.equal(badSilence.status, 400);

  const badPrefStr = await httpReq(port, '/api/link-suggestions/prefs', 'POST', { show_name_mentions: 'false' });
  assert.equal(badPrefStr.status, 400, 'string "false" em show_name_mentions deve ser recusada (exige booleano)');
  console.log('PASS [0021:D-9] OPTIONS 403 sem CORS, guarda Origin/Host, limite 16 KB, validação de projeto e booleano estrito');

  // 4. Preferência show_name_mentions (booleano)
  const prefOn = await httpReq(port, '/api/link-suggestions/prefs', 'POST', { show_name_mentions: true });
  assert.equal(prefOn.status, 200);
  assert.equal(prefOn.json.prefs.show_name_mentions, true);
  const sugWithName = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugWithName.json.hiddenNameMentionsCount, 0);
  assert.ok(sugWithName.json.suggestions.some((s) => s.from === 'ProjAlfa' && s.to === 'ProjGamma' && s.level === 'name_only'));

  const prefOff = await httpReq(port, '/api/link-suggestions/prefs', 'POST', { show_name_mentions: false });
  assert.equal(prefOff.status, 200);
  assert.equal(prefOff.json.prefs.show_name_mentions, false);

  // 5a. Par da ligação diferente da suggestion -> cria rascunho normal, sem prova e sem accepted (AC-10, AC-12, AC-25)
  const mismatchRes = await httpReq(port, '/api/links', 'POST', {
    from: 'ProjAlfa',
    to: 'ProjDelta',
    kind: 'related',
    note: 'troquei o destino no assistente',
    suggestion: { from: 'ProjAlfa', to: 'ProjBeta' },
  });
  assert.equal(mismatchRes.status, 201, 'trocar destino no assistente não é erro 400');
  assert.equal(mismatchRes.json.link.evidence, undefined, 'ligação com par diferente da sugestão não pode receber a prova da sugestão');
  const sugAfterMismatch = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterMismatch.json.rates.byLevel.confirmed_in_code.accepted, 0, 'troca de destino não pode contar como sugestão aceita');
  assert.ok(
    sugAfterMismatch.json.suggestions.some((s) => s.from === 'ProjAlfa' && s.to === 'ProjBeta'),
    'sugestão original ProjAlfa -> ProjBeta deve continuar na lista',
  );
  await httpReq(port, `/api/links/${mismatchRes.json.link.link_key}`, 'DELETE');

  // 5b. Aceitar sugestão via POST /api/links: prova inventada no corpo é ignorada (vale a do banco)
  const acceptRes = await httpReq(port, '/api/links', 'POST', {
    from: 'ProjAlfa',
    to: 'ProjBeta',
    kind: 'depends_on',
    strength: 'soft',
    note: 'aceita da sugestão',
    suggestion: {
      from: 'ProjAlfa',
      to: 'ProjBeta',
      level: 'name_only',
      proofs: [{ file: 'FALSO.txt', line: 99, level: 'name_only', signal: 'fake', snippet: 'PROVA INVENTADA' }],
    },
    evidence: {
      level: 'name_only',
      proofs: [{ file: 'FALSO2.txt', snippet: 'INVENTADA 2' }],
    },
  });
  assert.equal(acceptRes.status, 201);
  assert.equal(acceptRes.json.link.evidence.level, 'confirmed_in_code', 'nível deve vir do banco, não do corpo');
  assert.equal(acceptRes.json.link.evidence.proofs[0].file, 'src/run.ps1', 'prova deve vir do banco');
  assert.equal(JSON.stringify(acceptRes.json.link.evidence).includes('INVENTADA'), false, 'prova inventada deve ser ignorada');

  // Ligação manual com evidence injetada no corpo (sem suggestion) também é ignorada
  const manualRes = await httpReq(port, '/api/links', 'POST', {
    from: 'ProjGamma',
    to: 'ProjAlfa',
    kind: 'related',
    evidence: { level: 'confirmed_in_code', proofs: [{ file: 'X.js', snippet: 'INJETADA' }] },
  });
  assert.equal(manualRes.status, 201);
  assert.equal(manualRes.json.link.evidence, undefined, 'ligação manual nunca aceita evidence inventada no corpo');
  await httpReq(port, `/api/links/${manualRes.json.link.link_key}`, 'DELETE');

  const sugAfterAccept = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterAccept.json.suggestions.some((s) => s.from === 'ProjAlfa' && s.to === 'ProjBeta'), false, 'sugestão aceita deve sair do quadro');
  assert.deepEqual(sugAfterAccept.json.rates.byLevel.confirmed_in_code, { accepted: 1, rejected: 0, decided: 1 });

  // 5c. Mesmo par invertido (from: ProjBeta, to: ProjDelta, suggestion: { from: ProjDelta, to: ProjBeta }) aceita e guarda prova do par da sugestão
  const invertedAccept = await httpReq(port, '/api/links', 'POST', {
    from: 'ProjBeta',
    to: 'ProjDelta',
    kind: 'related',
    suggestion: { from: 'ProjDelta', to: 'ProjBeta' },
  });
  assert.equal(invertedAccept.status, 201);
  assert.equal(invertedAccept.json.link.evidence?.level, 'confirmed_in_code', 'par invertido da sugestão deve guardar a prova da sugestão');
  assert.equal(invertedAccept.json.link.evidence?.proofs?.[0]?.file, 'src/use-wt.ps1');
  const sugAfterInv = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterInv.json.suggestions.some((s) => s.from === 'ProjDelta' && s.to === 'ProjBeta'), false);
  assert.deepEqual(sugAfterInv.json.rates.byLevel.confirmed_in_code, { accepted: 2, rejected: 0, decided: 2 });
  console.log('PASS [0021:AC-10][0021:AC-12][0021:D-8] POST /api/links valida par (direto e invertido), descarta prova em troca de destino e grava prova do banco');

  // 6. Recusar -> some -> Desfazer -> volta; Silenciar -> some -> Desfazer -> volta
  // 6a. reject de par sem prova alguma responde 404 sem gravar marca nem log (AC-25)
  const ratesBeforeNoProof = sugAfterInv.json.rates.totalEvents;
  const rejNoProof = await httpReq(port, '/api/link-suggestions/reject', 'POST', {
    from: 'ProjDelta',
    to: 'ProjGamma',
    reason: 'sem prova',
  });
  assert.equal(rejNoProof.status, 404, 'reject de par sem prova deve responder 404');
  const sugAfterNoProof = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterNoProof.json.rejected.length, 0, 'reject 404 não grava marca');
  assert.equal(sugAfterNoProof.json.rates.totalEvents, ratesBeforeNoProof, 'reject 404 não grava log');
  const rejRes = await httpReq(port, '/api/link-suggestions/reject', 'POST', {
    from: 'ProjBeta',
    to: 'ProjGamma',
    reason: 'apenas exemplo na doc',
  });
  assert.equal(rejRes.status, 200);
  assert.equal(rejRes.json.level, 'cited_in_doc');

  const sugAfterRej = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterRej.json.suggestions.some((s) => s.from === 'ProjBeta' && s.to === 'ProjGamma'), false);
  assert.equal(sugAfterRej.json.rejected.length, 1);
  assert.equal(sugAfterRej.json.rejected[0].reason, 'apenas exemplo na doc');
  assert.deepEqual(sugAfterRej.json.rates.byLevel.cited_in_doc, { accepted: 0, rejected: 1, decided: 1 });

  const reopenRes = await httpReq(port, '/api/link-suggestions/reopen', 'POST', { from: 'ProjBeta', to: 'ProjGamma' });
  assert.equal(reopenRes.status, 200);
  const sugAfterReopen = await httpReq(port, '/api/link-suggestions');
  assert.ok(sugAfterReopen.json.suggestions.some((s) => s.from === 'ProjBeta' && s.to === 'ProjGamma'));
  assert.equal(sugAfterReopen.json.rejected.length, 0);

  const silRes = await httpReq(port, '/api/link-suggestions/silence', 'POST', { project: 'ProjGamma' });
  assert.equal(silRes.status, 200);
  const sugAfterSil = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterSil.json.suggestions.some((s) => s.to === 'ProjGamma'), false);
  assert.equal(sugAfterSil.json.silenced.length, 1);

  const unsilRes = await httpReq(port, '/api/link-suggestions/unsilence', 'POST', { project: 'ProjGamma' });
  assert.equal(unsilRes.status, 200);
  const sugAfterUnsil = await httpReq(port, '/api/link-suggestions');
  assert.ok(sugAfterUnsil.json.suggestions.some((s) => s.from === 'ProjBeta' && s.to === 'ProjGamma'));
  assert.equal(sugAfterUnsil.json.silenced.length, 0);
  console.log('PASS [0021:AC-13..AC-17] fluxo HTTP completo de recusar/desfazer, silenciar/desfazer e reject 404 sem prova');

  // 6b. Projeto removido: marcas (rejected e silenced) somem do GET sem serem apagadas do banco
  const rejTemp = await httpReq(port, '/api/link-suggestions/reject', 'POST', {
    from: 'ProjTemp',
    to: 'ProjAlfa',
    reason: 'teste remoção',
  });
  assert.equal(rejTemp.status, 200);
  const silTemp = await httpReq(port, '/api/link-suggestions/silence', 'POST', { project: 'ProjTemp' });
  assert.equal(silTemp.status, 200);

  const sugWithTemp = await httpReq(port, '/api/link-suggestions');
  assert.ok(sugWithTemp.json.rejected.some((m) => m.from === 'ProjTemp' && m.to === 'ProjAlfa'));
  assert.ok(sugWithTemp.json.silenced.some((s) => s.project === 'ProjTemp'));

  fs.rmSync(dirTemp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  const scanAfterRm = await httpReq(port, '/api/scan', 'POST');
  assert.equal(scanAfterRm.status, 200);
  await server.waitForLinkSearch();

  const sugAfterRm = await httpReq(port, '/api/link-suggestions');
  assert.equal(sugAfterRm.json.rejected.some((m) => m.from === 'ProjTemp' || m.to === 'ProjTemp'), false, 'GET não pode devolver recusa de projeto removido');
  assert.equal(sugAfterRm.json.silenced.some((s) => s.project === 'ProjTemp'), false, 'GET não pode devolver silenciado de projeto removido');
  assert.ok(db.getRejectedLinkSuggestions().some((m) => m.from === 'ProjTemp' && m.to === 'ProjAlfa'), 'recusa de projeto removido permanece guardada no banco');
  assert.ok(db.getSilencedLinkTargets().some((s) => s.project === 'ProjTemp'), 'silenciado de projeto removido permanece guardado no banco');
  console.log('PASS [0021:borda-removido] marcas de projeto removido são filtradas no GET e preservadas no banco');

  // 7. rescan só mexe no projeto pedido (AC-26) e também entrega worktrees para a busca
  const dWt2 = path.join(dirD, 'src', 'ref-a-wt.ps1');
  fs.writeFileSync(dWt2, `Write-Host "${dirAwt}"\n`);
  const rescanDelta = await httpReq(port, '/api/link-suggestions/rescan', 'POST', { project: 'ProjDelta' });
  assert.equal(rescanDelta.status, 200);
  assert.equal(rescanDelta.json.stats.projectsScanned, 1);
  const sugDeltaRescan = await httpReq(port, '/api/link-suggestions');
  assert.ok(
    sugDeltaRescan.json.suggestions.some((s) => s.from === 'ProjDelta' && s.to === 'ProjAlfa' && s.level === 'confirmed_in_code'),
    'rescan deve passar worktrees para detectar citação a ProjAlfa-wt como ProjDelta -> ProjAlfa',
  );
  const cReadme = path.join(dirC, 'README.md');
  const prevCStat = fs.statSync(cReadme);
  fs.writeFileSync(cReadme, `# ProjGamma\nAgora cita ${dirA} aqui.\n`);
  const bumpedMtime = new Date(prevCStat.mtimeMs + 5000);
  fs.utimesSync(cReadme, bumpedMtime, bumpedMtime);

  const rescanRes = await httpReq(port, '/api/link-suggestions/rescan', 'POST', { project: 'ProjGamma' });
  assert.equal(rescanRes.status, 200);
  assert.equal(rescanRes.json.project, 'ProjGamma');
  assert.equal(rescanRes.json.projectStats.length, 1);
  assert.equal(rescanRes.json.projectStats[0].project, 'ProjGamma');
  assert.equal(rescanRes.json.stats.projectsScanned, 1, 'rescan só pode examinar 1 projeto');

  const sugAfterRescan = await httpReq(port, '/api/link-suggestions');
  assert.ok(
    sugAfterRescan.json.suggestions.some((s) => s.from === 'ProjGamma' && s.to === 'ProjAlfa' && s.level === 'cited_in_doc'),
    'rescan deve detectar nova prova apenas do projeto reexaminado',
  );
  console.log('PASS [0021:AC-26] POST /api/link-suggestions/rescan reexamina apenas o projeto pedido');

  // 8. Concorrência ("uma busca por vez com refazer ao terminar") e busca com erro não derruba /api/scan
  dbMock = new AppDb(path.join(tmpBase, 't5-mock.db'));
  let releaseFirst;
  let searchCallCount = 0;
  let activeCalls = 0;
  let maxConcurrent = 0;
  let shouldThrow = false;

  const mockScanner = { scanAll: () => [{ name: 'MockProj', path: dirA }], scanSingleProject: () => null };
  serverMock = createServer({
    db: dbMock,
    scanner: mockScanner,
    allowedRoots: [reposRoot],
    searchLinks: async () => {
      searchCallCount++;
      activeCalls++;
      maxConcurrent = Math.max(maxConcurrent, activeCalls);
      try {
        if (shouldThrow) {
          throw new Error('falha simulada na busca');
        }
        if (searchCallCount === 1) {
          await new Promise((r) => { releaseFirst = r; });
        }
      } finally {
        activeCalls--;
      }
    },
  });
  await new Promise((r) => serverMock.listen(0, '127.0.0.1', r));
  const mockPort = serverMock.address().port;

  // Dispara 3 scans enquanto a 1ª busca ainda está presa -> deve rodar só 1 busca por vez e 1 rerun ao terminar (total = 2)
  await serverMock.runScan();
  await new Promise((r) => setImmediate(r)); // deixa busca #1 iniciar e travar em releaseFirst
  assert.equal(serverMock.getLinkSearchState().searching, true);

  const scanDuring1 = await httpReq(mockPort, '/api/scan', 'POST');
  assert.equal(scanDuring1.status, 200);
  const scanDuring2 = await httpReq(mockPort, '/api/scan', 'POST');
  assert.equal(scanDuring2.status, 200);

  const midSug = await httpReq(mockPort, '/api/link-suggestions');
  assert.equal(midSug.status, 200);
  assert.equal(midSug.json.searching, true, 'GET /api/link-suggestions informa searching: true durante a busca');

  releaseFirst();
  await serverMock.waitForLinkSearch();
  assert.equal(maxConcurrent, 1, 'nunca pode rodar duas buscas simultâneas');
  assert.equal(searchCallCount, 2, 'múltiplos scans durante busca ativa geram apenas 1 rerun ao terminar (sem fila longa)');

  // Busca com erro não derruba /api/scan
  shouldThrow = true;
  const scanWithErr = await httpReq(mockPort, '/api/scan', 'POST');
  assert.equal(scanWithErr.status, 200, 'erro na busca de sugestões nunca derruba POST /api/scan');
  await serverMock.waitForLinkSearch();
  const afterErr = await httpReq(mockPort, '/api/link-suggestions');
  assert.equal(afterErr.status, 200);
  assert.equal(afterErr.json.searching, false);
  assert.equal(afterErr.json.lastSearchError, 'falha simulada na busca');
  console.log('PASS [0021:D-6] uma busca por vez com refazer ao terminar e erro na busca não derruba /api/scan');

  // 9. T6 — Isolamento total: saúde, SDD, KPIs, "esperando você", snapshots e NotebookLM inalterados (FR-006, FR-007, AC-1, AC-23)
  const forbiddenTokens = [
    'link_evidence',
    'link_search_files',
    'link_search_runs',
    'link_suggestion_marks',
    'link_suggestion_log',
    'link_prefs',
    'link-suggestions',
    'evidence_json',
    'evidence_level',
  ];
  const srcRoot = path.resolve(import.meta.dirname, '..');
  for (const relSrc of ['src/evaluator.js', 'src/notebooklm.js', 'src/production.js', 'src/scanner.js', 'public/js/inbox.js']) {
    const content = fs.readFileSync(path.join(srcRoot, relSrc), 'utf8');
    for (const tok of forbiddenTokens) {
      assert.equal(content.includes(tok), false, `${relSrc} não pode ler nem referenciar ${tok}`);
    }
  }
  const dbSource = fs.readFileSync(path.join(srcRoot, 'src', 'db.js'), 'utf8');
  for (const methodName of ['getAllProjects(', 'getProjectByName(', 'getAllAlexandreActions(', 'getKpis(', 'saveDailySnapshot(', 'getSnapshots(']) {
    const startIdx = dbSource.indexOf(`  ${methodName}`);
    assert.ok(startIdx >= 0, `método ${methodName} deve existir em src/db.js`);
    const tail = dbSource.slice(startIdx);
    const endMatch = tail.match(/\r?\n  \}\r?\n/);
    assert.ok(endMatch, `fim de ${methodName} deve ser encontrado em src/db.js`);
    const slice = tail.slice(0, endMatch.index);
    for (const tok of forbiddenTokens) {
      assert.equal(slice.includes(tok), false, `src/db.js:${methodName} não pode ler ${tok}`);
    }
  }

  const isoRoot = path.join(tmpBase, 'iso-repos');
  const isoA = path.join(isoRoot, 'IsoAlfa');
  const isoB = path.join(isoRoot, 'IsoBeta');
  fs.mkdirSync(path.join(isoA, 'docs', 'specs', '001-base'), { recursive: true });
  fs.mkdirSync(path.join(isoB, 'src'), { recursive: true });
  fs.writeFileSync(path.join(isoA, 'README.md'), '# IsoAlfa\nProjeto base.\n');
  fs.writeFileSync(path.join(isoA, 'DECISIONS.md'), '# DECISIONS\n\n## PENDING DECISION\n- [ ] Escolher estratégia de cache para IsoAlfa\n');
  fs.writeFileSync(path.join(isoA, 'docs', 'specs', '001-base', 'spec.md'), '# SPEC-001\nStatus: APROVADA\n');
  fs.writeFileSync(path.join(isoA, 'docs', 'specs', '001-base', 'tasks.md'), '- [x] T1\n- [ ] T2\n');
  fs.writeFileSync(path.join(isoB, 'README.md'), `# IsoBeta\nUsa ${isoA}\n`);

  dbIso = new AppDb(path.join(tmpBase, 't6-iso.db'));
  const isoScanner = new ProjectScanner(dbIso, isoRoot);
  isoScanner.scanAll();
  const snapIso = '2026-12-08T12:00:00.000Z';
  dbIso.saveDailySnapshot(snapIso);

  serverIso = createServer({
    db: dbIso,
    scanner: isoScanner,
    allowedRoots: [isoRoot],
    searchLinks: async () => {},
  });
  await new Promise((r) => serverIso.listen(0, '127.0.0.1', r));
  const isoPort = serverIso.address().port;

  const kpisBefore = (await httpReq(isoPort, '/api/kpis')).json;
  const projsBefore = (await httpReq(isoPort, '/api/projects')).json;
  const actionsBefore = (await httpReq(isoPort, '/api/alexandre-actions?all=1')).json;
  const snapsBefore = (await httpReq(isoPort, '/api/snapshots')).json;
  const nbBefore = generateNotebookLmDoc(dbIso);
  assert.ok(actionsBefore.length >= 1, 'fixture de isolamento deve ter ao menos 1 pendência real do Alexandre');

  // Popula todas as tabelas novas de sugestões, marcas, silenciados, prefs, log e rascunho com prova
  dbIso.saveProjectSearch('IsoBeta', {
    files: new Map([['README.md', { size: 32, mtimeMs: 1000 }]]),
    evidence: [
      { origin: 'IsoBeta', target: 'IsoAlfa', file: 'README.md', line: 2, level: 'confirmed_in_code', signal: 'path', snippet: isoA },
      { origin: 'IsoBeta', target: 'IsoAlfa', file: 'src/x.ps1', line: 1, level: 'cited_in_doc', signal: 'path', snippet: isoA },
      { origin: 'IsoBeta', target: 'IsoAlfa', file: 'AGENTS.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'IsoAlfa' },
    ],
    remotes: ['github.com/org/repo'],
    stats: { filesRead: 1, filesCached: 0, skippedLarge: 0, skippedDirs: 0, skippedLinks: 0, errors: 0, durationMs: 5 },
  });
  dbIso.saveRemoteEvidence([
    { origin: 'IsoAlfa', target: 'IsoBeta', file: '.git/config', line: 1, level: 'cited_in_doc', snippet: 'github.com/org/repo' },
  ]);
  dbIso.saveLinkSearchSummary({ projectsScanned: 2, filesRead: 1, durationMs: 5, portfolioSignature: 'sig-iso' });
  dbIso.rejectLinkSuggestion({ from: 'IsoBeta', to: 'IsoAlfa', level: 'confirmed_in_code', reason: 'teste T6' });
  dbIso.silenceLinkTarget('IsoAlfa');
  dbIso.setLinkPref('show_name_mentions', true);
  dbIso.appendLinkSuggestionLog({ decision: 'accepted', from: 'IsoAlfa', to: 'IsoBeta', level: 'cited_in_doc' });
  const linkDraftRes = await httpReq(isoPort, '/api/links', 'POST', {
    from: 'IsoAlfa',
    to: 'IsoBeta',
    kind: 'related',
    suggestion: { from: 'IsoAlfa', to: 'IsoBeta' },
  });
  assert.equal(linkDraftRes.status, 201);
  dbIso.saveDailySnapshot(snapIso);

  const kpisAfter = (await httpReq(isoPort, '/api/kpis')).json;
  const projsAfter = (await httpReq(isoPort, '/api/projects')).json;
  const actionsAfter = (await httpReq(isoPort, '/api/alexandre-actions?all=1')).json;
  const snapsAfter = (await httpReq(isoPort, '/api/snapshots')).json;
  const nbAfter = generateNotebookLmDoc(dbIso);

  assert.deepStrictEqual(kpisAfter, kpisBefore, 'KPIs devem ser idênticos com e sem sugestões');
  assert.deepStrictEqual(projsAfter, projsBefore, 'Saúde, SDD, specs e pontos dos projetos devem ser idênticos');
  assert.deepStrictEqual(actionsAfter, actionsBefore, '"Esperando você" deve ser idêntico com e sem sugestões');
  assert.deepStrictEqual(snapsAfter, snapsBefore, 'Snapshots diários devem ser idênticos');
  assert.equal(nbAfter, nbBefore, 'Dossiê NotebookLM deve ser idêntico');
  console.log('PASS [0021:T6][0021:FR-006][0021:FR-007][0021:AC-1][0021:AC-23] isolamento completo verificado em código e banco');

  // 10. T10 — Manual e ajuda curta (FR-020, AC-28, AC-29)
  const manualPath = path.join(srcRoot, 'docs', 'manual-ligacoes.md');
  const manualDisk = fs.readFileSync(manualPath, 'utf8');
  const manRes = await httpReq(isoPort, '/api/manual/links');
  assert.equal(manRes.status, 200);
  assert.equal(manRes.body, manualDisk, 'GET /api/manual/links deve devolver exatamente docs/manual-ligacoes.md');

  const expected8Sections = [
    '## 1. O que é uma ligação e por que é opcional',
    '## 2. Os 4 tipos de ligação',
    '## 3. Passo a passo com o assistente',
    '## 4. O que significa gravar no projeto',
    '## 5. Os estados de uma ligação',
    '## 6. Como remover e desfazer',
    '## 7. Perguntas frequentes e o que fazer em cada aviso',
    '## 8. Sugestões automáticas',
  ];
  let lastSecPos = -1;
  for (const sec of expected8Sections) {
    const idx = manRes.body.indexOf(sec);
    assert.ok(idx > lastSecPos, `seção ausente ou fora de ordem no manual: ${sec}`);
    lastSecPos = idx;
  }

  const sec8 = manRes.body.slice(manRes.body.indexOf('## 8. Sugestões automáticas'));
  for (const requiredTerm of [
    'Confirmada no código',
    'Citada em documento',
    'Mesmo repositório',
    'Só o nome',
    'Exemplo:',
    'Não é uma ligação',
    'ferramenta comum',
    'Ignorar este projeto como alvo',
    'O que o painel examinou',
  ]) {
    assert.ok(sec8.includes(requiredTerm), `seção 8 do manual precisa explicar: ${requiredTerm}`);
  }

  const jargonRe = /\b(json|endpoint)\b/i;
  assert.equal(jargonRe.test(manRes.body), false, 'manual não pode conter jargão técnico (json/endpoint)');
  const helpSrc = fs.readFileSync(path.join(srcRoot, 'public', 'js', 'links-help.js'), 'utf8');
  assert.equal(jargonRe.test(helpSrc), false, 'links-help.js não pode conter jargão técnico (json/endpoint)');

  const { SUGGESTIONS_HELP, SUGGESTION_LEVELS, WIZARD_HELP } = await import(new URL('../public/js/links-help.js', import.meta.url));
  assert.ok(
    SUGGESTIONS_HELP && Array.isArray(SUGGESTIONS_HELP.lines)
    && SUGGESTIONS_HELP.lines.length >= 1 && SUGGESTIONS_HELP.lines.length <= 3,
    'ajuda curta de sugestões deve ter entre 1 e 3 linhas (AC-28)',
  );
  const helpJoined = SUGGESTIONS_HELP.lines.join(' ').toLowerCase();
  assert.ok(helpJoined.includes('hipótese') || helpJoined.includes('hipotese'), 'ajuda curta deve dizer que é hipótese');
  assert.ok(helpJoined.includes('nunca são ligações confirmadas') || helpJoined.includes('não é'), 'ajuda curta deve dizer que não é ligação confirmada');
  assert.ok(helpJoined.includes('nada é gravado'), 'ajuda curta deve dizer que nada é gravado sem confirmar');
  for (const [k, h] of Object.entries(WIZARD_HELP)) {
    assert.ok(Array.isArray(h.lines) && h.lines.length >= 1 && h.lines.length <= 3, `ajuda ${k} passou de 3 linhas`);
  }
  for (const lvl of ['confirmed_in_code', 'cited_in_doc', 'git_remote', 'name_only']) {
    assert.ok(SUGGESTION_LEVELS?.[lvl]?.label && SUGGESTION_LEVELS[lvl].hint, `SUGGESTION_LEVELS.${lvl} precisa de label e hint`);
  }

  // Ctrl+K acha "sugestões" usando os comandos reais de public/app.js e public/js/search.js
  const appSrc = fs.readFileSync(path.join(srcRoot, 'public', 'app.js'), 'utf8');
  const cmdBlockMatch = appSrc.match(/initPalette\(\{\s*commands:\s*\[([\s\S]*?)\]\s*\}\)/);
  assert.ok(cmdBlockMatch, 'bloco commands de initPalette deve existir em public/app.js');
  const paletteCommands = [];
  const cmdRe = /\{\s*id:\s*'([^']+)'\s*,\s*label:\s*'([^']+)'\s*,\s*keywords:\s*'([^']*)'/g;
  let cm;
  while ((cm = cmdRe.exec(cmdBlockMatch[1])) !== null) {
    paletteCommands.push({ id: cm[1], label: cm[2], keywords: cm[3] });
  }
  const { searchAll } = await import(new URL('../public/js/search.js', import.meta.url));
  for (const q of ['sugestões', 'sugestoes']) {
    const groups = searchAll(q, { commands: paletteCommands });
    const cmdGroup = groups.find((g) => g.key === 'commands');
    assert.ok(cmdGroup && cmdGroup.results.some((r) => r.item.id === 'links-suggestions'), `Ctrl+K deve achar comando para "${q}"`);
  }
  console.log('PASS [0021:T10][0021:FR-020][0021:AC-28][0021:AC-29] manual com 8 seções em ordem sem jargão, ajuda <= 3 linhas, níveis e Ctrl+K acha sugestões');
} finally {
  if (serverIso) await new Promise((r) => serverIso.close(r));
  if (dbIso) dbIso.close();
  if (serverMock) await new Promise((r) => serverMock.close(r));
  if (dbMock) dbMock.close();
  if (server) await new Promise((r) => server.close(r));
  if (db) db.close();
  try {
    fs.rmSync(path.join(os.tmpdir(), 'agy', guid), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {}
}
