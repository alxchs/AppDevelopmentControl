// SPEC-0025: trabalhador de mentira. Avisa cada projeto e para de dar sinal nos "presos".
import { parentPort, workerData } from 'node:worker_threads';

const { options } = workerData;
const skipped = options.skip.map(s => s.name);
if (options.crash) throw new Error('trabalhador quebrou');
for (const name of options.names) {
  if (skipped.includes(name)) continue;
  parentPort.postMessage({ type: 'project', name });
  if (options.stuck.includes(name)) await new Promise(() => setInterval(() => {}, 1000));
}
parentPort.postMessage({ type: 'done', result: { skip: options.skip } });
