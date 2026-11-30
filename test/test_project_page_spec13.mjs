// SPEC-0013: pagina do projeto e leitor de specs (rotas, seguranca, markdown e ligacoes da tela)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { AppDb } from '../src/db.js';
import { createServer } from '../src/server.js';
import { resolveSpecFolder, countTasks, MAX_DOC_BYTES } from '../src/spec-reader.js';

console.log('=== SPEC-0013: Pagina do projeto e leitor de specs ===');

const tmpRoot = path.join(os.tmpdir(), 'claude', crypto.randomUUID(), 'spec13-tests');
fs.mkdirSync(tmpRoot, { recursive: true });
const baseDir = path.join(tmpRoot, 'repos');
const proj = path.join(baseDir, 'Alfa');
const specsDir = path.join(proj, 'docs', 'specs');
const put = (rel, text) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

// Projeto de mentira: pasta com nome diferente do id (como o Vivere), plano ausente, arquivo grande, HTML embutido
put('docs/specs/Q08-parser/spec.md', '﻿# Parser\n\n<script>alert(1)</script>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
put('docs/specs/Q08-parser/tasks.md', '# Tasks\n\n- [x] T1 feito\n- [ ] T2 aberto\n- [X] T3 feito\n');
put('docs/specs/013-pagina/spec.md', '# Pagina\n');
put('docs/specs/013-pagina/plan.md', '# Plano\n');
put('docs/specs/020-grande/spec.md', '# Grande\n' + 'x'.repeat(MAX_DOC_BYTES + 1000));
put('docs/specs/001-scanner-only/spec.md', '# Scanner\n');
put('docs/reviews/B12.md', 'fora da pasta de specs');
put('segredo.txt', 'NAO PODE SAIR');

// Links para fora: pasta (junction) com o nome do id e arquivo spec.md apontando para fora
fs.symlinkSync(path.join(proj, 'docs', 'reviews'), path.join(specsDir, 'SPEC-0030'), 'junction');
fs.mkdirSync(path.join(specsDir, '060-link'), { recursive: true });
let fileLinkOk = false;
try {
  fs.symlinkSync(path.join(proj, 'segredo.txt'), path.join(specsDir, '060-link', 'spec.md'), 'file');
  fileLinkOk = true;
} catch (e) { /* link de arquivo exige permissao no Windows: esse caso fica NOT TESTED */ }

const db = new AppDb(path.join(tmpRoot, 'test.db'));
db.db.prepare("INSERT INTO projects (name, path) VALUES ('Alfa', ?)").run(proj);
db.db.prepare("INSERT INTO projects (name, path) VALUES ('Vazio', ?)").run(path.join(baseDir, 'Vazio'));
const insProd = db.db.prepare('INSERT INTO production_specs (project_name, spec_id, title, state, category, points, progress_json, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
const prodSpec = (id, state, raw) => insProd.run('Alfa', id, `Titulo ${id}`, state, 'x', 3,
  JSON.stringify({ development: 50, test_validation: 0, integration: 0, documentation: 20 }),
  JSON.stringify({ owner: 'Claude', points_justification: `porque ${id}`, ...raw }));
prodSpec('SPEC-0001', 'completed', { legacy_ids: ['Q08'], source_files: ['docs/specs/Q08-parser/spec.md'] });
prodSpec('SPEC-0013', 'in_validation', { legacy_ids: [], source_files: [] });
prodSpec('SPEC-0020', 'in_progress', { legacy_ids: [], source_files: ['docs/specs/020-grande/spec.md'] });
prodSpec('SPEC-0030', 'blocked', { legacy_ids: ['B12'], source_files: ['docs/reviews/B12.md'] });
prodSpec('SPEC-0040', 'not_started', { legacy_ids: [], source_files: ['docs/specs/../../segredo.txt'] });
prodSpec('SPEC-0060', 'not_started', { legacy_ids: [], source_files: [] });
prodSpec('SPEC-0050', 'cancelled', { legacy_ids: [], source_files: [] });
db.db.prepare("INSERT INTO project_specs (project_name, spec_id, spec_name, status, weight, total_tasks, completed_tasks) VALUES ('Alfa', '001-scanner-only', 'So do scanner', 'awaiting_alexandre', 2, 4, 1)").run();

const server = createServer({ db, allowedRoots: [baseDir] });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const get = (p) => new Promise((resolve, reject) => {
  http.get({ hostname: '127.0.0.1', port, path: p }, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => { let json = null; try { json = JSON.parse(d); } catch (e) {} resolve({ status: res.statusCode, body: d, json }); });
  }).on('error', reject);
});

