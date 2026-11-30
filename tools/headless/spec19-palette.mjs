import { launch } from './cdp.mjs';
// SPEC-0019: procurar tudo com Ctrl+K no Chrome headless (sem janela).
// Uso: node tools/headless/spec19-palette.mjs <pasta-de-saida> [url-base]
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (b, expr, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.eval(`!!(${expr})`)) return true; await sleep(40); } return false; };
const J = async (b, expr) => JSON.parse(await b.eval(`JSON.stringify(${expr})`));
const ctrlK = async (b) => { await b.press('k', 'KeyK', 75, 2); await sleep(150); };
const type = async (b, text) => { await b.send('Input.insertText', { text }); await sleep(250); };
const results = (b) => J(b, `{groups:[...document.querySelectorAll('.ux-k-group')].map(g=>g.getAttribute('aria-label')+' '+g.querySelectorAll('.ux-k-item').length), first:[...document.querySelectorAll('.ux-k-item')].slice(0,3).map(e=>e.querySelector('.ux-k-main').innerHTML.slice(0,90)), ms:+document.querySelector('.ux-k-scrim').dataset.lastMs}`);
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
await b.eval(`localStorage.setItem('adc-theme','ocean')`);

// AC-1: Ctrl+K com o foco no campo de busca da lista (borda: dentro de campo de texto tambem abre)
await b.eval(`document.getElementById('search-input').focus()`);
await ctrlK(b);
R.ac1 = await J(b, `{open:!document.querySelector('.ux-k-scrim').hidden, focusIsInput:document.activeElement.classList.contains('ux-k-input'), emptyShowsActions:document.querySelector('.ux-k-group')?.getAttribute('aria-label')}`);
await until(b, `true`, 300);

// AC-2: "relat"
await type(b, 'relat');
R.ac2 = await results(b);
await b.shot(`${out}/ac2-relat.png`);

// AC-4: sem acento e com erro
await b.eval(`(()=>{const i=document.querySelector('.ux-k-input');i.value='';i.dispatchEvent(new Event('input'))})()`);
await type(b, 'relatorio');
R.ac4_sem_acento = await results(b);
await b.eval(`(()=>{const i=document.querySelector('.ux-k-input');i.value='';i.dispatchEvent(new Event('input'))})()`);
await type(b, 'vivre');
R.ac4_vivre = await results(b);

// AC-5 + AC-3: setas e Enter numa spec abre a pagina com a spec no leitor
await b.eval(`(()=>{const i=document.querySelector('.ux-k-input');i.value='';i.dispatchEvent(new Event('input'))})()`);
await type(b, 'relatorios cabem');
await b.press('ArrowDown', 'ArrowDown', 40); await b.press('ArrowUp', 'ArrowUp', 40);
R.ac5_active = await b.eval(`document.querySelector('.ux-k-item[aria-selected="true"] .ux-k-main')?.textContent`);
await b.press('Enter', 'Enter', 13);
await until(b, `document.querySelector('#ux-pp-doc .md-h, #ux-pp-doc .ux-pp-missing, #ux-pp-doc .ux-pp-warn')`);
R.ac3 = await J(b, `{hash:location.hash, closed:document.querySelector('.ux-k-scrim').hidden, reader:document.querySelector('.ux-pp-reader-title')?.textContent}`);

// AC-5: Esc fecha e devolve o foco
await b.eval(`document.querySelector('.ux-pp-title')?.focus()`);
await ctrlK(b);
await b.press('Escape', 'Escape', 27); await sleep(150);
R.ac5_esc = await J(b, `{closed:document.querySelector('.ux-k-scrim').hidden, focus:document.activeElement.className, stillOnPage:location.hash}`);

// Acoes: trocar tema pela caixa
await ctrlK(b);
await type(b, 'tema linho');
await b.press('Enter', 'Enter', 13); await sleep(200);
R.action_theme = await b.eval(`document.documentElement.dataset.theme`);
await b.eval(`document.documentElement.setAttribute('data-theme','ocean')`);

// Nada encontrado
await ctrlK(b);
await type(b, 'zzzqqq');
R.empty = await b.eval(`document.querySelector('.ux-k-empty')?.textContent`);
await b.press('Escape', 'Escape', 27);

// NFR-001: tempo de busca no navegador (indice real)
await ctrlK(b);
const times = [];
for (const q of ['relat', 'vivre', 'servidor caseiro', 'spec-0092', 'tema', 'kyra files']) {
  await b.eval(`(()=>{const i=document.querySelector('.ux-k-input');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input'))})()`);
  await sleep(150);
  times.push(+(await b.eval(`document.querySelector('.ux-k-scrim').dataset.lastMs`)));
}
R.nfr1_ms = times;
R.index = await b.eval(`(async()=>{const j=await (await fetch('/api/search-index')).json();return JSON.stringify({projects:j.projects.length,specs:j.specs.length,actions:j.actions.length,commits:j.commits.length})})()`);
await b.press('Escape', 'Escape', 27);

// AC-7: celular, botao do cabecalho, tela cheia
await b.viewport(400, 860);
await b.eval(`location.hash='#/'`);
await sleep(300);
await b.eval(`document.getElementById('btn-search').click()`);
await sleep(200);
R.ac7 = await J(b, `(()=>{const r=document.querySelector('.ux-k').getBoundingClientRect();return {visible:!document.querySelector('.ux-k-scrim').hidden, w:Math.round(r.width), h:Math.round(r.height), btnShown:getComputedStyle(document.getElementById('btn-search')).display!=='none', scrollW:document.documentElement.scrollWidth}})()`);
await type(b, 'vivere');
await b.shot(`${out}/ac7-celular.png`);
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
