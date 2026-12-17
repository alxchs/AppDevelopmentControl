import assert from 'node:assert/strict';
import {
  LINK_KINDS,
  LINK_STRENGTHS,
  linkKey,
  normalizeLink,
  resolveProject,
  validateNewLink,
  mergeLinks,
  buildProjectGraph,
} from '../src/project-links.js';
import { computeHealthStatus, computeSddMaturityScore } from '../src/evaluator.js';

console.log('=== SPEC-0020: Testes do núcleo puro de ligações entre projetos (T1) ===');

const projetos = [
  { name: 'KyraDB', project_id: 'PRJ-kyradb' },
  { name: 'Vivere', project_id: 'PRJ-vivere' },
  { name: 'AppDevelopmentControl', project_id: 'PRJ-adc' },
  { name: 'KillTask', project_id: 'PRJ-killtask' },
  { name: 'FolderOrganAIzer', project_id: null },
];

// [0020:FR-001][0020:FR-002] 4 tipos e força só em depends_on
assert.deepEqual(LINK_KINDS, ['depends_on', 'derived_from', 'part_of', 'related']);
assert.deepEqual(LINK_STRENGTHS, ['hard', 'soft']);

for (const kind of LINK_KINDS) {
  const res = validateNewLink(
    {
      from: 'Vivere',
      to: 'KyraDB',
      kind,
      strength: kind === 'depends_on' ? 'hard' : undefined,
      note: 'teste',
    },
    [],
    projetos,
  );
  assert.equal(res.valid, true, `tipo ${kind} deve ser aceito`);
  if (kind === 'depends_on') {
    assert.equal(res.link.strength, 'hard');
  } else {
    assert.equal(res.link.strength, null);
  }
}

const badStrength = validateNewLink(
  { from: 'Vivere', to: 'KyraDB', kind: 'part_of', strength: 'hard' },
  [],
  projetos,
);
assert.equal(badStrength.valid, false);
assert.equal(badStrength.code, 'strength_not_allowed');
console.log('PASS [0020:FR-001][0020:FR-002] 4 tipos aceitos e força restrita a depends_on');

// [0020:FR-004] Auto-ligação recusada
const selfLink = validateNewLink(
  { from: 'Vivere', to: 'vivere', kind: 'depends_on', strength: 'soft' },
  [],
  projetos,
);
assert.equal(selfLink.valid, false);
assert.equal(selfLink.code, 'self_link');
console.log('PASS [0020:FR-004] auto-ligação recusada (inclusive sem diferenciar caixa)');

// [0020:FR-005] Duplicada recusada; tipo diferente entre os mesmos projetos permitido
const existing = [
  {
    link_key: linkKey('Vivere', 'depends_on', 'KyraDB'),
    from: 'Vivere',
    to: 'KyraDB',
    kind: 'depends_on',
    state: 'in_project',
  },
];
const dup = validateNewLink(
  { from: 'vivere', to: 'kyradb', kind: 'depends_on', strength: 'hard' },
  existing,
  projetos,
);
assert.equal(dup.valid, false);
assert.equal(dup.code, 'duplicate_link');

const diffKind = validateNewLink(
  { from: 'Vivere', to: 'KyraDB', kind: 'related' },
  existing,
  projetos,
);
assert.equal(diffKind.valid, true);
console.log('PASS [0020:FR-005] ligação duplicada recusada e outro tipo entre os mesmos projetos aceito');

// Resolução por project_id primeiro e depois por nome sem caixa
const byId = resolveProject('NomeAntigo', 'PRJ-kyradb', projetos);
assert.equal(byId.found, true);
assert.equal(byId.project.name, 'KyraDB');

const byName = resolveProject('appdevelopmentcontrol', null, projetos);
assert.equal(byName.found, true);
assert.equal(byName.project.name, 'AppDevelopmentControl');

