// Driver CDP minimo: Chrome headless, sem janela, sem foco.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export async function launch({ width = 1440, height = 900 } = {}) {
  // Perfil temporario em %TEMP%/claude/<GUID>/AppDevelopmentControl (METODO §12), apagado ao fechar
  const guidDir = process.env.CDP_TMP ? null : path.join(os.tmpdir(), 'claude', crypto.randomUUID());
  const baseDir = process.env.CDP_TMP || path.join(guidDir, 'AppDevelopmentControl');
  fs.mkdirSync(baseDir, { recursive: true });
  const prof = fs.mkdtempSync(path.join(baseDir, 'prof-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--window-size=${width},${height}`, '--remote-debugging-port=0', `--user-data-dir=${prof}`, 'about:blank'],
    { stdio: 'ignore', windowsHide: true });
  const portFile = path.join(prof, 'DevToolsActivePort');
  // O Chrome escreve o arquivo aos poucos (e o trava enquanto escreve): tenta ate ler uma porta valida.
  let port = '';
  for (let i = 0; i < 150 && !/^\d+$/.test(port); i++) {
    await new Promise(r => setTimeout(r, 100));
    try { port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim(); } catch (e) { port = ''; }
  }
  if (!/^\d+$/.test(port)) throw new Error('Chrome headless nao abriu a porta de depuracao');
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const listeners = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); } else listeners.forEach(l => l(d)); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  const logs = [];
  listeners.push(d => { if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push('ERR ' + d.params.args.map(a => a.value ?? a.description).join(' ')); });
  const api = {
    send, logs,
    async goto(url, waitMs = 2500) { await send('Page.navigate', { url }); await new Promise(r => setTimeout(r, waitMs)); },
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    async shot(file, { width, height } = {}) { if (width) await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async viewport(width, height) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 }); },
    async key(type, key, code, windowsVirtualKeyCode, modifiers = 0) { const text = type === 'keyDown' && key === 'Enter' ? String.fromCharCode(13) : undefined; await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, modifiers, text, unmodifiedText: text }); },
    async press(key, code, vk, modifiers = 0) { await api.key('keyDown', key, code, vk, modifiers); await api.key('keyUp', key, code, vk, modifiers); },
    async close() {
      try { await Promise.race([send('Browser.close'), new Promise(r => setTimeout(r, 1500))]); } catch {}
      ws.close();
      // Espera o Chrome sair (ele trava o perfil) e tenta apagar a pasta temporaria por ate 5 s (METODO §12).
      const exited = proc.exitCode !== null ? Promise.resolve() : new Promise(r => proc.once('exit', r));
      await Promise.race([exited, new Promise(r => setTimeout(r, 2000))]);
      try { proc.kill(); } catch {}
      for (let i = 0; i < 20; i++) {
        try { fs.rmSync(guidDir || prof, { recursive: true, force: true }); if (!fs.existsSync(guidDir || prof)) break; } catch {}
        await new Promise(r => setTimeout(r, 250));
      }
    },
  };
  return api;
}
