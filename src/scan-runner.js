// SPEC-0025 (FR-001, FR-005): conduz o trabalhador da varredura e nao deixa um projeto preso segurar os outros.
import { Worker } from 'worker_threads';
import { projectTimeoutMs } from './git-run.js';

export const MAX_RESTARTS = 3;
const WORKER_URL = new URL('./scan-worker.js', import.meta.url);

// Uma tentativa: { result } quando termina, { stalled: nome } quando um projeto parou de dar sinal.
function attempt({ workerData, stallMs, signal, workerUrl }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, { workerData });
    let current = null;
    let timer = null;
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.terminate(); // sem esperar: uma leitura presa nao segura o painel
      settle(value);
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (current) finish(resolve, { stalled: current });
        else finish(reject, new Error('a varredura não começou no tempo esperado'));
      }, stallMs);
    };
    const onAbort = () => finish(reject, new Error('varredura interrompida'));
    signal?.addEventListener('abort', onAbort);
    worker.on('message', message => {
      if (message.type === 'project') {
        current = message.name;
        arm();
      } else if (message.type === 'done') finish(resolve, { result: message.result });
      else finish(reject, new Error(message.message));
    });
    worker.on('error', error => finish(reject, error));
    worker.on('exit', code => finish(reject, new Error(`a varredura terminou sem resultado (código ${code})`)));
    arm();
    if (signal?.aborted) onAbort();
  });
}

// kind: 'all' (varredura inteira) ou 'project' (registro manual de uma pasta).
export async function runScanJob({ kind = 'all', snapshot, options = {}, signal, stallMs, workerUrl = WORKER_URL }) {
  const limit = stallMs ?? 2 * projectTimeoutMs();
  const skip = [];
  for (let restarts = 0; ; restarts++) {
    const workerData = { kind, snapshot, options: { ...options, skip } };
    const { result, stalled } = await attempt({ workerData, stallMs: limit, signal, workerUrl });
    if (result) return result;
    if (restarts >= MAX_RESTARTS) throw new Error(`a varredura travou ${restarts + 1} vezes (última: ${stalled})`);
    console.error(`Varredura presa em ${stalled}: recomeçando sem esse projeto.`);
    skip.push({ name: stalled, reason: `não respondeu em ${Math.ceil(limit / 1000)} s; a leitura foi interrompida` });
  }
}
