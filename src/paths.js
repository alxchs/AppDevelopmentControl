import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export function isPathWithinAllowedRoots(targetPath, allowedRoots) {
  const resolved = path.resolve(targetPath);
  const norm = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  return (allowedRoots || []).some(root => {
    const r = process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);
    const withSep = r.endsWith(path.sep) ? r : r + path.sep;
    return norm === r || norm.startsWith(withSep);
  });
}

function realRoot(root) {
  const resolved = path.resolve(root);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

/**
 * Resolve o caminho real (seguindo junções e atalhos) e garante que não sai das raízes permitidas (NFR-004).
 * Devolve { ok: true, realPath } ou { ok: false, reason }.
 */
export function resolveInside(allowedRoots, targetPath) {
  if (!targetPath || typeof targetPath !== 'string') {
    return { ok: false, reason: 'Caminho inválido.' };
  }
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) {
    return { ok: false, reason: 'Nenhuma raiz permitida configurada.' };
  }

  const absTarget = path.resolve(targetPath);
  if (!isPathWithinAllowedRoots(absTarget, allowedRoots)) {
    return { ok: false, reason: 'O caminho está fora das pastas monitoradas.' };
  }

  const realRoots = allowedRoots.map(realRoot);

  try {
    const realTarget = fs.realpathSync(absTarget);
    if (!isPathWithinAllowedRoots(realTarget, realRoots)) {
      return { ok: false, reason: 'Atalho ou junção aponta para fora das pastas monitoradas.' };
    }
    return { ok: true, realPath: realTarget };
  } catch (err) {
    // Se o arquivo ainda não existe (ex.: production-events.jsonl), verifica o ancestral existente mais próximo
    let cur = absTarget;
    const tail = [];
    while (cur !== path.dirname(cur)) {
      try {
        const st = fs.lstatSync(cur);
        if (st.isSymbolicLink()) {
          return { ok: false, reason: 'Link simbólico não resolvido fora das pastas monitoradas.' };
        }
        const realParent = fs.realpathSync(cur);
        const candidate = path.join(realParent, ...tail.reverse());
        if (!isPathWithinAllowedRoots(candidate, realRoots)) {
          return { ok: false, reason: 'Atalho ou junção aponta para fora das pastas monitoradas.' };
        }
        return { ok: true, realPath: candidate };
      } catch {
        tail.push(path.basename(cur));
        cur = path.dirname(cur);
      }
    }
    return { ok: false, reason: `Caminho inacessível: ${err.message}` };
  }
}

// SPEC-0022: pastas base monitoradas.

// Chave de comparacao de caminho de projeto: no Windows, maiusculas e minusculas sao a mesma pasta.
export function normalizeProjectPath(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

const LOCAL_DRIVES = ['Fixed', 'Removable', 'Ram'];
const RECHECK_MS = 30_000;

function askDriveType(letter) {
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', '[System.IO.DriveInfo]::new($env:ADC_DRIVE_LETTER).DriveType.ToString()'], {
    env: { ...process.env, ADC_DRIVE_LETTER: letter }, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000
  });
  return (!r.error && r.status === 0 && r.stdout.trim()) || null;
}

// Tipo da unidade ('Fixed', 'Network', ...; null se a consulta falhou). O painel pergunta a cada poucos segundos e a
// consulta trava a linha dele: unidade local fica guardada, o resto e conferido de novo depois de 30 s.
export function createDriveTypeQuery(ask = askDriveType, now = () => Date.now()) {
  const known = new Map();
  return letter => {
    const key = letter.toUpperCase();
    // A unidade do Windows e sempre local: nao paga o processo de consulta (1 a 3 s) no caso comum.
    if (key === String(process.env.SystemDrive || '').charAt(0).toUpperCase()) return 'Fixed';
    const cached = known.get(key);
    if (cached && (LOCAL_DRIVES.includes(cached.type) || now() - cached.at < RECHECK_MS)) return cached.type;
    const type = ask(key);
    known.set(key, { type, at: now() });
    return type;
  };
}

const queryDriveType = createDriveTypeQuery();

function driveProblem(target, getDriveType) {
  const letter = process.platform === 'win32' && /^([A-Za-z]):/.exec(target)?.[1];
  if (!letter) return null;
  const type = getDriveType(letter);
  if (LOCAL_DRIVES.includes(type)) return null;
  if (type === 'Network') return 'Unidade de rede mapeada não pode ser monitorada.';
  return `Não foi possível confirmar que a unidade ${letter.toUpperCase()}: é local.`;
}

const isUnc = p => /^[\\/]{2}/.test(p);

function realPath(p) {
  try { return fs.realpathSync.native(p); } catch { return null; }
}

function systemDirs(env = process.env) {
  const home = os.homedir();
  if (process.platform !== 'win32') return { subtree: ['/usr', '/etc', '/bin', '/sbin'], exact: [home, path.dirname(home)] };
  return {
    subtree: [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, env.APPDATA, env.LOCALAPPDATA, path.join(home, 'AppData')],
    exact: [home, path.dirname(home)]
  };
}

