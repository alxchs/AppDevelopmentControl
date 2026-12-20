// SPEC-0025 (FR-002, FR-003): aplica o que a varredura recolheu, numa transacao so: ou entra tudo, ou nada.
import { finalizeRecord } from './scanner.js';

// keep: projetos registrados a mao durante a varredura (o registro e mais novo que ela).
// skipImport: projetos em que o painel gravou, removeu ou desfez ligacao durante a varredura.
// meta: o que guardar como "ultima varredura".
export function applyScan(db, scan, { keep = new Set(), skipImport = new Set(), meta = null } = {}) {
  db._inTransaction(() => {
    if (scan.names?.length) db.saveProjectNames(scan.names.filter(n => !keep.has(n.name)));
    // Lista vazia nunca apaga o resto (purge vazio nao faz nada, mesmo com registros novos).
    if (scan.purge?.length) db.purgeNonExistentProjects([...scan.purge, ...keep]);

    for (const { name, ops } of scan.projects) {
      if (keep.has(name)) continue;
      const record = ops.find(op => op[0] === 'upsertProject')?.[1];
      const actions = ops.find(op => op[0] === 'saveAlexandreActions')?.[2];
      if (record && actions) {
        const dismissed = db.getDismissedFingerprints(name); // marcacoes de agora, nao as do retrato
        finalizeRecord(record, actions.filter(a => !dismissed.has(a.fingerprint)).length);
      }
      for (const [method, ...args] of ops) {
        if (method !== 'replaceProductionImport') {
          db[method](...args);
          continue;
        }
        if (skipImport.has(name)) continue;
        try {
          db.replaceProductionImport(...args);
        } catch (e) {
          console.error(`Erro ao gravar producao v2 de ${name}:`, e.message);
        }
      }
    }

    if (scan.snapshotAt) {
      try {
        db.saveDailySnapshot(scan.snapshotAt);
      } catch (e) {
        console.error('Erro ao salvar snapshot diario:', e.message);
      }
    }
    if (meta) db.setSetting('last_scan', meta);
  });
}
