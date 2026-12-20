// SPEC-0025 (FR-002, FR-006): a varredura le sem abrir o banco. O gravador tem a mesma interface que o scanner usa:
// as leituras saem de um retrato tirado antes e as gravacoes viram uma lista, agrupada por projeto, aplicada depois.
import fs from 'fs';
import { worktreeRow } from './db.js';
import { ProjectScanner } from './scanner.js';

export class ScanRecorder {
  constructor(snapshot) {
    this.snapshot = snapshot;
    this.db = true; // o scanner para se o banco fechar; aqui ele nunca fecha
    this.purge = null;
    this.snapshotAt = null;
    this.projects = new Map(); // nome -> { ops, record, worktrees, specs }
    this.names = []; // nomes decididos (SPEC-0022): gravados mesmo que o projeto falhe, para ninguem tomar
  }

  group(name) {
    let group = this.projects.get(name);
    if (!group) {
      group = { ops: [], record: null, worktrees: [], specs: null };
      this.projects.set(name, group);
    }
    return group;
  }

  add(name, method, ...args) {
    this.group(name).ops.push([method, name, ...args]);
  }

  // --- leituras ---
  getMonitoredPaths() { return this.snapshot.monitoredPaths; }
  getProjectNames() { return this.snapshot.projectNames || []; }
  getWorktreeCache(name) { return this.snapshot.worktreeCache[name] || []; }
  getDismissedFingerprints(name) { return new Set(this.snapshot.dismissed[name] || []); }

  getKnownSpecs(name) {
    const specs = this.projects.get(name)?.specs;
    return specs ? specs.map(s => ({ id: s.spec_id, title: s.spec_name, state: s.status })) : this.snapshot.knownSpecs[name] || [];
  }

  getAllProjects() {
    return [...this.projects.values()].filter(g => g.record).map(g => ({ ...g.record, worktrees: g.worktrees }));
  }

  // --- gravacoes ---
  purgeNonExistentProjects(names) { this.purge = [...names]; }
  saveDailySnapshot(nowIso) { this.snapshotAt = nowIso; }
  saveProjectNames(list) { this.names.push(...list); }

  upsertProject(record) {
    this.group(record.name).record = record;
    this.group(record.name).ops.push(['upsertProject', record]);
  }

  saveWorktrees(name, worktrees) {
    this.group(name).worktrees = worktrees.map(w => worktreeRow(name, w));
    this.add(name, 'saveWorktrees', worktrees);
  }

  saveSpecs(name, specs) {
    this.group(name).specs = specs;
    this.add(name, 'saveSpecs', specs);
  }

  saveAlexandreActions(name, actions) { this.add(name, 'saveAlexandreActions', actions); }
  replaceProductionImport(name, prod, opts) { this.add(name, 'replaceProductionImport', prod, opts); }
  setSpecsSource(name, source) { this.add(name, 'setSpecsSource', source); }
  saveRecentCommits(name, commits) { this.add(name, 'saveRecentCommits', commits); }
  saveDailyCommits(name, days) { this.add(name, 'saveDailyCommits', days); }
  updateFtsIndex(name, ...args) { this.add(name, 'updateFtsIndex', ...args); }
  setMainFolder(name, branch, specs) { this.add(name, 'setMainFolder', branch, specs); }
  updateWorktreeDetails(name, worktree, details) { this.add(name, 'updateWorktreeDetails', worktree, details); }

  // Projeto que falhou perde o grupo inteiro: os dados anteriores dele ficam (FR-005).
  result(failures) {
    const failed = new Set(failures.map(f => f.name));
    return {
      purge: this.purge,
      snapshotAt: this.snapshotAt,
      names: this.names,
      projects: [...this.projects].filter(([name]) => !failed.has(name)).map(([name, g]) => ({ name, ops: g.ops })),
      failures
    };
  }
}

function recordingScanner(snapshot, { baseDir, baseDirs, now, gitTimeoutMs, gitCommand, onProject, skip = [] }) {
  const recorder = new ScanRecorder(snapshot);
  const scanner = new ProjectScanner(recorder, baseDir || null, { baseDirs, now: now ? () => now : undefined, gitTimeoutMs, gitCommand });
  const skipped = new Map(skip.map(s => [s.name, s.reason]));
  const scanProject = scanner.scanCanonicalProject.bind(scanner);
  const enrichProject = scanner.enrichProject.bind(scanner);
  scanner.scanCanonicalProject = definition => {
    if (skipped.has(definition.name)) {
      scanner.failed(definition.name, skipped.get(definition.name));
      return null;
    }
    onProject?.(definition.name);
    return scanProject(definition);
  };
  scanner.enrichProject = project => {
    onProject?.(project.name);
    return enrichProject(project);
  };
  return { recorder, scanner };
}

// Varredura inteira (projetos e pastas paralelas), sem gravar. onProject avisa cada projeto iniciado.
export async function collectScan(snapshot, options) {
  const { recorder, scanner } = recordingScanner(snapshot, options);
  const present = scanner.activeBaseDirs().filter(dir => fs.existsSync(dir));
  const results = scanner.scanAll();
  await scanner.enrichWorktrees();
  // Pasta base desconectada no meio: o que foi lido e lixo, a varredura inteira falha e os dados anteriores ficam.
  if (present.some(dir => !fs.existsSync(dir))) throw new Error('a pasta base ficou indisponível durante a varredura');
  return { ...recorder.result(scanner.failures), count: results.length };
}

// Um projeto so (registro manual de pasta).
export function collectProject(snapshot, { path: projectPath, label, ...options }) {
  const { recorder, scanner } = recordingScanner(snapshot, options);
  const project = scanner.scanSingleProject(projectPath, label, true);
  return { ...recorder.result(scanner.failures), project };
}
