import { launch } from './cdp.mjs';
// SPEC-0013: pagina do projeto e leitor de specs, conferidos em Chrome headless (sem janela).
// Uso: node tools/headless/spec13-page.mjs <pasta-de-saida> [url-base] [projeto]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const PROJ = process.argv[4] || 'Vivere';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 5000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await b.eval(`!!(${expr})`)) return true; await sleep(40); }
  return false;
};
const b = await launch();
const R = {};

// AC-1: da lista, clicar no nome do projeto abre a pagina
await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);
await b.eval(`document.querySelector('.ux-row[data-project="${PROJ}"] .ux-r-link').click()`);
await until(b, `document.querySelector('.ux-pp-spec')`);
R.ac1 = JSON.parse(await b.eval(`JSON.stringify({hash:location.hash, homeHidden:document.getElementById('ux-home').hidden, title:document.querySelector('.ux-pp-title')?.textContent, drawerOpen:document.getElementById('ux-drawer').classList.contains('open'), stats:[...document.querySelectorAll('.ux-pp-stats div')].map(d=>d.querySelector('dt').textContent+': '+d.querySelector('dd').textContent), meta:[...document.querySelectorAll('.ux-pp-meta')].map(e=>e.textContent.slice(0,80))})`));
// AC-2: grupos na ordem
R.ac2 = JSON.parse(await b.eval(`JSON.stringify([...document.querySelectorAll('.ux-pp-group-title')].map(e=>e.textContent.trim()))`));
await b.shot(`${out}/ac1-pagina.png`);

// AC-8: J/K e Enter
await b.eval(`document.querySelector('.ux-pp-title').focus()`);
await b.press('j', 'KeyJ', 74); await b.press('j', 'KeyJ', 74); await b.press('k', 'KeyK', 75); await b.press('j', 'KeyJ', 74);
R.ac8_focus = await b.eval(`document.activeElement.dataset.spec`);
const t0 = Date.now();
await b.press('Enter', 'Enter', 13);
await until(b, `document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing, #ux-pp-doc .ux-pp-warn')`);
R.ac8_enter = JSON.parse(await b.eval(`JSON.stringify({hash:location.hash, focus:document.activeElement.id, ms:Number(document.getElementById('ux-project-page').dataset.lastOpenMs)})`));
R.nfr1_wallMs = Date.now() - t0;

// AC-3: leitor com situacao, dono, pontos, justificativa, fases e texto formatado (abre a spec mais nova entregue)
const lastDone = await b.eval(`[...document.querySelectorAll('.ux-pp-group')].find(g=>g.getAttribute('aria-label')==='Entregues')?.querySelector('.ux-pp-spec:last-of-type')?.dataset.spec || document.querySelector('.ux-pp-spec').dataset.spec`);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/s/' + encodeURIComponent(${JSON.stringify(lastDone)}) + '/spec'`);
await until(b, `document.querySelector('#ux-pp-doc .md-h')`);
R.ac3 = JSON.parse(await b.eval(`JSON.stringify({id:document.querySelector('.ux-pp-reader-id code')?.textContent, chip:document.querySelector('.ux-pp-chip')?.textContent, facts:document.querySelector('.ux-pp-facts')?.textContent.replace(/\\s+/g,' ').trim(), why:!!document.querySelector('.ux-pp-why'), phases:[...document.querySelectorAll('.ux-pp-phase')].map(p=>p.textContent.replace(/\\s+/g,' ').trim()), headings:document.querySelectorAll('#ux-pp-doc .md-h').length, tables:document.querySelectorAll('#ux-pp-doc table').length, lists:document.querySelectorAll('#ux-pp-doc ul, #ux-pp-doc ol').length, ms:Number(document.getElementById('ux-project-page').dataset.lastOpenMs)})`));
await b.shot(`${out}/ac3-spec.png`);

// AC-4: tarefas com contagem e plano
await b.eval(`document.querySelector('.ux-pp-doctab[data-kind="tasks"]').click()`);
await until(b, `document.getElementById('ux-pp-taskcount').textContent || document.querySelector('#ux-pp-doc .ux-pp-missing')`);
R.ac4_tasks = await b.eval(`document.getElementById('ux-pp-taskcount').textContent || document.querySelector('#ux-pp-doc').textContent.slice(0,80)`);
await b.shot(`${out}/ac4-tarefas.png`);
await b.eval(`document.querySelector('.ux-pp-doctab[data-kind="plan"]').click()`);
await until(b, `location.hash.endsWith('/plan') && document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing')`);
R.ac4_plan = await b.eval(`document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing')?.textContent.slice(0,80)`);

// AC-5: spec sem plano/tarefas ou sem pasta
const noPlan = await b.eval(`(async()=>{const r=await fetch('/api/projects/${encodeURIComponent(PROJ)}/specs');const j=await r.json();const s=j.specs.find(x=>x.files&&x.files.spec&&!x.files.plan)||null;const nf=j.specs.find(x=>!x.folder)||null;return JSON.stringify({noPlan:s&&s.id, noFolder:nf&&nf.id});})()`);
const np = JSON.parse(noPlan);
R.ac5 = {};
if (np.noPlan) {
  await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/s/${encodeURIComponent(np.noPlan)}/plan'`);
  await until(b, `document.querySelector('#ux-pp-doc .ux-pp-missing')`);
  R.ac5.noPlan = [np.noPlan, await b.eval(`document.querySelector('#ux-pp-doc')?.textContent.trim()`)];
}
if (np.noFolder) {
  await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/s/${encodeURIComponent(np.noFolder)}/spec'`);
  await until(b, `document.querySelector('#ux-pp-doc .ux-pp-warn')`);
  R.ac5.noFolder = [np.noFolder, await b.eval(`document.querySelector('#ux-pp-doc')?.textContent.trim().slice(0,200)`)];
  await b.shot(`${out}/ac5-sem-pasta.png`);
}

