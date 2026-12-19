// SPEC-0024 T5: textos da aba, resumo na lista e busca (AC-4, AC-9, AC-12..AC-15, NFR-003).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { folderRows, situationOf, summaryText, folderTerms, foldersHtml } from '../public/js/worktrees.js';
import { searchAll } from '../public/js/search.js';

const project = {
  name: 'Alfa', path: 'C:\\desenv\\utils\\Alfa', has_git: 1, main_branch: 'main', main_specs: [], uncommitted_count: 0,
  last_commit_date: '2026-12-01T10:00:00-03:00', last_commit_message: 'principal',
  worktrees: [
    { name: 'Alfa-velha', path: 'C:\\x\\Alfa-velha', type: 'leftover' },
    { name: 'Alfa-nova', path: 'C:\\x\\Alfa-nova', type: 'worktree', branch: 'claude/spec-0002', uncommitted_count: 2, ahead: 3,
      integration: 'ahead', days_since_activity: 0, last_commit_date: '2026-12-18T09:00:00-03:00', last_commit_message: '<b>x</b>',
      specs: [{ id: 'SPEC-0002', title: 'Dois', state: 'in_progress', folder: '002-dois', source: 'branch' }] },
    { name: 'Alfa-ida', path: 'C:\\x\\Alfa-ida', type: 'missing', branch: 'agy/ida' },
    { name: 'Alfa-ok', path: 'C:\\x\\Alfa-ok', type: 'worktree', branch: 'agy/ok', uncommitted_count: 0, ahead: 1, integration: 'integrated', days_since_activity: 4, specs: [] }
  ]
};

const rows = folderRows(project);
assert.deepEqual(rows.map(r => r.name), ['Alfa', 'Alfa-nova', 'Alfa-ok', 'Alfa-ida', 'Alfa-velha']);
const html = foldersHtml(project, { specs: [], branch_only: [] });
for (const text of ['criada por claude', 'SPEC-0002', 'pelo nome da branch', 'em andamento', 'sem spec identificada', '18/12/2026']) assert.ok(html.includes(text), `AC-4/AC-5: ${text}`);
assert.ok(!html.includes('<b>x</b>'), 'mensagem de commit escapada');
assert.deepEqual(situationOf(rows[1]), ['2 alterações não gravadas', '3 commits fora da principal'], 'AC-9');
assert.deepEqual(situationOf(rows[2]), ['sem alterações pendentes', '1 commit fora da principal', 'conteúdo já na principal', 'parada há 4 dias'], 'AC-9');
assert.deepEqual(situationOf(rows[3]), ['pasta não existe mais'], 'AC-13');
assert.deepEqual(situationOf(rows[4]), ['pasta sobrando (o git não a reconhece)'], 'AC-12');
console.log('PASS [0024:AC-4/AC-9/AC-12/AC-13] linhas da aba');

assert.equal(summaryText(project), '2 pastas paralelas · 1 com alterações não gravadas · última atividade 18/12/2026', 'AC-14');
assert.equal(summaryText({ worktrees: [] }), '', 'AC-14: projeto sem paralelas nao ganha linha');
console.log('PASS [0024:AC-14] resumo na lista');

for (const term of ['alfa-nova', 'claude/spec-0002', 'spec-0002']) assert.ok(folderTerms(project).includes(term), `AC-15: ${term}`);
const found = searchAll('spec-0002', { projects: [{ name: 'Alfa', folders: 'Alfa-nova claude/spec-0002 SPEC-0002' }] });
assert.equal(found[0]?.results[0]?.item.name, 'Alfa', 'AC-15: Ctrl+K leva ao projeto principal');
console.log('PASS [0024:AC-15] busca por pasta, branch e spec');

const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const block = css.slice(css.indexOf('/* SPEC-0024'));
assert.ok(!/(?<![-\w])red(?![-\w])|--ux-danger|#(f00|ff0000|e11d48|dc2626|ef4444)/i.test(block), 'NFR-003: sem vermelho');
console.log('PASS [0024:NFR-003] sem vermelho');
