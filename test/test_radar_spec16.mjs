// SPEC-0016: radar do portfolio (modelo puro, cores pelo tema, sem biblioteca externa)
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

console.log('=== SPEC-0016: Radar do portfolio ===');
const { radarModel, quadrantOf, radarTone, RADAR_LIMITS, QUADRANTS } = await import(new URL('../public/js/radar.js', import.meta.url));

const P = (name, changes_30d, pending_points, alexandre_pending_count = 0, health_status = 'active', total_specs = 3) =>
  ({ name, changes_30d, pending_points, alexandre_pending_count, health_status, total_specs });
const projects = [
  P('Vivere', 104, 111, 3, 'blocked'),
  P('Pequeno', 1, 2),
  P('Pesado', 2, 80, 0, 'blocked'),
  P('Fim', 40, 5, 0, 'stable'),
  P('Quieto', 0, 0, 0, 'paused', 0),
  P('SoSpecs', 0, 13, 0, 'paused', 4)
];

// FR-002: limites documentados e quadrantes
assert.deepStrictEqual(RADAR_LIMITS, { commits: 10, points: 40 });
assert.deepStrictEqual(Object.values(QUADRANTS), ['Em tração', 'Pesado e parado', 'Terminando', 'Quieto']);
assert.strictEqual(quadrantOf(104, 111), 'traction');
assert.strictEqual(quadrantOf(2, 80), 'heavy');
assert.strictEqual(quadrantOf(40, 5), 'finishing');
assert.strictEqual(quadrantOf(1, 2), 'quiet');
assert.strictEqual(quadrantOf(10, 40), 'traction', 'limite entra no quadrante de cima/direita');
console.log('PASS [0016:FR-002][0016:AC-1] quadrantes Em tracao, Pesado e parado, Terminando, Quieto com limites 10 commits e 40 pontos');

// AC-1, AC-6: quem entra e quem fica fora
const m = radarModel(projects);
assert.deepStrictEqual(m.bubbles.map((b) => b.name).sort(), ['Fim', 'Pequeno', 'Pesado', 'SoSpecs', 'Vivere']);
assert.strictEqual(m.out, 1, 'projeto sem specs e sem commits em 30 dias fica fora e e contado');
console.log('PASS [0016:AC-6] projeto sem specs e sem commits fica fora, com contagem');

// AC-5: valores muito diferentes ficam visiveis e separados
const by = Object.fromEntries(m.bubbles.map((b) => [b.name, b]));
assert(by.Pequeno.x > 0.05 && by.Vivere.x <= 1 && by.Vivere.x - by.Pequeno.x > 0.3, 'escala comprime valores altos sem esconder os baixos');
for (const b of m.bubbles) assert(b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1, `${b.name} dentro do grafico`);
assert(m.limitX > 0 && m.limitX < 1 && m.limitY > 0 && m.limitY < 1, 'linhas dos limites dentro do grafico');
const twins = radarModel([P('A', 0, 13), P('B', 0, 13), P('C', 0, 13)]).bubbles;
assert.strictEqual(new Set(twins.map((b) => `${b.x.toFixed(3)}|${b.y.toFixed(3)}`)).size, 3, 'mesma posicao exata e espalhada');
console.log('PASS [0016:AC-5] 104 e 1 commit visiveis e separados (escala por raiz quadrada)');

// US3, FR-003: tamanho = esperando voce; cor separa "espera voce" de "impedido"
assert(by.Vivere.r > by.Pequeno.r, 'bolha maior para quem tem itens esperando');
assert.strictEqual(radarTone(projects[0]), 'waiting');
assert.strictEqual(radarTone(projects[2]), 'impeded');
assert.strictEqual(radarTone(projects[3]), 'stable');
console.log('PASS [0016:FR-003] cor separa "espera voce" (ambar) de "impedido" (violeta); tamanho cresce com os itens');

// NFR-001 (parte de calculo) com 50 projetos
const many = Array.from({ length: 50 }, (_, i) => P(`P${i}`, (i * 7) % 120, (i * 13) % 200, i % 4, i % 3 ? 'active' : 'blocked'));
const t0 = performance.now();
for (let k = 0; k < 100; k++) radarModel(many);
const per = (performance.now() - t0) / 100;
assert(per < 5, `modelo com 50 projetos levou ${per.toFixed(2)} ms`);
console.log(`PASS [0016:NFR-001] modelo com 50 projetos em ${per.toFixed(3)} ms (desenho medido no headless)`);

// AC-4, NFR-002: cores so por tokens; sem biblioteca externa
const src = fs.readFileSync(path.resolve('public/js/radar.js'), 'utf8');
assert(!/#[0-9a-fA-F]{3,6}\b|rgb\(|hsl\(/.test(src), 'radar.js sem cor solta');
assert(!/import .* from ['"](?!\.\/)/.test(src), 'radar.js so importa modulos locais');
const css = fs.readFileSync(path.resolve('public/styles.css'), 'utf8');
const block = css.slice(css.indexOf('/* Radar do portfolio SPEC-0016 */'));
assert(block.includes('var(--ux-danger)') && block.includes('var(--ux-attention)') && !/#[0-9a-fA-F]{3,6}\b/.test(block), 'CSS do radar usa tokens do tema');
console.log('PASS [0016:AC-4][0016:NFR-002] cores pelos tokens do tema, sem biblioteca de graficos');
