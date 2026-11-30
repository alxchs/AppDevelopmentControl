import { launch } from './cdp.mjs';
// SPEC-0015: caixa de entrada "Esperando voce" no Chrome headless (sem janela). Marca e desmarca itens: use um servidor sobre copia do banco.
// Uso: node tools/headless/spec15-inbox.mjs <pasta-de-saida> [url-base]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3399';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.eval(`!!(${expr})`)) return true; await sleep(40); } return false; };
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));
const b = await launch();
const R = {};

await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);
R.home = await J(b, `{hero:document.getElementById('ux-hero-title').textContent, count:document.getElementById('ux-waiting-count').textContent, items:[...document.querySelectorAll('.ux-waiting-item')].map(e=>e.dataset.project)}`);
R.ac1_templates = await b.eval(`(async()=>{const l=await (await fetch('/api/alexandre-actions?all=1')).json();return l.filter(a=>/^PENDING DECISION$/i.test(a.title)&&/^\\(.*\\)$/.test((a.body||'').trim())).length})()`);
R.api = await b.eval(`(async()=>{const l=await (await fetch('/api/alexandre-actions?all=1')).json();return JSON.stringify({total:l.length, byProject:Object.entries(l.reduce((m,a)=>(m[a.project_name]=(m[a.project_name]||0)+1,m),{}))})})()`);
await b.shot(`${out}/home.png`);

// AC-3: abrir a caixa e ver o detalhe
await b.eval(`document.querySelector('.ux-w-inbox').click()`);
await until(b, `document.querySelector('.ux-ib-item')`);
R.ac3 = await J(b, `{hash:location.hash, items:document.querySelectorAll('.ux-ib-item').length, facts:[...document.querySelectorAll('.ux-ib-facts dt')].map(d=>d.textContent+': '+d.nextElementSibling.textContent.slice(0,60)), where:document.querySelector('.ux-ib-detail .ux-pp-reader-id').textContent.trim(), snippet:document.querySelector('.ux-ib-snippet').textContent.slice(0,120), focus:document.activeElement.className}`);
await b.shot(`${out}/ac3-caixa.png`);

// AC-7: teclado J/K/Enter
await b.press('j', 'KeyJ', 74); await sleep(80); await b.press('j', 'KeyJ', 74); await sleep(80); await b.press('k', 'KeyK', 75); await sleep(80);
R.ac7_jk = await J(b, `{selected:document.querySelector('.ux-ib-item.selected')?.dataset.fp, index:[...document.querySelectorAll('.ux-ib-item')].findIndex(e=>e.classList.contains('selected')), hash:location.hash, focusIsItem:document.activeElement.classList.contains('ux-ib-item')}`);
await b.press('Enter', 'Enter', 13); await sleep(100);
R.ac7_enter_focus = await b.eval(`document.activeElement.className`);
await b.eval(`document.querySelector('.ux-ib-item.selected').focus()`);

// AC-4: N (nao e pendencia), sincroniza, recarrega: nao volta e a contagem cai
const target = await J(b, `(()=>{const e=document.querySelector('.ux-ib-item.selected');return {fp:e.dataset.fp, project:document.querySelector('.ux-ib-detail .ux-ib-project').textContent}})()`);
const before = await J(b, `{open:+document.querySelector('[data-ib-view="open"] span').textContent, kpi:null}`);
before.kpi = await b.eval(`(async()=>(await (await fetch('/api/kpis')).json()).alexandreActionsCount)()`);
await b.press('n', 'KeyN', 78); await sleep(400);
R.ac4_after_n = await J(b, `{open:+document.querySelector('[data-ib-view="open"] span').textContent, marked:+document.querySelector('[data-ib-view="marked"] span').textContent, stillListed:!!document.querySelector('.ux-ib-item[data-fp="${target.fp}"]'), focusIsItem:document.activeElement.classList.contains('ux-ib-item')}`);
await b.eval(`fetch('/api/scan',{method:'POST'})`);
await sleep(500);
await until(b, `(async()=>{})()`, 10);
for (let i = 0; i < 200; i++) { const s = await b.eval(`(async()=>(await (await fetch('/api/status')).json()).isScanning)()`); if (!s) break; await sleep(500); }
await b.goto(BASE + '/#/inbox', 4000);
await until(b, `document.querySelector('.ux-ib-item')`);
R.ac4_after_sync = await J(b, `{target:${JSON.stringify(target)}, before:${JSON.stringify(before)}, open:+document.querySelector('[data-ib-view="open"] span').textContent, listed:!!document.querySelector('.ux-ib-item[data-fp="${target.fp}"]')}`);
R.ac4_after_sync.kpi = await b.eval(`(async()=>(await (await fetch('/api/kpis')).json()).alexandreActionsCount)()`);

// AC-5: Marcados -> U desfaz
await b.eval(`document.querySelector('[data-ib-view="marked"]').click()`);
await sleep(150);
await b.eval(`document.querySelector('.ux-ib-item[data-fp="${target.fp}"]')?.click()`);
await sleep(150);
await b.shot(`${out}/ac5-marcados.png`);
await b.press('u', 'KeyU', 85); await sleep(400);
await b.eval(`document.querySelector('[data-ib-view="open"]').click()`);
await sleep(150);
R.ac5 = await J(b, `{backInOpen:!!document.querySelector('.ux-ib-item[data-fp="${target.fp}"]'), open:+document.querySelector('[data-ib-view="open"] span').textContent}`);

// "visto": V desce o item para o fim e continua contando
await b.eval(`document.querySelector('.ux-ib-item[data-fp="${target.fp}"]').click()`);
await sleep(100);
await b.press('v', 'KeyV', 86); await sleep(400);
R.seen = await J(b, `{open:+document.querySelector('[data-ib-view="open"] span').textContent, last:[...document.querySelectorAll('.ux-ib-item')].pop()?.dataset.fp==='${target.fp}', tag:document.querySelector('.ux-ib-item[data-fp="${target.fp}"] .ux-ib-tag')?.textContent}`);
await b.eval(`document.querySelector('.ux-ib-item[data-fp="${target.fp}"]').click()`); await sleep(100);
await b.press('u', 'KeyU', 85); await sleep(300);

// AC-8: aba Esperando voce na pagina do projeto
await b.eval(`location.hash = '#/p/' + encodeURIComponent(${JSON.stringify(target.project)}) + '/t/inbox'`);
await until(b, `document.querySelector('#ux-pp-extra .ux-ib-item')`);
R.ac8 = await J(b, `{tab:document.querySelector('.ux-pp-tab[aria-selected="true"]')?.textContent.trim(), items:document.querySelectorAll('#ux-pp-extra .ux-ib-item').length, projectsShown:[...new Set([...document.querySelectorAll('#ux-pp-extra .ux-ib-project')].map(e=>e.textContent))]}`);
await b.shot(`${out}/ac8-aba-projeto.png`);
// Esc volta ao painel
await b.eval(`document.querySelector('#ux-pp-extra .ux-ib-item').focus()`);
await b.press('Escape', 'Escape', 27); await sleep(300);
R.esc = await b.eval(`location.hash + ' home=' + !document.getElementById('ux-home').hidden`);

// tema claro e 400 px
await b.eval(`document.documentElement.setAttribute('data-theme','fog')`);
await b.eval(`location.hash = '#/inbox'`);
await until(b, `document.querySelector('.ux-ib-item')`);
await sleep(200);
await b.shot(`${out}/caixa-fog.png`);
await b.viewport(400, 860);
await sleep(300);
R.narrow = await b.eval(`document.documentElement.scrollWidth`);
await b.shot(`${out}/caixa-400.png`);

R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
