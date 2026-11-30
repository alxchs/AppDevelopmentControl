import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

console.log('=== SPEC-0014: Temas claros e escuros ===');

const pubDir = path.resolve('public');
const indexHtml = fs.readFileSync(path.join(pubDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(pubDir, 'styles.css'), 'utf8');
const themeJs = fs.readFileSync(path.join(pubDir, 'js', 'theme.js'), 'utf8');
const { THEMES, DEFAULT_THEME, STORAGE_KEY } = await import(new URL('../public/js/theme.js', import.meta.url));

const IDS = ['ocean', 'midnight', 'graphite', 'fog', 'ice', 'linen'];
const ROLES = ['bg', 'surface', 'surface-2', 'line', 'line-strong', 'text', 'text-2', 'text-3', 'muted', 'muted-2',
  'accent', 'accent-text', 'accent-weak', 'on-accent', 'done', 'attention', 'danger', 'info'];

// Le as trincas RGB de cada bloco [data-theme="..."] do CSS
function readPalette(id) {
  const re = new RegExp(`(?:^|\\n)[^{}]*\\[data-theme="${id}"\\]\\s*\\{([^}]*)\\}`);
  const m = css.match(re);
  assert(m, `styles.css deve ter o bloco [data-theme="${id}"]`);
  const pal = {};
  for (const role of ROLES) {
    const v = m[1].match(new RegExp(`--ux-${role}-rgb:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+);`));
    assert(v, `tema ${id} sem --ux-${role}-rgb`);
    pal[role] = [Number(v[1]), Number(v[2]), Number(v[3])];
  }
  return pal;
}
const palettes = Object.fromEntries(IDS.map((id) => [id, readPalette(id)]));

// FR-001, AC-2: 6 temas na ordem da spec, agrupados, com amostra igual ao CSS
assert.deepStrictEqual(THEMES.map((t) => t.id), IDS, 'THEMES deve ter os 6 ids na ordem da spec');
assert.deepStrictEqual(THEMES.map((t) => t.group), ['Escuros', 'Escuros', 'Escuros', 'Claros', 'Claros', 'Claros']);
assert.deepStrictEqual(THEMES.map((t) => t.name), ['Oceano profundo', 'Meia-noite índigo', 'Grafite e ciano', 'Névoa', 'Gelo e menta', 'Linho']);
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
for (const t of THEMES) {
  const p = palettes[t.id];
  assert.deepStrictEqual(t.swatch.map(hexToRgb), [p.bg, p.surface, p.accent, p.done], `amostra de ${t.id} diverge do CSS`);
}
assert(/:root,\s*\[data-theme="ocean"\]/.test(css), 'ocean deve ser o :root (padrao)');
console.log('PASS [0014:AC-2][0014:FR-001] 6 temas no CSS e em theme.js, agrupados, com amostras iguais ao CSS');

// AC-1, AC-4: script inline antes do Tailwind, com try/catch e padrao ocean
assert.strictEqual(DEFAULT_THEME, 'ocean');
assert.strictEqual(STORAGE_KEY, 'adc-theme');
const twAt = indexHtml.indexOf('vendor/tailwindcss.min.js');
const inline = indexHtml.slice(0, twAt).match(/<script>([\s\S]*?)<\/script>/);
assert(inline, 'deve haver <script> inline antes do Tailwind');
assert(inline[1].includes("localStorage.getItem('adc-theme')") && /try\s*\{/.test(inline[1]) && inline[1].includes("t = 'ocean'"),
  'script inline deve ler adc-theme com try e cair em ocean');
const inlineIds = inline[1].match(/var ids = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map((s) => s.slice(1, -1));
assert.deepStrictEqual(inlineIds, IDS, 'ids do script inline devem ser os mesmos de theme.js');
console.log('PASS [0014:AC-1][0014:AC-4] tema aplicado por script inline antes do Tailwind, padrao ocean');

// AC-6, NFR-002: contraste >= 4,5 em todos os pares
const lum = ([r, g, b]) => {
  const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
let minPair = { r: 99 };
for (const id of IDS) {
  const p = palettes[id];
  const pairs = [];
  for (const fg of ['text', 'text-2', 'attention', 'accent-text']) for (const bg of ['bg', 'surface']) pairs.push([fg, bg]);
  pairs.push(['on-accent', 'accent']);
  for (const [fg, bg] of pairs) {
    const r = ratio(p[fg], p[bg]);
    assert(r >= 4.5, `contraste ${id} ${fg} sobre ${bg} = ${r.toFixed(2)} (< 4,5)`);
    if (r < minPair.r) minPair = { r, id, fg, bg };
  }
}
console.log(`PASS [0014:AC-6][0014:NFR-002] contraste >= 4,5 nos 6 temas (menor: ${minPair.r.toFixed(2)}, ${minPair.id} ${minPair.fg} sobre ${minPair.bg})`);

// AC-7: nenhum vermelho em nenhuma cor de tema; perigo violeta, atencao ambar
const hsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
};
for (const id of IDS) {
  for (const role of ROLES) {
    const { h, s } = hsl(palettes[id][role]);
    const reddish = s > 0.25 && (h < 20 || h > 330);
    assert(!reddish, `tema ${id}: --ux-${role} puxa para vermelho (h=${h.toFixed(0)}, s=${s.toFixed(2)})`);
  }
  const danger = hsl(palettes[id].danger).h;
  assert(danger >= 255 && danger <= 300, `tema ${id}: perigo deve ser violeta (h=${danger.toFixed(0)})`);
  const att = hsl(palettes[id].attention).h;
  assert(att >= 30 && att <= 50, `tema ${id}: atencao deve ser ambar (h=${att.toFixed(0)})`);
}
console.log('PASS [0014:AC-7] nenhum vermelho; perigo violeta e atencao ambar nos 6 temas');

// FR-004: Tailwind le os tokens; sem text-white nem hex solto nos scripts
assert(indexHtml.includes("'rgb(var(--ux-' + role + '-rgb) / <alpha-value>)'"), 'tailwind.config deve mapear cores para os tokens');
const configBlock = indexHtml.slice(indexHtml.indexOf('tailwind.config'), indexHtml.indexOf('</script>', indexHtml.indexOf('tailwind.config')));
assert(!/#[0-9a-fA-F]{3,6}\b/.test(configBlock), 'tailwind.config nao deve ter hex');
const scripts = ['app.js', 'production-ui.js', 'js/api.js', 'js/toast.js', 'js/version.js'];
for (const f of scripts) {
  const src = fs.readFileSync(path.join(pubDir, f), 'utf8');
  assert(!/\btext-white\b/.test(src), `${f} ainda usa text-white`);
  assert(!/['"`:\s(]#[0-9a-fA-F]{6}\b/.test(src), `${f} tem cor hex solta`);
}
assert(!/\btext-white\b/.test(indexHtml), 'index.html ainda usa text-white');
const outsideThemes = css.replace(/\[data-theme="[a-z]+"\][^{]*\{[^}]*\}/g, '');
assert(!/#[0-9a-fA-F]{3,6}\b/.test(outsideThemes), 'styles.css tem hex fora dos blocos de tema');
assert(!/#[0-9a-fA-F]{6}/.test(themeJs.replace(/swatch: \[[^\]]*\]/g, '')), 'theme.js so pode ter hex nas amostras');
console.log('PASS [0014:FR-004] Tailwind le os tokens; sem text-white nem hex solto');

// AC-8: seletor acessivel por teclado
assert(/id="theme-button"[^>]*aria-haspopup="menu"/.test(indexHtml) && indexHtml.includes('aria-expanded="false"'), '#theme-button com aria-haspopup e aria-expanded');
assert(/id="theme-menu"[^>]*role="menu"/.test(indexHtml), '#theme-menu com role=menu');
for (const k of ["'ArrowDown'", "'ArrowUp'", "'Escape'", "'Home'", "'End'", 'stopPropagation', 'menuitemradio', 'button.focus()']) {
  assert(themeJs.includes(k), `theme.js deve tratar ${k}`);
}
assert(fs.readFileSync(path.join(pubDir, 'app.js'), 'utf8').includes('initThemeMenu();'), 'app.js deve chamar initThemeMenu');
console.log('PASS [0014:AC-8] seletor com role=menu, setas, Home/End, Esc devolvendo o foco');