try {
  // AC-2: lista agrupada, ordem dos grupos e dados do controle
  const list = await get('/api/projects/Alfa/specs');
  assert.strictEqual(list.status, 200);
  assert.deepStrictEqual(list.json.groups.map((g) => g.label), ['Em validação', 'Em andamento', 'Na fila', 'Impedidas', 'Entregues', 'Canceladas']);
  const by = Object.fromEntries(list.json.specs.map((s) => [s.id, s]));
  assert.strictEqual(by['SPEC-0001'].group, 'done');
  assert.strictEqual(by['SPEC-0013'].group, 'validation');
  assert.strictEqual(by['SPEC-0020'].group, 'progress');
  assert.strictEqual(by['SPEC-0030'].group, 'blocked');
  assert.strictEqual(by['SPEC-0040'].group, 'queue');
  assert.strictEqual(by['SPEC-0050'].group, 'cancelled');
  assert.strictEqual(by['001-scanner-only'].group, 'validation');
  assert.deepStrictEqual(by['001-scanner-only'].tasks, { total: 4, done: 1 });
  assert.strictEqual(by['SPEC-0001'].folder, 'docs/specs/Q08-parser', 'pasta achada por source_files');
  assert.strictEqual(by['SPEC-0013'].folder, 'docs/specs/013-pagina', 'pasta achada pelo numero do id');
  assert.deepStrictEqual(by['SPEC-0013'].files, { spec: true, plan: true, tasks: false });
  assert.strictEqual(by['SPEC-0001'].points_justification, 'porque SPEC-0001');
  assert.strictEqual(by['SPEC-0001'].owner, 'Claude');
  assert.strictEqual(by['SPEC-0001'].progress.development, 50);
  assert.strictEqual(by['SPEC-0040'].folder, null, 'source_files com .. nunca vira pasta');
  assert(!('source_files' in by['SPEC-0001']) && !('legacy_ids' in by['SPEC-0001']), 'lista nao expoe caminhos crus do controle');
  assert.strictEqual(list.json.counts.done, 1);
  const vazio = await get('/api/projects/Vazio/specs');
  assert.strictEqual(vazio.status, 200);
  assert.strictEqual(vazio.json.specs.length, 0, 'projeto sem specs: lista vazia, sem erro');
  assert.strictEqual((await get('/api/projects/Nada/specs')).status, 404);
  console.log('PASS [0013:AC-2] specs agrupadas em validacao, andamento, fila, impedidas, entregues (+ canceladas), com pontos, justificativa e progresso');

  // AC-3, AC-4: leitura da spec e das tarefas com contagem
  const spec = await get('/api/projects/Alfa/specs/SPEC-0001/spec');
  assert.strictEqual(spec.status, 200);
  assert.strictEqual(spec.json.exists, true);
  assert(spec.json.content.startsWith('# Parser'), 'BOM removido');
  const tasks = await get('/api/projects/Alfa/specs/SPEC-0001/tasks');
  assert.deepStrictEqual(tasks.json.tasks, { total: 3, done: 2 });
  const plan13 = await get('/api/projects/Alfa/specs/SPEC-0013/plan');
  assert.strictEqual(plan13.json.content, '# Plano\n');
  const scanOnly = await get('/api/projects/Alfa/specs/001-scanner-only/spec');
  assert.strictEqual(scanOnly.json.exists, true, 'spec so do scanner acha a pasta pelo proprio id');
  console.log('PASS [0013:AC-3][0013:AC-4] leitor devolve spec, plano e tarefas (2 de 3 feitas) do disco');

  // AC-5 e bordas: sem plano, sem pasta, arquivo grande
  const noTasks = await get('/api/projects/Alfa/specs/SPEC-0013/tasks');
  assert.strictEqual(noTasks.status, 200);
  assert.strictEqual(noTasks.json.exists, false);
  assert.strictEqual(noTasks.json.reason, 'file_not_found');
  const noFolder = await get('/api/projects/Alfa/specs/SPEC-0050/spec');
  assert.strictEqual(noFolder.status, 200);
  assert.strictEqual(noFolder.json.reason, 'folder_not_found');
  const big = await get('/api/projects/Alfa/specs/SPEC-0020/spec');
  assert.strictEqual(big.json.truncated, true);
  assert.strictEqual(Buffer.byteLength(big.json.content), MAX_DOC_BYTES);
  console.log('PASS [0013:AC-5] sem plano/tarefas ou sem pasta: resposta sem erro; arquivo > 500 KB cortado e marcado');

  // AC-7: endereco manipulado nunca le fora de docs/specs
  const bad = [
    '/api/projects/Alfa/specs/..%2F..%2Fsegredo.txt/spec',
    '/api/projects/Alfa/specs/SPEC-0001/..%2F..%2F..%2Fsegredo',
    '/api/projects/Alfa/specs/SPEC-0001/spec.md',
    '/api/projects/Alfa/specs/SPEC-0001/%2E%2E',
    '/api/projects/Alfa/specs/%2E%2E/spec',
    '/api/projects/Alfa/specs/SPEC-9999/spec',
    '/api/projects/Alfa/specs/C%3A%5Cwindows/spec',
    '/api/projects/..%2FAlfa/specs/SPEC-0001/spec',
    '/api/projects/Alfa/specs/SPEC-0040/spec'
  ];
  for (const u of bad) {
    const r = await get(u);
    assert(!r.body.includes('NAO PODE SAIR') && !r.body.includes('fora da pasta de specs'), `vazou conteudo em ${u}`);
    assert(r.status >= 400 || r.json.exists === false, `${u} deveria recusar (status ${r.status})`);
  }
  const viaJunction = await get('/api/projects/Alfa/specs/SPEC-0030/spec');
  assert(!viaJunction.body.includes('fora da pasta de specs'), 'pasta-link dentro de docs/specs nao pode ler fora');
  const viaFileLink = await get('/api/projects/Alfa/specs/SPEC-0060/spec');
  assert(!viaFileLink.body.includes('NAO PODE SAIR'), 'arquivo-link nao pode ler fora');
  if (fileLinkOk) assert.strictEqual(viaFileLink.status, 403, 'arquivo-link para fora: 403');
  console.log('PASS [0013:AC-7] ids e tipos manipulados, .., barras codificadas e pasta-link para fora: nada lido fora de docs/specs' + (fileLinkOk ? '; arquivo-link recusado com 403' : ' (arquivo-link NOT TESTED: sem permissao de link)'));

  // Funcoes puras
  assert.strictEqual(resolveSpecFolder('', { id: 'SPEC-0007', legacy_ids: [], source_files: [] }, ['007-a', '0007-b']), null, 'numero ambiguo nao escolhe pasta');
  assert.strictEqual(resolveSpecFolder('', { id: 'SPEC-0005', legacy_ids: ['SPEC-005'], source_files: [] }, ['005-comentarios']), '005-comentarios');
  assert.deepStrictEqual(countTasks('- [ ] a\n  - [x] b\n* [X] c\ntexto [ ] solto'), { total: 3, done: 2 });
  assert.deepStrictEqual(countTasks('| # | Tarefa |\n|---|---|\n| T1 | a | **FEITO 28/11** |\n| T2 | b | pendente |\n| **T3** | c | ✅ |'), { total: 3, done: 2 }, 'tarefas em tabela');
  console.log('PASS [0013:FR-004] escolha da pasta (source_files, id, legacy_id, numero unico) e contagem de tarefas');
} finally {
  server.close();
  db.close?.();
  try { fs.rmSync(path.join(tmpRoot, '..'), { recursive: true, force: true }); } catch (e) {}
}

