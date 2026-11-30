import { launch } from './cdp.mjs';
// SPEC-0018: mapa de dependencias no Chrome headless (sem janela).
// Uso: node tools/headless/spec18-depmap.mjs <pasta-de-saida> [url-base] [projeto]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const PROJ = process.argv[4] || 'AgyPool';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.eval(`!!(${expr})`)) return true; await sleep(40); } return false; };
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);
R.api = await b.eval(`(async()=>{const j=await (await fetch('/api/projects/${encodeURIComponent(PROJ)}/dependencies')).json();return JSON.stringify({nodes:j.nodes.length,edges:j.edges.length,unresolved:j.unresolved,cycles:j.cycles,unlock:j.unlock,loose:j.loose})})()`);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}'`);
await until(b, `document.querySelector('.ux-pp-tab[data-pp-tab="deps"]')`);
R.tabs = await b.eval(`[...document.querySelectorAll('.ux-pp-tab')].map(t=>t.textContent.trim()).join(' | ')`);
await b.eval(`document.querySelector('.ux-pp-tab[data-pp-tab="deps"]').click()`);
await until(b, `document.querySelector('.ux-dm, #ux-pp-extra .ux-pp-empty')`);
R.ac1 = await J(b, `{hash:location.hash, boxes:document.querySelectorAll('.ux-dm-node').length, arrows:document.querySelectorAll('.ux-dm-edge').length, drawMs:+(document.getElementById('ux-pp-extra').dataset.drawMs||0), foot:document.querySelector('.ux-dm-foot')?.innerText.split(String.fromCharCode(10)).filter(Boolean).join(' | '), toggle:!!document.querySelector('[data-dm-done]')}`);
await sleep(200);
await b.shot(`${out}/deps-${PROJ}.png`);
// FR-002: mostrar entregues
if (R.ac1.toggle) {
  await b.eval(`document.querySelector('[data-dm-done]').click()`);
  await sleep(200);
  R.fr2_after_toggle = await b.eval(`document.querySelectorAll('.ux-dm-node').length`);
  await b.shot(`${out}/deps-${PROJ}-entregues.png`);
}
// AC-2: cores, sem vermelho
R.ac2 = await J(b, `[...new Set([...document.querySelectorAll('.ux-dm-box')].map(e=>e.getAttribute('class').replace('ux-dm-box ','')+'='+getComputedStyle(e).stroke))]`);
// AC-4: clicar numa caixa abre a spec no leitor
const target = await b.eval(`document.querySelector('a.ux-dm-node')?.getAttribute('href')`);
await b.eval(`document.querySelector('a.ux-dm-node')?.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))`);
await until(b, `document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing, #ux-pp-doc .ux-pp-warn')`);
R.ac4 = await J(b, `{target:${JSON.stringify(target)}, hash:location.hash, reader:document.querySelector('.ux-pp-reader-id code')?.textContent}`);
// AC-5: projeto sem dependencias
await b.eval(`location.hash = '#/p/PDFReader/t/deps'`);
await until(b, `document.querySelector('#ux-pp-extra .ux-pp-empty, .ux-dm')`);
R.ac5 = await b.eval(`document.querySelector('#ux-pp-extra')?.innerText.trim().slice(0,120)`);
// 400 px: o mapa rola dentro da caixa
await b.viewport(400, 860);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/t/deps'`);
await until(b, `document.querySelector('.ux-dm')`);
await sleep(300);
R.narrow = await J(b, `{page:document.documentElement.scrollWidth, box:document.querySelector('.ux-dm-scroll')?.scrollWidth, boxClient:document.querySelector('.ux-dm-scroll')?.clientWidth}`);
await b.shot(`${out}/deps-400.png`);
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
