// SPEC-0018: mapa de dependencias entre specs (grafo, resolucao de referencias, ciclos, destrava, desenho)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { AppDb } from '../src/db.js';
import { createServer } from '../src/server.js';
import { buildDependencyGraph, findCycles } from '../src/dependencies.js';

console.log('=== SPEC-0018: Mapa de dependencias ===');
const { layoutGraph, visibleGraph } = await import(new URL('../public/js/depmap.js', import.meta.url));

const S = (id, state, over = {}) => ({ id, title: `Titulo ${id}`, state, category: over.category || 'fila', points: over.points ?? 3, legacy_ids: over.legacy_ids || [], dependencies: over.dependencies || [] });
const specs = [
  S('SPEC-0001', 'completed', { legacy_ids: ['Q41'] }),
  S('SPEC-0002', 'not_started', { category: 'dependendo_alexandre', legacy_ids: ['Q42'], points: 5 }),
  S('SPEC-0003', 'not_started', { dependencies: ['SPEC-0002'], points: 8 }),
  S('SPEC-0004', 'blocked', { category: 'impedidas', dependencies: ['SPEC-0003'], points: 2 }),
  S('SPEC-0005', 'not_started'),
  S('SPEC-0006', 'completed'),
  S('SPEC-0007', 'completed', { dependencies: ['SPEC-0006'] })
];
const top = [
  { from: 'SPEC Q41-pendencias (AC-11)', to: 'Q42', type: 'finish_to_start' },
  { from: 'SPEC-0005', to: 'SPEC-0003', type: 'depends_on' },
  { from: 'Q99 algo', to: 'SPEC-0005', type: 'finish_to_start' }
];
const g = buildDependencyGraph(specs, top);
const has = (a, b) => g.edges.some((e) => e.from === a && e.to === b);

// FR-001, AC-1: arestas provedora -> consumidora a partir do controle (por spec e de nivel do controle, com apelido)
assert(has('SPEC-0002', 'SPEC-0003'), 'dependencies da spec: 0003 depende de 0002');
assert(has('SPEC-0001', 'SPEC-0002'), 'finish_to_start por apelido: Q41 antes de Q42');
assert(has('SPEC-0003', 'SPEC-0005'), 'depends_on: from depende de to');
assert.strictEqual(g.loose, 0);
console.log('PASS [0018:FR-001][0018:AC-1] dependencias da spec e do controle (com apelido legado e tipo) viram setas provedora -> consumidora');

// AC-2: grupos para as cores
const grp = Object.fromEntries(g.nodes.map((n) => [n.id, n.group]));
assert.deepStrictEqual([grp['SPEC-0001'], grp['SPEC-0002'], grp['SPEC-0004'], grp['SPEC-0003']], ['done', 'waiting', 'impeded', 'open']);
console.log('PASS [0018:AC-2] entregue, espera voce, impedida e aberta separadas');

// AC-6: referencia para spec que nao existe
assert(g.unresolved.some((u) => u.label === 'Q99 algo'));
assert(g.nodes.some((n) => n.group === 'missing' && n.title === 'Q99 algo'));
console.log('PASS [0018:AC-6] referencia inexistente vira caixa "nao encontrada" e entra na lista de problemas');

// AC-3: a spec aberta que mais destrava
assert.deepStrictEqual(g.unlock, { id: 'SPEC-0002', count: 3, points: 13, decide: true }, JSON.stringify(g.unlock));
console.log('PASS [0018:AC-3] "Decidir SPEC-0002 destrava 3 specs (13 pontos)"');

// AC-7: ciclo desenha e avisa
const cyc = buildDependencyGraph([S('A-1', 'not_started', { dependencies: ['A-2'] }), S('A-2', 'not_started', { dependencies: ['A-3'] }), S('A-3', 'not_started', { dependencies: ['A-1'] })]);
assert.strictEqual(cyc.cycles.length, 1);
assert.strictEqual(cyc.cycles[0].length, 3);
const Lc = layoutGraph(cyc.nodes, cyc.edges);
assert.strictEqual(Lc.pos.size, 3, 'todas as caixas do ciclo tem lugar');
assert.deepStrictEqual(findCycles(['x', 'y'], [{ from: 'x', to: 'y' }]), []);
console.log('PASS [0018:AC-7] ciclo detectado e desenhado');