// T2: markdown seguro (AC-3 e borda de HTML embutido)
const { renderMarkdown } = await import(new URL('../public/js/markdown.js', import.meta.url));
{
  const md = [
    '# Titulo **forte**', '', 'Texto com `a<b>` e *italico* e nome_de_arquivo_x.', '',
    '| ID | Dado |', '|---|---|', '| AC-1 | a \\| b |', '',
    '- [x] feito', '- [ ] aberto', '  - filho', '1. um', '', '> citacao', '',
    '```js', 'const x = "<script>";', '```', '',
    '<img src=x onerror=alert(1)>', '[ok](https://exemplo.com/a?b=1&c=2) [js](javascript:alert(1)) [rel](../plan.md)', '---'
  ].join('\r\n');
  const html = renderMarkdown(md);
  assert(html.includes('<h1 class="md-h">Titulo <strong>forte</strong></h1>'), 'titulo com negrito');
  assert(html.includes('<code>a&lt;b&gt;</code>') && html.includes('<em>italico</em>') && html.includes('nome_de_arquivo_x'), 'codigo em linha, italico, sublinhado em nome preservado');
  assert(html.includes('<th>ID</th>') && html.includes('<td>a | b</td>'), 'tabela com barra escapada');
  assert(html.includes('md-task done') && html.includes('aria-label="aberto"') && /<ul><li class="md-task done">[\s\S]*<ul><li>filho/.test(html), 'lista com caixas e aninhada');
  assert(html.includes('<ol><li>um'), 'lista numerada');
  assert(html.includes('<blockquote><p>citacao</p></blockquote>'), 'citacao');
  assert(html.includes('<pre class="md-code"><code>const x = &quot;&lt;script&gt;&quot;;</code></pre>'), 'bloco de codigo escapado');
  assert(!/<img|<script|onerror=alert\(1\)>/.test(html.replace(/&lt;[^&]*&gt;/g, '')) && html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'HTML embutido vira texto');
  assert(html.includes('<a href="https://exemplo.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">ok</a>'), 'link http clicavel');
  assert(!html.includes('href="javascript') && !html.includes('href="../plan.md"'), 'javascript: e relativo nunca viram link');
  assert(html.includes('<hr>'), 'linha horizontal');
  console.log('PASS [0013:AC-3][0013:FR-003] markdown: titulos, listas com caixas, tabelas, codigo, citacao, links http e HTML embutido como texto');
}
