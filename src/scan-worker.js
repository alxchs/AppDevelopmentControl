// SPEC-0025 (FR-001): varredura em outra linha de execucao. So le os projetos; nunca abre o banco.
import { parentPort, workerData } from 'worker_threads';
import { collectScan, collectProject } from './scan-recorder.js';

const { kind, snapshot, options } = workerData;
const onProject = name => parentPort.postMessage({ type: 'project', name });

try {
  const result = kind === 'project'
    ? collectProject(snapshot, { ...options, onProject })
    : await collectScan(snapshot, { ...options, onProject });
  parentPort.postMessage({ type: 'done', result });
} catch (error) {
  parentPort.postMessage({ type: 'error', message: error.message });
}