const missingProj = resolveProject('NaoExiste', null, projetos);
assert.equal(missingProj.found, false);
assert.equal(missingProj.reason, 'not_found');
console.log('PASS resolução por project_id e depois por nome sem caixa');

// Item malformado vira problemas, nunca exceção
assert.equal(normalizeLink(null).ok, false);
assert.equal(normalizeLink('texto').ok, false);
assert.equal(normalizeLink({ project: 'KyraDB', kind: 'invalido' }, 'Vivere').ok, false);
assert.equal(normalizeLink({ project: 'KyraDB', kind: 'depends_on', strength: 'mega' }, 'Vivere').ok, false);

// mergeLinks: todos os estados + declaração vence rascunho
const merged = mergeLinks(
  [
    {
      project: 'Vivere',
      dirty: false,
      links: [
        { project: 'KyraDB', project_id: 'PRJ-kyradb', kind: 'depends_on', strength: 'hard' },
        { project: 'Antigo', kind: 'derived_from' },
        'lixo-malformado',
      ],
    },
    {
      project: 'AppDevelopmentControl',
      dirty: true,
      links: [
        { project: 'KyraDB', kind: 'depends_on', strength: 'soft' },
      ],
    },
  ],
  [
    // Rascunho que já foi declarado em Vivere -> deve ser ignorado (declaração vence)
    { from: 'Vivere', to: 'KyraDB', kind: 'depends_on', strength: 'hard' },
    // Rascunho ativo
    { from: 'KillTask', to: 'AppDevelopmentControl', kind: 'part_of' },
  ],
  [
    // Gravada que sumiu do projeto
    { from: 'Vivere', to: 'KillTask', kind: 'related', written_at: '2026-12-07T10:00:00Z' },
  ],
  projetos,
);

const byPair = (f, t, k) => merged.links.find((l) => l.from === f && l.to === t && l.kind === k);
assert.equal(byPair('Vivere', 'KyraDB', 'depends_on').state, 'in_project');
assert.equal(byPair('AppDevelopmentControl', 'KyraDB', 'depends_on').state, 'awaiting_commit');
assert.equal(byPair('Vivere', 'Antigo', 'derived_from').state, 'target_missing');
assert.equal(byPair('KillTask', 'AppDevelopmentControl', 'part_of').state, 'draft');
assert.equal(byPair('Vivere', 'KillTask', 'related').state, 'missing_in_project');
assert.equal(merged.draftsCount, 1);
assert.ok(merged.problemas.some((p) => p.type === 'malformed_link'));
assert.ok(merged.problemas.some((p) => p.type === 'target_missing'));
assert.ok(merged.problemas.some((p) => p.type === 'missing_in_project'));
console.log('PASS mergeLinks com todos os estados, declaração vencendo rascunho e problemas sem exceção');

// [0020:AC-17][0020:AC-18][0020:AC-19][0020:AC-23][0020:AC-26] buildProjectGraph
const graph = buildProjectGraph(
  [
    { from: 'Vivere', to: 'KyraDB', kind: 'depends_on', strength: 'hard', state: 'in_project' },
    { from: 'AppDevelopmentControl', to: 'KyraDB', kind: 'depends_on', strength: 'soft', state: 'awaiting_commit' },
    // Ciclo: Vivere -> AppDevelopmentControl -> Vivere
    { from: 'Vivere', to: 'AppDevelopmentControl', kind: 'depends_on', strength: 'soft', state: 'in_project' },
    { from: 'AppDevelopmentControl', to: 'Vivere', kind: 'derived_from', state: 'in_project' },
    // Destino inexistente
    { from: 'Vivere', to: 'Fantasma', kind: 'depends_on', strength: 'soft', state: 'target_missing' },
  ],
  projetos,
);

