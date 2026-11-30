// SPEC-0019: procurar tudo com Ctrl+K (indice local, busca aproximada, grupos e destaque)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { AppDb } from '../src/db.js';
import { createServer } from '../src/server.js';

console.log('=== SPEC-0019: Procurar tudo com Ctrl+K ===');
const { searchAll, matchItem, highlight, editDistance, GROUPS } = await import(new URL('../public/js/search.js', import.meta.url));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// FR-001, FR-002: indice local com projetos, specs (com apelido), pendencias e commits
const tmpRoot = path.join(os.tmpdir(), 'claude', crypto.randomUUID(), 'spec19-tests');
fs.mkdirSync(tmpRoot, { recursive: true });
const db = new AppDb(path.join(tmpRoot, 'test.db'));
db.db.prepare("INSERT INTO projects (name, path, purpose, stack) VALUES ('Vivere', 'c:/x/Vivere', 'Gestao de vendas', 'Node')").run();
db.db.prepare("INSERT INTO project_specs (project_name, spec_id, spec_name, status) VALUES ('Vivere', '001-a', 'Spec antiga', 'done')").run();
db.db.prepare("INSERT INTO production_specs (project_name, spec_id, title, state, raw_json) VALUES ('Vivere', 'SPEC-0092', 'Relatórios cabem na tela', 'completed', ?)").run(JSON.stringify({ legacy_ids: ['Q109'] }));
db.saveAlexandreActions('Vivere', [{ file_path: 'DECISIONS.md', title: 'PENDING DECISION', snippet: 'Escolher porta do servidor', body: 'Escolher porta do servidor', line: 4 }]);
db.db.prepare("INSERT INTO project_recent_commits (project_name, hash, short_hash, message, date_iso) VALUES ('Vivere', 'abcdef1234', 'abcdef1', 'feat(q88): etiquetas do cliente', '2026-11-29T10:00:00Z')").run();
const server = createServer({ db, allowedRoots: [tmpRoot] });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const index = await new Promise((resolve, reject) => {
  http.get({ hostname: '127.0.0.1', port: server.address().port, path: '/api/search-index' }, (res) => {
    let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve(JSON.parse(d)));
  }).on('error', reject);
});
server.close();
db.close();
try { fs.rmSync(path.join(tmpRoot, '..'), { recursive: true, force: true }); } catch (e) {}
assert.deepStrictEqual(Object.keys(index), ['projects', 'specs', 'actions', 'commits']);
assert.strictEqual(index.projects[0].name, 'Vivere');
assert(index.specs.some((s) => s.id === 'SPEC-0092' && s.alias === 'Q109') && index.specs.some((s) => s.id === '001-a'));
assert.strictEqual(index.actions[0].text, 'Escolher porta do servidor');
assert(index.actions[0].fingerprint, 'pendencia com impressao para abrir na caixa');
assert.strictEqual(index.commits[0].hash, 'abcdef1');
console.log('PASS [0019:FR-001][0019:FR-002] /api/search-index local com projetos, specs (com apelido), pendencias e commits');

// AC-2: grupos na ordem, ate 8 por grupo, com destaque
const big = { ...index, specs: [...index.specs, ...Array.from({ length: 20 }, (_, i) => ({ project: 'Vivere', id: `SPEC-1${i}`, title: `Relatório ${i}` }))], commands: [{ label: 'Relatório de teste', keywords: '' }] };
const res = searchAll('relat', big);
assert.deepStrictEqual(res.map((g) => g.label), ['Specs', 'Ações']);
assert.deepStrictEqual(GROUPS.map((g) => g.label), ['Specs', 'Projetos', 'Pendências', 'Commits', 'Ações']);
assert.strictEqual(res[0].results.length, 8);
assert.strictEqual(res[0].total, 21);
const top = res[0].results.find((r) => r.item.id === 'SPEC-0092');
assert(top, 'spec real entre as 8');
assert.strictEqual(highlight(top.item.title, top.ranges.title, esc), '<mark>Relat</mark>órios cabem na tela');
console.log('PASS [0019:AC-2] grupos Specs, Projetos, Pendencias, Commits, Acoes; ate 8 por grupo; trecho destacado');

// AC-4: sem acento e com erro de digitacao
assert(matchItem('relatorio', { t: 'Relatórios cabem na tela' }), 'sem acento');
assert(matchItem('vivre', { t: 'Vivere' }), 'letra faltando');
assert(matchItem('vievre', { t: 'Vivere' }), 'letra trocada');
assert(matchItem('q109', { t: 'x', id: 'SPEC-0092 Q109' }), 'apelido da spec');
assert(!matchItem('kyra', { t: 'Vivere' }), 'sem falso positivo');
assert.strictEqual(editDistance('vivre', 'viver'), 1);
assert(searchAll('vivre', index).some((g) => g.key === 'projects'), 'projeto achado com erro');
console.log('PASS [0019:AC-4] acha sem acento, com letra faltando ou trocada e pelo apelido da spec');

// Destaque nunca injeta HTML
assert.strictEqual(highlight('<b>x</b> relat', [[9, 14]], esc), '&lt;b&gt;x&lt;/b&gt; <mark>relat</mark>');

// NFR-001: portfolio do tamanho atual (31 projetos, 458 specs, 20 pendencias, 155 commits)
const words = ['relatorio', 'venda', 'estoque', 'login', 'tema', 'radar', 'busca', 'cliente', 'etiqueta', 'servidor', 'backup', 'janela'];
const synth = {
  projects: Array.from({ length: 31 }, (_, i) => ({ name: `Projeto${i}`, purpose: `${words[i % 12]} e ${words[(i + 3) % 12]}`, stack: 'Node' })),
  specs: Array.from({ length: 458 }, (_, i) => ({ project: `Projeto${i % 31}`, id: `SPEC-${String(i).padStart(4, '0')}`, title: `${words[i % 12]} ${words[(i * 7) % 12]} numero ${i}` })),
  actions: Array.from({ length: 20 }, (_, i) => ({ project: `Projeto${i}`, title: 'x', text: `decidir ${words[i % 12]}` })),
  commits: Array.from({ length: 155 }, (_, i) => ({ project: `Projeto${i % 31}`, hash: 'abc', message: `feat: ${words[i % 12]} ${i}` })),
  commands: [{ label: 'Sincronizar' }]
};
const times = [];
for (const q of ['relat', 'relatorio venda', 'vivre', 'servidr', 'spec-0123', 'x']) {
  const t = performance.now();
  searchAll(q, synth);
  times.push(performance.now() - t);
}
const worst = Math.max(...times);
console.log('  tempos (ms):', times.map((x) => x.toFixed(1)).join(', '));
assert(worst < 150, `busca mais lenta levou ${worst.toFixed(1)} ms`);
console.log(`PASS [0019:NFR-001] 31 projetos e 458 specs: busca mais lenta ${worst.toFixed(1)} ms (limite 150)`);
