// SPEC-0022 (FR-007, FR-008): o nome de um projeto e preso ao caminho dele. Ordem das pastas base ou base fora
// do ar nao trocam nomes; pasta que mudou de lugar so e o mesmo projeto quando nao ha duvida.
import fs from 'node:fs';
import path from 'node:path';
import { normalizeProjectPath } from './paths.js';

const lower = text => String(text).toLowerCase();

function uniqueName(candidate, taken) {
  if (!taken.has(lower(candidate.baseName))) return candidate.baseName;
  const base = path.basename(candidate.baseDir || path.dirname(candidate.path)) || 'unidade';
  for (let n = 1; ; n++) {
    const name = `${candidate.baseName} (${n === 1 ? base : `${base} ${n}`})`;
    if (!taken.has(lower(name))) return name;
  }
}

// candidates: [{ path, baseName, baseDir }] da varredura inteira. known: [{ path, name, baseName }] ja gravados.
// rebind: so a varredura inteira pode concluir que um projeto mudou de lugar.
export function assignProjectNames(candidates, known, { exists = fs.existsSync, rebind = true } = {}) {
  const byPath = new Map(known.map(r => [normalizeProjectPath(r.path), r]));
  const taken = new Set(known.map(r => lower(r.name)));
  const present = new Set(candidates.map(c => normalizeProjectPath(c.path)));
  const newcomers = new Map(); // nome de pasta -> quantos caminhos novos
  for (const c of candidates) {
    if (byPath.has(normalizeProjectPath(c.path))) continue;
    newcomers.set(lower(c.baseName), (newcomers.get(lower(c.baseName)) || 0) + 1);
  }
  const absent = new Map(); // nome de pasta -> registros cujo caminho nao existe mais
  if (rebind) {
    for (const r of known) {
      if (present.has(normalizeProjectPath(r.path)) || !newcomers.has(lower(r.baseName)) || exists(r.path)) continue;
      absent.set(lower(r.baseName), [...(absent.get(lower(r.baseName)) || []), r]);
    }
  }

  return candidates.map(c => {
    const entry = { path: c.path, baseName: c.baseName, baseDir: c.baseDir };
    const bound = byPath.get(normalizeProjectPath(c.path));
    if (bound) return { ...entry, name: bound.name };
    const key = lower(c.baseName);
    const old = absent.get(key);
    if (old?.length === 1 && newcomers.get(key) === 1) return { ...entry, name: old[0].name, movedFrom: old[0].path };
    const name = uniqueName(c, taken);
    taken.add(lower(name));
    return { ...entry, name };
  });
}
