// SPEC-0022: pastas base configuraveis. Tudo em %TEMP%, sem tocar o banco nem projetos reais (NFR-001).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { AppDb } from '../src/db.js';
import { assignProjectNames } from '../src/project-names.js';
import { ProjectScanner } from '../src/scanner.js';
import { collectScan } from '../src/scan-recorder.js';
import { applyScan } from '../src/scan-apply.js';
import { generateNotebookLmDoc } from '../src/notebooklm.js';
import { createServer } from '../src/server.js';
import { runScanJob } from '../src/scan-runner.js';
import { baseDirRows, nextDirs } from '../public/js/base-dirs.js';
import { describeScan } from '../public/js/scan-watch.js';
import { createDriveTypeQuery, validateBaseDirCandidate, resolveDefaultBaseDirs, resolveAllowedRoots, normalizeProjectPath } from '../src/paths.js';

const root = path.join(fs.realpathSync.native(os.tmpdir()), 'claude', `spec22-${randomUUID()}`);
const dir = (...parts) => { const p = path.join(root, ...parts); fs.mkdirSync(p, { recursive: true }); return p; };

try {
  // T1a — validacao e precedencia
  const pai = dir('pai');
  const painel = dir('pai', 'Painel');
  const externa = dir('externa');
  const salva = dir('salva');
  const sistema = dir('falso', 'Windows');
  const perfil = dir('falso', 'Users', 'eu');
  const appdata = dir('falso', 'Users', 'eu', 'AppData');
  const usuarios = path.dirname(perfil);
  const opts = { forbiddenSubtreeDirs: [sistema, appdata], forbiddenExactDirs: [usuarios, perfil], getDriveType: () => 'Fixed' };
  const check = (p, others = [], extra = {}) => validateBaseDirCandidate(p, others, { ...opts, ...extra });

  assert.equal(check(externa).ok, true, 'pasta comum e aceita');
  for (const [label, p] of Object.entries({
    vazio: '', relativo: 'pasta\\relativa', inexistente: path.join(root, 'nao-existe'),
    raiz: path.parse(root).root, rede: '\\\\servidor\\pasta', sistema, dentroDoSistema: dir('falso', 'Windows', 'x'),
    usuarios, perfil, appdata, dentroDoAppdata: dir('falso', 'Users', 'eu', 'AppData', 'Local')
  })) {
    const r = check(p);
    assert.equal(r.ok, false, `recusa ${label}`);
    assert.ok(r.reason, `motivo de ${label}`);
  }
  assert.equal(check(dir('falso', 'Users', 'eu', 'projetos')).ok, true, 'subpasta comum do perfil e aceita');
  assert.match(check(dir('pai', 'Painel'), [pai]).reason, /aninhada/i);
  assert.match(check(pai, [painel]).reason, /aninhada/i);
  assert.equal(check(pai, [pai]).ok, false, 'repetida');
  const link = path.join(root, 'atalho');
  fs.symlinkSync(sistema, link, 'junction');
  assert.equal(check(link).ok, false, 'juncao para pasta do sistema');
  if (process.platform === 'win32') {
    assert.equal(check(externa, [], { getDriveType: () => 'Network' }).ok, false, 'unidade de rede mapeada');
    assert.match(check(externa, [], { getDriveType: () => null }).reason, /confirmar/i, 'consulta falhou: recusa');
  }

  const resolve = (env, savedDirs, projectRoot = painel) => resolveDefaultBaseDirs(env, projectRoot, { ...opts, savedDirs });
  let r = resolve({}, []);
  assert.deepEqual([r.source, r.effective], ['parent', [pai]], 'AC-1: pasta pai do painel');
  r = resolve({ ADC_BASE_DIR: `${externa};${sistema}` }, []);
  assert.deepEqual([r.source, r.effective], ['env', [externa]], 'AC-2: configuracao externa validada');
  assert.deepEqual(r.invalidExternal.map(i => i.path), [sistema]);
  r = resolve({ ADC_BASE_DIR: externa }, [salva]);
  assert.deepEqual([r.source, r.effective], ['saved', [salva]], 'AC-2b: a tela vence a externa');
  const sumida = path.join(root, 'desligada');
  r = resolve({ ADC_BASE_DIR: externa }, [sumida]);
  assert.deepEqual([r.source, r.effective, r.missing], ['env', [externa], [sumida]], 'AC-6: salva ausente cai para a externa e e avisada');
  r = resolve({}, [], path.join(perfil, 'Painel'));
  assert.deepEqual([r.source, r.effective], ['none', []], 'AC-1b: pasta pai proibida nao vira base');
  assert.equal(r.fallbackRejected.path, perfil);
  assert.ok(r.fallbackRejected.reason);
  assert.equal(resolve({}, [], path.join(path.parse(root).root, 'Painel')).effective.length, 0, 'painel na raiz da unidade');
  assert.deepEqual(resolveAllowedRoots([], {}), [], 'nada ativo: nada liberado');
  assert.deepEqual(resolveAllowedRoots([pai], { ADC_ALLOWED_ROOTS: externa }), [externa, pai]);
  assert.equal(normalizeProjectPath(pai.toUpperCase()) === normalizeProjectPath(pai), process.platform === 'win32');
  console.log('PASS spec22 T1a: validacao e precedencia das pastas base');

  // a consulta do tipo de unidade abre um processo: nem a recusa pode repeti-la a cada pedido do painel
  if (process.platform === 'win32') {
    let calls = 0, answer = 'NoRootDirectory', clock = 0;
    const query = createDriveTypeQuery(() => { calls++; return answer; }, () => clock);
    assert.deepEqual([query('q'), query('Q'), calls], ['NoRootDirectory', 'NoRootDirectory', 1]);
    answer = 'Fixed';
    clock = 31_000;
    assert.deepEqual([query('q'), calls], ['Fixed', 2], 'a unidade ligada depois e vista');
    clock = 999_000;
    assert.deepEqual([query('q'), calls], ['Fixed', 2], 'unidade local fica guardada');
    assert.deepEqual([query(process.env.SystemDrive[0]), calls], ['Fixed', 2], 'a unidade do Windows nao e consultada');
  }

  // T1b — nomes estaveis por caminho e proposito protegido
  const baseA = dir('nomes', 'BaseA'), baseB = dir('nomes', 'BaseB');
  const cand = (base, name) => ({ path: path.join(base, name), baseName: name, baseDir: base });
  const rec = (base, name, stored = name) => ({ path: path.join(base, name), name: stored, baseName: name });
  const names = (c, k, o) => assignProjectNames(c, k, o).map(x => x.name);
  dir('nomes', 'BaseA', 'App'); dir('nomes', 'BaseB', 'App');
  assert.deepEqual(names([cand(baseA, 'App'), cand(baseB, 'App')], []), ['App', 'App (BaseB)'], 'AC-7: o outro recebe nome unico');
  assert.deepEqual(names([cand(baseA, 'App'), cand(baseB, 'App')], [rec(baseB, 'App')]), ['App (BaseA)', 'App'], 'quem ja tem o nome fica, mesmo vindo depois');
  assert.deepEqual(names([cand(baseB, 'App'), cand(baseA, 'App')], [rec(baseB, 'App'), rec(baseA, 'App', 'App (BaseA)')]), ['App', 'App (BaseA)'], 'ordem das bases nao muda nomes');
  if (process.platform === 'win32') assert.deepEqual(names([cand(baseB.toUpperCase(), 'app')], [rec(baseB, 'App')]), ['App'], 'maiusculas: mesma pasta, mesmo nome');
  const utilsA = dir('nomes', 'x', 'utils'), utilsB = dir('nomes', 'y', 'utils'), utilsC = dir('nomes', 'z', 'utils');
  assert.deepEqual(names([cand(utilsA, 'App'), cand(utilsB, 'App'), cand(utilsC, 'App')], []), ['App', 'App (utils)', 'App (utils 2)'], 'bases com o mesmo nome final');
  // AC-9: o antigo sumiu
  const gone = path.join(root, 'nomes', 'Velha');
  let out = assignProjectNames([cand(baseA, 'App')], [rec(gone, 'App')]);
  assert.deepEqual([out[0].name, out[0].movedFrom], ['App', path.join(gone, 'App')], 'um ausente e um candidato: mesmo projeto');
  out = assignProjectNames([cand(baseA, 'App'), cand(baseB, 'App')], [rec(gone, 'App')]);
  assert.deepEqual(out.map(x => [x.name, x.movedFrom]), [['App (BaseA)', undefined], ['App (BaseB)', undefined]], 'dois candidatos: nenhum herda');
  assert.deepEqual(names([cand(baseB, 'App')], [rec(baseA, 'App')]), ['App (BaseB)'], 'o antigo ainda existe: novo com sufixo');
  assert.deepEqual(names([cand(baseA, 'App')], [rec(gone, 'App')], { rebind: false }), ['App (BaseA)'], 'registro de uma pasta so nao revincula');

  // banco que ja existia: carga inicial antes de qualquer varredura
  const file = path.join(root, 'banco.db');
  const project = (name, p, extra = {}) => ({ name, path: p, has_git: false, ...extra });
  let db = new AppDb(file);
  db.upsertProject(project('App', path.join(baseB, 'App'), { purpose: 'lido do projeto' }));
  db.updatePurposeOverride('App', 'escrito por mim');
  db.db.exec('DROP TABLE project_names; DROP TABLE project_overrides');
  db.close();
  db = new AppDb(file);
  assert.deepEqual(db.getProjectNames().map(r => r.name), ['App'], 'nomes carregados dos projetos existentes');
  const first = assignProjectNames([cand(baseA, 'App'), cand(baseB, 'App')], db.getProjectNames());
  assert.deepEqual(first.map(x => x.name), ['App (BaseA)', 'App'], 'BaseA na frente nao toma a linha de BaseB');
  db.saveProjectNames(first);
  const purposeOf = name => db.db.prepare('SELECT purpose, purpose_override FROM projects WHERE name = ?').get(name);
  db.purgeNonExistentProjects(['outro']);
  db.upsertProject(project('App', path.join(baseB, 'App').toUpperCase(), { purpose: 'lido do projeto' }));
  assert.equal(purposeOf('App').purpose, process.platform === 'win32' ? 'escrito por mim' : 'lido do projeto', 'AC-6: proposito volta com a pasta');
  // mudou de lugar: o proposito vai junto
  const novo = path.join(baseA, 'Mudou');
  db.saveProjectNames([{ name: 'App', path: novo, baseName: 'App', baseDir: baseA, movedFrom: path.join(baseB, 'App') }]);
  db.purgeNonExistentProjects(['outro']);
  db.upsertProject(project('App', novo, { purpose: 'lido do projeto' }));
  assert.equal(purposeOf('App').purpose, 'escrito por mim', 'AC-9: mudou de lugar e manteve o proposito');
  assert.deepEqual(db.getBaseDirs(), []);
  db.setBaseDirs([baseA]);
  assert.deepEqual(db.getBaseDirs(), [baseA]);
  db.close();
  console.log('PASS spec22 T1b: nomes estaveis, carga inicial e proposito protegido');

  // T1c — varredura em varias pastas base
  const um = dir('multi', 'um'), dois = dir('multi', 'dois'), solta = dir('multi', 'solta', 'App');
  const text = (p, content) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); };
  text(path.join(um, 'App', 'README.md'), '# App um\n');
  text(path.join(um, 'So', 'README.md'), '# So\n');
  text(path.join(dois, 'App', 'README.md'), '# App dois\n');
  text(path.join(dois, 'So-velha', 'x.txt'), 'x');
  text(path.join(um, 'App-copia', 'x.txt'), 'x');
  text(path.join(solta, 'README.md'), '# App registrado\n');
  const multi = new AppDb(path.join(root, 'multi.db'));
  multi.setBaseDirs([um, dois]);
  const scanner = new ProjectScanner(multi, null, { baseDirOpts: opts });
  assert.deepEqual(scanner.activeBaseDirs(), [um, dois]);
  const list = () => multi.getAllProjects().map(p => p.name).sort();
  const pathOf = name => multi.db.prepare('SELECT path FROM projects WHERE name = ?').get(name)?.path;
  multi.addMonitoredPath(solta, 'App');
  scanner.scanAll();
  assert.deepEqual(list(), ['App', 'App (dois)', 'App (solta)', 'So', 'So-velha'], 'AC-7: nada sobrescreve nada');
  assert.equal(pathOf('App'), path.join(um, 'App'));
  assert.equal(pathOf('App (dois)'), path.join(dois, 'App'));
  assert.ok(multi.getAllProjects().find(p => p.name === 'App').worktrees.some(w => w.name === 'App-copia' || w.path.endsWith('App-copia')), 'sobrando da mesma base');
  assert.ok(list().includes('So-velha'), 'sobrando nao cruza bases');
  multi.updatePurposeOverride('App (dois)', 'meu texto');
  multi.setBaseDirs([dois, um]);
  scanner.scanAll();
  assert.equal(pathOf('App (dois)'), path.join(dois, 'App'), 'reordenar nao troca nomes');
  multi.setBaseDirs([um]);
  scanner.scanAll();
  assert.deepEqual(list(), ['App', 'App (solta)', 'So'], 'base removida sai da lista');
  multi.setBaseDirs([um, dois]);
  scanner.scanAll();
  assert.equal(multi.db.prepare('SELECT purpose FROM projects WHERE name = ?').get('App (dois)').purpose, 'meu texto', 'AC-6: volta intacto');
  // drive desligado: a base inteira some do disco
  fs.renameSync(dois, dois + '.off');
  scanner.scanAll();
  assert.ok(!list().includes('App (dois)'));
  fs.renameSync(dois + '.off', dois);
  scanner.scanAll();
  assert.equal(multi.db.prepare('SELECT purpose FROM projects WHERE name = ?').get('App (dois)').purpose, 'meu texto');
  // mesma regra quando a varredura roda fora e e aplicada depois
  const collected = await collectScan(multi.getScanSnapshot(), { baseDirs: [dois, um] });
  applyScan(multi, collected);
  assert.equal(pathOf('App (dois)'), path.join(dois, 'App'));
  const unico = dir('multi', 'tres', 'Unico');
  text(path.join(unico, 'README.md'), '# u\n');
  applyScan(multi, await collectScan(multi.getScanSnapshot(), { baseDirs: [um, path.dirname(unico)] }));
  assert.ok(multi.getProjectNames().some(r => r.name === 'Unico'), 'o nome decidido fora e gravado');
  // registro de uma pasta com nome repetido
  text(path.join(root, 'multi', 'quatro', 'App', 'README.md'), '# quatro\n');
  const single = scanner.scanSingleProject(path.join(root, 'multi', 'quatro', 'App'), 'App', true);
  assert.equal(single.name, 'App (quatro)');
  assert.equal(pathOf('App'), path.join(um, 'App'), 'o registro manual nao sobrescreve');
  multi.close();
  console.log('PASS spec22 T1c: varredura em varias pastas base');

  // T1d — dossie com as pastas em uso
  const doc = new AppDb(path.join(root, 'doc.db'));
  const md = generateNotebookLmDoc(doc, { baseDirs: [um, dois] });
  assert.ok(md.includes(`**Ambiente**: ${um}; ${dois}\n`), 'AC-8: pastas em uso no dossie');
  assert.ok(!/:\\desenv/i.test(md), 'FR-001: sem caminho fixo');
  assert.match(generateNotebookLmDoc(doc, { baseDirs: [] }), /\*\*Ambiente\*\*: nenhuma pasta monitorada/);
  doc.close();
  console.log('PASS spec22 T1d: dossie com as pastas em uso');

  // T3 — tela
  const state = { configured: [um, sumida], effective: [um], source: 'saved', missing: [sumida], invalid: [], invalid_external: [], fallback_rejected: null, can_write: true };
  assert.deepEqual(baseDirRows(state).map(r => [r.path, r.removable, /ausente/.test(r.note)]), [[um, true, false], [sumida, true, true]]);
  assert.deepEqual(nextDirs(state, { add: dois }), [um, sumida, dois]);
  assert.deepEqual(nextDirs(state, { remove: sumida }), [um]);
  const fallback = { ...state, configured: [], effective: [pai], source: 'parent', missing: [] };
  assert.deepEqual(nextDirs(fallback, { add: um }), [pai, um], 'a primeira pasta adicionada nao tira a que ja valia');
  assert.deepEqual(baseDirRows(fallback).map(r => [r.removable, /pasta do painel/.test(r.note)]), [[false, true]]);
  assert.equal(baseDirRows({ ...state, can_write: false })[0].removable, false, 'de outro computador nao remove');
  assert.ok(describeScan({ foldersWarning: 'Nenhuma pasta monitorada.', lastScanAt: new Date().toISOString() }).alerts.includes('Nenhuma pasta monitorada.'));
  for (const file of ['../public/index.html', '../public/app.js', '../public/js/base-dirs.js']) {
    assert.ok(!/:\\desenv/i.test(fs.readFileSync(new URL(file, import.meta.url), 'utf8')), `FR-001: ${file}`);
  }
  console.log('PASS spec22 T3: tela das pastas monitoradas');

  // T2 — rotas, guarda e varredura sem reiniciar
  const ha = dir('http', 'ha'), hb = dir('http', 'hb'), fora = dir('http', 'fora', 'Solto');
  text(path.join(ha, 'Um', 'README.md'), '# um\n');
  text(path.join(hb, 'Dois', 'README.md'), '# dois\n');
  text(path.join(fora, 'README.md'), '# solto\n');
  const web = new AppDb(path.join(root, 'http.db'));
  web.setBaseDirs([ha]);
  let remote = null, gate = null;
  const server = createServer({
    db: web, scanner: new ProjectScanner(web, null, { baseDirOpts: opts }), searchLinks: async () => ({}),
    getRemoteAddress: req => remote || req.socket.remoteAddress,
    runScanJob: async job => { if (gate) await gate; return runScanJob(job); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = async (route, method = 'GET', body, headers = {}) => {
    const res = await fetch(url + route, { method, body: body && JSON.stringify(body), headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers } });
    const raw = await res.text();
    let json = null;
    try { json = JSON.parse(raw); } catch {}
    return { status: res.status, body: json, cors: res.headers.get('access-control-allow-origin') };
  };
  const listed = async () => (await call('/api/projects')).body.map(p => p.name).sort();
  const settled = async expected => {
    for (let i = 0; i < 300; i++) {
      if (!(await call('/api/status')).body.isScanning && String(await listed()) === String(expected)) return;
      await new Promise(r => setTimeout(r, 50));
    }
    assert.deepEqual(await listed(), expected);
  };
  try {
    await call('/api/scan', 'POST');
    await settled(['Um']);
    let got = await call('/api/settings/base-dirs');
    assert.deepEqual([got.body.configured, got.body.effective, got.body.source, got.body.can_write, got.cors], [[ha], [ha], 'saved', true, null]);
    assert.equal((await call('/api/status')).body.foldersWarning, null);

    let res = await call('/api/projects/register', 'POST', { path: fora });
    assert.equal(res.status, 403, 'AC-10: fora das monitoradas');
    assert.match(res.body.error, /pastas monitoradas/);

    res = await call('/api/settings/base-dirs', 'PUT', { dirs: [ha, hb] });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.effective, [ha, hb]);
    await settled(['Dois', 'Um']);
    res = await call('/api/projects/register', 'POST', { path: path.join(hb, 'Dois') });
    assert.equal(res.status, 200, 'AC-3: a area de registro muda sem reiniciar');

    for (const [label, bad] of Object.entries({ raiz: path.parse(root).root, rede: '\\\\srv\\x', sistema, perfil, inexistente: path.join(root, 'nada'), aninhada: path.join(ha, 'Um') })) {
      res = await call('/api/settings/base-dirs', 'PUT', { dirs: [ha, hb, bad] });
      assert.equal(res.status, 400, `AC-4: ${label}`);
      assert.ok(res.body.error, label);
    }
    assert.equal((await call('/api/settings/base-dirs', 'PUT', { dirs: 'x' })).status, 400);
    assert.deepEqual(web.getBaseDirs(), [ha, hb], 'AC-4: a configuracao anterior fica intacta');

    // AC-5: outro computador e outro site
    remote = '192.168.0.50';
    assert.equal((await call('/api/settings/base-dirs', 'PUT', { dirs: [ha] })).status, 403);
    assert.equal((await call('/api/projects/register', 'POST', { path: path.join(ha, 'Um') })).status, 403);
    assert.equal((await call('/api/settings/base-dirs')).body.can_write, false);
    remote = null;
    for (const route of ['/api/settings/base-dirs', '/api/projects/register']) {
      const method = route.endsWith('register') ? 'POST' : 'PUT';
      assert.equal((await call(route, method, { dirs: [ha], path: ha }, { Origin: 'http://outro.example' })).status, 403, route);
      const pre = await call(route, 'OPTIONS');
      assert.deepEqual([pre.status, pre.cors], [403, null], `sem CORS em ${route}`);
    }
    assert.deepEqual(web.getBaseDirs(), [ha, hb]);

    // mudanca no meio de uma varredura: a proxima entra na fila
    let open;
    gate = new Promise(r => { open = r; });
    const running = call('/api/scan', 'POST');
    await new Promise(r => setTimeout(r, 100));
    assert.equal((await call('/api/settings/base-dirs', 'PUT', { dirs: [hb] })).status, 200);
    gate = null;
    open();
    await running;
    await settled(['Dois']);

    // pasta salva que sumiu: avisa, continua na lista e nao impede mudar as outras
    fs.renameSync(ha, ha + '.off');
    web.setBaseDirs([ha, hb]);
    assert.match((await call('/api/status')).body.foldersWarning, /ausente/i);
    res = await call('/api/settings/base-dirs', 'PUT', { dirs: [ha, hb] });
    assert.deepEqual([res.status, res.body.missing], [200, [ha]]);
    fs.renameSync(ha + '.off', ha);
    // nenhuma pasta aceitavel: aviso claro e nada liberado
    web.setBaseDirs([]);
    const allForbidden = { ...opts, forbiddenExactDirs: [path.resolve('..')] };
    const locked = createServer({ db: web, scanner: new ProjectScanner(web, null, { baseDirOpts: allForbidden }), searchLinks: async () => ({}) });
    await new Promise(resolve => locked.listen(0, '127.0.0.1', resolve));
    const lockedUrl = `http://127.0.0.1:${locked.address().port}`;
    const state = await (await fetch(lockedUrl + '/api/settings/base-dirs')).json();
    assert.deepEqual([state.effective, state.source], [[], 'none'], 'AC-1b');
    assert.ok(state.fallback_rejected.reason);
    assert.match((await (await fetch(lockedUrl + '/api/status')).json()).foldersWarning, /Nenhuma pasta monitorada/);
    await new Promise(resolve => locked.close(resolve));
    console.log('PASS spec22 T2: rotas, guarda e varredura sem reiniciar');
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    web.close();
  }
} finally {
  try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* banco ainda aberto quando um teste falha */ }
}
