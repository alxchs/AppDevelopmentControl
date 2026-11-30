import { launch } from './cdp.mjs';
// Uso: node tools/headless/spec14-light-themes.mjs <pasta-de-saida> [url-base]  (servidor rodando; Chrome headless, sem janela)
const out = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:3333';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// Varredura: elementos visiveis com fundo escuro opaco e texto com contraste < 3 contra o fundo efetivo
const SCAN = `(() => {
  const L = (c) => { const m = c.match(/[0-9.]+/g); if (!m) return null; const [r,g,b,a=1] = m.map(Number); const f = v => { v/=255; return v<=0.03928? v/12.92 : ((v+0.055)/1.055)**2.4; }; return { l: 0.2126*f(r)+0.7152*f(g)+0.0722*f(b), a: Number(a) }; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const x = L(getComputedStyle(e).backgroundColor); if (x && x.a > 0.5) return x.l; } return 1; };
  const dark = [], low = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.closest('[hidden], .hidden')) continue;
    const bg = L(cs.backgroundColor);
    if (bg && bg.a > 0.5 && bg.l < 0.08 && r.width * r.height > 400 && !el.closest('.ux-theme-swatch')) dark.push(el.tagName + '.' + String(el.className).slice(0,60));
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own) { const fg = L(cs.color); if (!fg) { low.push("cor? " + cs.color); continue; } const b = bgOf(el); const hi = Math.max(fg.l, b), lo = Math.min(fg.l, b); const ratio = (hi+0.05)/(lo+0.05); if (ratio < 3) low.push(ratio.toFixed(2) + ' ' + el.tagName + ' "' + el.textContent.trim().slice(0,30) + '"'); }
  }
  return JSON.stringify({ dark: dark.slice(0, 8), darkN: dark.length, low: low.slice(0, 8), lowN: low.length });
})()`;
const b = await launch();
const R = {};
await b.goto(BASE + '/', 4000);
for (const t of ['fog', 'ice', 'linen']) {
  await b.eval(`localStorage.setItem('adc-theme','${t}')`);
  await b.goto(BASE + '/', 3500);
  const res = {};
  res.home = await b.eval(SCAN);
  await b.shot(`${out}/${t}-1-inicio.png`);
  await b.eval(`document.querySelector('.ux-row:not(.ux-head)').click()`); await sleep(600);
  res.drawer = await b.eval(SCAN);
  await b.shot(`${out}/${t}-2-gaveta.png`);
  await b.press('Escape', 'Escape', 27); await sleep(400);
  const name = await b.eval(`document.querySelector('.ux-row:not(.ux-head)').dataset.project`);
  await b.eval(`openProjectModal(${JSON.stringify(name)})`); await sleep(1500);
  for (const tab of ['tab-overview', 'tab-git', 'tab-specs', 'tab-actions']) {
    await b.eval(`document.querySelector('[data-tab="${tab}"]').click()`); await sleep(400);
    res[tab] = await b.eval(SCAN);
    if (t === 'linen' || tab === 'tab-overview') await b.shot(`${out}/${t}-3-painel-${tab}.png`);
  }
  await b.press('Escape', 'Escape', 27); await sleep(400);
  await b.eval(`document.getElementById('btn-add-project').click()`); await sleep(400);
  res.novo = await b.eval(SCAN);
  await b.shot(`${out}/${t}-4-novo-projeto.png`);
  await b.press('Escape', 'Escape', 27); await sleep(300);
  await b.eval(`document.getElementById('btn-copy-lan').click()`); await sleep(500);
  res.toast = await b.eval(SCAN);
  await b.shot(`${out}/${t}-5-aviso.png`);
  R[t] = res;
}
R.logs = b.logs;
console.log(JSON.stringify(R, null, 1));
await b.close();
