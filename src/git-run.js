// SPEC-0025 (FR-005, FR-007): todo git da varredura passa por aqui, sem janela e com limite de tempo por projeto.
import { spawnSync, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';

export const DEFAULT_PROJECT_TIMEOUT_MS = 60_000;
const MAX_BUFFER = 10 * 1024 * 1024;

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_OPTIONAL_LOCKS: '0'
};

export function projectTimeoutMs(env = process.env) {
  const value = parseInt(env.ADC_PROJECT_TIMEOUT_MS, 10);
  return value > 0 ? value : DEFAULT_PROJECT_TIMEOUT_MS;
}

// Abrir um console oculto por chamada custa cerca de 30 ms (medido em 19/12/2026). O start-silent.ps1 ja sobe o
// painel com um console oculto que o git reaproveita; fora dele, cada chamada se oculta (FR-007).
export const hideGitWindow = (env = process.env) => env.ADC_SHARED_CONSOLE !== '1';
const HIDE_GIT_WINDOW = hideGitWindow();

let resolvedGit = null;

// O git.exe de cmd\ so abre o git de verdade em outro processo, que continua vivo quando o limite encerra o primeiro
// (observado em 19/12/2026). Chamando o de verdade direto, o limite encerra quem esta preso.
export function realGitPath() {
  if (resolvedGit) return resolvedGit;
  resolvedGit = 'git';
  try {
    const found = spawnSync('git', ['--exec-path'], { encoding: 'utf8', env: GIT_ENV, windowsHide: true, timeout: 10_000 });
    const candidate = path.resolve(found.stdout.trim(), '../../bin/git.exe');
    if (fs.existsSync(candidate)) resolvedGit = candidate;
  } catch { /* sem o caminho direto, vale o do PATH */ }
  return resolvedGit;
}

// Tempo de git de um projeto. Depois de estourar nao ha chamada nova, e quem varre descarta o que leu dele.
export class GitBudget {
  constructor(limitMs = projectTimeoutMs(), command = [realGitPath()]) {
    this.limitMs = limitMs;
    this.command = command;
    this.spentMs = 0;
    this.expired = false;
  }

  get reason() {
    return `o git não respondeu no limite de ${Math.ceil(this.limitMs / 1000)} s`;
  }

  // Tempo que resta para a proxima chamada; 0 = nao chamar.
  take() {
    if (this.expired) return 0;
    const left = Math.ceil(this.limitMs - this.spentMs);
    if (left > 0) return left;
    this.expired = true;
    return 0;
  }

  spend(startedAt, timedOut) {
    this.spentMs += performance.now() - startedAt;
    if (timedOut) this.expired = true;
  }
}

// null = nao rodou, falhou ou estourou o tempo (nunca confundir com saida vazia).
export function gitSync(args, cwd, budget = new GitBudget()) {
  const timeout = budget.take();
  if (!timeout) return null;
  const [file, ...prefix] = budget.command;
  const startedAt = performance.now();
  try {
    const res = spawnSync(file, [...prefix, ...args], {
      cwd, encoding: 'utf8', env: GIT_ENV, maxBuffer: MAX_BUFFER, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: HIDE_GIT_WINDOW, timeout
    });
    budget.spend(startedAt, res.error?.code === 'ETIMEDOUT');
    return res.status === 0 ? (res.stdout || '').trim() : null;
  } catch {
    budget.spend(startedAt, false);
    return null;
  }
}

export function gitAsync(args, cwd, budget = new GitBudget()) {
  const timeout = budget.take();
  if (!timeout) return Promise.resolve(null);
  const [file, ...prefix] = budget.command;
  const startedAt = performance.now();
  return new Promise(resolve => {
    try {
      execFile(file, [...prefix, ...args], { cwd, env: GIT_ENV, maxBuffer: MAX_BUFFER, windowsHide: HIDE_GIT_WINDOW, timeout }, (error, stdout) => {
        // killed sem ser por excesso de saida = o limite de tempo encerrou o processo.
        budget.spend(startedAt, Boolean(error?.killed) && error.code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER');
        resolve(error ? null : String(stdout).trim());
      });
    } catch {
      budget.spend(startedAt, false);
      resolve(null);
    }
  });
}
