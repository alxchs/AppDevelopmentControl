import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolveInside, isPathWithinAllowedRoots } from '../src/paths.js';
import { detectFormat, addExternalDependency, removeExternalDependency, checkPreconditions, planWrite, applyWrite, planRemove, applyRemove, undoWrite, sha256Hex } from '../src/project-writer.js';
import { readProductionControl } from '../src/production.js';
import { linkKey } from '../src/project-links.js';

console.log('=== SPEC-0020: Testes de caminhos e editor textual JSON (T3a) ===');

// 1. Testes de resolveInside (NFR-004)
const guid = crypto.randomUUID();
const tmpBase = path.join(os.tmpdir(), 'agy', guid, 'desenv', 'utils', 'AppDevelopmentControl');
const allowedRoot = path.join(tmpBase, 'allowed');
const outsideRoot = path.join(tmpBase, 'outside');
fs.mkdirSync(path.join(allowedRoot, 'proj'), { recursive: true });
fs.mkdirSync(outsideRoot, { recursive: true });
fs.writeFileSync(path.join(outsideRoot, 'secret.json'), '{}');
fs.writeFileSync(path.join(allowedRoot, 'proj', 'control.json'), '{}');

try {
  assert.equal(isPathWithinAllowedRoots(path.join(allowedRoot, 'proj', 'control.json'), [allowedRoot]), true);
  assert.equal(isPathWithinAllowedRoots(path.join(allowedRoot, '..', 'outside', 'secret.json'), [allowedRoot]), false);

  const okInside = resolveInside([allowedRoot], path.join(allowedRoot, 'proj', 'control.json'));
  assert.equal(okInside.ok, true);

  const dotDot = resolveInside([allowedRoot], path.join(allowedRoot, 'proj', '..', '..', 'outside', 'secret.json'));
  assert.equal(dotDot.ok, false);

  // Junção / symlink apontando para fora das raízes permitidas
  const junctionPath = path.join(allowedRoot, 'proj', 'escape-link');
  let linkCreated = false;
  try {
    fs.symlinkSync(outsideRoot, junctionPath, process.platform === 'win32' ? 'junction' : 'dir');
    linkCreated = true;
  } catch {
    if (process.platform === 'win32') {
      execFileSync('cmd', ['/c', 'mklink', '/J', junctionPath, outsideRoot], { windowsHide: true });
      linkCreated = true;
    }
  }
  assert.equal(linkCreated, true, 'junção/symlink de teste deve ser criada');

  const escapeRes = resolveInside([allowedRoot], path.join(junctionPath, 'secret.json'));
  assert.equal(escapeRes.ok, false, 'junção apontando para fora deve ser recusada');
  console.log('PASS [0020:NFR-004] resolveInside recusa fora das raízes, .. e junção para fora');
} finally {
  try { fs.rmSync(path.join(os.tmpdir(), 'agy', guid), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}

// 2. Testes do editor textual JSON (AC-9)
const sampleItem = {
  project: 'KyraDB',
  project_id: 'PRJ-kyradb',
  kind: 'depends_on',
  strength: 'hard',
  note: 'usa motor “local” com acentuação: é/ã/ç',
  declared_at: '2026-12-07T12:00:00-03:00',
  declared_by: 'Alexandre (via AppDevelopmentControl)',
};

const variants = [
  {
    name: '2 espaços + LF + campo ausente',
    text: '{\n  "schema_version": "2.0",\n  "project": {\n    "name": "A"\n  }\n}\n',
    eol: '\n',
    indent: '  ',
    bom: '',
  },
  {
    name: '4 espaços + CRLF + BOM + campo ausente',
    text: '\uFEFF{\r\n    "schema_version": "2.0",\r\n    "specs": []\r\n}\r\n',
    eol: '\r\n',
    indent: '    ',
    bom: '\uFEFF',
  },
  {
    name: 'tabulação + LF + string com ] } \\" escapados',
    text: '{\n\t"schema_version": "2.0",\n\t"note": "texto com ] e } e \\"aspas\\" e “curvas”",\n\t"specs": []\n}\n',
    eol: '\n',
    indent: '\t',
    bom: '',
  },
  {
    name: 'external_dependencies vazio [] no início',
    text: '{\n  "external_dependencies": [],\n  "schema_version": "2.0"\n}\n',
    eol: '\n',
    indent: '  ',
    bom: '',
  },
  {
    name: 'external_dependencies com 1 item no meio',
    text: '{\r\n  "schema_version": "2.0",\r\n  "external_dependencies": [\r\n    {\r\n      "project": "Outro",\r\n      "kind": "related"\r\n    }\r\n  ],\r\n  "specs": []\r\n}\r\n',
    eol: '\r\n',
    indent: '  ',
    bom: '',
  },
  {
    name: 'external_dependencies no fim sem vírgula final',
    text: '{\n  "schema_version": "2.0",\n  "external_dependencies": [\n    {\n      "project": "Outro",\n      "kind": "part_of"\n    }\n  ]\n}',
    eol: '\n',
    indent: '  ',
    bom: '',
  },
];

for (const v of variants) {
  const fmt = detectFormat(v.text);
  assert.equal(fmt.eol, v.eol, `${v.name}: eol`);
  assert.equal(fmt.indent, v.indent, `${v.name}: indent`);
  assert.equal(fmt.bom, v.bom, `${v.name}: bom`);

  const addRes = addExternalDependency(v.text, sampleItem);
  assert.equal(addRes.ok, true, `${v.name}: add deve passar (${addRes.reason || ''})`);

  // Remover trecho inserido devolve o original byte a byte
  const reverted = addRes.newText.slice(0, addRes.insertStart) + addRes.newText.slice(addRes.insertEnd);
  assert.equal(reverted, v.text, `${v.name}: desfazer trecho deve devolver original byte a byte`);

  // Remover via removeExternalDependency preserva o resto do JSON
  const remRes = removeExternalDependency(addRes.newText, linkKey('A', 'depends_on', 'KyraDB'), 'A');
  assert.equal(remRes.ok, true, `${v.name}: remove deve passar (${remRes.reason || ''})`);
  const parsedAfterRem = JSON.parse(remRes.newText.replace(/^\uFEFF/, ''));
  const parsedOrig = JSON.parse(v.text.replace(/^\uFEFF/, ''));
  assert.deepEqual(parsedAfterRem.external_dependencies || [], parsedOrig.external_dependencies || []);
}
console.log('PASS [0020:AC-9] formatos CRLF, LF, tab, 4 espaços, BOM, strings escapadas, início/meio/fim');

// 200 iterações aleatórias confirmando reversibilidade byte a byte
const eols = ['\n', '\r\n'];
const indents = ['  ', '    ', '\t'];
for (let i = 0; i < 200; i++) {
  const eol = eols[i % 2];
  const indent = indents[i % 3];
  const hasBom = i % 5 === 0 ? '\uFEFF' : '';
  const hasField = i % 2 === 0;
  const existingCount = hasField ? (i % 4) : 0;
  const trailingNl = i % 3 === 0 ? eol : '';

  const obj = {
    schema_version: '2.0',
    project: { name: `P${i}`, note: 'aspas "aqui" e ] e }' },
    ...(hasField ? {
      external_dependencies: Array.from({ length: existingCount }, (_, k) => ({
        project: `Dep${k}`,
        kind: 'related',
        note: `nota ${k} ]}`,
      })),
    } : {}),
    specs: [],
  };
  const orig = hasBom + JSON.stringify(obj, null, indent).replace(/\n/g, eol) + trailingNl;
  const res = addExternalDependency(orig, { ...sampleItem, project: `Target${i}` });
  assert.equal(res.ok, true, `iteração ${i} falhou: ${res.reason}`);
  const back = res.newText.slice(0, res.insertStart) + res.newText.slice(res.insertEnd);
  assert.equal(back, orig, `iteração ${i}: remoção não devolveu original byte a byte`);
}
console.log('PASS 200 iterações aleatórias com reversibilidade byte a byte garantida');

// === T3b: Gravar, remover e desfazer com segurança ===
console.log('\n=== SPEC-0020: Testes de gravação atômica, eventos e desfazer (T3b) ===');

const guidB = crypto.randomUUID();
const rootB = path.join(os.tmpdir(), 'agy', guidB, 'desenv', 'utils', 'AppDevelopmentControl');
const allowedB = path.join(rootB, 'repos');
const outsideB = path.join(rootB, 'fora');
fs.mkdirSync(allowedB, { recursive: true });
fs.mkdirSync(outsideB, { recursive: true });

const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function makeValidControlJson(projectId, name) {
  return JSON.stringify({
    schema_version: '2.0',
    project: {
      project_id: projectId,
      name,
      updated_at: '2026-12-07T12:00:00-03:00',
    },
    summary: { total_specs: 0, total_points: 0, completed_specs: 0, completed_points: 0 },
    specs: [],
    dependencies: [],
    alerts: [],
    audit: { last_reconciled_at: '2026-12-07T12:00:00-03:00' },
  }, null, 2) + '\n';
}

function initGitProject(dir, projectId, name, withEvent = true) {
  fs.mkdirSync(path.join(dir, 'docs', 'production'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'production', 'production-control.json'), makeValidControlJson(projectId, name));
  if (withEvent) {
    const ev = JSON.stringify({
      event_id: 'EVT-0001',
      timestamp: '2026-12-07T10:00:00-03:00',
      project_id: projectId,
      entity_type: 'project',
      entity_id: projectId,
      event_type: 'project.baselined',
      actor: 'Alexandre',
      summary: 'Linha base inicial',
    }) + '\n';
    fs.writeFileSync(path.join(dir, 'docs', 'production', 'production-events.jsonl'), ev);
  }
  execFileSync('git', ['init', '-b', 'worktree-fixture'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['add', '.'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, env: gitEnv, windowsHide: true });
}

try {
  // [0020:AC-14][0020:FR-011][0020:FR-012][0020:FR-019] Pré-condições de recusa
  const noCtrlDir = path.join(allowedB, 'SemControle');
  fs.mkdirSync(noCtrlDir, { recursive: true });
  const rNoCtrl = checkPreconditions({ projectPath: noCtrlDir, allowedRoots: [allowedB] });
  assert.equal(rNoCtrl.ok, false);
  assert.equal(rNoCtrl.code, 'no_control');
  assert.equal(fs.existsSync(path.join(noCtrlDir, 'docs', 'production', 'production-control.json')), false);

  const invalidDir = path.join(allowedB, 'Invalido');
  fs.mkdirSync(path.join(invalidDir, 'docs', 'production'), { recursive: true });
  fs.writeFileSync(path.join(invalidDir, 'docs', 'production', 'production-control.json'), '{ invalido');
  const rInvalid = checkPreconditions({ projectPath: invalidDir, allowedRoots: [allowedB] });
  assert.equal(rInvalid.ok, false);
  assert.equal(rInvalid.code, 'invalid_control');

  const dirtyDir = path.join(allowedB, 'Sujo');
  initGitProject(dirtyDir, 'PRJ-sujo', 'Sujo');
  fs.appendFileSync(path.join(dirtyDir, 'docs', 'production', 'production-control.json'), ' ');
  const rDirty = checkPreconditions({ projectPath: dirtyDir, allowedRoots: [allowedB] });
  assert.equal(rDirty.ok, false);
  assert.equal(rDirty.code, 'dirty_files');

  const wtDir = path.join(allowedB, 'WorktreeOnly');
  initGitProject(wtDir, 'PRJ-wt', 'WorktreeOnly');
  const rWt = checkPreconditions({ projectPath: wtDir, allowedRoots: [allowedB], isWorktreeOnly: true });
  assert.equal(rWt.ok, false);
  assert.equal(rWt.code, 'worktree_only');

  const rOut = checkPreconditions({ projectPath: outsideB, allowedRoots: [allowedB] });
  assert.equal(rOut.ok, false);
  assert.equal(rOut.code, 'outside_roots');
  console.log('PASS [0020:AC-14][0020:FR-011][0020:FR-012][0020:FR-019] todas as recusas com motivo próprio');

  // Fluxo feliz: planWrite -> applyWrite -> AC-16 -> undoWrite -> planRemove -> applyRemove
  const happyDir = path.join(allowedB, 'Feliz');
  initGitProject(happyDir, 'PRJ-feliz', 'Feliz', true);
  const ctrlPath = path.join(happyDir, 'docs', 'production', 'production-control.json');
  const evPath = path.join(happyDir, 'docs', 'production', 'production-events.jsonl');
  const origCtrl = fs.readFileSync(ctrlPath, 'utf8');
  const origEv = fs.readFileSync(evPath, 'utf8');
  const linkObj = {
    link_key: linkKey('Feliz', 'depends_on', 'KyraDB'),
    from: 'Feliz',
    to: 'KyraDB',
    to_project_id: 'PRJ-kyradb',
    kind: 'depends_on',
    strength: 'hard',
    note: 'teste',
  };

  // [0020:AC-15] Falha forçada no rename e na linha de evento: original idêntico e zero .tmp
  const planForFail = planWrite({ projectPath: happyDir, allowedRoots: [allowedB], link: linkObj });
  assert.equal(planForFail.ok, true);

  const failRename = applyWrite({
    projectPath: happyDir,
    allowedRoots: [allowedB],
    link: linkObj,
    expectedSha256: planForFail.sha256,
    writeHooks: { renameSync: () => { throw new Error('EBUSY simulado'); } },
  });
  assert.equal(failRename.ok, false);
  assert.equal(fs.readFileSync(ctrlPath, 'utf8'), origCtrl);
  assert.equal(fs.readdirSync(path.join(happyDir, 'docs', 'production')).filter(f => f.endsWith('.tmp')).length, 0);

  const failEvent = applyWrite({
    projectPath: happyDir,
    allowedRoots: [allowedB],
    link: linkObj,
    expectedSha256: planForFail.sha256,
    writeHooks: { appendEvent: () => { throw new Error('disco cheio simulado'); } },
  });
  assert.equal(failEvent.ok, false);
  assert.equal(failEvent.code, 'event_write_failed');
  assert.equal(fs.readFileSync(ctrlPath, 'utf8'), origCtrl);
  assert.equal(fs.readFileSync(evPath, 'utf8'), origEv);
  console.log('PASS [0020:AC-15] falhas forçadas no rename e no evento deixam original intacto e zero .tmp');

  // Arquivo mudou entre preview e clique
  const changedRes = applyWrite({
    projectPath: happyDir,
    allowedRoots: [allowedB],
    link: linkObj,
    expectedSha256: 'hash-diferente',
  });
  assert.equal(changedRes.ok, false);
  assert.equal(changedRes.code, 'file_changed');

  // Gravação real + AC-16
  const planOk = planWrite({ projectPath: happyDir, allowedRoots: [allowedB], link: linkObj, now: () => Date.parse('2026-12-07T15:00:00Z') });
  const writeOk = applyWrite({ projectPath: happyDir, allowedRoots: [allowedB], link: linkObj, expectedSha256: planOk.sha256, now: () => Date.parse('2026-12-07T15:00:00Z') });
  assert.equal(writeOk.ok, true);

  const prodAfter = readProductionControl(happyDir);
  assert.ok(prodAfter.status === 'valid' || prodAfter.status === 'valid_with_alerts', `status inesperado: ${prodAfter.status}`);
  assert.equal(prodAfter.issues.filter(i => i.severity === 'error').length, 0, 'nenhum erro de validação após gravação');
  const evLines = fs.readFileSync(evPath, 'utf8').trim().split(/\r?\n/);
  assert.equal(evLines.length, 2);
  assert.equal(evLines[0] + '\n', origEv);
  assert.equal(JSON.parse(evLines[1]).event_type, 'project.link_added');
  console.log('PASS [0020:AC-16] evento acrescentado sem alterar histórico anterior e controle válido');

  // [0020:AC-11][0020:FR-013] Desfazer
  const undoRecord = {
    kind: 'depends_on',
    to_project: 'KyraDB',
    write_sha256: writeOk.newSha256,
    insert_start: writeOk.insertStart,
    insert_end: writeOk.insertEnd,
  };
  const undoChanged = undoWrite({
    projectPath: happyDir,
    allowedRoots: [allowedB],
    writeRecord: { ...undoRecord, write_sha256: 'alterado' },
  });
  assert.equal(undoChanged.ok, false);
  assert.equal(undoChanged.code, 'file_changed');

  const undoOk = undoWrite({ projectPath: happyDir, allowedRoots: [allowedB], writeRecord: undoRecord });
  assert.equal(undoOk.ok, true);
  assert.equal(sha256Hex(fs.readFileSync(ctrlPath, 'utf8')), sha256Hex(origCtrl));
  const evLinesUndo = fs.readFileSync(evPath, 'utf8').trim().split(/\r?\n/);
  assert.equal(evLinesUndo.length, 3);
  assert.equal(JSON.parse(evLinesUndo[2]).event_type, 'project.link_write_undone');
  console.log('PASS [0020:AC-11][0020:FR-013] desfazer restaura hash original e acrescenta evento sem apagar histórico');

  // [0020:AC-24] Gravar, commitar e remover do projeto
  execFileSync('git', ['add', '.'], { cwd: happyDir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'after undo'], { cwd: happyDir, env: gitEnv, windowsHide: true });
  const plan2 = planWrite({ projectPath: happyDir, allowedRoots: [allowedB], link: linkObj });
  assert.equal(plan2.ok, true, plan2.reason);
  const write2 = applyWrite({ projectPath: happyDir, allowedRoots: [allowedB], link: linkObj, expectedSha256: plan2.sha256 });
  assert.equal(write2.ok, true, write2.reason);
  execFileSync('git', ['add', '.'], { cwd: happyDir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'commit link'], { cwd: happyDir, env: gitEnv, windowsHide: true });

  const remPlan = planRemove({ projectPath: happyDir, allowedRoots: [allowedB], linkKeyToRemove: linkObj.link_key, sourceProject: 'Feliz' });
  assert.equal(remPlan.ok, true);
  const remOk = applyRemove({ projectPath: happyDir, allowedRoots: [allowedB], linkKeyToRemove: linkObj.link_key, sourceProject: 'Feliz', expectedSha256: remPlan.sha256 });
  assert.equal(remOk.ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(ctrlPath, 'utf8')).external_dependencies, []);
  console.log('PASS [0020:AC-24] remover do projeto funciona com pré-visualização e evento');

  // Histórico ausente criado com 1 linha
  const noEvDir = path.join(allowedB, 'SemEventos');
  initGitProject(noEvDir, 'PRJ-noev', 'SemEventos', false);
  const pNoEv = planWrite({ projectPath: noEvDir, allowedRoots: [allowedB], link: { ...linkObj, from: 'SemEventos' } });
  const wNoEv = applyWrite({ projectPath: noEvDir, allowedRoots: [allowedB], link: { ...linkObj, from: 'SemEventos' }, expectedSha256: pNoEv.sha256 });
  assert.equal(wNoEv.ok, true);
  assert.equal(fs.readFileSync(path.join(noEvDir, 'docs', 'production', 'production-events.jsonl'), 'utf8').trim().split(/\r?\n/).length, 1);
  console.log('PASS arquivo de histórico ausente criado com 1 linha');

  // [0020:FR-010] Nenhuma chamada de commit, add ou push em src/project-writer.js
  const writerSrc = fs.readFileSync(new URL('../src/project-writer.js', import.meta.url), 'utf8');
  assert.equal(/spawnSync\s*\(\s*['"]git['"]\s*,\s*\[[^\]]*['"](commit|add|push)['"]/.test(writerSrc), false);
  console.log('PASS [0020:FR-010] project-writer.js nunca executa git commit/add/push');

  // [0020:NFR-002] applyWrite em controle de ~1 MB <= 1000 ms
  const bigDir = path.join(allowedB, 'Grande1MB');
  const bigSpecs = Array.from({ length: 2600 }, (_, i) => ({
    id: `SPEC-${String(i + 1).padStart(4, '0')}`,
    title: `Especificação de teste número ${i + 1} para atingir 1 MB no arquivo de controle`,
    type: 'feature',
    state: 'completed',
    category: 'finalizadas',
    points: 3,
    progress: { percentage: 100 },
    evidence: ['test'],
    dependencies: [],
    blockers: [],
  }));
  const bigCtrl = {
    schema_version: '2.0',
    project: { project_id: 'PRJ-big', name: 'Grande1MB', updated_at: '2026-12-07T12:00:00-03:00' },
    summary: { total_specs: 2600, total_points: 7800, completed_specs: 2600, completed_points: 7800 },
    specs: bigSpecs,
    dependencies: [],
    alerts: [],
    audit: { last_reconciled_at: '2026-12-07T12:00:00-03:00' },
  };
  fs.mkdirSync(path.join(bigDir, 'docs', 'production'), { recursive: true });
  const bigCtrlPath = path.join(bigDir, 'docs', 'production', 'production-control.json');
  fs.writeFileSync(bigCtrlPath, JSON.stringify(bigCtrl, null, 2) + '\n');
  const bigSize = fs.statSync(bigCtrlPath).size;
  assert.ok(bigSize >= 950_000, `fixture deve ter ~1 MB (atual: ${bigSize} bytes)`);
  const bigPlan = planWrite({ projectPath: bigDir, allowedRoots: [allowedB], link: { ...linkObj, from: 'Grande1MB' } });
  assert.equal(bigPlan.ok, true, bigPlan.reason);
  const t0 = performance.now();
  const bigApply = applyWrite({ projectPath: bigDir, allowedRoots: [allowedB], link: { ...linkObj, from: 'Grande1MB' }, expectedSha256: bigPlan.sha256 });
  const dtMs = performance.now() - t0;
  assert.equal(bigApply.ok, true, bigApply.reason);
  assert.ok(dtMs <= 1000, `applyWrite em 1 MB levou ${dtMs.toFixed(1)} ms (limite 1000 ms)`);
  console.log(`PASS [0020:NFR-002] applyWrite em controle de ${(bigSize / 1024).toFixed(0)} KB levou ${dtMs.toFixed(1)} ms (<= 1000 ms)`);
} finally {
  try { fs.rmSync(path.join(os.tmpdir(), 'agy', guidB), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}