// AC-6: o mesmo endereco em outra aba (recarregar do zero) cai na mesma spec
const deep = `${BASE}/#/p/${encodeURIComponent(PROJ)}/s/${encodeURIComponent(lastDone)}/tasks`;
await b.goto(deep, 4000);
await until(b, `document.querySelector('.ux-pp-spec.selected') && document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing')`);
R.ac6 = JSON.parse(await b.eval(`JSON.stringify({selected:document.querySelector('.ux-pp-spec.selected')?.dataset.spec, tab:document.querySelector('.ux-pp-doctab[aria-selected="true"]')?.dataset.kind, homeHidden:document.getElementById('ux-home').hidden})`));

// AC-8: Esc volta para a lista, Esc de novo volta para o painel com a linha em foco
await b.eval(`document.getElementById('ux-pp-reader-title').focus()`);
await b.press('Escape', 'Escape', 27); await sleep(150);
R.ac8_esc1 = JSON.parse(await b.eval(`JSON.stringify({hash:location.hash, focus:document.activeElement.dataset.spec||document.activeElement.className})`));
await b.press('Escape', 'Escape', 27); await sleep(400);
R.ac8_esc2 = JSON.parse(await b.eval(`JSON.stringify({hash:location.hash, homeVisible:!document.getElementById('ux-home').hidden, focus:document.activeElement.dataset.project||document.activeElement.tagName})`));

// FR-005: gaveta com "Abrir pagina"
await b.eval(`document.querySelector('.ux-row[data-project="${PROJ}"]').click()`);
await sleep(300);
R.fr5_drawer = await b.eval(`[...document.querySelectorAll('#ux-drawer-inner a, #ux-drawer-inner button')].map(e=>e.textContent.trim()).join(' | ')`);
await b.eval(`[...document.querySelectorAll('#ux-drawer-inner a')].find(a=>a.textContent.includes('Abrir página')).click()`);
await until(b, `document.querySelector('.ux-pp-spec')`);
R.fr5_from_drawer = JSON.parse(await b.eval(`JSON.stringify({hash:location.hash, drawerOpen:document.getElementById('ux-drawer').classList.contains('open')})`));

// Tema claro: leitor legivel
await b.eval(`document.documentElement.setAttribute('data-theme','linen')`);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}/s/' + encodeURIComponent(${JSON.stringify(lastDone)}) + '/spec'`);
await until(b, `document.querySelector('#ux-pp-doc .md-h')`);
await sleep(200);
await b.shot(`${out}/ac3-spec-linen.png`);
await b.eval(`document.documentElement.setAttribute('data-theme','ocean')`);

// AC-9: 400 px, uma coluna, sem rolagem lateral
await b.viewport(400, 860);
await b.eval(`location.hash = '#/p/${encodeURIComponent(PROJ)}'`);
await sleep(500);
R.ac9_list = JSON.parse(await b.eval(`JSON.stringify({scrollW:document.documentElement.scrollWidth, readerShown:getComputedStyle(document.getElementById('ux-pp-reader')).display!=='none', listShown:getComputedStyle(document.getElementById('ux-pp-list')).display!=='none'})`));
await b.shot(`${out}/ac9-400-lista.png`);
await b.eval(`document.querySelector('.ux-pp-spec').click()`);
await until(b, `document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing, #ux-pp-doc .ux-pp-warn')`);
await sleep(200);
R.ac9_reader = JSON.parse(await b.eval(`JSON.stringify({scrollW:document.documentElement.scrollWidth, readerShown:getComputedStyle(document.getElementById('ux-pp-reader')).display!=='none', listShown:getComputedStyle(document.getElementById('ux-pp-list')).display!=='none'})`));
await b.shot(`${out}/ac9-400-leitor.png`);

// NFR-001: abrir spec (fetch + render), 10 vezes sem cache
await b.viewport(1440, 900);
R.nfr1 = await b.eval(`(async()=>{const r=await fetch('/api/projects/${encodeURIComponent(PROJ)}/specs');const j=await r.json();const ids=j.specs.filter(s=>s.files&&s.files.spec).slice(-10).map(s=>s.id);const {renderMarkdown}=await import('/js/markdown.js');const t=[];let maxKb=0;for(const id of ids){const a=performance.now();const d=await (await fetch('/api/projects/${encodeURIComponent(PROJ)}/specs/'+encodeURIComponent(id)+'/spec')).json();const el=document.createElement('div');el.innerHTML=renderMarkdown(d.content);document.body.appendChild(el);el.offsetHeight;el.remove();t.push(performance.now()-a);maxKb=Math.max(maxKb,d.size/1024);}t.sort((x,y)=>x-y);return JSON.stringify({n:t.length,median:t[t.length>>1].toFixed(1),max:t[t.length-1].toFixed(1),maxKb:maxKb.toFixed(1)});})()`);

R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
