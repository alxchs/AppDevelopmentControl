// SPEC-0024 T3: ligacao pasta -> spec, com a origem (AC-5, AC-6, AC-7, AC-8).
import assert from 'node:assert/strict';
import path from 'node:path';
import { AppDb } from '../src/db.js';
import { ProjectScanner } from '../src/scanner.js';
import { makeFixture, initRepo, commit, git, samePath } from './spec24-fixture.mjs';

const fx = makeFixture();
const main = path.join(fx.base, 'Alfa');
const solo = path.join(fx.base, 'Solo');
const dir = name => path.join(fx.outside, name);
const spec = title => `# ${title}\n`;
let db;
const specsOf = name => db.getProjectByName('Alfa').worktrees.find(w => samePath(w.path, dir(name))).specs;
const brief = list => list.map(s => `${s.id}:${s.source}`);

try {
  initRepo(main, {
    'README.md': '# Alfa\n',
    'docs/specs/001-alfa/spec.md': spec('Spec Um'),
    'docs/specs/002-beta/spec.md': spec('Spec Dois'),
    'docs/specs/002-beta/tasks.md': '- [x] a\n- [ ] b\n',
    'docs/specs/003-gama/spec.md': spec('Spec Tres'),
    'docs/specs/004-antiga/spec.md': spec('Quatro da principal')
  });
  for (const [name, branch] of [['porbranch', 'claude/spec-0002-ajuste'], ['porarquivo', 'claude/ajuste'], ['porcommit', 'agy/melhoria'],
    ['porcontexto', 'codex/ideia'], ['outrocontexto', 'codex/outra'], ['semnada', 'claude/limpeza'], ['quatro', 'claude/nova-quatro']]) {
    git(['worktree', 'add', '-q', '-b', branch, dir(name)], main);
  }
  commit(dir('porbranch'), 'feat: ajuste', { 'x.txt': '1\n' });
  commit(dir('porarquivo'), 'docs: tarefas', { 'docs/specs/003-gama/tasks.md': '- [x] a\n' });
  commit(dir('porcommit'), 'feat(spec-0001): melhora', { 'y.txt': '1\n' });
  commit(dir('porcontexto'), 'feat: ideia', { 'AGENT_CONTEXT.md': 'CURRENT PHASE  SPEC-0002 em curso\nCURRENT BRANCH codex/ideia\n' });
  commit(dir('outrocontexto'), 'feat: outra', { 'AGENT_CONTEXT.md': 'CURRENT PHASE  SPEC-0002 em curso\nCURRENT BRANCH main\n' });
  commit(dir('semnada'), 'chore: versao 2 de 2026, 001 arquivos', { 'z.txt': '1\n' });
  commit(dir('quatro'), 'feat: nova', { 'docs/specs/004-nova/spec.md': spec('Quatro da pasta') });

  // Pasta criada antes de a spec existir: a ligacao pela branch usa o que a principal conhece.
  git(['worktree', 'add', '-q', '-b', 'claude/spec-0009-cedo', dir('cedo')], main);
  commit(main, 'docs: spec nove', { 'docs/specs/009-nove/spec.md': spec('Spec Nove') });

  initRepo(solo, { 'docs/specs/007-solo/spec.md': spec('Spec Sete'), 'AGENT_CONTEXT.md': 'CURRENT PHASE  spec-7 pronta\nCURRENT BRANCH main\n' });

  db = new AppDb(path.join(fx.root, 'links.db'));
  const scanner = new ProjectScanner(db, fx.base);
  scanner.scanAll();
  await scanner.enrichWorktrees();

  assert.deepEqual(brief(specsOf('porbranch')), ['002:branch'], 'AC-5: pelo nome da branch');
  assert.equal(specsOf('porbranch')[0].title, 'Spec Dois', 'AC-5: titulo');
  assert.equal(specsOf('porbranch')[0].state, 'in_progress', 'AC-5: estado');
  assert.deepEqual(brief(specsOf('porarquivo')), ['003:files'], 'AC-5: pelos arquivos alterados');
  assert.deepEqual(brief(specsOf('porcommit')), ['001:commits'], 'AC-5: pelos commits');
  assert.deepEqual(brief(specsOf('porcontexto')), ['002:context'], 'AC-5: pelo contexto que declara a branch');
  assert.deepEqual(brief(specsOf('cedo')), ['009-nove:branch'], 'AC-5: spec que a pasta ainda nao tem');
  console.log('PASS [0024:AC-5/FR-002/FR-003] spec ligada com origem, na ordem da spec');

  assert.deepEqual(specsOf('outrocontexto'), [], 'AC-6: contexto de outra branch nao vale');
  assert.deepEqual(specsOf('semnada'), [], 'AC-6: numero solto nao e spec');
  console.log('PASS [0024:AC-6] sem indicio, sem spec');

  assert.equal(specsOf('quatro')[0].title, 'Quatro da pasta', 'AC-7: titulo da spec daquela pasta');
  console.log('PASS [0024:AC-7] mesmo numero, titulo da pasta paralela');

  const soloRec = db.getProjectByName('Solo');
  assert.equal(soloRec.main_branch, 'main', 'AC-8: branch atual');
  assert.deepEqual(brief(soloRec.main_specs), ['007:context'], 'AC-8: spec da pasta unica');
  git(['switch', '-q', '-c', 'claude/spec-007-fix'], solo);
  scanner.scanAll();
  await scanner.enrichWorktrees();
  assert.equal(db.getProjectByName('Solo').main_branch, 'claude/spec-007-fix', 'AC-8: branch atual apos trocar');
  assert.deepEqual(brief(db.getProjectByName('Solo').main_specs), ['007:branch'], 'AC-8: spec pela branch');
  console.log('PASS [0024:AC-8] projeto de uma pasta so mostra branch e spec');
} finally {
  db?.close();
  fx.dispose();
}
