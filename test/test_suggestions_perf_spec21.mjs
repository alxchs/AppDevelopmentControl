// SPEC-0021 T13: busca incremental sem mudanca nao regrava arquivos nem provas (NFR-001).
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppDb } from '../src/db.js';
import { searchPortfolioLinks } from '../src/link-search.js';

const guidDir = path.join(os.tmpdir(), 'claude', crypto.randomUUID());
const root = path.join(guidDir, 'desenv', 'utils', 'AppDevelopmentControl');
const dirA = path.join(root, 'ProjAlfa');
const dirB = path.join(root, 'ProjBeta');
fs.mkdirSync(dirA, { recursive: true });
fs.mkdirSync(dirB, { recursive: true });
fs.writeFileSync(path.join(dirA, 'run.ps1'), `cd "${dirB}"\n`);
fs.writeFileSync(path.join(dirB, 'README.md'), '# Beta\n');

const db = new AppDb(path.join(root, 'perf.db'));
try {
  const repo = db.getLinkSearchRepo();
  const writes = [];
  const save = repo.saveProjectSearch;
  repo.saveProjectSearch = (name, payload) => { writes.push(name); return save(name, payload); };
  const projects = [{ name: 'ProjAlfa', path: dirA }, { name: 'ProjBeta', path: dirB }];
  const run = () => searchPortfolioLinks({ projects, repo, allowedRoots: [root] });

  const first = await run();
  assert.deepEqual(writes, ['ProjAlfa', 'ProjBeta'], 'a 1a busca grava os dois projetos');

  writes.length = 0;
  const second = await run();
  assert.deepEqual(writes, [], 'sem mudanca nada e regravado');
  assert.equal(second.stats.filesRead, 0);
  assert.equal(second.stats.filesCached, 2);
  assert.deepEqual(second.evidence, first.evidence, 'as provas continuam iguais');
  assert.equal(db.getProjectEvidence('ProjAlfa').length, 1);
  const runRow = db.db.prepare("SELECT files_read, files_cached FROM link_search_runs WHERE run_kind = 'project' AND project_name = 'ProjAlfa'").get();
  assert.deepEqual({ ...runRow }, { files_read: 0, files_cached: 1 }, 'o resumo da execucao e atualizado');

  writes.length = 0;
  fs.rmSync(path.join(dirA, 'run.ps1'));
  const third = await run();
  assert.deepEqual(writes, ['ProjAlfa'], 'arquivo apagado regrava so o projeto dele');
  assert.equal(third.evidence.length, 0);
  console.log('PASS [0021:NFR-001] busca sem mudanca so atualiza o resumo; mudanca regrava o projeto');
} finally {
  db.close();
  fs.rmSync(guidDir, { recursive: true, force: true });
}