/**
 * Pode esta pasta ser monitorada (e, portanto, liberada para gravacao)? Vale o caminho real.
 * existingDirs: as outras pastas ja aceitas (repetida e aninhada sao recusadas).
 * opts: forbiddenSubtreeDirs, forbiddenExactDirs, getDriveType (injetaveis so em codigo, para testes).
 */
export function validateBaseDirCandidate(dirPath, existingDirs = [], opts = {}) {
  const refuse = reason => ({ ok: false, reason });
  if (typeof dirPath !== 'string' || !dirPath.trim()) return refuse('Informe o caminho da pasta.');
  const input = dirPath.trim();
  if (isUnc(input)) return refuse('Caminho de rede não pode ser monitorado.');
  if (!path.isAbsolute(input)) return refuse('Informe o caminho completo, com a unidade.');
  const getDriveType = opts.getDriveType || queryDriveType;
  const resolved = path.resolve(input);
  const early = driveProblem(resolved, getDriveType); // antes de tocar o disco: unidade de rede fora do ar trava a leitura
  if (early) return refuse(early);
  const real = realPath(resolved);
  if (!real) return refuse('A pasta não existe neste computador.');
  if (!fs.statSync(real).isDirectory()) return refuse('O caminho não é uma pasta.');
  if (isUnc(real)) return refuse('Caminho de rede não pode ser monitorado.');
  const late = driveProblem(real, getDriveType); // juncao pode apontar para outra unidade
  if (late) return refuse(late);
  if (normalizeProjectPath(path.parse(real).root) === normalizeProjectPath(real)) return refuse('A raiz de uma unidade não pode ser monitorada.');

  const defaults = systemDirs();
  const known = dirs => dirs.filter(Boolean).map(d => realPath(d) || path.resolve(d));
  if (isPathWithinAllowedRoots(real, known(opts.forbiddenSubtreeDirs || defaults.subtree))) {
    return refuse('Pasta do sistema ou de dados de aplicativos não pode ser monitorada.');
  }
  const key = normalizeProjectPath(real);
  if (known(opts.forbiddenExactDirs || defaults.exact).some(d => normalizeProjectPath(d) === key)) {
    return refuse('A pasta de usuários e a raiz do perfil não podem ser monitoradas.');
  }
  for (const other of known(existingDirs)) {
    if (normalizeProjectPath(other) === key) return refuse('Essa pasta já está na lista.');
    if (isPathWithinAllowedRoots(real, [other]) || isPathWithinAllowedRoots(other, [real])) {
      return refuse(`Pasta aninhada com ${other}: use só uma das duas.`);
    }
  }
  return { ok: true, path: resolved, realPath: real };
}

function acceptDirs(dirs, opts) {
  const accepted = [];
  const invalid = [];
  for (const dir of dirs) {
    const r = validateBaseDirCandidate(dir, accepted, opts);
    if (r.ok) accepted.push(r.path);
    else invalid.push({ path: dir, reason: r.reason });
  }
  return { accepted, invalid };
}

/**
 * Pastas base ativas: as salvas na tela que existem aqui; senao ADC_BASE_DIR; senao a pasta pai do painel.
 * Todas passam pela mesma validacao. Se a pasta pai for recusada, nada fica ativo (fallbackRejected).
 */
export function resolveDefaultBaseDirs(env, projectRoot, opts = {}) {
  const configured = opts.savedDirs || [];
  const missing = configured.filter(d => !fs.existsSync(d));
  const saved = acceptDirs(configured.filter(d => !missing.includes(d)), opts);
  const state = { configured, missing, invalid: saved.invalid, invalidExternal: [], fallbackRejected: null };
  if (saved.accepted.length) return { ...state, source: 'saved', effective: saved.accepted };

  const external = acceptDirs(String(env.ADC_BASE_DIR || '').split(';').map(d => d.trim()).filter(Boolean), opts);
  state.invalidExternal = external.invalid;
  if (external.accepted.length) return { ...state, source: 'env', effective: external.accepted };

  const parent = path.resolve(projectRoot, '..');
  const fallback = validateBaseDirCandidate(parent, [], opts);
  if (fallback.ok) return { ...state, source: 'parent', effective: [fallback.path] };
  return { ...state, source: 'none', effective: [], fallbackRejected: { path: parent, reason: fallback.reason } };
}

// Onde o painel pode gravar e registrar: ADC_ALLOWED_ROOTS (quando definida) mais as pastas base ativas.
export function resolveAllowedRoots(baseDirs, env = process.env) {
  const extra = String(env.ADC_ALLOWED_ROOTS || '').split(';').map(d => d.trim()).filter(Boolean);
  const roots = new Map();
  for (const dir of [...extra, ...baseDirs]) roots.set(normalizeProjectPath(dir), path.resolve(dir));
  return [...roots.values()];
}
