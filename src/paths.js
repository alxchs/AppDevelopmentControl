import fs from 'node:fs';
import path from 'node:path';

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
