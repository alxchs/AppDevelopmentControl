import { launch } from './cdp.mjs';
// SPEC-0016: radar do portfolio no Chrome headless (sem janela).
// Uso: node tools/headless/spec16-radar.mjs <pasta-de-saida> [url-base]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);

// AC-1 e NFR-001: abrir o radar e medir o desenho
R.ac1 = await J(b, `(()=>{const t=performance.now();document.getElementById('btn-view-radar').click();const ms=performance.now()-t;return {ms:+ms.toFixed(1), bubbles:document.querySelectorAll('.ux-rd-b').length, labels:[...document.querySelectorAll('.ux-rd-name')].map(e=>e.textContent), quadrants:[...document.querySelectorAll('.ux-rd-qlabel')].map(e=>e.textContent), legend:document.querySelector('.ux-rd-legend').textContent.replace(/\\s+/g,' ').trim(), pressed:document.getElementById('btn-view-radar').getAttribute('aria-pressed'), listHidden:document.getElementById('ux-groups').classList.contains('hidden')}})()`);
await sleep(200);
await b.shot(`${out}/radar-ocean.png`);

// AC-2: passar o mouse
await b.eval(`document.querySelector('.ux-rd-b[data-project="Vivere"]').scrollIntoView({block:'center'})`);
await sleep(200);
const pos = await J(b, `(()=>{const r=document.querySelector('.ux-rd-b[data-project="Vivere"] circle').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y });
await sleep(200);
R.ac2_hover = await J(b, `{hidden:document.querySelector('.ux-rd-tip').hidden, text:document.querySelector('.ux-rd-tip').innerText.replace(/\\n/g,' | ')}`);
await b.shot(`${out}/radar-hover.png`);

// AC-5: bolhas nao saem do grafico e as menores ficam separadas
R.ac5 = await J(b, `(()=>{const svg=document.querySelector('.ux-radar svg').getBoundingClientRect();const c=[...document.querySelectorAll('.ux-rd-b circle')].map(e=>{const r=e.getBoundingClientRect();return {n:e.parentNode.dataset.project,x:r.left+r.width/2,y:r.top+r.height/2,inside:r.left>=svg.left-1&&r.right<=svg.right+1&&r.top>=svg.top-1&&r.bottom<=svg.bottom+1}});const same=[];for(let i=0;i<c.length;i++)for(let j=i+1;j<c.length;j++)if(Math.abs(c[i].x-c[j].x)<1&&Math.abs(c[i].y-c[j].y)<1)same.push(c[i].n+'='+c[j].n);return {allInside:c.every(x=>x.inside), samePosition:same}})()`);

// AC-7: tabela equivalente
R.ac7 = await J(b, `{rows:document.querySelectorAll('.ux-rd-table tbody tr').length, bubbles:document.querySelectorAll('.ux-rd-b').length, desc:!!document.getElementById('ux-radar-desc'), ariaLabel:document.querySelector('.ux-rd-b').getAttribute('aria-label')}`);

// AC-3: clicar abre a pagina do projeto
await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
await sleep(800);
R.ac3 = await b.eval(`location.hash + ' | ' + (document.querySelector('.ux-pp-title')||{}).textContent`);

// AC-4: tema claro, sem vermelho em nenhuma bolha
await b.eval(`location.hash='#/'`);
await sleep(300);
for (const theme of ['linen', 'fog', 'midnight']) {
  await b.eval(`document.documentElement.setAttribute('data-theme','${theme}')`);
  await sleep(150);
  R['ac4_' + theme] = await J(b, `(()=>{const fills=[...new Set([...document.querySelectorAll('.ux-rd-dot')].map(e=>getComputedStyle(e).fill))];const red=fills.filter(f=>{const m=f.match(/[0-9.]+/g).map(Number);const [r,g,bb]=m;const mx=Math.max(r,g,bb),mn=Math.min(r,g,bb);if(mx-mn<40)return false;let h;if(mx===r)h=((g-bb)/(mx-mn))%6;else if(mx===g)h=(bb-r)/(mx-mn)+2;else h=(r-g)/(mx-mn)+4;h=(h*60+360)%360;return h<20||h>330;});return {fills, red}})()`);
  if (theme === 'linen') await b.shot(`${out}/radar-linen.png`);
}
await b.eval(`document.documentElement.setAttribute('data-theme','ocean')`);
// 400 px
await b.viewport(400, 860);
await sleep(300);
R.narrow = await b.eval(`document.documentElement.scrollWidth`);
await b.shot(`${out}/radar-400.png`);
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
