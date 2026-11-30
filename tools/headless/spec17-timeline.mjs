import { launch } from './cdp.mjs';
// SPEC-0017: linha do tempo (projeto e portfolio) no Chrome headless (sem janela).
// Uso: node tools/headless/spec17-timeline.mjs <pasta-de-saida> [url-base] [projeto]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const PROJ = process.argv[4] || 'Vivere';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.eval(`!!(${expr})`)) return true; await sleep(40); } return false; };
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);

// AC-1, AC-2, AC-3, AC-4: aba Linha do tempo do projeto
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/t/timeline'`);
await until(b, `document.querySelector('#ux-pp-extra .ux-tl-grid, #ux-pp-extra .ux-pp-warn')`);
R.tabs = await b.eval(`[...document.querySelectorAll('.ux-pp-tab')].map(t=>t.textContent.trim()).join(' | ')`);
R.project = await J(b, `(()=>{const cells=[...document.querySelectorAll('#ux-pp-extra .ux-tl-week')];const filled=[...document.querySelectorAll('#ux-pp-extra .ux-tl-grid .ux-tl-cell:not(.l0):not(.future)')];return {weeks:cells.length, daysPerWeek:cells[0]?.children.length, filled:filled.length, sampleTitle:filled[filled.length-1]?.getAttribute('title'), caption:document.querySelector('#ux-pp-extra .ux-tl-cap')?.textContent.trim().slice(0,80), bars:document.querySelectorAll('#ux-pp-extra .ux-tl-row').length, firstBars:[...document.querySelectorAll('#ux-pp-extra .ux-tl-row')].slice(0,3).map(r=>r.querySelector('.ux-tl-name').textContent.trim().slice(0,40)+' | '+r.querySelector('.ux-tl-note').textContent.trim()), amber:[...document.querySelectorAll('#ux-pp-extra .ux-tl-note.ux-flag-waiting')].map(e=>e.textContent.trim()), undated:document.querySelector('#ux-pp-extra .ux-tl-undated summary')?.textContent.trim(), drawMs:+(document.getElementById('ux-pp-extra').dataset.drawMs||0)}})()`);
await sleep(200);
await b.shot(`${out}/projeto-${PROJ}.png`);

// AC-5: Linha do tempo do portfolio na tela inicial
await b.eval(`location.hash = '#/'`);
await sleep(400);
await b.eval(`document.getElementById('btn-view-timeline').click()`);
await until(b, `document.querySelector('#projects-timeline-container .ux-tl-grid')`);
R.portfolio = await J(b, `{pressed:document.getElementById('btn-view-timeline').getAttribute('aria-pressed'), caption:document.querySelector('#projects-timeline-container .ux-tl-cap')?.textContent.trim().slice(0,80), projects:document.querySelectorAll('.ux-tl-projects li').length, top3:[...document.querySelectorAll('.ux-tl-projects li')].slice(0,3).map(l=>l.textContent.replace(/\\s+/g,' ').trim()), drawMs:+(document.getElementById('projects-timeline-container').dataset.drawMs||0)}`);
await b.eval(`document.getElementById('projects-timeline-container').scrollIntoView()`);
await sleep(200);
await b.shot(`${out}/portfolio.png`);

// Tema claro e 400 px
await b.eval(`document.documentElement.setAttribute('data-theme','ice')`);
await sleep(200);
await b.shot(`${out}/portfolio-ice.png`);
await b.eval(`document.documentElement.setAttribute('data-theme','ocean')`);
await b.viewport(400, 860);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/t/timeline'`);
await until(b, `document.querySelector('#ux-pp-extra .ux-tl-grid')`);
await sleep(300);
R.narrow = await b.eval(`document.documentElement.scrollWidth`);
await b.shot(`${out}/projeto-400.png`);
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