// AC-1: colunas da esquerda (provedoras) para a direita (consumidoras)
const L = layoutGraph(g.nodes, g.edges);
for (const e of g.edges) if (!g.cycles.length) assert(L.pos.get(e.from).col < L.pos.get(e.to).col, `${e.from} antes de ${e.to}`);
console.log('PASS [0018:AC-1] provedoras sempre em coluna a esquerda das consumidoras');

// FR-002: componente so de entregues fica escondido ate "mostrar entregues"
const v = visibleGraph(g, false);
assert(!v.nodes.some((n) => n.id === 'SPEC-0006' || n.id === 'SPEC-0007'));
assert(v.nodes.some((n) => n.id === 'SPEC-0001'), 'entregue ligada a spec aberta continua');
assert.strictEqual(v.hiddenDone, 2);
assert.strictEqual(visibleGraph(g, true).nodes.length, g.nodes.length);
console.log('PASS [0018:FR-002] entregues sem ligacao com abertas ficam atras de "mostrar entregues"');

// NFR-001 (parte de calculo): 150 specs
const many = Array.from({ length: 150 }, (_, i) => S(`SPEC-${1000 + i}`, i % 3 ? 'not_started' : 'completed', { dependencies: i ? [`SPEC-${1000 + Math.floor(i / 2)}`] : [] }));
const t0 = performance.now();
const gm = buildDependencyGraph(many);
layoutGraph(gm.nodes, gm.edges);
const ms = performance.now() - t0;
assert(ms < 100, `150 specs: ${ms.toFixed(1)} ms`);
console.log(`PASS [0018:NFR-001] grafo e camadas de 150 specs em ${ms.toFixed(1)} ms (desenho medido no headless)`);

// Rota: /api/projects/:name/dependencies le o que a importacao guardou; projeto sem dependencias nao quebra (AC-5)
const tmpRoot = path.join(os.tmpdir(), 'claude', crypto.randomUUID(), 'spec18-tests');
fs.mkdirSync(tmpRoot, { recursive: true });
const db = new AppDb(path.join(tmpRoot, 'test.db'));
db.db.prepare("INSERT INTO projects (name, path) VALUES ('Alfa', 'c:/x/Alfa'), ('Vazio', 'c:/x/Vazio')").run();
const ins = db.db.prepare('INSERT INTO production_specs (project_name, spec_id, title, state, category, points, dependencies_json, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
for (const s of specs) ins.run('Alfa', s.id, s.title, s.state, s.category, s.points, JSON.stringify(s.dependencies), JSON.stringify({ legacy_ids: s.legacy_ids }));
db.db.prepare("INSERT INTO production_imports (project_name, source_kind, imported_at, status, dependencies_json) VALUES ('Alfa', 'production_v2', '2026-11-29', 'valid', ?)").run(JSON.stringify(top));
const server = createServer({ db, allowedRoots: [tmpRoot] });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const get = (p) => new Promise((resolve, reject) => {
  http.get({ hostname: '127.0.0.1', port: server.address().port, path: p }, (res) => {
    let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
  }).on('error', reject);
});
const r1 = await get('/api/projects/Alfa/dependencies');
assert.strictEqual(r1.status, 200);
assert.strictEqual(r1.json.unlock.id, 'SPEC-0002');
const r2 = await get('/api/projects/Vazio/dependencies');
assert.strictEqual(r2.status, 200);
assert.strictEqual(r2.json.edges.length, 0);
assert.strictEqual((await get('/api/projects/Nada/dependencies')).status, 404);
server.close();
db.close();
try { fs.rmSync(path.join(tmpRoot, '..'), { recursive: true, force: true }); } catch (e) {}
console.log('PASS [0018:AC-5] rota de dependencias; projeto sem dependencias devolve grafo vazio sem erro');

// NFR-002 e cores
const src = fs.readFileSync(path.resolve('public/js/depmap.js'), 'utf8');
assert(!/#[0-9a-fA-F]{3,6}\b|rgb\(/.test(src.replace(/url\(#ux-dm-arrow\)|id="ux-dm-arrow"/g, '')), 'depmap.js sem cor solta');
assert(!/import .* from ['"](?!\.\/)/.test(src));
console.log('PASS [0018:NFR-002][0018:AC-2] SVG proprio, cores pelos tokens do tema');
