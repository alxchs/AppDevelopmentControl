import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { launch } from './cdp.mjs';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { createServer } from '../../src/server.js';
import { searchPortfolioLinks } from '../../src/link-search.js';

const out = process.argv[2] || path.resolve('docs/specs/021-project-links-detection/evidencia/spec21');
fs.mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 8000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      if (await b.eval(`!!(${expr})`)) return true;
    } catch {}
    await sleep(40);
  }
  return false;
};
const reloadAndWait = async (b, expr, ms = 8000) => {
  await b.eval(`window.__adcPreReload = true; location.reload();`);
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      if (await b.eval(`!window.__adcPreReload && !!(${expr})`)) return true;
    } catch {}
    await sleep(40);
  }
  throw new Error(`Timeout apos reload esperando: ${expr}`);
};
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));

const guid = crypto.randomUUID();
const tmpBase = path.join(os.tmpdir(), 'agy', guid);
const tmpRoot = path.join(tmpBase, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpRoot, 'repos');
fs.mkdirSync(reposRoot, { recursive: true });
process.env.CDP_TMP = path.join(tmpBase, 'cdp');

const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function initProj(name, projectId, files = {}) {
  const dir = path.join(reposRoot, name);
  fs.mkdirSync(path.join(dir, 'docs', 'production'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), files['README.md'] ?? `# ${name}\nProjeto de fixture para T7.\n`);
  const ctrl = {
    schema_version: '2.0',
    project: { project_id: projectId, name, updated_at: '2026-12-08T12:00:00-03:00' },
    summary: { total_specs: 0, total_points: 0, completed_specs: 0, completed_points: 0 },
    specs: [],
    dependencies: [],
    alerts: [],
    audit: { last_reconciled_at: '2026-12-08T12:00:00-03:00' },
  };
  fs.writeFileSync(path.join(dir, 'docs', 'production', 'production-control.json'), JSON.stringify(ctrl, null, 2) + '\n');
  for (const [rel, content] of Object.entries(files)) {
    if (rel === 'README.md') continue;
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  execFileSync('git', ['init'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['add', '.'], { cwd: dir, env: gitEnv, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, env: gitEnv, windowsHide: true });
  return dir;
}

function hashTree(dir) {
  const acc = [];
  function walk(cur) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        const h = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        acc.push(`${path.relative(dir, full).replace(/\\/g, '/')}=${h}`);
      }
    }
  }
  walk(dir);
  return acc.join('\n');
}

function parseRgb(str) {
  if (!str || str === 'transparent' || str === 'none') return null;
  const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  if (alpha === 0) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), raw: str };
}

function assertNoForbiddenColors(colorEntries, themeName) {
  for (const entry of colorEntries) {
    for (const prop of ['color', 'backgroundColor', 'borderColor', 'borderLeftColor']) {
      const c = parseRgb(entry[prop]);
      if (!c) continue;
      const isRed = c.r > 170 && c.g < 90 && c.b < 90;
      const isAmber = c.r > 180 && c.g > 110 && c.b < 110 && (c.r - c.b) > 70;
      const isViolet = c.r > 105 && c.b > 150 && (c.r - c.g) >= 18;
      assert.equal(isRed, false, `FR-018 vermelho proibido no tema ${themeName} (${entry.selector} ${prop}: ${c.raw})`);
      assert.equal(isAmber, false, `FR-018 ambar proibido no tema ${themeName} (${entry.selector} ${prop}: ${c.raw})`);
      assert.equal(isViolet, false, `FR-018 violeta proibido no tema ${themeName} (${entry.selector} ${prop}: ${c.raw})`);
    }
  }
}

let db = null;
let server = null;
let b = null;

