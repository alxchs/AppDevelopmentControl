// SPEC-0023: visoes salvas no navegador. Cada visao guarda o mesmo texto do endereco.
const KEY = 'adc-views';

const fold = (name) => String(name).trim().toLocaleLowerCase('pt-BR');

export function createViewStore(getStorage) {
  let storage = null;
  let views = [];
  let persistent = true;
  try {
    storage = getStorage();
    const saved = storage.getItem(KEY);
    try {
      const parsed = JSON.parse(saved || '[]');
      views = Array.isArray(parsed) ? parsed.filter((v) => typeof v?.name === 'string' && typeof v?.query === 'string') : [];
    } catch (e) { views = []; }
    // Navegador que le mas nao grava (modo privado, cota cheia) tambem conta como sem armazenamento.
    storage.setItem(KEY, saved || '[]');
  } catch (e) {
    persistent = false;
  }

  const persist = () => {
    if (!persistent) return;
    try { storage.setItem(KEY, JSON.stringify(views)); } catch (e) { persistent = false; }
  };
  const indexOf = (name) => views.findIndex((v) => fold(v.name) === fold(name));

  return {
    get persistent() { return persistent; },
    list: () => views.map((v) => ({ ...v })),
    save(name, query, { replace = false } = {}) {
      const clean = String(name).trim();
      if (!clean) return { ok: false, reason: 'vazio' };
      const at = indexOf(clean);
      if (at >= 0 && !replace) return { ok: false, reason: 'repetido' };
      if (at >= 0) views[at] = { name: clean, query };
      else views.push({ name: clean, query });
      persist();
      return { ok: true };
    },
    rename(oldName, newName) {
      const clean = String(newName).trim();
      const at = indexOf(oldName);
      if (!clean) return { ok: false, reason: 'vazio' };
      const other = indexOf(clean);
      if (other >= 0 && other !== at) return { ok: false, reason: 'repetido' };
      if (at >= 0) { views[at] = { ...views[at], name: clean }; persist(); }
      return { ok: true };
    },
    remove(name) {
      const at = indexOf(name);
      if (at >= 0) { views.splice(at, 1); persist(); }
    }
  };
}
