import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

console.log('=== SPEC-0012: Testes do Novo Visual da Dashboard ===');

const pubDir = path.resolve('public');
const indexHtml = fs.readFileSync(path.join(pubDir, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(pubDir, 'app.js'), 'utf8');
const stylesCss = fs.readFileSync(path.join(pubDir, 'styles.css'), 'utf8');

// Limpeza de arquivos da previa e Chart.js
assert(!fs.existsSync(path.join(pubDir, 'preview.html')), 'preview.html deve ter sido removido');
assert(!fs.existsSync(path.join(pubDir, 'preview.css')), 'preview.css deve ter sido removido');
assert(!fs.existsSync(path.join(pubDir, 'preview.js')), 'preview.js deve ter sido removido');
assert(!fs.existsSync(path.join(pubDir, 'vendor', 'chart.umd.min.js')), 'chart.umd.min.js deve ter sido removido');
console.log('PASS [T6] arquivos de previa e Chart.js removidos');

// AC-2: --ux-attention restrito a pendencia/bloqueio/aviso; sem vermelho
const attentionMatches = [...stylesCss.matchAll(/([^\n{]+)\{[^}]*var\(--ux-attention\)[^}]*\}/g)].map(m => m[1].trim());
assert(attentionMatches.length > 0, 'styles.css deve definir uso de --ux-attention');
for (const sel of attentionMatches) {
  assert(
    /ux-meta-warn|ux-waiting-item|ux-w-count|ux-dot\.blocked|ux-flag/.test(sel),
    `--ux-attention usado fora de seletor de pendencia/aviso: ${sel}`
  );
}
console.log('PASS [0012:AC-2] --ux-attention restrito a seletores de pendencia/aviso');

// AC-3: Lista agrupada sem getStackBadge/getHealthBadge na linha
assert(appJs.includes('function renderProjectsList('), 'renderProjectsList deve existir em app.js');
const rowFnMatch = appJs.match(/function renderProjectRow\([\s\S]*?\n\}\r?\n/);
assert(rowFnMatch, 'renderProjectRow deve existir em app.js');
assert(!rowFnMatch[0].includes('getStackBadge') && !rowFnMatch[0].includes('getHealthBadge'), 'renderProjectRow nao deve usar getStackBadge/getHealthBadge');
console.log('PASS [0012:AC-3] renderProjectsList e renderProjectRow sem selos pesados');

// AC-4 & AC-9: Gaveta, delegacao open-drawer, Escape, e sem spotlight
assert(indexHtml.includes('id="ux-drawer"') && indexHtml.includes('id="ux-scrim"'), 'index.html deve conter #ux-drawer e #ux-scrim');
assert(appJs.includes("action === 'open-drawer'"), 'app.js deve delegar open-drawer');
assert(appJs.includes("e.key === 'Escape'"), 'app.js deve tratar tecla Escape');
assert(!appJs.includes('setSpotlightProject') && !appJs.includes('spotlight') && !indexHtml.includes('spotlight'), 'referencias a spotlight devem estar ausentes');
console.log('PASS [0012:AC-4][0012:AC-9] gaveta, delegacao open-drawer, Escape e sem spotlight');

// AC-5: Offline, sem chart.umd nem fontes externas
assert(!indexHtml.includes('chart.umd') && !indexHtml.includes('fonts.googleapis') && !stylesCss.includes('fonts.googleapis'), 'sem chart.umd nem Google Fonts');
console.log('PASS [0012:AC-5] 100% offline sem chart.umd ou fontes externas');

// AC-6: IDs mantidos para modais e acoes
const requiredIds = [
  'btn-rescan', 'btn-export-notebooklm', 'btn-add-project', 'btn-copy-lan',
  'version-pill', 'scan-status-pill', 'modal-project', 'modal-add-project',
  'search-input', 'sort-select', 'filtered-count', 'total-count'
];
for (const id of requiredIds) {
  assert(indexHtml.includes(`id="${id}"`), `index.html deve manter id="${id}"`);
}
console.log('PASS [0012:AC-6] todos os IDs funcionais mantidos no index.html');

// AC-8: Sem graficos nem btn-view-cards; com btn-view-list/pipeline/table e Lista padrao
assert(!indexHtml.includes('chart-activity') && !indexHtml.includes('chart-specs') && !indexHtml.includes('btn-view-cards'), 'graficos e btn-view-cards removidos');
assert(indexHtml.includes('id="btn-view-list"') && indexHtml.includes('id="btn-view-pipeline"') && indexHtml.includes('id="btn-view-table"'), 'seletor Lista/Pipeline/Tabela presente');
assert(appJs.includes("let currentViewMode = 'list'"), 'visao padrao deve ser list');
console.log('PASS [0012:AC-8] seletor Lista/Pipeline/Tabela sem graficos');

console.log('\n=== SPEC-0012: Todos os testes estaticos APROVADOS! ===');