try {
  const dirComum = initProj('ProjComum', 'PRJ-comum');
  const dirBeta = initProj('ProjBeta', 'PRJ-beta', {
    'docs/ref.md': `Usa utilitario comum em ${dirComum}\n`,
  });
  initProj('ProjGama', 'PRJ-gama', {
    'docs/ref.md': `Consulta ferramenta comum em ${dirComum}\n`,
  });
  const dirDelta = initProj('ProjDelta', 'PRJ-delta', {
    'docs/ref.md': `Cita ${dirComum} na documentacao.\n`,
  });
  initProj('ProjEpsilon', 'PRJ-epsilon', {
    'docs/ref.md': `Tambem referencia ${dirComum}\n`,
  });
  initProj('ProjAlfa', 'PRJ-alfa', {
    'ProjAlfa.csproj': '<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n    <ProjectReference Include="..\\ProjBeta\\ProjBeta.csproj" />\n  </ItemGroup>\n</Project>\n',
    'docs/notes.md': `Trecho com marcacao <img src=x onerror="window.__xss=1"><b>negrito</b> apontando para ${dirDelta}\n`,
    'README.md': `Este projeto menciona ProjGama apenas pelo nome e usa ${dirComum}\n`,
  });
  initProj('ProjZeta', 'PRJ-zeta');

  db = new AppDb(path.join(tmpRoot, 'headless-spec21.db'));
  const scanner = new ProjectScanner(db, reposRoot);
  scanner.scanAll();

  let searchMode = 'normal';
  let slowRelease = null;
  const searchLinksWrapper = async (opts) => {
    if (searchMode === 'error') {
      throw new Error('Falha simulada <script>window.__xssErr=1</script> na busca');
    }
    if (searchMode === 'slow') {
      opts.onProgress?.({ done: 2, total: 7, project: 'ProjAlfa' });
      await new Promise((resolve) => { slowRelease = resolve; });
      return searchPortfolioLinks(opts);
    }
    return searchPortfolioLinks(opts);
  };

  server = createServer({ db, scanner, allowedRoots: [reposRoot], searchLinks: searchLinksWrapper });
  server.keepAliveTimeout = 60000;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const BASE = `http://127.0.0.1:${port}`;

  // Executa a busca inicial via POST /api/scan e aguarda finalizar
  const scanRes = await fetch(`${BASE}/api/scan`, {
    method: 'POST',
    headers: { Origin: BASE },
  });
  assert.equal(scanRes.status, 200);
  for (let i = 0; i < 100; i++) {
    const sug = await (await fetch(`${BASE}/api/link-suggestions`)).json();
    if (!sug.searching && sug.summary) break;
    await sleep(50);
  }

  b = await launch();
  const R = {};

  await b.goto(`${BASE}/#/links`, 4000);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card]').length === 3`);
  await sleep(150);

  // AC-1, AC-9, AC-18, AC-19, AC-28: contagem, data, ajuda de 3 linhas, zero name_only, sem frase afirmativa
  R.ac1 = await J(b, `{
    countBadge: document.querySelector('[data-sg-count]')?.textContent.trim(),
    lastSearch: document.querySelector('[data-sg-last-search]')?.textContent.trim(),
    helpLines: document.querySelectorAll('.ux-sg-help p').length,
    cards: document.querySelectorAll('#ux-lk-suggestions [data-sg-card]').length,
    nameOnlyVisible: document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length,
    commonCard: document.querySelector('.ux-sg-card-common .ux-sg-phrase')?.textContent.trim(),
    phrases: [...document.querySelectorAll('#ux-lk-suggestions .ux-sg-phrase')].map(e => e.textContent.trim()),
    xssFlag: window.__xss ?? null,
    xssMarkupNodes: document.querySelectorAll('.ux-sg-proof-snippet b, .ux-sg-proof-snippet img').length,
    snippetTexts: [...document.querySelectorAll('.ux-sg-proof-snippet')].map(e => e.textContent)
  }`);

  assert.equal(R.ac1.countBadge, '3 sugestões pendentes');
  assert.ok(R.ac1.lastSearch.startsWith('Última busca: ') && !R.ac1.lastSearch.includes('Ainda não'));
  assert.equal(R.ac1.helpLines, 3);
  assert.equal(R.ac1.cards, 3);
  assert.equal(R.ac1.nameOnlyVisible, 0, 'AC-5/AC-19: nenhum So o nome visivel por padrao');
  assert.ok(R.ac1.commonCard.includes('ProjComum') && R.ac1.commonCard.includes('5 projetos'));
  for (const ph of R.ac1.phrases) {
    assert.equal(/\b(depende de|usa)\b/i.test(ph), false, `AC-9: frase afirmativa proibida: ${ph}`);
  }
  assert.equal(R.ac1.xssFlag, null, 'snippet com markup nao pode executar script');
  assert.equal(R.ac1.xssMarkupNodes, 0, 'snippet com markup deve renderizar como texto puro');
  assert.ok(R.ac1.snippetTexts.some((t) => t.includes('<b>negrito</b>')), 'trecho com marcacao deve aparecer literal');

  // Nenhuma sugestao entra em Esperando voce
  const inboxActions = await (await fetch(`${BASE}/api/alexandre-actions`)).json();
  assert.equal(inboxActions.length, 0, 'AC-1/FR-007: sugestao nao entra em Esperando voce');

  // Captura tema escuro (ocean) - topo da secao e cartoes
  await b.shot(`${out}/t7-sugestoes-ocean.png`);
  await b.eval(`document.querySelector('#ux-lk-suggestions .ux-sg-grid')?.scrollIntoView({ block: 'start' })`);
  await sleep(100);
  await b.shot(`${out}/t7-sugestoes-cartoes-ocean.png`);

  // FR-018: cores calculadas no tema ocean (sem vermelho, violeta ou ambar)
  const oceanColors = await J(b, `[document.querySelector('#ux-lk-suggestions'), ...document.querySelectorAll('#ux-lk-suggestions *')].map(el => {
    const cs = getComputedStyle(el);
    return {
      selector: el.className ? String(el.className).split(' ')[0] : el.tagName,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      borderColor: cs.borderColor,
      borderLeftColor: cs.borderLeftColor
    };
  })`);
  assertNoForbiddenColors(oceanColors, 'ocean');

  // AC-18: desmarcar 1 membro da ferramenta comum atualiza contador do botao;
  // desmarcar todos (0) sobrevive a recarga de dados e location.reload()
  await b.eval(`document.querySelector('[data-sg-member-toggle][data-from="ProjBeta"]').click()`);
  await sleep(60);
  R.commonBtnAfterUncheck = await b.eval(`document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()`);
  assert.equal(R.commonBtnAfterUncheck, 'Ligar selecionados (4)...');

  await b.eval(`document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:checked').forEach(cb => cb.click())`);
  await sleep(60);
  assert.equal(await b.eval(`document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()`), 'Ligar selecionados (0)...');
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').click()`);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 1`);
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').click()`);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 0`);
  R.commonZeroAfterDataReload = await J(b, `{
    checked: document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:checked').length,
    btn: document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()
  }`);
  assert.equal(R.commonZeroAfterDataReload.checked, 0, 'AC-18: nenhum marcado deve continuar nenhum apos recarga de dados');
  assert.equal(R.commonZeroAfterDataReload.btn, 'Ligar selecionados (0)...');
  await reloadAndWait(
    b,
    `document.querySelector('.ux-sg-card-common [data-sg-action="accept-common"]')?.textContent?.includes('(0)')`,
  );
  R.commonZeroAfterPageReload = await J(b, `{
    checked: document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:checked').length,
    btn: document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()
  }`);
  assert.equal(R.commonZeroAfterPageReload.checked, 0, 'AC-18: nenhum marcado deve continuar nenhum apos reload da pagina');
  assert.equal(R.commonZeroAfterPageReload.btn, 'Ligar selecionados (0)...');

  // Acerto B: selecao zerada sobrevive tambem a silenciar -> desfazer (cartao sai e volta ao quadro)
  await b.eval(`document.querySelector('.ux-sg-card-common [data-sg-action="silence"][data-project="ProjComum"]').click()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('2 sugestões')`);
  await b.eval(`document.querySelector('[data-sg-panel="silenced"] summary').click()`);
  await b.eval(`document.querySelector('[data-sg-action="unsilence"][data-project="ProjComum"]').click()`);
  await until(b, `document.querySelector('.ux-sg-card-common [data-sg-action="accept-common"]')`);
  R.commonZeroAfterSilenceCycle = await J(b, `{
    checked: document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:checked').length,
    btn: document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()
  }`);
  assert.equal(R.commonZeroAfterSilenceCycle.checked, 0, 'AC-18: nenhum marcado deve continuar nenhum apos silenciar e desfazer');
  assert.equal(R.commonZeroAfterSilenceCycle.btn, 'Ligar selecionados (0)...');
  await b.eval(`(() => { const d = document.querySelector('[data-sg-panel="silenced"]'); if (d?.open) d.querySelector('summary').click(); })()`);

  await b.eval(`document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:not(:checked)').forEach(cb => cb.click())`);
  await sleep(60);

  // T8: clicar em Ligar... abre o assistente preenchido sem gravar nada ate confirmar no passo 3
  await b.eval(`document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]').click()`);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden`);
  R.t8QuickOpen = await J(b, `{
    stepTitle: document.getElementById('ux-lk-dlg-title')?.textContent.trim(),
    selectedTo: document.querySelector('.ux-lk-pick-item.selected')?.dataset?.pick || null,
    hasProof: Boolean(document.querySelector('[data-wiz-suggestion-proof]'))
  }`);
  assert.ok(R.t8QuickOpen.stepTitle.includes('Passo 1 de 3'));
  assert.equal(R.t8QuickOpen.selectedTo, 'ProjBeta');
  assert.equal(R.t8QuickOpen.hasProof, true);
  await b.press('Escape', 'Escape', 27);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);
  const linksAfterAcceptClick = await (await fetch(`${BASE}/api/links`)).json();
  assert.equal(linksAfterAcceptClick.links.length, 0, 'T8: abrir e fechar assistente com Esc nao grava nada');

  // AC-5 / AC-20: mostrar mencoes por nome
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').click()`);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 1`);
  R.nameOnlyOn = await b.eval(`document.querySelector('.ux-sg-subhead')?.textContent.trim()`);
  assert.ok(R.nameOnlyOn.includes('Menções só por nome (1)'));
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').click()`);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 0`);

  // AC-13, AC-16: recusar com motivo com marcacao HTML, ver em Recusadas e desfazer
  await b.eval(`document.querySelector('[data-sg-action="start-reject"][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `document.querySelector('.ux-sg-reason-input')`);
  await b.eval(`(() => {
    const inp = document.querySelector('.ux-sg-reason-input');
    inp.value = '<i>falso positivo</i> teste';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-sg-reject-form]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('2 sugestões')`);
  R.afterReject = await J(b, `{
    count: document.querySelector('[data-sg-count]')?.textContent.trim(),
    rejectedSummary: document.querySelector('[data-sg-panel="rejected"] summary')?.textContent.trim(),
    reasonText: document.querySelector('[data-sg-panel="rejected"] .ux-sg-reason-text')?.textContent.trim(),
    reasonMarkupNodes: document.querySelectorAll('[data-sg-panel="rejected"] .ux-sg-reason-text i').length
  }`);
  assert.equal(R.afterReject.count, '2 sugestões pendentes');
  assert.equal(R.afterReject.rejectedSummary, 'Recusadas (1)');
  assert.ok(R.afterReject.reasonText.includes('<i>falso positivo</i> teste'));
  assert.equal(R.afterReject.reasonMarkupNodes, 0, 'motivo de recusa deve entrar como texto');

  await b.eval(`document.querySelector('[data-sg-panel="rejected"] summary').click()`);
  await b.eval(`document.querySelector('[data-sg-action="reopen"][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('3 sugestões')`);

  // Reject 404: se a prova sumir antes da confirmacao de recusa, mostra mensagem e recarrega lista
  await b.eval(`document.querySelector('[data-sg-action="start-reject"][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `document.querySelector('.ux-sg-reason-input')`);
  db.db.prepare("DELETE FROM link_evidence WHERE origin_project = 'ProjAlfa' AND target_project = 'ProjDelta'").run();
  await b.eval(`document.querySelector('[data-sg-reject-form]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))`);
  await until(b, `document.querySelector('.ux-sg-info-note')?.textContent.includes('Nenhuma sugestão encontrada')`);
  R.reject404 = await J(b, `{
    notice: document.querySelector('.ux-sg-info-note')?.textContent.trim(),
    count: document.querySelector('[data-sg-count]')?.textContent.trim()
  }`);
  assert.ok(R.reject404.notice.includes('Nenhuma sugestão encontrada'));
  assert.equal(R.reject404.count, '2 sugestões pendentes');

  // Restaura via rescan de ProjAlfa (AC-26)
  await b.eval(`(() => {
    const sel = document.querySelector('[data-sg-rescan-select]');
    sel.value = 'ProjAlfa';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-sg-action="rescan"]').click();
  })()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('3 sugestões')`);
  R.rescanNotice = await b.eval(`document.querySelector('.ux-sg-info-note')?.textContent.trim()`);
  assert.ok(R.rescanNotice.includes('Busca em ProjAlfa concluída') && !R.rescanNotice.includes('(0 arquivo'), R.rescanNotice);

  // AC-17: silenciar alvo e desfazer
  await b.eval(`document.querySelector('.ux-sg-card-common [data-sg-action="silence"][data-project="ProjComum"]').click()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('2 sugestões')`);
  R.silencedSummary = await b.eval(`document.querySelector('[data-sg-panel="silenced"] summary')?.textContent.trim()`);
  assert.equal(R.silencedSummary, 'Silenciados (1)');
  await b.eval(`document.querySelector('[data-sg-panel="silenced"] summary').click()`);
  await b.eval(`document.querySelector('[data-sg-action="unsilence"][data-project="ProjComum"]').click()`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('3 sugestões')`);

  // AC-24, AC-25: painel O que o painel examinou e taxas
  await b.eval(`document.querySelector('[data-sg-panel="examined"] summary').click()`);
  await sleep(60);
  R.examinedAndRates = await J(b, `{
    rates: [...document.querySelectorAll('.ux-sg-rate-chip')].map(e => e.textContent.trim()),
    examinedText: document.querySelector('[data-sg-panel="examined"] .ux-sg-panel-body')?.innerText.trim()
  }`);
  assert.equal(R.examinedAndRates.rates.length, 3);
  assert.ok(R.examinedAndRates.rates[0].includes('Confirmada no código: aceitas'));
  assert.ok(R.examinedAndRates.examinedText.includes('projeto(s) examinados') && R.examinedAndRates.examinedText.includes('Pulados:'));

  // searching + progress e lastSearchError (AC-1, FR-007)
  searchMode = 'slow';
  await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { Origin: BASE } });
  for (let i = 0; i < 60; i++) {
    const sug = await (await fetch(`${BASE}/api/link-suggestions`)).json();
    if (sug.searching && sug.progress?.done === 2) break;
    await sleep(30);
  }
  await reloadAndWait(b, `document.querySelector('.ux-sg-status')?.textContent.includes('2/7')`);
  R.searchingText = await b.eval(`document.querySelector('.ux-sg-status')?.textContent.trim()`);
  assert.ok(R.searchingText && R.searchingText.includes('Buscando sugestões') && R.searchingText.includes('2/7') && R.searchingText.includes('ProjAlfa'));
  slowRelease?.();
  for (let i = 0; i < 60; i++) {
    const sug = await (await fetch(`${BASE}/api/link-suggestions`)).json();
    if (!sug.searching) break;
    await sleep(40);
  }
  await until(b, `!document.querySelector('.ux-sg-status')`, 8000);

  searchMode = 'error';
  await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { Origin: BASE } });
  for (let i = 0; i < 60; i++) {
    const sug = await (await fetch(`${BASE}/api/link-suggestions`)).json();
    if (!sug.searching && sug.lastSearchError) break;
    await sleep(50);
  }
  await reloadAndWait(b, `document.querySelector('.ux-sg-info-note')?.textContent.includes('Falha simulada')`);
  R.lastSearchError = await J(b, `{
    text: document.querySelector('.ux-sg-info-note')?.textContent.trim(),
    xssErr: window.__xssErr ?? null,
    errScriptNodes: document.querySelectorAll('.ux-sg-info-note script').length
  }`);
  assert.ok(R.lastSearchError.text.includes('<script>window.__xssErr=1</script>'));
  assert.equal(R.lastSearchError.xssErr, null);
  assert.equal(R.lastSearchError.errScriptNodes, 0);

  // Volta ao estado normal para tema claro + 400px + teclado
  searchMode = 'normal';
  await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { Origin: BASE } });
  for (let i = 0; i < 60; i++) {
    const sug = await (await fetch(`${BASE}/api/link-suggestions`)).json();
    if (!sug.searching && !sug.lastSearchError) break;
    await sleep(40);
  }
  await reloadAndWait(b, `!document.querySelector('.ux-sg-info-note') && document.querySelectorAll('#ux-lk-suggestions [data-sg-card]').length === 3`, 8000);

  // Tema claro linen e checagem FR-018
  await b.eval(`localStorage.setItem('adc-theme', 'linen'); document.documentElement.dataset.theme = 'linen';`);
  await sleep(150);
  await b.shot(`${out}/t7-sugestoes-linen.png`);
  const linenColors = await J(b, `[document.querySelector('#ux-lk-suggestions'), ...document.querySelectorAll('#ux-lk-suggestions *')].map(el => {
    const cs = getComputedStyle(el);
    return {
      selector: el.className ? String(el.className).split(' ')[0] : el.tagName,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      borderColor: cs.borderColor,
      borderLeftColor: cs.borderLeftColor
    };
  })`);
  assertNoForbiddenColors(linenColors, 'linen');

  // NFR-004: foco por teclado dentro da secao Sugestoes (Tab, Enter, Espaco, cancelar, desaparecer cartao, polling)
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').focus()`);
  const focusedBefore = await b.eval(`document.activeElement?.dataset?.sgPref`);
  await b.press('Tab', 'Tab', 9);
  const focusedAfter = await b.eval(`document.activeElement?.id || document.activeElement?.dataset?.sgAction || document.activeElement?.tagName`);
  assert.equal(focusedBefore, 'show_name_mentions');
  assert.ok(focusedAfter && focusedAfter !== 'BODY', 'Tab deve mover foco entre controles da secao');

  // Espaco em "Mostrar mencoes por nome" preserva foco no checkbox
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').focus()`);
  await b.press(' ', 'Space', 32);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 1`);
  const focusAfterSpaceOn = await b.eval(`document.activeElement?.dataset?.sgPref`);
  assert.equal(focusAfterSpaceOn, 'show_name_mentions', 'Espaco no checkbox nao pode perder foco para BODY');
  await b.press(' ', 'Space', 32);
  await until(b, `document.querySelectorAll('#ux-lk-suggestions [data-sg-card][data-level="name_only"]').length === 0`);
  const focusAfterSpaceOff = await b.eval(`document.activeElement?.dataset?.sgPref`);
  assert.equal(focusAfterSpaceOff, 'show_name_mentions');

  // Enter em "Ligar..." abre o assistente e Esc devolve foco ao botao
  await b.eval(`document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden`);
  await b.press('Escape', 'Escape', 27);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);
  const focusAfterAcceptEnter = await J(b, `{
    tag: document.activeElement?.tagName,
    act: document.activeElement?.dataset?.sgAction,
    from: document.activeElement?.dataset?.from,
    to: document.activeElement?.dataset?.to
  }`);
  assert.equal(focusAfterAcceptEnter.act, 'accept');
  assert.equal(focusAfterAcceptEnter.from, 'ProjAlfa');
  assert.equal(focusAfterAcceptEnter.to, 'ProjBeta');

  // Cancelar recusa retorna foco ao botao "Nao e uma ligacao" do mesmo cartao
  await b.eval(`document.querySelector('[data-sg-action="start-reject"][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `document.querySelector('.ux-sg-reason-input')`);
  await b.eval(`document.querySelector('[data-sg-action="cancel-reject"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `!document.querySelector('[data-sg-reject-form]')`);
  const focusAfterCancel = await J(b, `{
    act: document.activeElement?.dataset?.sgAction,
    from: document.activeElement?.dataset?.from,
    to: document.activeElement?.dataset?.to
  }`);
  assert.equal(focusAfterCancel.act, 'start-reject');
  assert.equal(focusAfterCancel.from, 'ProjAlfa');
  assert.equal(focusAfterCancel.to, 'ProjDelta');

  // Acerto A: Enter em "Procurar de novo neste projeto" devolve o foco ao botao (sucesso e falha) e nao rouba se usuario moveu foco
  await b.eval(`document.querySelector('[data-sg-action="rescan"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `!document.querySelector('[data-sg-action="rescan"]')?.disabled && document.querySelector('[data-sg-notice]')?.textContent.includes('Busca em')`);
  const focusAfterRescanSuccess = await J(b, `{
    tag: document.activeElement?.tagName,
    act: document.activeElement?.dataset?.sgAction
  }`);
  assert.equal(focusAfterRescanSuccess.act, 'rescan', 'Enter em Procurar de novo deve devolver foco ao botao apos sucesso');

  // Se usuario mover foco para outro controle durante a busca, nao rouba o foco ao concluir
  await b.eval(`(() => {
    const orig = window.fetch.bind(window);
    window.__restoreDelayedRescan = () => { window.fetch = orig; };
    window.fetch = (url, opts) => {
      if (String(url).includes('/api/link-suggestions/rescan')) {
        return new Promise((resolve) => {
          window.__finishDelayedRescan = () => resolve(orig(url, opts));
        });
      }
      return orig(url, opts);
    };
  })()`);
  await b.eval(`document.querySelector('[data-sg-action="rescan"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `document.querySelector('[data-sg-action="rescan"]')?.disabled === true`);
  await b.eval(`document.querySelector('[data-sg-pref="show_name_mentions"]').focus()`);
  await b.eval(`window.__finishDelayedRescan?.(); window.__restoreDelayedRescan?.();`);
  await until(b, `document.querySelector('[data-sg-action="rescan"]')?.disabled === false`);
  const focusAfterMovedDuringRescan = await b.eval(`document.activeElement?.dataset?.sgPref`);
  assert.equal(focusAfterMovedDuringRescan, 'show_name_mentions', 'Nao deve puxar foco de volta se usuario moveu para outro controle');

  // Caso 5a: falha de rede em "Procurar de novo" libera botao, mostra aviso informativo e devolve foco se estava nele
  await b.eval(`(() => {
    const orig = window.fetch.bind(window);
    window.__restoreFetch = () => { window.fetch = orig; };
    window.fetch = (url, opts) => {
      if (String(url).includes('/api/link-suggestions/rescan')) {
        return Promise.reject(new TypeError('Falha simulada de rede'));
      }
      return orig(url, opts);
    };
  })()`);
  await b.eval(`document.querySelector('[data-sg-action="rescan"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `document.querySelector('[data-sg-notice]')?.textContent.includes('Falha') && document.querySelector('[data-sg-action="rescan"]')?.disabled === false`);
  R.rescanNetError = await J(b, `{
    disabled: document.querySelector('[data-sg-action="rescan"]')?.disabled,
    text: document.querySelector('[data-sg-action="rescan"]')?.textContent.trim(),
    notice: document.querySelector('[data-sg-notice]')?.textContent.trim(),
    activeAct: document.activeElement?.dataset?.sgAction
  }`);
  await b.eval(`window.__restoreFetch?.()`);
  assert.equal(R.rescanNetError.disabled, false);
  assert.equal(R.rescanNetError.text, 'Procurar de novo neste projeto');
  assert.ok(R.rescanNetError.notice.includes('Falha'));
  assert.equal(R.rescanNetError.activeAct, 'rescan', 'Enter em Procurar de novo deve devolver foco ao botao apos falha');

  // Caso 1, 2, 3 (cursor durante polling + select durante polling) e 5b (GET falha no polling e recupera):
  // Acrescenta prova nova em ProjZeta -> ProjDelta e clica no botao REAL Sincronizar (#btn-rescan) sem rescan-icon
  const rescanIconExists = await b.eval(`Boolean(document.getElementById('rescan-icon'))`);
  assert.equal(rescanIconExists, false, 'teste nao deve criar rescan-icon');
  const prevRanAt = await b.eval(`document.querySelector('[data-sg-last-search]')?.textContent`);
  const prevSummaryRanAt = (await (await fetch(`${BASE}/api/link-suggestions`)).json()).summary?.ranAt;
  fs.mkdirSync(path.join(reposRoot, 'ProjZeta', 'docs'), { recursive: true });
  fs.writeFileSync(path.join(reposRoot, 'ProjZeta', 'docs', 'ref.md'), `Aponta para ${dirDelta}\n`);
  searchMode = 'slow';
  await b.eval(`document.getElementById('btn-rescan').click()`);
  await until(b, `document.querySelector('.ux-sg-status')?.textContent.includes('Buscando sugestões')`, 8000);

  // Enquanto a busca roda: foco no campo de motivo + cursor preservados entre ciclos de polling (1,5s)
  await b.eval(`document.querySelector('[data-sg-action="start-reject"][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `document.querySelector('.ux-sg-reason-input')`);
  await b.eval(`(() => {
    const inp = document.querySelector('.ux-sg-reason-input');
    inp.focus();
    inp.value = 'motivo teste';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.setSelectionRange(6, 6);
    window.__selRef = document.getElementById('ux-sg-rescan-proj');
  })()`);
  // Injeta 1 falha de GET no proximo ciclo do polling (1,5s) e verifica que o polling mostra aviso e continua tentando
  await b.eval(`(() => {
    const orig = window.fetch.bind(window);
    let failedOnce = false;
    window.__restorePollFetch = () => { window.fetch = orig; };
    window.fetch = (url, opts) => {
      if (!failedOnce && String(url).includes('/api/link-suggestions') && (!opts || !opts.method || opts.method === 'GET')) {
        failedOnce = true;
        return Promise.reject(new TypeError('Queda momentanea'));
      }
      return orig(url, opts);
    };
  })()`);
  await until(b, `document.querySelector('[data-sg-poll-error]')?.textContent.includes('Queda momentanea')`, 5000);
  R.duringPoll = await J(b, `{
    pollError: document.querySelector('[data-sg-poll-error]')?.textContent.trim(),
    activeIsInput: document.activeElement?.classList?.contains('ux-sg-reason-input'),
    selStart: document.activeElement?.selectionStart,
    selEnd: document.activeElement?.selectionEnd,
    sameSelectNode: window.__selRef === document.getElementById('ux-sg-rescan-proj')
  }`);
  assert.ok(R.duringPoll.pollError.includes('Queda momentanea'));
  assert.equal(R.duringPoll.activeIsInput, true, 'foco no motivo deve ser preservado durante polling');
  assert.equal(R.duringPoll.selStart, 6);
  assert.equal(R.duringPoll.selEnd, 6);
  assert.equal(R.duringPoll.sameSelectNode, true, '<select> nao pode ser recriado durante polling');

  // Verifica que <select> focado tambem sobrevive ao ciclo de polling quando a busca termina
  searchMode = 'normal';
  await b.eval(`(() => {
    window.__restorePollFetch?.();
    const sel = document.getElementById('ux-sg-rescan-proj');
    sel.focus();
  })()`);
  slowRelease?.();
  await until(b, `!document.querySelector('.ux-sg-status') && !document.querySelector('[data-sg-poll-error]') && document.querySelector('[data-sg-count]')?.textContent.includes('4 sugestões')`, 8000);
  const selectFocusedAfterSync = await b.eval(`document.activeElement?.id === 'ux-sg-rescan-proj' && window.__selRef === document.getElementById('ux-sg-rescan-proj')`);
  assert.equal(selectFocusedAfterSync, true, 'foco no <select> deve permanecer quando polling termina e lista atualiza');
  const newSummaryRanAt = (await (await fetch(`${BASE}/api/link-suggestions`)).json()).summary?.ranAt;
  R.afterHeaderSync = await J(b, `{
    prevRanAt: ${JSON.stringify(prevRanAt)},
    newRanAt: document.querySelector('[data-sg-last-search]')?.textContent.trim(),
    prevSummaryRanAt: ${JSON.stringify(prevSummaryRanAt)},
    newSummaryRanAt: ${JSON.stringify(newSummaryRanAt)},
    count: document.querySelector('[data-sg-count]')?.textContent.trim()
  }`);
  assert.equal(R.afterHeaderSync.count, '4 sugestões pendentes');
  assert.ok(newSummaryRanAt && newSummaryRanAt > prevSummaryRanAt, 'data da ultima busca deve avancar');

  // Quando o cartao recusado some, o foco vai para um ponto util da secao (nunca BODY)
  await b.eval(`document.querySelector('.ux-sg-reason-input')?.focus()`);
  await b.eval(`document.querySelector('[data-sg-reject-form]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))`);
  await until(b, `document.querySelector('[data-sg-count]')?.textContent.includes('3 sugestões')`);
  const focusAfterCardGone = await J(b, `{
    tag: document.activeElement?.tagName,
    inSection: Boolean(document.getElementById('ux-lk-suggestions')?.contains(document.activeElement))
  }`);
  assert.notEqual(focusAfterCardGone.tag, 'BODY', 'foco nao pode cair para BODY quando cartao some');
  assert.equal(focusAfterCardGone.inSection, true);

  R.keyboardFocus = {
    focusedBefore,
    focusedAfter,
    focusAfterSpaceOn,
    focusAfterAcceptEnter,
    focusAfterCancel,
    focusAfterCardGone,
  };

  // NFR-004: 400px sem rolagem lateral
  await b.viewport(400, 860);
  await sleep(200);
  R.narrow = await J(b, `{ pageScroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }`);
  assert.ok(R.narrow.pageScroll <= 405, `NFR-004 rolagem lateral em 400px: ${R.narrow.pageScroll}`);
  await b.shot(`${out}/t7-sugestoes-400.png`);

  // =========================================================================
  // T8: Aceitar sugestao -> assistente preenchido, prova a vista, aba do projeto e "tambem encontrado em"
  // =========================================================================
  await b.viewport(1280, 900);
  await b.eval(`localStorage.setItem('adc-theme', 'ocean'); document.documentElement.dataset.theme = 'ocean';`);
  // Desfaz a recusa de ProjAlfa -> ProjDelta para ter o par com marcacao HTML disponivel no T8
  await b.eval(`fetch('/api/link-suggestions/reopen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'ProjAlfa', to: 'ProjDelta' }) })`);
  await reloadAndWait(b, `document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]')`);
  await sleep(120);

  const hashBeforeT8 = hashTree(reposRoot);

  // 1. AC-10, AC-11: Ligar... em ProjAlfa -> ProjBeta (confirmed_in_code -> depends_on soft, prova nos 3 passos, trocar tudo)
  await b.eval(`document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]').focus()`);
  await b.press('Enter', 'Enter', 13);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden && document.querySelector('[data-wiz-suggestion-proof]')`);

  const wizStep1 = await J(b, `{
    title: document.getElementById('ux-lk-dlg-title')?.textContent.trim(),
    origin: document.getElementById('ux-lk-origin')?.value || null,
    selectedTo: document.querySelector('.ux-lk-pick-item.selected')?.dataset?.pick || null,
    nextEnabled: !document.querySelector('[data-wiz="next1"]')?.disabled,
    hasProof: Boolean(document.querySelector('[data-wiz-suggestion-proof]')),
    proofText: document.querySelector('[data-wiz-suggestion-proof]')?.innerText.trim()
  }`);
  assert.ok(wizStep1.title.includes('Passo 1 de 3'));
  assert.equal(wizStep1.origin, 'ProjAlfa', 'origem editavel preenchida com ProjAlfa');
  assert.equal(wizStep1.selectedTo, 'ProjBeta', 'destino preenchido com ProjBeta');
  assert.equal(wizStep1.nextEnabled, true);
  assert.equal(wizStep1.hasProof, true);
  assert.ok(wizStep1.proofText.includes('ProjAlfa.csproj'));
  assert.equal(hashTree(reposRoot), hashBeforeT8, 'passo 1 nao altera nenhum arquivo de projeto');
  assert.equal((await (await fetch(`${BASE}/api/links`)).json()).links.length, 0, 'passo 1 nao grava ligacao');

  await b.eval(`document.querySelector('[data-wiz="next1"]').click()`);
  await until(b, `document.querySelector('input[name="ux-lk-kind"]')`);
  const wizStep2 = await J(b, `{
    title: document.getElementById('ux-lk-dlg-title')?.textContent.trim(),
    kind: document.querySelector('input[name="ux-lk-kind"]:checked')?.value,
    strength: document.querySelector('input[name="ux-lk-strength"]:checked')?.value,
    hasProof: Boolean(document.querySelector('[data-wiz-suggestion-proof]'))
  }`);
  assert.ok(wizStep2.title.includes('Passo 2 de 3'));
  assert.equal(wizStep2.kind, 'depends_on', 'AC-11: confirmed_in_code sugere Depende de');
  assert.equal(wizStep2.strength, 'soft', 'AC-11: forca inicial deve ser soft (nunca hard)');
  assert.equal(wizStep2.hasProof, true, 'prova visivel no passo 2');

  // Testar "posso trocar tudo" no passo 2 e passo 1, e cancelar sem gravar
  await b.eval(`document.querySelector('input[name="ux-lk-kind"][value="related"]').click()`);
  await until(b, `!document.querySelector('input[name="ux-lk-strength"]')`);
  await b.eval(`document.querySelector('[data-wiz="back1"]').click()`);
  await until(b, `document.getElementById('ux-lk-origin')`);
  await b.eval(`(() => { const o = document.getElementById('ux-lk-origin'); o.value = 'ProjGama'; o.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await until(b, `document.getElementById('ux-lk-origin')?.value === 'ProjGama'`);
  await b.eval(`document.querySelector('.ux-lk-pick-item[data-pick="ProjZeta"]').click()`);
  await until(b, `document.querySelector('input[name="ux-lk-kind"]')`);
  assert.equal(await b.eval(`document.querySelector('input[name="ux-lk-kind"]:checked')?.value`), 'related');
  await b.eval(`document.querySelector('[data-wiz="next3"]').click()`);
  await until(b, `document.querySelector('[data-wiz="draft"]')`);
  assert.ok(await b.eval(`document.querySelector('.ux-lk-dialog-body')?.innerText.includes('ProjGama é relacionado a ProjZeta')`));
  await b.eval(`document.querySelector('[data-wiz="close"]').click()`);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);
  assert.equal((await (await fetch(`${BASE}/api/links`)).json()).links.length, 0, 'AC-10: cancelar no passo 3 apos trocar tudo nao grava nada');

  // 2. Reabre ProjAlfa -> ProjBeta, vai ate passo 3, verifica cores/prova e salva rascunho conferindo payload
  await b.eval(`document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]').click()`);
  await until(b, `document.querySelector('[data-wiz="next1"]')`);
  await b.eval(`document.querySelector('[data-wiz="next1"]').click()`);
  await until(b, `document.querySelector('[data-wiz="next3"]')`);
  await b.eval(`document.querySelector('[data-wiz="next3"]').click()`);
  await until(b, `document.querySelector('[data-wiz="draft"]')`);
  const wizStep3 = await J(b, `{
    title: document.getElementById('ux-lk-dlg-title')?.textContent.trim(),
    hasProof: Boolean(document.querySelector('[data-wiz-suggestion-proof]'))
  }`);
  assert.ok(wizStep3.title.includes('Passo 3 de 3'));
  assert.equal(wizStep3.hasProof, true, 'prova visivel no passo 3');
  const wizColors = await J(b, `[...document.querySelectorAll('#ux-links-dialog [data-wiz-suggestion-proof], #ux-links-dialog [data-wiz-suggestion-proof] *')].map(el => {
    const cs = getComputedStyle(el);
    return { selector: el.className || el.tagName, color: cs.color, backgroundColor: cs.backgroundColor, borderColor: cs.borderColor, borderLeftColor: cs.borderLeftColor };
  })`);
  assertNoForbiddenColors(wizColors, 'ocean-wizard');
  await b.shot(`${out}/t8-assistente-ocean.png`);

  // Intercepta o POST /api/links para provar que o navegador envia SOMENTE suggestion { from, to }
  await b.eval(`(() => {
    const orig = window.fetch.bind(window);
    window.__capturedLinkBodies = [];
    window.__restoreCapFetch = () => { window.fetch = orig; };
    window.fetch = async (url, opts) => {
      if (String(url).endsWith('/api/links') && opts?.method === 'POST') {
        window.__capturedLinkBodies.push(JSON.parse(opts.body));
      }
      return orig(url, opts);
    };
  })()`);
  await b.eval(`document.querySelector('[data-wiz="draft"]').click()`);
  await until(b, `document.querySelector('#ux-links-dialog').hidden && !document.querySelector('[data-sg-action="accept"][data-from="ProjAlfa"][data-to="ProjBeta"]')`);
  await until(b, `document.activeElement && document.activeElement.tagName !== 'BODY'`);
  const capturedBodies = await b.eval(`window.__capturedLinkBodies`);
  await b.eval(`window.__restoreCapFetch?.()`);
  assert.equal(capturedBodies.length, 1);
  assert.deepEqual(Object.keys(capturedBodies[0].suggestion || {}).sort(), ['from', 'to'], 'navegador envia apenas suggestion {from, to}');
  assert.deepEqual(capturedBodies[0].suggestion, { from: 'ProjAlfa', to: 'ProjBeta' });
  assert.equal(capturedBodies[0].strength, 'soft');

  const focusAfterAcceptSingle = await J(b, `{
    tag: document.activeElement?.tagName,
    inSection: Boolean(document.getElementById('ux-lk-suggestions')?.contains(document.activeElement))
  }`);
  assert.notEqual(focusAfterAcceptSingle.tag, 'BODY', 'foco deve voltar a ponto util da secao ao fechar assistente');
  assert.equal(focusAfterAcceptSingle.inSection, true);

  // AC-12: ligacao criada tem prova guardada do banco e saiu das sugestoes
  const linksAfterSingle = await (await fetch(`${BASE}/api/links`)).json();
  assert.equal(linksAfterSingle.links.length, 1);
  assert.equal(linksAfterSingle.links[0].evidence?.level, 'confirmed_in_code');
  assert.equal(linksAfterSingle.links[0].evidence?.proofs?.[0]?.file, 'ProjAlfa.csproj');
  assert.equal(hashTree(reposRoot), hashBeforeT8, 'rascunho nao altera nenhum arquivo de projeto');

  // 3. AC-18: Ferramenta comum -> "Ligar selecionados (2)..." abre fila "1 de 2", grava 1o, Esc interrompe no 2o
  await b.eval(`(() => {
    const cbs = [...document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]')];
    cbs.forEach((cb, i) => {
      const want = i < 2;
      if (cb.checked !== want) cb.click();
    });
  })()`);
  await sleep(60);
  const queueMembers = await J(b, `[...document.querySelectorAll('.ux-sg-card-common [data-sg-member-toggle]:checked')].map(c => c.dataset.from)`);
  assert.equal(queueMembers.length, 2);
  assert.equal(await b.eval(`document.querySelector('[data-sg-action="accept-common"]')?.textContent.trim()`), 'Ligar selecionados (2)...');

  await b.eval(`document.querySelector('[data-sg-action="accept-common"]').click()`);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden && document.querySelector('[data-wiz-queue]')`);
  const q1 = await J(b, `{
    queue: document.querySelector('[data-wiz-queue]')?.textContent.trim(),
    from: document.getElementById('ux-lk-origin')?.value,
    to: document.querySelector('.ux-lk-pick-item.selected')?.dataset?.pick
  }`);
  assert.equal(q1.queue, '1 de 2');
  assert.equal(q1.from, queueMembers[0]);
  assert.equal(q1.to, 'ProjComum');

  // Salva o 1o da fila como rascunho -> abre automaticamente "2 de 2"
  await b.eval(`document.querySelector('[data-wiz="next1"]').click()`);
  await until(b, `document.querySelector('input[name="ux-lk-kind"]')`);
  assert.equal(await b.eval(`document.querySelector('input[name="ux-lk-kind"]:checked')?.value`), 'related');
  await b.eval(`document.querySelector('[data-wiz="next3"]').click()`);
  await until(b, `document.querySelector('[data-wiz="draft"]')`);
  await b.eval(`document.querySelector('[data-wiz="draft"]').click()`);
  await until(b, `document.querySelector('[data-wiz-queue]')?.textContent.trim() === '2 de 2'`);
  const q2 = await J(b, `{
    queue: document.querySelector('[data-wiz-queue]')?.textContent.trim(),
    from: document.getElementById('ux-lk-origin')?.value,
    to: document.querySelector('.ux-lk-pick-item.selected')?.dataset?.pick
  }`);
  assert.equal(q2.queue, '2 de 2');
  assert.equal(q2.from, queueMembers[1]);
  assert.equal(q2.to, 'ProjComum');

  // Esc no "2 de 2" interrompe a fila inteira; 2o continua como sugestao e foco volta a ponto util
  await b.press('Escape', 'Escape', 27);
  await until(b, `document.querySelector('#ux-links-dialog').hidden`);
  await until(b, `document.activeElement && document.activeElement.tagName !== 'BODY'`);
  const focusAfterQueueStop = await J(b, `{
    tag: document.activeElement?.tagName,
    inSection: Boolean(document.getElementById('ux-lk-suggestions')?.contains(document.activeElement))
  }`);
  assert.notEqual(focusAfterQueueStop.tag, 'BODY');
  assert.equal(focusAfterQueueStop.inSection, true);

  const linksAfterQueue = await (await fetch(`${BASE}/api/links`)).json();
  assert.equal(linksAfterQueue.links.length, 2, 'apenas 1o membro da fila foi salvo');
  const sugAfterQueue = await (await fetch(`${BASE}/api/link-suggestions`)).json();
  const q2StillSuggested = sugAfterQueue.suggestions.some((s) =>
    (s.from === queueMembers[1] && s.to === 'ProjComum')
    || (s.items || []).some((m) => m.from === queueMembers[1] && m.to === 'ProjComum'));
  assert.equal(q2StillSuggested, true, 'membro restante da fila interrompida continua como sugestao');

  // 4. AC-22: Aba Ligacoes do projeto (#/p/ProjAlfa) com bloco separado e contagem real intacta
  const expectedAlfaLinks = linksAfterQueue.links.filter((l) => l.from === 'ProjAlfa' || l.to === 'ProjAlfa');
  await b.goto(`${BASE}/#/p/ProjAlfa/t/links`, 4000);
  await until(b, `document.querySelector('#ux-lk-tab-suggestions [data-tab-sg-accept]')`);
  await sleep(120);
  const tabBefore = await J(b, `{
    groups: [...document.querySelectorAll('#ux-pp-extra .ux-lk-group h3')].map(h => h.textContent.trim()),
    realRows: document.querySelectorAll('#ux-pp-extra .ux-lk-group .ux-lk-row').length,
    sugHeading: document.querySelector('#ux-lk-tab-suggestions .ux-sg-tab-title')?.textContent.trim(),
    sugCards: document.querySelectorAll('#ux-lk-tab-suggestions [data-tab-sg-card]').length,
    xssMarkupNodes: document.querySelectorAll('#ux-lk-tab-suggestions .ux-sg-proof-snippet b, #ux-lk-tab-suggestions .ux-sg-proof-snippet img').length
  }`);
  assert.equal(tabBefore.realRows, expectedAlfaLinks.length, 'AC-22: contagem de ligacoes reais nao inclui sugestoes');
  assert.ok(tabBefore.groups.includes('Depende de (1)'));
  assert.ok(tabBefore.sugHeading.includes('Sugestões para este projeto'));
  assert.ok(tabBefore.sugCards >= 1, 'ProjAlfa tem sugestao para ProjDelta');
  assert.equal(tabBefore.xssMarkupNodes, 0, 'prova na aba do projeto entra como texto');

  const tabColorsOcean = await J(b, `[document.querySelector('#ux-lk-tab-suggestions'), ...document.querySelectorAll('#ux-lk-tab-suggestions *')].map(el => {
    const cs = getComputedStyle(el);
    return { selector: el.className || el.tagName, color: cs.color, backgroundColor: cs.backgroundColor, borderColor: cs.borderColor, borderLeftColor: cs.borderLeftColor };
  })`);
  assertNoForbiddenColors(tabColorsOcean, 'ocean-project-tab');
  await b.eval(`document.querySelector('#ux-lk-tab-suggestions')?.scrollIntoView({ block: 'start' })`);
  await sleep(100);
  await b.shot(`${out}/t8-aba-projeto-ocean.png`);

  // Aceita ProjAlfa -> ProjDelta pela aba do projeto (prova HTML entra como texto no assistente!)
  await b.eval(`document.querySelector('#ux-lk-tab-suggestions [data-tab-sg-accept][data-from="ProjAlfa"][data-to="ProjDelta"]').click()`);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden && document.querySelector('[data-wiz-suggestion-proof]')`);
  const wizMarkup = await J(b, `{
    xss: window.__xss ?? null,
    markupNodes: document.querySelectorAll('#ux-links-dialog [data-wiz-suggestion-proof] b, #ux-links-dialog [data-wiz-suggestion-proof] img').length,
    text: document.querySelector('#ux-links-dialog [data-wiz-suggestion-proof]')?.innerText
  }`);
  assert.equal(wizMarkup.xss, null);
  assert.equal(wizMarkup.markupNodes, 0, 'prova no assistente entra como texto (sem HTML)');
  assert.ok(wizMarkup.text.includes('<b>negrito</b>'));
  await b.eval(`document.querySelector('[data-wiz="next1"]').click()`);
  await until(b, `document.querySelector('input[name="ux-lk-kind"]')`);
  assert.equal(await b.eval(`document.querySelector('input[name="ux-lk-kind"]:checked')?.value`), 'related', 'AC-11: cited_in_doc sugere Relacionado');
  await b.eval(`document.querySelector('[data-wiz="next3"]').click()`);
  await until(b, `document.querySelector('[data-wiz="draft"]')`);
  await b.eval(`document.querySelector('[data-wiz="draft"]').click()`);
  await until(b, `document.querySelectorAll('#ux-pp-extra .ux-lk-group .ux-lk-row').length === ${expectedAlfaLinks.length + 1}`);
  await until(b, `document.activeElement && document.activeElement.tagName !== 'BODY'`);
  assert.equal(hashTree(reposRoot), hashBeforeT8, 'aceite pela aba como rascunho nao altera arquivos do projeto');

  // 5. AC-8: Prova nova mais forte (confirmed_in_code) faz aparecer "tambem encontrado em..." no detalhe da ligacao
  fs.mkdirSync(path.join(reposRoot, 'ProjAlfa', 'src'), { recursive: true });
  fs.writeFileSync(path.join(reposRoot, 'ProjAlfa', 'src', 'use-delta.ps1'), `Write-Host "${dirDelta}"\n`);
  const rescanDeltaRes = await fetch(`${BASE}/api/link-suggestions/rescan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ project: 'ProjAlfa' }),
  });
  assert.equal(rescanDeltaRes.status, 200);

  const deltaKey = (await (await fetch(`${BASE}/api/links`)).json()).links.find((l) => l.from === 'ProjAlfa' && l.to === 'ProjDelta')?.link_key;
  assert.ok(deltaKey);
  await reloadAndWait(
    b,
    `document.querySelectorAll('#ux-pp-extra .ux-lk-group .ux-lk-row').length === ${expectedAlfaLinks.length + 1} && document.querySelector('[data-action="link-detail"][data-key="${deltaKey}"]')`,
  );
  await b.eval(`document.querySelector('[data-action="link-detail"][data-key="${deltaKey}"]').click()`);
  await until(b, `!document.querySelector('#ux-links-dialog').hidden && document.querySelector('[data-det-also-found]')`);
  const detInfo = await J(b, `{
    evidenceText: document.querySelector('[data-det-evidence]')?.innerText.trim(),
    alsoFoundText: document.querySelector('[data-det-also-found]')?.innerText.trim()
  }`);
  assert.ok(detInfo.evidenceText && detInfo.evidenceText.includes('Citada em documento'), detInfo.evidenceText);
  assert.ok(detInfo.alsoFoundText && detInfo.alsoFoundText.includes('também encontrado em') && detInfo.alsoFoundText.includes('use-delta.ps1'), detInfo.alsoFoundText);
  await b.shot(`${out}/t8-detalhe-also-found.png`);
  await b.press('Escape', 'Escape', 27);
  assert.equal(await until(b, `document.querySelector('#ux-links-dialog').hidden`), true, 'Esc no detalhe deve fechar o modal sem sair da aba do projeto');
  assert.ok(await b.eval(`location.hash.startsWith('#/p/ProjAlfa')`), 'Esc no modal nao pode fechar a pagina do projeto');

  // Tema claro linen na aba do projeto + 400px sem rolagem lateral
  await b.eval(`localStorage.setItem('adc-theme', 'linen'); document.documentElement.dataset.theme = 'linen';`);
  await sleep(120);
  const tabColorsLinen = await J(b, `[document.querySelector('#ux-lk-tab-suggestions'), ...document.querySelectorAll('#ux-lk-tab-suggestions *')].map(el => {
    const cs = getComputedStyle(el);
    return { selector: el.className || el.tagName, color: cs.color, backgroundColor: cs.backgroundColor, borderColor: cs.borderColor, borderLeftColor: cs.borderLeftColor };
  })`);
  assertNoForbiddenColors(tabColorsLinen, 'linen-project-tab');
  await b.eval(`document.querySelector('#ux-lk-tab-suggestions')?.scrollIntoView({ block: 'start' })`);
  await sleep(100);
  await b.shot(`${out}/t8-aba-projeto-linen.png`);
  await b.viewport(400, 860);
  await sleep(150);
  const narrowTab = await J(b, `{ pageScroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }`);
  assert.ok(narrowTab.pageScroll <= 405, `NFR-004 aba do projeto em 400px: ${narrowTab.pageScroll}`);

  // =========================================================================
  // T9: Sugestoes no mapa (US5, AC-21)
  // =========================================================================
  await b.viewport(1280, 900);
  await b.eval(`localStorage.setItem('adc-theme', 'ocean'); document.documentElement.dataset.theme = 'ocean';`);
  await b.goto(`${BASE}/#/links`, 4000);
  await until(b, `document.querySelector('.ux-dm-svg') && document.querySelector('[data-lk-map-suggestions]') && document.querySelector('#ux-lk-suggestions [data-sg-card]')`);
  await sleep(120);

  const mapBefore = await J(b, `{
    checked: Boolean(document.querySelector('[data-lk-map-suggestions]')?.checked),
    toggleLabel: document.querySelector('.ux-dm-toggle')?.textContent.trim(),
    footer: document.querySelector('.ux-dm-foot')?.textContent.trim(),
    realEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge').length,
    sugEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion').length,
    nodes: document.querySelectorAll('.ux-dm-svg .ux-lk-node').length,
    hasSugLegend: Boolean(document.querySelector('[data-lk-map-sg-legend]')),
    banners: [...document.querySelectorAll('.ux-lk-banner')].map(el => el.textContent.trim())
  }`);
  assert.equal(mapBefore.checked, false);
  assert.equal(mapBefore.toggleLabel, 'Mostrar sugestões');
  assert.equal(mapBefore.sugEdges, 0, 'AC-21: sugestoes nao aparecem no mapa antes de marcar a caixa');
  assert.equal(mapBefore.hasSugLegend, false);

  await b.eval(`document.querySelector('[data-lk-map-suggestions]').click()`);
  await until(b, `document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion').length > 0 && document.querySelector('[data-lk-map-sg-legend]')`);
  await sleep(120);

  const mapOcean = await J(b, `{
    checked: Boolean(document.querySelector('[data-lk-map-suggestions]')?.checked),
    footer: document.querySelector('.ux-dm-foot')?.textContent.trim(),
    realEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge').length,
    sugEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion').length,
    nodes: document.querySelectorAll('.ux-dm-svg .ux-lk-node').length,
    sugOnlyBoxes: document.querySelectorAll('.ux-dm-svg .ux-lk-box-suggestion').length,
    sugOnlyDraftBoxes: document.querySelectorAll('.ux-dm-svg .ux-lk-box-suggestion.ux-flag-draft').length,
    hasSugLegend: Boolean(document.querySelector('[data-lk-map-sg-legend]')),
    legendText: document.querySelector('[data-lk-map-sg-legend]')?.textContent.trim(),
    banners: [...document.querySelectorAll('.ux-lk-banner')].map(el => el.textContent.trim()),
    markers: [...document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion')].map(p => p.getAttribute('marker-end')),
    edgeStyle: (() => {
      const p = document.querySelector('.ux-dm-svg .ux-lk-edge-suggestion');
      if (!p) return null;
      const cs = getComputedStyle(p);
      return { stroke: cs.stroke, strokeDasharray: cs.strokeDasharray, fill: cs.fill, strokeWidth: cs.strokeWidth };
    })(),
    legColors: (() => {
      const leg = document.querySelector('[data-lk-map-sg-legend]');
      const line = leg?.querySelector('.ux-lk-leg-line.suggestion');
      return line ? { borderTopColor: getComputedStyle(line).borderTopColor, borderTopStyle: getComputedStyle(line).borderTopStyle } : null;
    })()
  }`);
  assert.equal(mapOcean.checked, true);
  assert.equal(mapOcean.footer, mapBefore.footer, 'AC-21: rodape deve ser identico com e sem a caixa');
  assert.equal(mapOcean.realEdges, mapBefore.realEdges, 'AC-21: ligacoes reais identicas');
  assert.deepEqual(mapOcean.banners, mapBefore.banners, 'AC-21: avisos/ciclos/rascunhos identicos');
  assert.ok(mapOcean.sugEdges >= 1, 'AC-21: linhas de sugestao devem aparecer no mapa');
  assert.ok(mapOcean.nodes > mapBefore.nodes && mapOcean.sugOnlyBoxes >= 1, 'nos so de sugestao entram no desenho');
  assert.equal(mapOcean.sugOnlyDraftBoxes, 0, 'no so de sugestao nao pode usar estilo ambar de rascunho');
  assert.equal(mapOcean.hasSugLegend, true, 'AC-21: legenda propria das sugestoes');
  assert.ok(mapOcean.markers.every((m) => m === null), 'AC-21: nenhuma linha de sugestao pode ter marcador de seta');
  assert.ok(mapOcean.edgeStyle && mapOcean.edgeStyle.strokeDasharray !== 'none', `linha deve ser pontilhada: ${JSON.stringify(mapOcean.edgeStyle)}`);
  assert.equal(mapOcean.edgeStyle.fill, 'none');
  const oceanStrokeRgb = parseRgb(mapOcean.edgeStyle.stroke);
  assert.ok(oceanStrokeRgb && oceanStrokeRgb.b > oceanStrokeRgb.r, `FR-018/AC-21 cor azul-claro esperada em ocean: ${mapOcean.edgeStyle.stroke}`);
  assert.equal(mapOcean.legColors?.borderTopStyle, 'dotted');
  await b.shot(`${out}/t9-mapa-sugestoes-ocean.png`);

  // Verifica tambem no tema claro linen e sem cores proibidas
  await b.eval(`localStorage.setItem('adc-theme', 'linen'); document.documentElement.dataset.theme = 'linen';`);
  await sleep(120);
  const mapLinenStroke = await b.eval(`(() => {
    const p = document.querySelector('.ux-dm-svg .ux-lk-edge-suggestion');
    return p ? getComputedStyle(p).stroke : null;
  })()`);
  const linenStrokeRgb = parseRgb(mapLinenStroke);
  assert.ok(linenStrokeRgb && linenStrokeRgb.b > linenStrokeRgb.r, `FR-018/AC-21 cor azul esperada em linen: ${mapLinenStroke}`);
  await b.shot(`${out}/t9-mapa-sugestoes-linen.png`);

  // Desmarcar remove linhas, legenda e nos extras mantendo rodape intacto
  await b.eval(`document.querySelector('[data-lk-map-suggestions]').click()`);
  await until(b, `document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion').length === 0 && !document.querySelector('[data-lk-map-sg-legend]')`);
  const mapAfterUncheck = await J(b, `{
    footer: document.querySelector('.ux-dm-foot')?.textContent.trim(),
    realEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge').length,
    sugEdges: document.querySelectorAll('.ux-dm-svg .ux-lk-edge-suggestion').length,
    nodes: document.querySelectorAll('.ux-dm-svg .ux-lk-node').length
  }`);
  assert.equal(mapAfterUncheck.footer, mapBefore.footer);
  assert.equal(mapAfterUncheck.realEdges, mapBefore.realEdges);
  assert.equal(mapAfterUncheck.sugEdges, 0);
  assert.equal(mapAfterUncheck.nodes, mapBefore.nodes);

  // T10: ajuda curta (<= 3 linhas), manual com 8 secoes em ordem e Ctrl+K acha "sugestoes"
  const helpLines = await J(b, `[...document.querySelectorAll('.ux-sg-help p')].map(p => p.textContent.trim())`);
  assert.ok(helpLines.length >= 1 && helpLines.length <= 3, `AC-28: ajuda curta deve ter 1..3 linhas (achou ${helpLines.length})`);

  await b.goto(BASE + '/#/links/manual', 4000);
  await until(b, `document.querySelectorAll('.ux-lk-manual h2').length >= 8`);
  const manualHeadings = await J(b, `[...document.querySelectorAll('.ux-lk-manual h2')].map(h => h.textContent.trim())`);
  assert.equal(manualHeadings.length, 8, `AC-29: manual deve ter 8 secoes, achou ${manualHeadings.length}`);
  assert.equal(manualHeadings[7], '8. Sugestões automáticas');

  await b.goto(BASE + '/', 4000);
  await until(b, `document.getElementById('btn-search')`);
  await b.eval(`document.getElementById('btn-search').click()`);
  await until(b, `document.querySelector('.ux-k-input')`);
  await b.eval(`(() => { const el = document.querySelector('.ux-k-input'); el.value = 'sugestões'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await until(b, `document.querySelector('.ux-k-list')?.textContent.includes('Sugestões de ligações')`);
  const paletteMatch = await b.eval(`document.querySelector('.ux-k-list')?.textContent.includes('Sugestões de ligações')`);
  assert.equal(paletteMatch, true, 'T10: Ctrl+K deve achar Sugestões de ligações');
  await b.press('Enter', 'Enter', 13);
  await until(b, `location.hash === '#/links' && document.querySelector('#ux-lk-suggestions')`);

  R.t8 = {
    wizStep1,
    wizStep2,
    wizStep3,
    focusAfterAcceptSingle,
    q1,
    q2,
    focusAfterQueueStop,
    tabBefore,
    detInfo,
    narrowTab,
  };
  R.t9 = {
    mapBefore,
    mapOcean,
    mapLinenStroke,
    mapAfterUncheck,
  };

  R.logs = b.logs;
  assert.equal(b.logs.length, 0, `Erros de console/excecoes no browser: ${JSON.stringify(b.logs)}`);
  fs.writeFileSync(path.join(out, 'headless-suggestions-t7.json'), JSON.stringify(R, null, 2));
  console.log('PASS SPEC-0021 T7+T8+T9 headless completo! Relatorio em:', path.join(out, 'headless-suggestions-t7.json'));
} finally {
  if (b) { try { await b.close(); } catch {} }
  if (server) { try { await new Promise((resolve) => server.close(resolve)); } catch {} }
  if (db) { try { db.close(); } catch {} }
  try { fs.rmSync(tmpBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}
