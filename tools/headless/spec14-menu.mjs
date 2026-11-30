import { launch } from './cdp.mjs';
// Uso: node tools/headless/spec14-menu.mjs <pasta-de-saida> [url-base]  (servidor rodando; Chrome headless, sem janela)
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
R.ac1_default = await b.eval(`document.documentElement.dataset.theme`);
R.items = await b.eval(`JSON.stringify([...document.querySelectorAll('#theme-menu [role=group]')].map(g=>g.getAttribute('aria-label')+': '+[...g.querySelectorAll('[role=menuitemradio]')].map(i=>i.textContent.trim()).join(' | ')))`);
// estado a preservar
await b.eval(`(()=>{const s=document.getElementById('search-input'); s.value='kyra'; s.dispatchEvent(new Event('input',{bubbles:true})); window.scrollTo(0,400); })()`);
await sleep(400);
const before = await b.eval(`JSON.stringify({search:document.getElementById('search-input').value, y:scrollY, rows:document.querySelectorAll('.ux-row:not(.ux-head)').length})`);
// AC-8 teclado
await b.eval(`document.getElementById('theme-button').focus()`);
await b.press('Enter', 'Enter', 13);
await sleep(150);
R.open = await b.eval(`JSON.stringify({hidden:document.getElementById('theme-menu').hidden, expanded:document.getElementById('theme-button').getAttribute('aria-expanded'), focus:document.activeElement.dataset.themeId})`);
for (let i = 0; i < 5; i++) await b.press('ArrowDown', 'ArrowDown', 40);
R.focusAfterArrows = await b.eval(`document.activeElement.dataset.themeId`);
await b.press('Enter', 'Enter', 13);
await sleep(150);
R.afterEnter = await b.eval(`JSON.stringify({theme:document.documentElement.dataset.theme, stored:localStorage.getItem('adc-theme'), menuHidden:document.getElementById('theme-menu').hidden, focusIsButton:document.activeElement.id==='theme-button'})`);
R.preserved = { before, after: await b.eval(`JSON.stringify({search:document.getElementById('search-input').value, y:scrollY, rows:document.querySelectorAll('.ux-row:not(.ux-head)').length})`) };
await b.shot(`${out}/t3-linen.png`);
// Esc fecha e devolve foco
await b.press('Enter', 'Enter', 13); await sleep(100);
await b.press('Escape', 'Escape', 27); await sleep(100);
R.esc = await b.eval(`JSON.stringify({menuHidden:document.getElementById('theme-menu').hidden, focusIsButton:document.activeElement.id==='theme-button'})`);
// tempo de troca (AC-3): set + recalculo de estilo + layout
R.switchMs = await b.eval(`(async()=>{const ids=['ocean','fog','midnight','ice','graphite','linen'];const t=[];for(let k=0;k<3;k++)for(const id of ids){const a=performance.now();document.documentElement.setAttribute('data-theme',id);getComputedStyle(document.body).backgroundColor;document.body.offsetHeight;await new Promise(r=>requestAnimationFrame(()=>r()));t.push(performance.now()-a);}t.sort((x,y)=>x-y);return JSON.stringify({median:t[t.length>>1].toFixed(1),max:t[t.length-1].toFixed(1)});})()`);
await b.eval(`document.documentElement.setAttribute('data-theme','linen')`);
// AC-4 persistencia: recarrega
await b.goto(BASE + '/', 3000);
R.ac4_reload = await b.eval(`document.documentElement.dataset.theme`);
// 400 px
await b.viewport(400, 800);
await sleep(300);
await b.eval(`window.scrollTo(0,0); document.getElementById('theme-button').click()`);
await sleep(200);
R.narrow = await b.eval(`JSON.stringify({scrollW:document.documentElement.scrollWidth, menu:(()=>{const r=document.getElementById('theme-menu').getBoundingClientRect();return [Math.round(r.left),Math.round(r.right)]})(), label:getComputedStyle(document.querySelector('.ux-theme-label')).display})`);
await b.shot(`${out}/t3-400.png`);
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