// Provedora -> consumidora
const edgeKyraVivere = graph.edges.find((e) => e.from === 'KyraDB' && e.to === 'Vivere');
assert.ok(edgeKyraVivere, 'aresta deve apontar de provedor (KyraDB) para consumidor (Vivere)');
assert.equal(edgeKyraVivere.strength, 'hard');
assert.deepEqual(graph.mostUsed, { project: 'KyraDB', count: 2 });
assert.equal(graph.isolatedCount, 2); // KillTask e FolderOrganAIzer
assert.equal(graph.missingTargets.length, 1);
assert.equal(graph.missingTargets[0].name, 'Fantasma');
assert.ok(graph.cycles.length >= 1, 'ciclo entre Vivere e AppDevelopmentControl deve ser detectado');
console.log('PASS [0020:AC-17][0020:AC-18][0020:AC-19][0020:AC-23][0020:AC-26] grafo, direção, ciclo, mais usado, isolados e destino inexistente');

// [0020:FR-003] Saúde e SDD não mudam com ou sem ligações
const sampleProj = {
  name: 'Vivere',
  days_since_last_commit: 1,
  specs_done: 2,
  specs_total: 4,
  alexandre_actions_count: 0,
  has_readme: 1,
  has_agent_context: 1,
  has_status: 1,
  has_decisions: 1,
  has_changelog: 1,
  commit_count_7d: 5,
};
const hBefore = computeHealthStatus(sampleProj);
const sBefore = computeSddMaturityScore(sampleProj);
const hAfter = computeHealthStatus({ ...sampleProj, external_links: merged.links });
const sAfter = computeSddMaturityScore({ ...sampleProj, external_links: merged.links });
assert.deepEqual(hAfter, hBefore);
assert.deepEqual(sAfter, sBefore);
console.log('PASS [0020:FR-003] saúde e SDD idênticos com e sem ligações');

// === T2: Persistência, scanner e rotas de leitura ===
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { createServer } from '../src/server.js';

console.log('\n=== SPEC-0020: Testes de persistência, scanner e leitura (T2) ===');

const guid = crypto.randomUUID();
const tmpRoot = path.join(os.tmpdir(), 'agy', guid, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpRoot, 'repos');
fs.mkdirSync(reposRoot, { recursive: true });

function makeControl(projectId, extDeps = []) {
  return JSON.stringify({
    schema_version: '2.0',
    project: {
      project_id: projectId,
      name: projectId.replace('PRJ-', ''),
      updated_at: '2026-12-07T12:00:00-03:00',
    },
    summary: { total_specs: 0, total_points: 0, completed_specs: 0, completed_points: 0 },
    specs: [],
    dependencies: [],
    alerts: [],
    audit: { last_reconciled_at: '2026-12-07T12:00:00-03:00' },
    external_dependencies: extDeps,
  }, null, 2);
}

function initGitProj(name, projectId, extDeps = [], commitControl = true, targetRepos = reposRoot) {
  const dir = path.join(targetRepos, name);
  fs.mkdirSync(path.join(dir, 'docs', 'production'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n`);
  const gitEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: 'NUL',
    GIT_CONFIG_SYSTEM: 'NUL',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  execFileSync('git', ['init', '-b', 'worktree-fixture'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['add', 'README.md'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, env: gitEnv, windowsHide: true });
  fs.writeFileSync(path.join(dir, 'docs', 'production', 'production-control.json'), makeControl(projectId, extDeps));
  if (commitControl) {
    execFileSync('git', ['add', 'docs/production/production-control.json'], { cwd: dir, env: gitEnv, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'add control'], { cwd: dir, env: gitEnv, windowsHide: true });
  }
  return { dir, gitEnv };
}

let db = null;
let server = null;
try {
  const pA = initGitProj('ProjA', 'PRJ-proja', [
    { project: 'ProjB', project_id: 'PRJ-projb', kind: 'depends_on', strength: 'hard', note: 'usa B' },
  ], true);
  const pB = initGitProj('ProjB', 'PRJ-projb', [
    { project: 'ProjC', kind: 'derived_from' },
  ], false); // não commitado -> awaiting_commit
  const pC = initGitProj('ProjC', 'PRJ-projc', [
    { project: 'Fantasma', kind: 'depends_on', strength: 'soft' },
  ], true);

  const dbPath = path.join(tmpRoot, 'test-t2.db');
  db = new AppDb(dbPath);
  const scanner = new ProjectScanner(db, reposRoot);
  scanner.scanAll();

  server = createServer({ db, scanner, allowedRoots: [reposRoot] });
  server.keepAliveTimeout = 60000;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // [0020:AC-25][0020:AC-10][0020:AC-26] GET /api/links
  let resp = await fetch(`${baseUrl}/api/links`);
  if (resp.status !== 200) console.error('GET /api/links error:', await resp.clone().text());
  assert.equal(resp.status, 200);
  let data = await resp.json();
  const findL = (f, t) => data.links.find((l) => l.from === f && l.to === t);
  assert.equal(findL('ProjA', 'ProjB')?.state, 'in_project');
  assert.equal(findL('ProjB', 'ProjC')?.state, 'awaiting_commit');
  assert.equal(findL('ProjC', 'Fantasma')?.state, 'target_missing');
  console.log('PASS [0020:AC-25][0020:AC-10][0020:AC-26] GET /api/links reflete in_project, awaiting_commit e target_missing');

  // GET /api/projects/:name/links
  resp = await fetch(`${baseUrl}/api/projects/ProjB/links`);
  assert.equal(resp.status, 200);
  const bLinks = await resp.json();
  assert.equal(bLinks.used_by.length, 1);
  assert.equal(bLinks.used_by[0].from, 'ProjA');
  assert.equal(bLinks.derived_from.length, 1);
  assert.equal(bLinks.derived_from[0].to, 'ProjC');
  console.log('PASS GET /api/projects/:name/links agrupa corretamente');

  // [0020:FR-015][0020:AC-27] Ligação gravada e depois removida à mão vira missing_in_project
  const writtenLink = {
    link_key: linkKey('ProjA', 'related', 'ProjC'),
    from: 'ProjA',
    to: 'ProjC',
    to_project_id: 'PRJ-projc',
    kind: 'related',
    strength: null,
    note: 'gravada antes',
  };
  db.markLinkWritten(writtenLink, { sha256: 'abc' });
  scanner.scanAll();
  resp = await fetch(`${baseUrl}/api/links`);
  data = await resp.json();
  assert.equal(findL('ProjA', 'ProjC')?.state, 'missing_in_project');
  console.log('PASS [0020:FR-015][0020:AC-27] ligação gravada removida do arquivo vira missing_in_project');

  // Importação absent não apaga rascunhos; rejected mantém última boa
  const draft = db.createLinkDraft({
    link_key: linkKey('ProjC', 'part_of', 'ProjA'),
    from: 'ProjC',
    to: 'ProjA',
    kind: 'part_of',
    strength: null,
    note: 'rascunho protegido',
  });
  assert.equal(draft.status, 'draft');

  // Rejeitado em ProjA mantém última boa
  fs.writeFileSync(path.join(pA.dir, 'docs', 'production', 'production-control.json'), '{ invalido');
  scanner.scanAll();
  resp = await fetch(`${baseUrl}/api/links`);
  data = await resp.json();
  assert.ok(findL('ProjA', 'ProjB'), 'rejected deve manter última importação boa');

  // Absent em ProjC não apaga rascunho de ProjC
  fs.rmSync(path.join(pC.dir, 'docs', 'production', 'production-control.json'));
  scanner.scanAll();
  resp = await fetch(`${baseUrl}/api/links`);
  data = await resp.json();
  assert.equal(findL('ProjC', 'ProjA')?.state, 'draft', 'importação absent não deve apagar rascunho');
  console.log('PASS importação absent preserva rascunhos e rejected mantém última boa');

  await new Promise((resolve) => server.close(resolve));
  server = null;
  db.close();
  db = null;
} finally {
  if (server) { try { await new Promise((resolve) => server.close(resolve)); } catch {} }
  if (db) { try { db.close(); } catch {} }
  try { fs.rmSync(path.join(os.tmpdir(), 'agy', guid), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}

// === T4: Rotas de ligação, guarda e token ===
console.log('\n=== SPEC-0020: Testes HTTP de segurança, guarda e token (T4) ===');
const guidT4 = crypto.randomUUID();
const rootT4 = path.join(os.tmpdir(), 'agy', guidT4, 'desenv', 'utils', 'AppDevelopmentControl');
const reposT4 = path.join(rootT4, 'repos');
fs.mkdirSync(reposT4, { recursive: true });
let dbT4 = null;
let srvLoop = null;
let srvRemote = null;

try {
  const p1 = initGitProj('Alfa', 'PRJ-alfa', [], true, reposT4);
  initGitProj('Beta', 'PRJ-beta', [], true, reposT4);
  const alfaCtrlPath = path.join(p1.dir, 'docs', 'production', 'production-control.json');
  const origAlfaCtrl = fs.readFileSync(alfaCtrlPath, 'utf8');

  dbT4 = new AppDb(path.join(rootT4, 'test-t4.db'));
  const scannerT4 = new ProjectScanner(dbT4, reposT4);
  scannerT4.scanAll();

  let fakeNow = Date.parse('2026-12-07T18:00:00Z');
  srvLoop = createServer({
    db: dbT4,
    scanner: scannerT4,
    allowedRoots: [reposT4],
    now: () => fakeNow,
  });
  await new Promise((resolve) => srvLoop.listen(0, '127.0.0.1', resolve));
  srvLoop.keepAliveTimeout = 60000;
  const portL = srvLoop.address().port;
  const urlL = `http://127.0.0.1:${portL}`;

  // OPTIONS /api/links -> 403 sem CORS
  const optRes = await fetch(`${urlL}/api/links`, { method: 'OPTIONS' });
  assert.equal(optRes.status, 403);
  assert.equal(optRes.headers.get('access-control-allow-origin'), null);

  // [0020:AC-34] Remote client (192.168.1.50): can_write=false, rascunho permitido, gravar recusado
  srvRemote = createServer({
    db: dbT4,
    scanner: scannerT4,
    allowedRoots: [reposT4],
    getRemoteAddress: () => '192.168.1.50',
  });
  await new Promise((resolve) => srvRemote.listen(0, '127.0.0.1', resolve));
  srvRemote.keepAliveTimeout = 60000;
  const urlR = `http://127.0.0.1:${srvRemote.address().port}`;

  const rLinks = await fetch(`${urlR}/api/links`);
  assert.equal(rLinks.status, 200);
  assert.equal(rLinks.headers.get('access-control-allow-origin'), null);
  assert.equal((await rLinks.json()).can_write, false);

  // Rascunho pela LAN permitido
  const rDraft = await fetch(`${urlR}/api/links`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Alfa', to: 'Beta', kind: 'depends_on', strength: 'hard', note: 'via lan' }),
  });
  assert.equal(rDraft.status, 201);
  const draftKey = (await rDraft.json()).link.link_key;

  // Gravar pela LAN recusado
  const rWritePreview = await fetch(`${urlR}/api/links/${draftKey}/write-preview`, { method: 'POST', body: '{}' });
  const rWritePreviewJson = await rWritePreview.json();
  assert.equal(rWritePreviewJson.code, 'remote_client', JSON.stringify(rWritePreviewJson));
  const rWrite = await fetch(`${urlR}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'qualquer' }),
  });
  assert.equal(rWrite.status, 403);
  console.log('PASS [0020:AC-34] cliente remoto: can_write=false, rascunho ok, gravar recusado (403)');

  // Origin de outro site e Host de DNS rebinding recusados
  const crossOrigin = await fetch(`${urlL}/api/links`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    body: JSON.stringify({ from: 'Beta', to: 'Alfa', kind: 'related' }),
  });
  assert.equal(crossOrigin.status, 403);

  const rebindRes = await fetch(`${urlL}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Host: 'evil.example:3333' },
    body: JSON.stringify({ token: 'qualquer' }),
  });
  assert.equal(rebindRes.status, 403);
  console.log('PASS Origin de outro site e Host de DNS rebinding recusados (403)');

  // Sem token e token vencido -> 403 e arquivo intacto
  const noTok = await fetch(`${urlL}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(noTok.status, 403);

  const prevRes = await fetch(`${urlL}/api/links/${draftKey}/write-preview`, { method: 'POST', body: '{}' });
  const prevJson = await prevRes.json();
  assert.equal(prevJson.ok, true);
  assert.ok(prevJson.token);

  // Avança relógio 3 minutos -> token vencido
  fakeNow += 3 * 60 * 1000;
  const expTok = await fetch(`${urlL}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: prevJson.token }),
  });
  assert.equal(expTok.status, 403);
  assert.equal(fs.readFileSync(alfaCtrlPath, 'utf8'), origAlfaCtrl);
  console.log('PASS [0020:AC-8][0020:FR-007] sem token e token vencido recusados com 403 e arquivo intacto');

  // Fluxo feliz: write-preview -> write -> token reutilizado recusado -> undo
  const prev2 = await (await fetch(`${urlL}/api/links/${draftKey}/write-preview`, { method: 'POST', body: '{}' })).json();
  assert.equal(prev2.ok, true);
  const wOk = await fetch(`${urlL}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: prev2.token }),
  });
  assert.equal(wOk.status, 200);
  const wJson = await wOk.json();
  assert.equal(wJson.state, 'awaiting_commit');
  assert.ok(wJson.undoToken);

  // Token reutilizado recusado
  const reused = await fetch(`${urlL}/api/links/${draftKey}/write`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: prev2.token }),
  });
  assert.equal(reused.status, 403);

  // Undo com undoToken
  const uOk = await fetch(`${urlL}/api/links/${draftKey}/undo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: wJson.undoToken }),
  });
  assert.equal(uOk.status, 200);
  assert.equal(fs.readFileSync(alfaCtrlPath, 'utf8'), origAlfaCtrl);
  console.log('PASS fluxo completo preview -> write -> token reutilizado (403) -> undo');

  // === T5: Manual e ajuda ===
  console.log('\n=== SPEC-0020: Testes do manual e ajuda curta (T5) ===');
  const manualDisk = fs.readFileSync(new URL('../docs/manual-ligacoes.md', import.meta.url), 'utf8');
  const manRes = await fetch(`${urlL}/api/manual/links`);
  assert.equal(manRes.status, 200);
  const manText = await manRes.text();
  assert.equal(manText, manualDisk, 'GET /api/manual/links deve devolver exatamente docs/manual-ligacoes.md');

  const expectedSections = [
    '## 1. O que é uma ligação e por que é opcional',
    '## 2. Os 4 tipos de ligação',
    '## 3. Passo a passo com o assistente',
    '## 4. O que significa gravar no projeto',
    '## 5. Os estados de uma ligação',
    '## 6. Como remover e desfazer',
    '## 7. Perguntas frequentes e o que fazer em cada aviso',
  ];
  let lastPos = -1;
  for (const sec of expectedSections) {
    const idx = manText.indexOf(sec);
    assert.ok(idx > lastPos, `seção ausente ou fora de ordem: ${sec}`);
    lastPos = idx;
  }

  const { WIZARD_HELP, WRITER_ERROR_MESSAGES } = await import(new URL('../public/js/links-help.js', import.meta.url));
  for (const [k, h] of Object.entries(WIZARD_HELP)) {
    assert.ok(Array.isArray(h.lines) && h.lines.length >= 1 && h.lines.length <= 3, `ajuda ${k} passou de 3 linhas`);
  }

  const forbiddenRe = /\b(json|endpoint)\b/i;
  assert.equal(forbiddenRe.test(manText), false, 'manual não pode conter jargão técnico (json/endpoint)');
  const helpSrc = fs.readFileSync(new URL('../public/js/links-help.js', import.meta.url), 'utf8');
  assert.equal(forbiddenRe.test(helpSrc), false, 'links-help.js não pode conter jargão técnico (json/endpoint)');

  const requiredCodes = [
    'no_project', 'worktree_only', 'outside_roots', 'no_control', 'invalid_control',
    'dirty_files', 'file_changed', 'edit_failed', 'write_failed', 'event_write_failed',
    'remove_failed', 'no_undo_record', 'undo_invalid_json', 'remote_client', 'invalid_token',
  ];
  for (const code of requiredCodes) {
    const m = WRITER_ERROR_MESSAGES[code];
    assert.ok(m && m.what && m.why && m.action, `recusa ${code} precisa de what, why e action`);
  }
  console.log('PASS [0020:FR-018][0020:AC-30][0020:AC-31][0020:AC-33] manual único, 7 seções na ordem, ajuda <= 3 linhas, sem jargão e todas recusas traduzidas');

  // === T6: Unidade da tela Ligações (rodapé e desenho SVG com 100 projetos e 300 ligações) ===
  console.log('\n=== SPEC-0020: Testes de unidade da tela Ligações (T6) ===');
  const { buildLinksFooter, renderLinksSvg } = await import(new URL('../public/js/links.js', import.meta.url));
  const foot = buildLinksFooter({ mostUsed: { project: 'KyraDB', count: 3 }, isolatedCount: 5 });
  assert.equal(foot, 'KyraDB é usado por 3 projeto(s) · 5 projeto(s) sem ligação (normal)');

  const bigNodes = Array.from({ length: 100 }, (_, i) => ({ id: `P${i}`, name: `P${i}`, missing: false }));
  const bigEdges = Array.from({ length: 300 }, (_, i) => {
    const a = i % 99;
    const b = (a + 1 + (i % 5)) % 100;
    return {
      link_key: `k${i}`,
      from: `P${Math.min(a, b)}`,
      to: `P${Math.max(a, b) === Math.min(a, b) ? (b + 1) % 100 : Math.max(a, b)}`,
      kind: i % 4 === 0 ? 'depends_on' : i % 4 === 1 ? 'derived_from' : i % 4 === 2 ? 'part_of' : 'related',
      strength: i % 2 === 0 ? 'hard' : 'soft',
      state: 'in_project',
      bidirectional: i % 4 === 3,
    };
  });
  const tSvg0 = performance.now();
  const svgOut = renderLinksSvg({ nodes: bigNodes, edges: bigEdges, cycles: [] });
  const tSvgMs = performance.now() - tSvg0;
  assert.ok(svgOut.includes('<svg') && svgOut.includes('P99'), 'SVG deve conter os nós');
  assert.ok(tSvgMs <= 300, `renderLinksSvg com 100 nós e 300 ligações levou ${tSvgMs.toFixed(1)} ms (limite 300 ms)`);
  console.log(`PASS [0020:AC-19][0020:NFR-001] rodapé e SVG de 100 projetos / 300 ligações em ${tSvgMs.toFixed(1)} ms (<= 300 ms)`);
} finally {
  if (srvRemote) { try { await new Promise((resolve) => srvRemote.close(resolve)); } catch {} }
  if (srvLoop) { try { await new Promise((resolve) => srvLoop.close(resolve)); } catch {} }
  if (dbT4) { try { dbT4.close(); } catch {} }
  try { fs.rmSync(path.join(os.tmpdir(), 'agy', guidT4), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}
