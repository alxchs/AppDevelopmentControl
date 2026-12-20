import { DatabaseSync } from 'node:sqlite';
import { normalizeProjectPath } from './paths.js';
import { actionFingerprint } from './actions.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { uniqueSpecs, readSpecHours, categoryOf } from './production.js';
import { linkKey } from './project-links.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Linha de project_worktrees; tambem usada pelo gravador da varredura (SPEC-0025), que simula o banco.
export function worktreeRow(projectName, w) {
  return {
    project_name: projectName,
    name: w.name,
    path: w.path,
    branch: w.branch || 'main',
    type: w.type || 'worktree',
    head: w.head || null,
    comparison_head: w.comparison_head || null,
    status_hash: w.status_hash || null,
    ahead: w.ahead ?? null,
    behind: w.behind ?? null,
    last_commit_hash: w.lastCommit?.hash || null,
    last_commit_message: w.lastCommit?.message || null,
    last_commit_author: w.lastCommitAuthor || null,
    last_commit_date: w.lastCommitDate || null,
    uncommitted_count: w.uncommitted_count || 0,
    last_modified: w.last_modified || new Date().toISOString(),
    integration: w.integration || 'unknown',
    days_since_activity: w.days_since_activity || null,
    creator: w.creator || 'unknown',
    specs_json: w.specs ? JSON.stringify(w.specs) : null,
    changes_key: w.changes_key || null,
    changed_files_json: w.changed_files ? JSON.stringify(w.changed_files) : null,
    only_specs_json: w.only_specs ? JSON.stringify(w.only_specs) : null,
    prunable: w.prunable ? 1 : 0,
    locked: w.locked ? 1 : 0
  };
}

export class AppDb {
  constructor(customPath = null) {
    this.dbPath = customPath || this.resolveDbPath();
    this.db = new DatabaseSync(this.dbPath);
    this.stmtCache = new Map();
    this.init();
  }

  prepareCached(sql) {
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  }

  close() {
    this.stmtCache.clear();
    if (this.db) {
      try {
        this.db.close();
      } catch (e) {}
      this.db = null;
    }
  }

  resolveDbPath() {
    const localDir = path.join(__dirname, '..');
    const localPath = path.join(localDir, 'app_development_control.db');
    try {
      const testDb = new DatabaseSync(localPath);
      testDb.exec('CREATE TABLE IF NOT EXISTS _test (id INT)');
      testDb.close();
      return localPath;
    } catch (e) {
      const tempBase = process.env.TEMP || 'C:\\temp';
      const appDataDir = path.join(tempBase, 'AppDevelopmentControl');
      if (!fs.existsSync(appDataDir)) {
        try { fs.mkdirSync(appDataDir, { recursive: true }); } catch (err) {}
      }
      return path.join(appDataDir, 'app_development_control.db');
    }
  }

  init() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        path TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'main',
        purpose TEXT,
        purpose_source TEXT,
        purpose_override INTEGER DEFAULT 0,
        has_git INTEGER DEFAULT 0,
        created_local TEXT,
        created_github TEXT,
        github_url TEXT,
        changes_24h INTEGER DEFAULT 0,
        changes_7d INTEGER DEFAULT 0,
        changes_30d INTEGER DEFAULT 0,
        changes_total INTEGER DEFAULT 0,
        max_inactive_days INTEGER DEFAULT 0,
        days_since_last_change INTEGER DEFAULT 0,
        last_commit_date TEXT,
        last_commit_message TEXT,
        total_specs INTEGER DEFAULT 0,
        done_specs INTEGER DEFAULT 0,
        pending_specs INTEGER DEFAULT 0,
        total_points INTEGER DEFAULT 0,
        done_points INTEGER DEFAULT 0,
        pending_points INTEGER DEFAULT 0,
        specs_summary_json TEXT,
        alexandre_pending_count INTEGER DEFAULT 0,
        worktrees_count INTEGER DEFAULT 0,
        health_status TEXT DEFAULT 'incubating',
        health_reason TEXT,
        sdd_score INTEGER DEFAULT 0,
        last_tag TEXT,
        last_tag_date TEXT,
        last_agent TEXT,
        stack TEXT,
        current_phase TEXT,
        next_action TEXT,
        last_decision TEXT,
        worktree_clean INTEGER DEFAULT 1,
        uncommitted_count INTEGER DEFAULT 0,
        worktree_dirty_count INTEGER DEFAULT 0,
        divergence_alerts_json TEXT,
        doc_health TEXT,
        pipeline_stage TEXT DEFAULT 'idle',
        commands TEXT,
        specs_source TEXT,
        last_scanned_at TEXT,
        is_custom INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS project_worktrees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        name TEXT NOT NULL,
        path TEXT NOT NULL,
        branch TEXT,
        type TEXT DEFAULT 'worktree',
        head TEXT,
        comparison_head TEXT,
        status_hash TEXT,
        ahead INTEGER DEFAULT 0,
        behind INTEGER DEFAULT 0,
        last_commit_hash TEXT,
        last_commit_message TEXT,
        last_commit_author TEXT,
        last_commit_date TEXT,
        uncommitted_count INTEGER DEFAULT 0,
        last_modified TEXT,
        integration TEXT,
        days_since_activity INTEGER,
        creator TEXT,
        specs_json TEXT,
        prunable INTEGER DEFAULT 0,
        locked INTEGER DEFAULT 0,
        UNIQUE(project_name, path)
      );

      CREATE TABLE IF NOT EXISTS project_recent_commits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        hash TEXT NOT NULL,
        short_hash TEXT,
        author_name TEXT,
        agent TEXT,
        date_iso TEXT,
        date_relative TEXT,
        message TEXT,
        UNIQUE(project_name, hash)
      );

      CREATE TABLE IF NOT EXISTS project_specs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        spec_id TEXT NOT NULL,
        spec_name TEXT NOT NULL,
        status TEXT NOT NULL,
        weight INTEGER DEFAULT 1,
        category TEXT DEFAULT 'pending',
        total_tasks INTEGER DEFAULT 0,
        completed_tasks INTEGER DEFAULT 0,
        pending_tasks INTEGER DEFAULT 0,
        pending_tasks_json TEXT,
        summary TEXT,
        source_worktree TEXT,
        UNIQUE(project_name, spec_id)
      );

      CREATE TABLE IF NOT EXISTS alexandre_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        spec_id TEXT,
        file_path TEXT NOT NULL,
        title TEXT NOT NULL,
        snippet TEXT,
        source_worktree TEXT,
        detected_at TEXT
      );

      CREATE TABLE IF NOT EXISTS monitored_paths (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE NOT NULL,
        label TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS portfolio_snapshots (
        date TEXT PRIMARY KEY,
        total_projects INTEGER DEFAULT 0,
        active_projects INTEGER DEFAULT 0,
        total_specs INTEGER DEFAULT 0,
        done_specs INTEGER DEFAULT 0,
        total_points REAL DEFAULT 0,
        done_points REAL DEFAULT 0,
        alexandre_actions INTEGER DEFAULT 0,
        dirty_projects INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS projects_fts USING fts5(
        project_name,
        purpose,
        specs_content,
        actions_content,
        worktrees_content,
        tokenize = 'unicode61'
      );

      -- SPEC-0025 (hora e falhas da ultima varredura); a SPEC-0022 reaproveita para as pastas do portfolio.
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    this.migrateSchema();
    this.migrateActionsV3();
    this.initProductionTables();
    this.initLinksTable();
    this.initLinkSuggestionTables();
    this.initPathIdentityTables();
  }

  // SPEC-0022 (FR-006, FR-007): nome e proposito escrito a mao presos ao caminho; sobrevivem a purga.
  initPathIdentityTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS project_names (
        normalized_path TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        project_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        base_name TEXT NOT NULL,
        base_dir TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_overrides (
        normalized_path TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        project_name TEXT,
        purpose TEXT,
        updated_at TEXT NOT NULL
      );
    `);
    // Carga do que ja existe, antes de qualquer varredura; o que ja esta gravado nao muda.
    const rows = this.db.prepare('SELECT name, path, purpose, purpose_override, is_custom FROM projects').all();
    const known = [];
    for (const r of rows) {
      if (!r.path) continue;
      known.push({ name: r.name, path: r.path, baseName: r.is_custom ? r.name : path.basename(r.path), baseDir: path.dirname(r.path) });
      if (r.purpose_override === 1) this.saveOverride(r.path, r.name, r.purpose, 'IGNORE');
    }
    this.saveProjectNames(known);
  }

  getProjectNames() {
    return this.prepareCached('SELECT project_path AS path, project_name AS name, base_name AS baseName FROM project_names').all()
      .map(r => ({ ...r }));
  }

  // list: [{ name, path, baseName, baseDir, movedFrom }]. Nome ou caminho ja gravados ficam como estao.
  saveProjectNames(list) {
    this._inTransaction(() => {
      for (const item of list) {
        if (item.movedFrom) {
          const old = normalizeProjectPath(item.movedFrom);
          this.prepareCached('DELETE FROM project_names WHERE normalized_path = ?').run(old);
          const kept = this.prepareCached('SELECT project_name, purpose FROM project_overrides WHERE normalized_path = ?').get(old);
          if (kept) {
            this.prepareCached('DELETE FROM project_overrides WHERE normalized_path = ?').run(old);
            this.saveOverride(item.path, item.name, kept.purpose);
          }
        }
        this.prepareCached(`INSERT OR IGNORE INTO project_names (normalized_path, project_path, project_name, base_name, base_dir, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(normalizeProjectPath(item.path), item.path, item.name, item.baseName, item.baseDir || null, new Date().toISOString());
      }
    });
  }

  saveOverride(projectPath, name, purpose, conflict = 'REPLACE') {
    this.prepareCached(`INSERT OR ${conflict === 'IGNORE' ? 'IGNORE' : 'REPLACE'} INTO project_overrides (normalized_path, project_path, project_name, purpose, updated_at)
      VALUES (?, ?, ?, ?, ?)`).run(normalizeProjectPath(projectPath), projectPath, name, purpose, new Date().toISOString());
  }

  // Pastas base salvas na tela.
  getBaseDirs() {
    const dirs = this.getSetting('base_dirs');
    return Array.isArray(dirs) ? dirs.filter(d => typeof d === 'string') : [];
  }

  setBaseDirs(dirs) {
    this.setSetting('base_dirs', dirs);
  }

  // SPEC-0015: linha, impressao digital e corpo de cada pendencia; marcacoes "visto"/"nao e pendencia".
  // As marcacoes sao a unica coisa do banco que nao sai dos arquivos do projeto: ficam numa tabela propria.
  migrateActionsV3() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS action_marks (
        project_name TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        mark TEXT NOT NULL CHECK (mark IN ('seen', 'dismissed')),
        marked_at TEXT NOT NULL,
        title TEXT,
        file_path TEXT,
        PRIMARY KEY (project_name, fingerprint)
      );
    `);
    const version = this.db.prepare('PRAGMA user_version').get()?.user_version ?? 0;
    if (version >= 3) return;
    const existing = new Set(this.db.prepare('PRAGMA table_info(alexandre_actions)').all().map(c => c.name));
    for (const [name, def] of [['line', 'INTEGER'], ['fingerprint', 'TEXT'], ['body', 'TEXT']]) {
      if (!existing.has(name)) this.db.exec(`ALTER TABLE alexandre_actions ADD COLUMN ${name} ${def}`);
    }
    this.db.exec('PRAGMA user_version = 3');
  }

  // SPEC-0017: commits por dia de cada projeto (base derivada: reconstruida a cada sincronizacao).
  saveDailyCommits(projectName, days) {
    this.db.exec(`CREATE TABLE IF NOT EXISTS project_daily_commits (
      project_name TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (project_name, day))`);
    this.prepareCached('DELETE FROM project_daily_commits WHERE project_name = ?').run(projectName);
    const ins = this.prepareCached('INSERT INTO project_daily_commits (project_name, day, count) VALUES (?, ?, ?)');
    for (const [day, n] of Object.entries(days || {})) ins.run(projectName, day, n);
  }

  getDailyCommits(projectName = null) {
    this.db.exec(`CREATE TABLE IF NOT EXISTS project_daily_commits (
      project_name TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (project_name, day))`);
    return projectName
      ? this.prepareCached('SELECT day, count FROM project_daily_commits WHERE project_name = ? ORDER BY day').all(projectName)
      : this.prepareCached('SELECT project_name, day, count FROM project_daily_commits ORDER BY day').all();
  }

  // Specs (controle v2; sem controle, as do scanner) e eventos de producao de um projeto, para a linha do tempo.
  getTimelineInputs(projectName) {
    if (!this.prepareCached('SELECT 1 FROM projects WHERE name = ?').get(projectName)) return null;
    let specs = this.prepareCached('SELECT spec_id AS id, title, state, points FROM production_specs WHERE project_name = ? ORDER BY spec_id').all(projectName);
    if (!specs.length) specs = this.prepareCached('SELECT spec_id AS id, spec_name AS title, status AS state, weight AS points FROM project_specs WHERE project_name = ? ORDER BY spec_id').all(projectName);
    const events = this.prepareCached('SELECT entity_id, event_type, ts, raw_json FROM production_events WHERE project_name = ? ORDER BY ts').all(projectName)
      .map(e => { let raw = null; try { raw = JSON.parse(e.raw_json); } catch (x) {} return { entity_id: e.entity_id, event_type: e.event_type, ts: e.ts, raw }; });
    return { specs, events, days: this.getDailyCommits(projectName) };
  }

  getDismissedFingerprints(projectName) {
    return new Set(this.prepareCached("SELECT fingerprint FROM action_marks WHERE project_name = ? AND mark = 'dismissed'").all(projectName).map(r => r.fingerprint));
  }

  // mark: 'seen' | 'dismissed' | null (desfazer). Devolve a pendencia atualizada ou null se nao existir.
  setActionMark(projectName, fingerprint, mark) {
    const action = this.prepareCached('SELECT * FROM alexandre_actions WHERE project_name = ? AND fingerprint = ?').get(projectName, fingerprint);
    if (!action) return null;
    if (mark) {
      this.prepareCached(`INSERT INTO action_marks (project_name, fingerprint, mark, marked_at, title, file_path) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_name, fingerprint) DO UPDATE SET mark = excluded.mark, marked_at = excluded.marked_at`)
        .run(projectName, fingerprint, mark, new Date().toISOString(), action.title, action.file_path);
    } else {
      this.prepareCached('DELETE FROM action_marks WHERE project_name = ? AND fingerprint = ?').run(projectName, fingerprint);
    }
    // FR-004: a contagem do projeto ignora "nao e pendencia" ja agora; a saude se recalcula na proxima sincronizacao.
    const open = this.prepareCached(`SELECT COUNT(*) AS n FROM alexandre_actions a
      LEFT JOIN action_marks m ON m.project_name = a.project_name AND m.fingerprint = a.fingerprint
      WHERE a.project_name = ? AND (m.mark IS NULL OR m.mark <> 'dismissed')`).get(projectName)?.n ?? 0;
    this.prepareCached('UPDATE projects SET alexandre_pending_count = ? WHERE name = ?').run(open, projectName);
    return { ...action, mark: mark || null, open_count: open };
  }

  // Migracao versionada via PRAGMA user_version: evita rodar dezenas de ALTER TABLE a cada boot.
  ensureColumns(table, cols) {
    const existing = new Set(this.db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
    for (const [name, def] of cols) {
      if (!existing.has(name)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
      }
    }
  }

  // SPEC-0024: colunas novas conferidas sempre, fora da trava de user_version (o painel em uso ja esta na versao 3).
  migrateWorktreeColumns() {
    this.ensureColumns('project_worktrees', [
      ['comparison_head', 'TEXT'],
      ['status_hash', 'TEXT'],
      ['changes_key', 'TEXT'],
      ['changed_files_json', 'TEXT'],
      ['only_specs_json', 'TEXT']
    ]);
    this.ensureColumns('projects', [
      ['main_branch', 'TEXT'],
      ['main_specs_json', 'TEXT']
    ]);
  }

  setMainFolder(projectName, branch, specs) {
    this.prepareCached('UPDATE projects SET main_branch = ?, main_specs_json = ? WHERE name = ?').run(branch, JSON.stringify(specs), projectName);
  }

  getKnownSpecs(projectName) {
    return this.prepareCached('SELECT spec_id AS id, spec_name AS title, status AS state FROM project_specs WHERE project_name = ?').all(projectName);
  }

  migrateSchema() {
    this.migrateWorktreeColumns();
    const version = this.db.prepare('PRAGMA user_version').get()?.user_version ?? 0;
    if (version >= 2) return;
    const ensureColumns = (table, cols) => this.ensureColumns(table, cols);

    ensureColumns('projects', [
      ['total_points', 'INTEGER DEFAULT 0'],
      ['done_points', 'INTEGER DEFAULT 0'],
      ['pending_points', 'INTEGER DEFAULT 0'],
      ['specs_summary_json', 'TEXT'],
      ['worktrees_count', 'INTEGER DEFAULT 0'],
      ['health_status', "TEXT DEFAULT 'incubating'"],
      ['health_reason', 'TEXT'],
      ['sdd_score', 'INTEGER DEFAULT 0'],
      ['last_tag', 'TEXT'],
      ['last_tag_date', 'TEXT'],
      ['last_agent', 'TEXT'],
      ['stack', 'TEXT'],
      ['current_phase', 'TEXT'],
      ['next_action', 'TEXT'],
      ['last_decision', 'TEXT'],
      ['worktree_clean', 'INTEGER DEFAULT 1'],
      ['uncommitted_count', 'INTEGER DEFAULT 0'],
      ['worktree_dirty_count', 'INTEGER DEFAULT 0'],
      ['divergence_alerts_json', 'TEXT'],
      ['doc_health', 'TEXT'],
      ['pipeline_stage', "TEXT DEFAULT 'idle'"],
      ['commands', 'TEXT'],
      ['specs_source', 'TEXT']
    ]);

    ensureColumns('project_specs', [
      ['weight', 'INTEGER DEFAULT 1'],
      ['category', "TEXT DEFAULT 'pending'"],
      ['source_worktree', 'TEXT'],
      ['pending_tasks_json', 'TEXT']
    ]);

    ensureColumns('alexandre_actions', [
      ['source_worktree', 'TEXT']
    ]);

    ensureColumns('project_worktrees', [
      ['uncommitted_count', 'INTEGER DEFAULT 0'],
      ['type', "TEXT DEFAULT 'worktree'"],
      ['head', 'TEXT'],
      ['ahead', 'INTEGER DEFAULT 0'],
      ['behind', 'INTEGER DEFAULT 0'],
      ['last_commit_hash', 'TEXT'],
      ['last_commit_message', 'TEXT'],
      ['last_commit_author', 'TEXT'],
      ['last_commit_date', 'TEXT'],
      ['integration', 'TEXT'],
      ['days_since_activity', 'INTEGER'],
      ['creator', 'TEXT'],
      ['specs_json', 'TEXT'],
      ['prunable', 'INTEGER DEFAULT 0'],
      ['locked', 'INTEGER DEFAULT 0']
    ]);

    this.db.exec('PRAGMA user_version = 2');
  }

  // Tabelas da ingestao de docs/production v2 (SPEC-0007). Base DERIVADA e reconstruivel: so os arquivos do
  // projeto sao fonte de verdade; apagar o banco e varrer de novo devolve os mesmos dados.
  initProductionTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS production_imports (
        project_name TEXT PRIMARY KEY,
        project_id TEXT,
        source_kind TEXT NOT NULL,
        control_path TEXT,
        events_path TEXT,
        baseline_path TEXT,
        imported_at TEXT NOT NULL,
        declared_updated_at TEXT,
        status TEXT NOT NULL,
        last_good_at TEXT,
        issue_counts_json TEXT,
        metrics_json TEXT,
        baseline_json TEXT
      );

      CREATE TABLE IF NOT EXISTS production_specs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        spec_id TEXT NOT NULL,
        title TEXT,
        type TEXT,
        state TEXT,
        category TEXT,
        points REAL,
        points_confidence TEXT,
        hours_original REAL,
        hours_current REAL,
        hours_actual REAL,
        hours_remaining REAL,
        evidence_count INTEGER DEFAULT 0,
        progress_json TEXT,
        dependencies_json TEXT,
        blockers_json TEXT,
        raw_json TEXT,
        UNIQUE(project_name, spec_id)
      );

      CREATE TABLE IF NOT EXISTS production_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        event_id TEXT NOT NULL,
        ts TEXT,
        entity_type TEXT,
        entity_id TEXT,
        event_type TEXT,
        actor TEXT,
        summary TEXT,
        raw_json TEXT,
        UNIQUE(project_name, event_id)
      );

      CREATE TABLE IF NOT EXISTS production_issues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        code TEXT NOT NULL,
        severity TEXT NOT NULL,
        entity_id TEXT,
        file TEXT,
        line INTEGER,
        message TEXT
      );
    `);
    // SPEC-0018: lista "dependencies" de nivel do controle (from/to/type), para o mapa de dependencias.
    const cols = new Set(this.db.prepare('PRAGMA table_info(production_imports)').all().map(c => c.name));
    if (!cols.has('dependencies_json')) this.db.exec('ALTER TABLE production_imports ADD COLUMN dependencies_json TEXT');
    // SPEC-0020: ligacoes entre projetos declaradas no controle e estado sujo do arquivo.
    if (!cols.has('external_links_json')) this.db.exec('ALTER TABLE production_imports ADD COLUMN external_links_json TEXT');
    if (!cols.has('links_dirty')) this.db.exec('ALTER TABLE production_imports ADD COLUMN links_dirty INTEGER DEFAULT 0');
  }

  // SPEC-0020: rascunhos e gravacoes feitas pelo painel (dado do usuario, fora das 4 tabelas apagadas na importacao).
  initLinksTable() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS project_links (
        link_key TEXT PRIMARY KEY,
        from_project TEXT NOT NULL,
        to_project TEXT NOT NULL,
        to_project_id TEXT,
        kind TEXT NOT NULL,
        strength TEXT,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        created_by TEXT,
        written_at TEXT,
        write_sha256 TEXT,
        insert_text TEXT,
        insert_start INTEGER,
        insert_end INTEGER,
        undone_at TEXT,
        evidence_json TEXT,
        evidence_level TEXT
      );
    `);
    // SPEC-0021 T3: migracao idempotente para bancos criados na SPEC-0020
    const existing = new Set(this.db.prepare('PRAGMA table_info(project_links)').all().map(c => c.name));
    for (const [name, def] of [['evidence_json', 'TEXT'], ['evidence_level', 'TEXT']]) {
      if (!existing.has(name)) this.db.exec(`ALTER TABLE project_links ADD COLUMN ${name} ${def}`);
    }
  }

  // SPEC-0021 T3: tabelas derivadas (provas, cache de arquivos, execucoes) e tabelas do usuario (marcas, log, preferencias).
  initLinkSuggestionTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS link_evidence (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        origin_project TEXT NOT NULL,
        target_project TEXT NOT NULL,
        file_path TEXT NOT NULL,
        line INTEGER NOT NULL DEFAULT 1,
        level TEXT NOT NULL,
        signal TEXT NOT NULL,
        snippet TEXT NOT NULL DEFAULT '',
        file_size INTEGER,
        file_mtime_ms REAL,
        detected_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_link_evidence_origin ON link_evidence(origin_project);
      CREATE INDEX IF NOT EXISTS idx_link_evidence_signal ON link_evidence(signal);

      CREATE TABLE IF NOT EXISTS link_search_files (
        project_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        file_mtime_ms REAL NOT NULL,
        PRIMARY KEY (project_name, file_path)
      );

      CREATE TABLE IF NOT EXISTS link_search_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_kind TEXT NOT NULL DEFAULT 'project',
        project_name TEXT NOT NULL,
        projects_scanned INTEGER NOT NULL DEFAULT 0,
        files_read INTEGER NOT NULL DEFAULT 0,
        files_cached INTEGER NOT NULL DEFAULT 0,
        skipped_large INTEGER NOT NULL DEFAULT 0,
        skipped_dirs INTEGER NOT NULL DEFAULT 0,
        skipped_links INTEGER NOT NULL DEFAULT 0,
        errors INTEGER NOT NULL DEFAULT 0,
        duration_ms REAL NOT NULL DEFAULT 0,
        full_rescan INTEGER NOT NULL DEFAULT 0,
        portfolio_signature TEXT,
        remotes_json TEXT,
        ran_at TEXT NOT NULL,
        UNIQUE(run_kind, project_name)
      );

      CREATE TABLE IF NOT EXISTS link_suggestion_marks (
        mark_type TEXT NOT NULL CHECK (mark_type IN ('rejected', 'silenced')),
        from_key TEXT NOT NULL DEFAULT '',
        to_key TEXT NOT NULL,
        from_project TEXT NOT NULL DEFAULT '',
        to_project TEXT NOT NULL,
        rejected_level TEXT,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY (mark_type, from_key, to_key)
      );

      CREATE TABLE IF NOT EXISTS link_suggestion_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        decision TEXT NOT NULL CHECK (decision IN ('accepted', 'rejected', 'reopened')),
        from_project TEXT NOT NULL,
        to_project TEXT NOT NULL,
        level TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS link_prefs (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  purgeNonExistentProjects(existingNames) {
    if (!existingNames || existingNames.length === 0) return;
    const placeholders = existingNames.map(() => '?').join(',');
    this.db.prepare(`DELETE FROM projects WHERE name NOT IN (${placeholders})`).run(...existingNames);
    this.db.prepare(`DELETE FROM project_specs WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    this.db.prepare(`DELETE FROM alexandre_actions WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    this.db.prepare(`DELETE FROM project_worktrees WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    this.db.prepare(`DELETE FROM project_recent_commits WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    this.db.prepare(`DELETE FROM projects_fts WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    try { this.db.prepare(`DELETE FROM project_daily_commits WHERE project_name NOT IN (${placeholders})`).run(...existingNames); } catch (e) { /* tabela da SPEC-0017 ainda nao criada */ }
    for (const tbl of ['production_imports', 'production_specs', 'production_events', 'production_issues']) {
      this.db.prepare(`DELETE FROM ${tbl} WHERE project_name NOT IN (${placeholders})`).run(...existingNames);
    }
    this.purgeRemovedLinkProjects(existingNames);
  }

  clearNonCanonicalProjects(canonicalNames) {
    this.purgeNonExistentProjects(canonicalNames);
  }

  upsertProject(p) {
    const existing = this.db.prepare('SELECT purpose_override, purpose FROM projects WHERE name = ?').get(p.name);
    let purposeToSave = p.purpose;
    if (existing && existing.purpose_override === 1) {
      purposeToSave = existing.purpose;
    }

    const stmt = this.prepareCached(`
      INSERT INTO projects (
        name, path, type, purpose, purpose_source, has_git,
        created_local, created_github, github_url,
        changes_24h, changes_7d, changes_30d, changes_total,
        max_inactive_days, days_since_last_change,
        last_commit_date, last_commit_message,
        total_specs, done_specs, pending_specs,
        total_points, done_points, pending_points, specs_summary_json,
        alexandre_pending_count, worktrees_count,
        health_status, health_reason, sdd_score, last_tag, last_tag_date, last_agent,
        stack, current_phase, next_action, last_decision, worktree_clean, uncommitted_count,
        worktree_dirty_count, divergence_alerts_json, doc_health,
        pipeline_stage, commands,
        last_scanned_at, is_custom
      ) VALUES (
        @name, @path, @type, @purpose, @purpose_source, @has_git,
        @created_local, @created_github, @github_url,
        @changes_24h, @changes_7d, @changes_30d, @changes_total,
        @max_inactive_days, @days_since_last_change,
        @last_commit_date, @last_commit_message,
        @total_specs, @done_specs, @pending_specs,
        @total_points, @done_points, @pending_points, @specs_summary_json,
        @alexandre_pending_count, @worktrees_count,
        @health_status, @health_reason, @sdd_score, @last_tag, @last_tag_date, @last_agent,
        @stack, @current_phase, @next_action, @last_decision, @worktree_clean, @uncommitted_count,
        @worktree_dirty_count, @divergence_alerts_json, @doc_health,
        @pipeline_stage, @commands,
        @last_scanned_at, @is_custom
      )
      ON CONFLICT(name) DO UPDATE SET
        path = excluded.path,
        type = excluded.type,
        purpose = CASE WHEN projects.purpose_override = 1 THEN projects.purpose ELSE excluded.purpose END,
        purpose_source = excluded.purpose_source,
        has_git = excluded.has_git,
        created_local = excluded.created_local,
        created_github = excluded.created_github,
        github_url = excluded.github_url,
        changes_24h = excluded.changes_24h,
        changes_7d = excluded.changes_7d,
        changes_30d = excluded.changes_30d,
        changes_total = excluded.changes_total,
        max_inactive_days = excluded.max_inactive_days,
        days_since_last_change = excluded.days_since_last_change,
        last_commit_date = excluded.last_commit_date,
        last_commit_message = excluded.last_commit_message,
        total_specs = excluded.total_specs,
        done_specs = excluded.done_specs,
        pending_specs = excluded.pending_specs,
        total_points = excluded.total_points,
        done_points = excluded.done_points,
        pending_points = excluded.pending_points,
        specs_summary_json = excluded.specs_summary_json,
        alexandre_pending_count = excluded.alexandre_pending_count,
        worktrees_count = excluded.worktrees_count,
        health_status = excluded.health_status,
        health_reason = excluded.health_reason,
        sdd_score = excluded.sdd_score,
        last_tag = excluded.last_tag,
        last_tag_date = excluded.last_tag_date,
        last_agent = excluded.last_agent,
        stack = excluded.stack,
        current_phase = excluded.current_phase,
        next_action = excluded.next_action,
        last_decision = excluded.last_decision,
        worktree_clean = excluded.worktree_clean,
        uncommitted_count = excluded.uncommitted_count,
        worktree_dirty_count = excluded.worktree_dirty_count,
        divergence_alerts_json = excluded.divergence_alerts_json,
        doc_health = excluded.doc_health,
        pipeline_stage = excluded.pipeline_stage,
        commands = excluded.commands,
        last_scanned_at = excluded.last_scanned_at,
        is_custom = excluded.is_custom
    `);

    stmt.run({
      name: p.name,
      path: p.path,
      type: p.type || 'main',
      purpose: purposeToSave || 'Propósito não documentado',
      purpose_source: p.purpose_source || '',
      has_git: p.has_git ? 1 : 0,
      created_local: p.created_local || null,
      created_github: p.created_github || null,
      github_url: p.github_url || null,
      changes_24h: p.changes_24h || 0,
      changes_7d: p.changes_7d || 0,
      changes_30d: p.changes_30d || 0,
      changes_total: p.changes_total || 0,
      max_inactive_days: p.max_inactive_days || 0,
      days_since_last_change: p.days_since_last_change || 0,
      last_commit_date: p.last_commit_date || null,
      last_commit_message: p.last_commit_message || null,
      total_specs: p.total_specs || 0,
      done_specs: p.done_specs || 0,
      pending_specs: p.pending_specs || 0,
      total_points: p.total_points || 0,
      done_points: p.done_points || 0,
      pending_points: p.pending_points || 0,
      specs_summary_json: typeof p.specs_summary_json === 'object' ? JSON.stringify(p.specs_summary_json) : (p.specs_summary_json || null),
      alexandre_pending_count: p.alexandre_pending_count || 0,
      worktrees_count: p.worktrees_count || 0,
      health_status: p.health_status || 'incubating',
      health_reason: p.health_reason || null,
      sdd_score: p.sdd_score || 0,
      last_tag: p.last_tag || null,
      last_tag_date: p.last_tag_date || null,
      last_agent: p.last_agent || null,
      stack: p.stack || 'Indefinida',
      current_phase: p.current_phase || null,
      next_action: p.next_action || null,
      last_decision: p.last_decision || null,
      worktree_clean: p.worktree_clean !== undefined ? (p.worktree_clean ? 1 : 0) : 1,
      uncommitted_count: p.uncommitted_count || 0,
      worktree_dirty_count: p.worktree_dirty_count || 0,
      divergence_alerts_json: Array.isArray(p.divergence_alerts) ? JSON.stringify(p.divergence_alerts) : (p.divergence_alerts_json || null),
      doc_health: typeof p.doc_health === 'object' ? JSON.stringify(p.doc_health) : (p.doc_health || null),
      pipeline_stage: p.pipeline_stage || 'idle',
      commands: typeof p.commands === 'object' ? JSON.stringify(p.commands) : (p.commands || null),
      last_scanned_at: new Date().toISOString(),
      is_custom: p.is_custom ? 1 : 0
    });

    const kept = p.path && this.prepareCached('SELECT purpose FROM project_overrides WHERE normalized_path = ?').get(normalizeProjectPath(p.path));
    if (kept) this.prepareCached('UPDATE projects SET purpose = ?, purpose_override = 1 WHERE name = ?').run(kept.purpose, p.name);
  }

  saveRecentCommits(projectName, commits) {
    this.prepareCached('DELETE FROM project_recent_commits WHERE project_name = ?').run(projectName);
    if (!commits || commits.length === 0) return;
    const stmt = this.prepareCached(`
      INSERT OR REPLACE INTO project_recent_commits (
        project_name, hash, short_hash, author_name, agent, date_iso, date_relative, message
      ) VALUES (
        @project_name, @hash, @short_hash, @author_name, @agent, @date_iso, @date_relative, @message
      )
    `);
    for (const c of commits) {
      stmt.run({
        project_name: projectName,
        hash: c.hash,
        short_hash: c.short_hash || c.hash.substring(0, 7),
        author_name: c.author_name || 'Desconhecido',
        agent: c.agent || 'Alexandre',
        date_iso: c.date_iso || null,
        date_relative: c.date_relative || '',
        message: c.message || ''
      });
    }
  }

  getRecentCommits(projectName, limit = 5) {
    return this.prepareCached(`
      SELECT * FROM project_recent_commits
      WHERE project_name = ?
      ORDER BY date_iso DESC
      LIMIT ?
    `).all(projectName, limit);
  }

  getWorktreeCache(projectName) {
    return this.prepareCached('SELECT * FROM project_worktrees WHERE project_name = ?').all(projectName).map(w => ({
      ...w,
      specs: w.specs_json ? JSON.parse(w.specs_json) : null,
      changed_files: w.changed_files_json ? JSON.parse(w.changed_files_json) : null,
      lastCommit: w.last_commit_hash ? { hash: w.last_commit_hash, message: w.last_commit_message } : null,
      lastCommitAuthor: w.last_commit_author,
      lastCommitDate: w.last_commit_date
    }));
  }

  saveWorktrees(projectName, worktrees) {
    this.prepareCached('DELETE FROM project_worktrees WHERE project_name = ?').run(projectName);
    const stmt = this.prepareCached(`
      INSERT INTO project_worktrees (
        project_name, name, path, branch, type, head, comparison_head, status_hash, ahead, behind,
        last_commit_hash, last_commit_message, last_commit_author, last_commit_date,
        uncommitted_count, last_modified, integration, days_since_activity,
        creator, specs_json, prunable, locked, changes_key, changed_files_json, only_specs_json
      ) VALUES (
        @project_name, @name, @path, @branch, @type, @head, @comparison_head, @status_hash, @ahead, @behind,
        @last_commit_hash, @last_commit_message, @last_commit_author, @last_commit_date,
        @uncommitted_count, @last_modified, @integration, @days_since_activity,
        @creator, @specs_json, @prunable, @locked, @changes_key, @changed_files_json, @only_specs_json
      )
    `);
    for (const w of worktrees) stmt.run(worktreeRow(projectName, w));
  }

  updateWorktreeDetails(projectName, worktree, details) {
    this.prepareCached(`UPDATE project_worktrees SET
      comparison_head = @comparison_head, ahead = @ahead, behind = @behind,
      last_commit_hash = @last_commit_hash, last_commit_message = @last_commit_message,
      last_commit_author = @last_commit_author, last_commit_date = @last_commit_date,
      integration = @integration, days_since_activity = @days_since_activity,
      specs_json = @specs_json, last_modified = @last_commit_date
      WHERE project_name = @project_name AND path = @path AND head = @head AND status_hash = @status_hash
    `).run({
      comparison_head: details.comparison_head, ahead: details.ahead, behind: details.behind,
      last_commit_hash: details.last_commit_hash, last_commit_message: details.last_commit_message,
      last_commit_author: details.last_commit_author, last_commit_date: details.last_commit_date,
      integration: details.integration, specs_json: JSON.stringify(details.specs),
      days_since_activity: worktree.uncommitted_count > 0 ? 0 : Math.max(0, Math.floor((Date.now() - new Date(details.last_commit_date).getTime()) / 86400000)),
      project_name: projectName, path: worktree.path,
      head: worktree.head, status_hash: worktree.status_hash
    });
  }

  setSpecsSource(projectName, source) {
    this.prepareCached('UPDATE projects SET specs_source = ? WHERE name = ?').run(source, projectName);
  }

  saveSpecs(projectName, specs) {
    this.prepareCached('DELETE FROM project_specs WHERE project_name = ?').run(projectName);
    const stmt = this.prepareCached(`
      INSERT INTO project_specs (
        project_name, spec_id, spec_name, status, weight, category, total_tasks, completed_tasks, pending_tasks, pending_tasks_json, summary, source_worktree
      ) VALUES (
        @project_name, @spec_id, @spec_name, @status, @weight, @category, @total_tasks, @completed_tasks, @pending_tasks, @pending_tasks_json, @summary, @source_worktree
      )
    `);
    for (const s of specs) {
      stmt.run({
        project_name: projectName,
        spec_id: s.spec_id,
        spec_name: s.spec_name,
        status: s.status,
        weight: s.weight || 1,
        category: s.category || (s.status === 'done' ? 'finalizada' : 'em_andamento'),
        total_tasks: s.total_tasks || 0,
        completed_tasks: s.completed_tasks || 0,
        pending_tasks: s.pending_tasks || 0,
        pending_tasks_json: typeof s.pending_tasks_json === 'object' ? JSON.stringify(s.pending_tasks_json) : (s.pending_tasks_json || null),
        summary: s.summary || '',
        source_worktree: s.source_worktree || null
      });
    }
  }

  // Importacao de producao v2 de um projeto, em UMA transacao e idempotente (o conjunto resultante substitui o
  // anterior do projeto). `prod` e o resultado de readProductionControl (opcionalmente com .metrics).
  // - status 'absent': remove as linhas do projeto (sem controle v2 nao ha o que guardar);
  // - status 'rejected': mantem a ultima importacao boa (D-009), troca so os problemas e marca o status;
  // - demais: substitui tudo. Nunca grava nada no projeto monitorado.
  replaceProductionImport(projectName, prod, opts = {}) {
    const now = opts.now || new Date().toISOString();
    const tables = ['production_specs', 'production_events', 'production_issues', 'production_imports'];
    const wipe = () => { for (const tb of tables) this.db.prepare(`DELETE FROM ${tb} WHERE project_name = ?`).run(projectName); };
    const counts = { info: 0, warning: 0, error: 0 };
    for (const i of prod.issues || []) if (counts[i.severity] !== undefined) counts[i.severity]++;
    const insIssue = this.db.prepare('INSERT INTO production_issues (project_name, code, severity, entity_id, file, line, message) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const putIssues = () => { for (const i of prod.issues || []) insIssue.run(projectName, i.code, i.severity, i.entity_id ?? null, i.file ?? null, i.line ?? null, i.message ?? null); };

    this._inTransaction(() => {
      if (prod.status === 'absent') {
        wipe();
      } else if (prod.status === 'rejected') {
        const prev = this.db.prepare('SELECT status, imported_at, last_good_at FROM production_imports WHERE project_name = ?').get(projectName);
        const lastGood = prev ? (prev.status === 'rejected' ? prev.last_good_at : prev.imported_at) : null;
        this.db.prepare('DELETE FROM production_issues WHERE project_name = ?').run(projectName);
        putIssues();
        if (prev) {
          this.db.prepare('UPDATE production_imports SET status = ?, imported_at = ?, last_good_at = ?, issue_counts_json = ? WHERE project_name = ?')
            .run('rejected', now, lastGood, JSON.stringify(counts), projectName);
        } else {
          this.db.prepare(`INSERT INTO production_imports (project_name, project_id, source_kind, control_path, events_path, baseline_path, imported_at, declared_updated_at, status, last_good_at, issue_counts_json, metrics_json, baseline_json)
            VALUES (?, NULL, ?, ?, ?, ?, ?, NULL, 'rejected', NULL, ?, NULL, NULL)`)
            .run(projectName, opts.sourceKind || 'production_v2', prod.files?.control ?? null, prod.files?.events ?? null, prod.files?.baseline ?? null, now, JSON.stringify(counts));
        }
      } else {
        wipe();
        const control = prod.control || {};
        const extDeps = Array.isArray(control.external_dependencies) ? control.external_dependencies : [];
        this.db.prepare(`INSERT INTO production_imports (project_name, project_id, source_kind, control_path, events_path, baseline_path, imported_at, declared_updated_at, status, last_good_at, issue_counts_json, metrics_json, baseline_json, dependencies_json, external_links_json, links_dirty)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`)
          .run(projectName, control.project?.project_id ?? null, opts.sourceKind || 'production_v2', prod.files?.control ?? null, prod.files?.events ?? null, prod.files?.baseline ?? null,
            now, prod.declared_updated_at ?? null, prod.status, JSON.stringify(counts), prod.metrics ? JSON.stringify(prod.metrics) : null, prod.baseline ? JSON.stringify(prod.baseline) : null,
            JSON.stringify(Array.isArray(control.dependencies) ? control.dependencies : []),
            JSON.stringify(extDeps), prod.links_dirty ? 1 : 0);
        this.reconcileDrafts(projectName, extDeps);
        const insSpec = this.db.prepare(`INSERT INTO production_specs (project_name, spec_id, title, type, state, category, points, points_confidence, hours_original, hours_current, hours_actual, hours_remaining, evidence_count, progress_json, dependencies_json, blockers_json, raw_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        for (const s of uniqueSpecs(control)) {
          const h = readSpecHours(s);
          insSpec.run(projectName, s.id, s.title ?? null, s.type ?? null, s.state ?? null, categoryOf(s), num(s.points), s.points_confidence ?? null,
            num(h.original), num(h.current), num(h.actual), num(h.remaining), Array.isArray(s.evidence) ? s.evidence.length : 0,
            JSON.stringify(s.progress ?? null), JSON.stringify(s.dependencies ?? []), JSON.stringify(s.blockers ?? []), JSON.stringify(s));
        }
        const insEv = this.db.prepare('INSERT INTO production_events (project_name, event_id, ts, entity_type, entity_id, event_type, actor, summary, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        for (const ev of prod.events || []) {
          const { _line, ...raw } = ev;
          const derived = /^([A-Z]+)-\d+$/.test(ev.entity_id) ? ev.entity_id.split('-')[0] : null;
          insEv.run(projectName, ev.event_id, ev.timestamp ?? null, ev.entity_type ?? derived, ev.entity_id ?? null, ev.event_type ?? null, ev.actor ?? null, ev.summary ?? null, JSON.stringify(raw));
        }
        putIssues();
      }
    });
    return { status: prod.status, issue_counts: counts };
  }

  // Resumo aditivo da producao v2 para /api/projects (FR-017): sempre presente; sem importacao = status 'absent'.
  getProductionSummary(projectName, specsSource = null) {
    const imp = this.prepareCached('SELECT * FROM production_imports WHERE project_name = ?').get(projectName);
    const parse = (v) => { try { return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
    if (!imp) {
      return { source: specsSource || null, status: 'absent', source_kind: null, imported_at: null, declared_updated_at: null, last_good_at: null, issue_counts: { info: 0, warning: 0, error: 0 }, metrics: null };
    }
    return {
      source: specsSource || null,
      status: imp.status,
      source_kind: imp.source_kind,
      imported_at: imp.imported_at,
      declared_updated_at: imp.declared_updated_at,
      last_good_at: imp.last_good_at,
      issue_counts: parse(imp.issue_counts_json) || { info: 0, warning: 0, error: 0 },
      metrics: parse(imp.metrics_json)
    };
  }

  // Detalhe da producao v2 de um projeto (origem, importacao, specs, problemas, eventos). null se nunca importado.
  getProductionDetail(projectName) {
    const imp = this.prepareCached('SELECT * FROM production_imports WHERE project_name = ?').get(projectName);
    if (!imp) return null;
    const parse = (v) => { try { return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
    const specs = this.prepareCached('SELECT * FROM production_specs WHERE project_name = ? ORDER BY spec_id ASC').all(projectName).map((s) => ({
      ...s,
      progress: parse(s.progress_json),
      dependencies: parse(s.dependencies_json) || [],
      blockers: parse(s.blockers_json) || []
    }));
    const issues = this.prepareCached('SELECT code, severity, entity_id, file, line, message FROM production_issues WHERE project_name = ? ORDER BY id ASC').all(projectName);
    const eventCount = this.prepareCached('SELECT COUNT(*) AS n FROM production_events WHERE project_name = ?').get(projectName)?.n ?? 0;
    return {
      import: {
        project_name: imp.project_name,
        project_id: imp.project_id,
        source_kind: imp.source_kind,
        control_path: imp.control_path,
        events_path: imp.events_path,
        baseline_path: imp.baseline_path,
        imported_at: imp.imported_at,
        declared_updated_at: imp.declared_updated_at,
        status: imp.status,
        last_good_at: imp.last_good_at,
        issue_counts: parse(imp.issue_counts_json) || { info: 0, warning: 0, error: 0 }
      },
      specs,
      issues,
      event_count: eventCount,
      metrics: parse(imp.metrics_json),
      baseline: parse(imp.baseline_json)
    };
  }

  saveAlexandreActions(projectName, actions) {
    // SPEC-0015 FR-002: a data em que o item foi visto pela primeira vez sobrevive a nova sincronizacao (mesma impressao digital).
    const firstSeen = new Map(this.prepareCached('SELECT fingerprint, detected_at FROM alexandre_actions WHERE project_name = ? AND fingerprint IS NOT NULL')
      .all(projectName).map(r => [r.fingerprint, r.detected_at]));
    this.prepareCached('DELETE FROM alexandre_actions WHERE project_name = ?').run(projectName);
    const stmt = this.prepareCached(`
      INSERT INTO alexandre_actions (project_name, spec_id, file_path, title, snippet, source_worktree, detected_at, line, fingerprint, body)
      VALUES (@project_name, @spec_id, @file_path, @title, @snippet, @source_worktree, @detected_at, @line, @fingerprint, @body)
    `);
    const now = new Date().toISOString();
    const seen = new Set();
    for (const a of actions) {
      const fingerprint = a.fingerprint || actionFingerprint(projectName, a);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      stmt.run({
        project_name: projectName,
        spec_id: a.spec_id || null,
        file_path: a.file_path,
        title: a.title,
        snippet: a.snippet || '',
        source_worktree: a.source_worktree || null,
        detected_at: firstSeen.get(fingerprint) || now,
        line: Number.isInteger(a.line) ? a.line : null,
        fingerprint,
        body: a.body || a.snippet || ''
      });
    }
  }

  updateFtsIndex(projectName, purpose, specsList, actionsList, worktreesList) {
    try {
      this.db.prepare('DELETE FROM projects_fts WHERE project_name = ?').run(projectName);
      const specsContent = (specsList || []).map(s => `${s.spec_id} ${s.spec_name} ${s.summary}`).join(' ');
      const actionsContent = (actionsList || []).map(a => `${a.title} ${a.snippet}`).join(' ');
      const worktreesContent = (worktreesList || []).map(w => {
        const specsStr = w.specs ? w.specs.map(s => s.id || '').join(' ') : '';
        return `${w.name} ${w.branch || ''} ${w.type || ''} ${specsStr}`;
      }).join(' ');
      this.db.prepare(`
        INSERT INTO projects_fts (project_name, purpose, specs_content, actions_content, worktrees_content)
        VALUES (?, ?, ?, ?, ?)
      `).run(projectName, purpose || '', specsContent, actionsContent, worktreesContent);
    } catch (e) {
      try {
        this.db.exec('DROP TABLE IF EXISTS projects_fts');
        this.db.exec(`
          CREATE VIRTUAL TABLE projects_fts USING fts5(
            project_name, purpose, specs_content, actions_content, worktrees_content,
            tokenize = 'unicode61'
          )
        `);
        const specsContent = (specsList || []).map(s => `${s.spec_id} ${s.spec_name} ${s.summary}`).join(' ');
        const actionsContent = (actionsList || []).map(a => `${a.title} ${a.snippet}`).join(' ');
        const worktreesContent = (worktreesList || []).map(w => {
          const specsStr = w.specs ? w.specs.map(s => s.id || '').join(' ') : '';
          return `${w.name} ${w.branch || ''} ${w.type || ''} ${specsStr}`;
        }).join(' ');
        this.db.prepare(`
          INSERT INTO projects_fts (project_name, purpose, specs_content, actions_content, worktrees_content)
          VALUES (?, ?, ?, ?, ?)
        `).run(projectName, purpose || '', specsContent, actionsContent, worktreesContent);
      } catch (err) {}
    }
  }

  updatePurposeOverride(projectName, purpose) {
    this.db.prepare(`
      UPDATE projects SET purpose = ?, purpose_override = 1 WHERE name = ?
    `).run(purpose, projectName);
    const row = this.prepareCached('SELECT path FROM projects WHERE name = ?').get(projectName);
    if (row?.path) this.saveOverride(row.path, projectName, purpose);
  }

  buildStepper(specs) {
    if (!specs || specs.length === 0) return [];
    let selected = specs;
    if (specs.length > 4) {
      const activeOrBlocked = specs.filter(s => s.status !== 'done' && s.status !== 'invalid');
      const doneOnes = specs.filter(s => s.status === 'done');
      if (activeOrBlocked.length > 0 && activeOrBlocked.length <= 4) {
        selected = [...doneOnes.slice(-(4 - activeOrBlocked.length)), ...activeOrBlocked];
      } else {
        selected = specs.slice(-4);
      }
    }
    return selected.map(s => {
      const total = s.total_tasks || 0;
      const completed = s.completed_tasks || 0;
      const pct = total > 0 ? Math.round((completed / total) * 100) : (s.progress !== undefined ? s.progress : (s.status === 'done' ? 100 : 0));
      let pendingTasks = [];
      if (s.pending_tasks_json && typeof s.pending_tasks_json === 'string') {
        try { pendingTasks = JSON.parse(s.pending_tasks_json); } catch (e) {}
      } else if (Array.isArray(s.pending_tasks)) {
        pendingTasks = s.pending_tasks;
      }
      const rawId = String(s.spec_id || '');
      const formattedId = (/^(F|SPEC|Q|ADR|BUG)-?\d+/i.test(rawId) || !/^\d+$/.test(rawId))
        ? rawId
        : `F${rawId.replace(/^0+/, '').padStart(3, '0')}`;
      return {
        id: formattedId,
        spec_id: s.spec_id,
        title: s.spec_name || s.summary || s.spec_id,
        status: s.status,
        weight: s.weight || 1,
        category: s.category || 'fila',
        progress: pct,
        pct,
        total_tasks: total,
        completed_tasks: completed,
        pending_tasks: pendingTasks.slice(0, 3)
      };
    });
  }

  _hydrateProjectJsonFields(p) {
    const parse = (v, fallback = null) => {
      if (!v || typeof v !== 'string') return v ?? fallback;
      try { return JSON.parse(v); } catch (e) { return fallback; }
    };
    if (p.specs_summary_json) p.specs_summary = parse(p.specs_summary_json);
    if (p.doc_health) p.doc_health = parse(p.doc_health);
    if (p.commands) p.commands = parse(p.commands, []);
    p.divergence_alerts = parse(p.divergence_alerts_json, []);
    p.main_specs = parse(p.main_specs_json);
  }

  getAllProjects() {
    const projects = this.prepareCached('SELECT * FROM projects ORDER BY name ASC').all();
    for (const p of projects) {
      const rawWorktrees = this.prepareCached('SELECT * FROM project_worktrees WHERE project_name = ? ORDER BY name ASC').all(p.name);
      p.worktrees = rawWorktrees.map(wt => {
        if (wt.specs_json) {
          try { wt.specs = JSON.parse(wt.specs_json); } catch (e) { wt.specs = []; }
        }
        return wt;
      });
      p.recent_commits = this.prepareCached('SELECT * FROM project_recent_commits WHERE project_name = ? ORDER BY date_iso DESC LIMIT 5').all(p.name);
      const rawSpecs = this.prepareCached('SELECT * FROM project_specs WHERE project_name = ? ORDER BY spec_id ASC').all(p.name);
      p.stepper = this.buildStepper(rawSpecs);
      this._hydrateProjectJsonFields(p);
      p.production = this.getProductionSummary(p.name, p.specs_source);
    }
    return projects;
  }

  getProjectByName(name) {
    const project = this.prepareCached('SELECT * FROM projects WHERE name = ?').get(name);
    if (!project) return null;
    const rawWorktrees = this.prepareCached('SELECT * FROM project_worktrees WHERE project_name = ? ORDER BY name ASC').all(name);
    project.worktrees = rawWorktrees.map(wt => {
      if (wt.specs_json) {
        try { wt.specs = JSON.parse(wt.specs_json); } catch (e) { wt.specs = []; }
      }
      return wt;
    });
    project.specs = this.prepareCached('SELECT * FROM project_specs WHERE project_name = ? ORDER BY spec_id ASC').all(name);
    for (const s of project.specs) {
      if (s.pending_tasks_json && typeof s.pending_tasks_json === 'string') {
        try { s.pending_tasks = JSON.parse(s.pending_tasks_json); } catch (e) {}
      }
    }
    project.stepper = this.buildStepper(project.specs);
    project.alexandre_actions = this.prepareCached('SELECT * FROM alexandre_actions WHERE project_name = ?').all(name);
    project.recent_commits = this.getRecentCommits(name, 5);
    this._hydrateProjectJsonFields(project);
    project.production = this.getProductionSummary(name, project.specs_source);
    return project;
  }

  // SPEC-0015: por padrao sem os itens marcados "nao e pendencia" (FR-004); includeDismissed para a caixa de entrada.
  getAllAlexandreActions({ includeDismissed = false } = {}) {
    return this.prepareCached(`
      SELECT a.*, p.path as project_path, m.mark AS mark, m.marked_at AS marked_at
      FROM alexandre_actions a
      JOIN projects p ON a.project_name = p.name
      LEFT JOIN action_marks m ON m.project_name = a.project_name AND m.fingerprint = a.fingerprint
      WHERE ? = 1 OR m.mark IS NULL OR m.mark <> 'dismissed'
      ORDER BY a.project_name ASC, a.spec_id ASC
    `).all(includeDismissed ? 1 : 0);
  }

  getKpis() {
    const totalProjects = this.prepareCached('SELECT COUNT(*) as count FROM projects').get()?.count ?? 0;
    const totalWorktrees = this.prepareCached("SELECT COUNT(*) as count FROM project_worktrees WHERE type = 'worktree'").get()?.count ?? 0;
    const activeProjectsMonth = this.prepareCached('SELECT COUNT(*) as count FROM projects WHERE changes_30d > 0').get()?.count ?? 0;
    const totalCommits = this.prepareCached('SELECT SUM(changes_total) as sum FROM projects').get()?.sum || 0;
    const commits24h = this.prepareCached('SELECT SUM(changes_24h) as sum FROM projects').get()?.sum || 0;
    const commits7d = this.prepareCached('SELECT SUM(changes_7d) as sum FROM projects').get()?.sum || 0;
    const commits30d = this.prepareCached('SELECT SUM(changes_30d) as sum FROM projects').get()?.sum || 0;
    const specsAgg = this.prepareCached(`
      SELECT
        SUM(total_specs) as total,
        SUM(done_specs) as done,
        SUM(pending_specs) as pending,
        SUM(total_points) as total_points,
        SUM(done_points) as done_points,
        SUM(pending_points) as pending_points
      FROM projects
    `).get() || {};
    const alexandreTotal = this.prepareCached("SELECT COUNT(*) as count FROM alexandre_actions a LEFT JOIN action_marks m ON m.project_name = a.project_name AND m.fingerprint = a.fingerprint WHERE m.mark IS NULL OR m.mark <> 'dismissed'").get()?.count ?? 0;

    return {
      totalProjects,
      totalWorktrees,
      activeProjectsMonth,
      totalCommits,
      commits24h,
      commits7d,
      commits30d,
      totalSpecs: specsAgg.total || 0,
      doneSpecs: specsAgg.done || 0,
      pendingSpecs: specsAgg.pending || 0,
      totalPoints: specsAgg.total_points || 0,
      donePoints: specsAgg.done_points || 0,
      pendingPoints: specsAgg.pending_points || 0,
      alexandreActionsCount: alexandreTotal
    };
  }

  searchFts(query) {
    if (!query || !query.trim()) return [];
    try {
      const formatted = query.trim().split(/\s+/).map(w => `"${w}"*`).join(' OR ');
      return this.prepareCached(`
        SELECT p.*, f.rank
        FROM projects_fts f
        JOIN projects p ON f.project_name = p.name
        WHERE projects_fts MATCH ?
        ORDER BY f.rank ASC
      `).all(formatted);
    } catch (e) {
      return [];
    }
  }

  // SPEC-0018: specs do controle (com apelidos e dependencias) e a lista "dependencies" de nivel do controle.
  getDependencyInputs(projectName) {
    if (!this.prepareCached('SELECT 1 FROM projects WHERE name = ?').get(projectName)) return null;
    const parse = (v, d) => { try { return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const specs = this.prepareCached('SELECT spec_id, title, state, category, points, dependencies_json, raw_json FROM production_specs WHERE project_name = ? ORDER BY spec_id').all(projectName)
      .map(s => {
        const raw = parse(s.raw_json, {});
        return { id: s.spec_id, title: s.title, state: s.state, category: s.category, points: s.points, legacy_ids: Array.isArray(raw.legacy_ids) ? raw.legacy_ids : [], dependencies: parse(s.dependencies_json, []) };
      });
    const imp = this.prepareCached('SELECT dependencies_json FROM production_imports WHERE project_name = ?').get(projectName);
    return { specs, topDeps: parse(imp && imp.dependencies_json, []) };
  }

  // SPEC-0019: indice local da busca Ctrl+K (projetos, titulos de specs, pendencias e commits), so do banco.
  getSearchIndex() {
    const projects = this.prepareCached('SELECT name, purpose, stack, health_status, current_phase FROM projects ORDER BY name').all();
    // SPEC-0024 (AC-15): pasta, branch e spec de cada paralela levam ao projeto principal.
    const folders = new Map();
    for (const w of this.prepareCached('SELECT project_name, name, branch, type, specs_json, only_specs_json FROM project_worktrees').all()) {
      const specTerms = [w.specs_json, w.only_specs_json].flatMap(json => {
        try { return (JSON.parse(json) || []).flatMap(s => [s.id, s.folder, s.title]); } catch (e) { return []; }
      });
      const terms = [w.name, w.type === 'worktree' ? w.branch : '', ...specTerms].filter(Boolean);
      folders.set(w.project_name, [...(folders.get(w.project_name) || []), ...terms]);
    }
    for (const p of projects) p.folders = Array.from(new Set(folders.get(p.name) || [])).join(' ');
    const specs = new Map();
    for (const s of this.prepareCached('SELECT project_name, spec_id, spec_name, summary, status FROM project_specs').all()) {
      specs.set(`${s.project_name}\u0000${s.spec_id}`, { project: s.project_name, id: s.spec_id, title: s.spec_name || s.summary || s.spec_id, state: s.status });
    }
    for (const s of this.prepareCached('SELECT project_name, spec_id, title, state, raw_json FROM production_specs').all()) {
      let legacy = [];
      try { legacy = (JSON.parse(s.raw_json || '{}').legacy_ids || []).map(String); } catch (e) {}
      specs.set(`${s.project_name}\u0000${s.spec_id}`, { project: s.project_name, id: s.spec_id, title: s.title || s.spec_id, state: s.state, alias: legacy.join(' ') });
    }
    const actions = this.getAllAlexandreActions().map(a => ({
      project: a.project_name, fingerprint: a.fingerprint, title: a.title, text: (a.snippet || '').slice(0, 200), file: a.file_path, mark: a.mark || null
    }));
    const commits = this.prepareCached('SELECT project_name, hash, short_hash, message, date_iso FROM project_recent_commits ORDER BY date_iso DESC').all()
      .map(c => ({ project: c.project_name, hash: c.short_hash || String(c.hash).slice(0, 7), message: c.message, date: c.date_iso }));
    return { projects, specs: Array.from(specs.values()), actions, commits };
  }

  getMonitoredPaths() {
    return this.prepareCached('SELECT * FROM monitored_paths').all();
  }

  getSetting(key) {
    const row = this.prepareCached('SELECT value FROM app_settings WHERE key = ?').get(key);
    if (!row) return null;
    try { return JSON.parse(row.value); } catch { return null; }
  }

  setSetting(key, value, updatedAt = new Date().toISOString()) {
    this.prepareCached(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .run(key, JSON.stringify(value), updatedAt);
  }

  // SPEC-0025: tudo que a varredura le do banco, em dados simples, para ela rodar sem abrir o banco.
  getScanSnapshot() {
    const names = this.prepareCached('SELECT name FROM projects').all().map(r => r.name);
    const dismissed = {};
    for (const r of this.prepareCached("SELECT project_name, fingerprint FROM action_marks WHERE mark = 'dismissed'").all()) {
      (dismissed[r.project_name] ||= []).push(r.fingerprint);
    }
    return structuredClone({
      monitoredPaths: this.getMonitoredPaths(),
      projectNames: this.getProjectNames(),
      worktreeCache: Object.fromEntries(names.map(n => [n, this.getWorktreeCache(n)])),
      knownSpecs: Object.fromEntries(names.map(n => [n, this.getKnownSpecs(n)])),
      dismissed
    });
  }

  addMonitoredPath(pathStr, label = '') {
    this.prepareCached(`
      INSERT OR IGNORE INTO monitored_paths (path, label, created_at)
      VALUES (?, ?, ?)
    `).run(pathStr, label, new Date().toISOString());
  }

  saveDailySnapshot(nowIso = new Date().toISOString()) {
    const dateKey = nowIso.slice(0, 10);
    const kpis = this.getKpis();
    const dirtyProjects = this.prepareCached(
      'SELECT COUNT(*) AS count FROM projects WHERE worktree_clean = 0 OR worktree_dirty_count > 0'
    ).get()?.count ?? 0;

    this.prepareCached(`
      INSERT INTO portfolio_snapshots (
        date, total_projects, active_projects, total_specs, done_specs,
        total_points, done_points, alexandre_actions, dirty_projects, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(date) DO UPDATE SET
        total_projects = excluded.total_projects,
        active_projects = excluded.active_projects,
        total_specs = excluded.total_specs,
        done_specs = excluded.done_specs,
        total_points = excluded.total_points,
        done_points = excluded.done_points,
        alexandre_actions = excluded.alexandre_actions,
        dirty_projects = excluded.dirty_projects,
        created_at = excluded.created_at
    `).run(
      dateKey,
      kpis.totalProjects,
      kpis.activeProjectsMonth,
      kpis.totalSpecs,
      kpis.doneSpecs,
      kpis.totalPoints,
      kpis.donePoints,
      kpis.alexandreActionsCount,
      dirtyProjects,
      nowIso
    );
  }

  getSnapshots(limit = 30) {
    return this.prepareCached(`
      SELECT * FROM portfolio_snapshots
      ORDER BY date DESC
      LIMIT ?
    `).all(limit).reverse();
  }

  // SPEC-0020: declaracao no projeto vence rascunho local do mesmo par/tipo.
  reconcileDrafts(projectName, externalDeps = []) {
    if (!Array.isArray(externalDeps) || externalDeps.length === 0) return;
    const del = this.prepareCached("DELETE FROM project_links WHERE link_key = ? AND status = 'draft'");
    for (const item of externalDeps) {
      if (!item || typeof item !== 'object') continue;
      const to = item.to ?? item.project;
      const kind = item.kind;
      if (!to || !kind) continue;
      del.run(linkKey(projectName, kind, to));
    }
  }

  getLinkInputs() {
    const projs = this.prepareCached('SELECT name, path, specs_source FROM projects ORDER BY name').all();
    const imps = this.prepareCached('SELECT project_name, project_id, status, control_path, external_links_json, links_dirty FROM production_imports').all();
    const impMap = new Map(imps.map(i => [i.project_name, i]));
    const wts = this.prepareCached("SELECT project_name, name, path FROM project_worktrees WHERE type = 'worktree' ORDER BY name ASC").all();
    const wtMap = new Map();
    for (const w of wts) {
      if (!wtMap.has(w.project_name)) wtMap.set(w.project_name, []);
      wtMap.get(w.project_name).push({ name: w.name, path: w.path });
    }
    const projetos = projs.map(p => {
      const imp = impMap.get(p.name);
      return {
        ...p,
        prod_status: imp?.status || 'absent',
        project_id: imp?.project_id || null,
        control_path: imp?.control_path || null,
        worktrees: wtMap.get(p.name) || [],
      };
    });

    const declaradas = [];
    for (const imp of imps) {
      if (!imp.external_links_json) continue;
      let parsed = [];
      try {
        const arr = JSON.parse(imp.external_links_json);
        if (Array.isArray(arr)) parsed = arr;
      } catch (e) { /* json invalido ignorado */ }
      if (parsed.length > 0) {
        declaradas.push({
          project: imp.project_name,
          dirty: Boolean(imp.links_dirty),
          links: parsed,
        });
      }
    }

    const rows = this.prepareCached('SELECT * FROM project_links ORDER BY created_at ASC').all();
    const rascunhos = [];
    const gravadas = [];
    for (const r of rows) {
      let evidence = null;
      if (r.evidence_json) {
        try {
          const parsedEv = JSON.parse(r.evidence_json);
          if (parsedEv && typeof parsedEv === 'object') {
            evidence = Array.isArray(parsedEv)
              ? { level: r.evidence_level || null, proofs: parsedEv }
              : {
                  level: r.evidence_level || parsedEv.level || null,
                  proofs: Array.isArray(parsedEv.proofs) ? parsedEv.proofs : [],
                };
          }
        } catch (e) { /* json invalido ignorado */ }
      }
      const item = {
        link_key: r.link_key,
        from: r.from_project,
        to: r.to_project,
        to_project_id: r.to_project_id || null,
        kind: r.kind,
        strength: r.strength || null,
        note: r.note || '',
        created_at: r.created_at,
        created_by: r.created_by || null,
        written_at: r.written_at || null,
        write_sha256: r.write_sha256 || null,
        insert_text: r.insert_text || null,
        insert_start: r.insert_start ?? null,
        insert_end: r.insert_end ?? null,
      };
      if (evidence) item.evidence = evidence;
      if (r.status === 'draft') rascunhos.push(item);
      else if (r.status === 'written') gravadas.push(item);
    }

    return { projetos, declaradas, rascunhos, gravadas };
  }

  createLinkDraft(link) {
    const now = link.declared_at || new Date().toISOString();
    const by = link.declared_by || 'Alexandre (via AppDevelopmentControl)';
    const evJson = link.evidence ? JSON.stringify(link.evidence) : (link.evidence_json || null);
    const evLevel = link.evidence?.level || link.evidence_level || null;
    this.prepareCached(`
      INSERT INTO project_links (link_key, from_project, to_project, to_project_id, kind, strength, note, status, created_at, created_by, evidence_json, evidence_level)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)
      ON CONFLICT(link_key) DO UPDATE SET
        from_project = excluded.from_project,
        to_project = excluded.to_project,
        to_project_id = excluded.to_project_id,
        kind = excluded.kind,
        strength = excluded.strength,
        note = excluded.note,
        status = 'draft',
        created_at = excluded.created_at,
        created_by = excluded.created_by,
        undone_at = NULL,
        evidence_json = excluded.evidence_json,
        evidence_level = excluded.evidence_level
    `).run(link.link_key, link.from, link.to, link.to_project_id || null, link.kind, link.strength || null, link.note || '', now, by, evJson, evLevel);
    return this.getLinkRecord(link.link_key);
  }

  deleteLinkDraft(key) {
    const info = this.prepareCached("DELETE FROM project_links WHERE link_key = ? AND status = 'draft'").run(key);
    return info.changes > 0;
  }

  getLinkRecord(key) {
    return this.prepareCached('SELECT * FROM project_links WHERE link_key = ?').get(key) || null;
  }

  markLinkWritten(link, meta = {}) {
    const now = meta.writtenAt || new Date().toISOString();
    const by = link.declared_by || 'Alexandre (via AppDevelopmentControl)';
    const evJson = link.evidence ? JSON.stringify(link.evidence) : (meta.evidenceJson || null);
    const evLevel = link.evidence?.level || meta.evidenceLevel || null;
    this.prepareCached(`
      INSERT INTO project_links (link_key, from_project, to_project, to_project_id, kind, strength, note, status, created_at, created_by, written_at, write_sha256, insert_text, insert_start, insert_end, undone_at, evidence_json, evidence_level)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'written', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      ON CONFLICT(link_key) DO UPDATE SET
        status = 'written',
        written_at = excluded.written_at,
        write_sha256 = excluded.write_sha256,
        insert_text = excluded.insert_text,
        insert_start = excluded.insert_start,
        insert_end = excluded.insert_end,
        undone_at = NULL,
        evidence_json = COALESCE(excluded.evidence_json, project_links.evidence_json),
        evidence_level = COALESCE(excluded.evidence_level, project_links.evidence_level)
    `).run(
      link.link_key, link.from, link.to, link.to_project_id || null, link.kind, link.strength || null, link.note || '',
      link.declared_at || now, by, now, meta.sha256 || null, meta.insertText || null, meta.insertStart ?? null, meta.insertEnd ?? null,
      evJson, evLevel
    );
    // Atualiza external_links_json e links_dirty imediatamente sem esperar nova varredura (D-8)
    const imp = this.prepareCached('SELECT external_links_json FROM production_imports WHERE project_name = ?').get(link.from);
    if (imp) {
      let arr = [];
      try { const p = JSON.parse(imp.external_links_json || '[]'); if (Array.isArray(p)) arr = p; } catch (e) {}
      const k = link.link_key;
      if (!arr.some(x => x && typeof x === 'object' && linkKey(link.from, x.kind, x.to ?? x.project) === k)) {
        const entry = { project: link.to, kind: link.kind };
        if (link.to_project_id) entry.project_id = link.to_project_id;
        if (link.strength) entry.strength = link.strength;
        if (link.note) entry.note = link.note;
        if (link.declared_at) entry.declared_at = link.declared_at;
        if (link.declared_by) entry.declared_by = link.declared_by;
        arr.push(entry);
      }
      this.prepareCached('UPDATE production_imports SET external_links_json = ?, links_dirty = 1 WHERE project_name = ?')
        .run(JSON.stringify(arr), link.from);
    }
    return this.getLinkRecord(link.link_key);
  }

  markLinkUndone(key, undoneAt = new Date().toISOString()) {
    const rec = this.getLinkRecord(key);
    this.prepareCached("UPDATE project_links SET status = 'undone', undone_at = ? WHERE link_key = ?").run(undoneAt, key);
    if (rec) {
      const imp = this.prepareCached('SELECT external_links_json FROM production_imports WHERE project_name = ?').get(rec.from_project);
      if (imp) {
        let arr = [];
        try { const p = JSON.parse(imp.external_links_json || '[]'); if (Array.isArray(p)) arr = p; } catch (e) {}
        arr = arr.filter(x => !(x && typeof x === 'object' && linkKey(rec.from_project, x.kind, x.to ?? x.project) === key));
        this.prepareCached('UPDATE production_imports SET external_links_json = ? WHERE project_name = ?')
          .run(JSON.stringify(arr), rec.from_project);
      }
    }
    return this.getLinkRecord(key);
  }

  // === SPEC-0021 T3: Persistir provas, cache, marcas do usuario, log e preferencias ===

  // Aninhavel (SPEC-0025): dentro de outra transacao vira SAVEPOINT.
  _inTransaction(fn) {
    const nested = this.db.isTransaction;
    this.db.exec(nested ? 'SAVEPOINT nested' : 'BEGIN IMMEDIATE');
    try {
      const res = fn();
      this.db.exec(nested ? 'RELEASE nested' : 'COMMIT');
      return res;
    } catch (e) {
      try { this.db.exec(nested ? 'ROLLBACK TO nested; RELEASE nested' : 'ROLLBACK'); } catch {}
      throw e;
    }
  }

  getPortfolioSignature() {
    const row = this.prepareCached(
      "SELECT portfolio_signature FROM link_search_runs WHERE run_kind = 'summary' AND project_name = '__portfolio__'"
    ).get();
    return row?.portfolio_signature || null;
  }

  setPortfolioSignature(sig, ranAt = new Date().toISOString()) {
    this.prepareCached(`
      INSERT INTO link_search_runs (run_kind, project_name, portfolio_signature, ran_at)
      VALUES ('summary', '__portfolio__', ?, ?)
      ON CONFLICT(run_kind, project_name) DO UPDATE SET
        portfolio_signature = excluded.portfolio_signature,
        ran_at = excluded.ran_at
    `).run(sig || null, ranAt);
  }

  getCachedFiles(projectName) {
    const rows = this.prepareCached(
      'SELECT file_path, file_size, file_mtime_ms FROM link_search_files WHERE project_name = ?'
    ).all(projectName);
    const map = new Map();
    for (const r of rows) {
      map.set(r.file_path, { size: r.file_size, mtimeMs: r.file_mtime_ms });
    }
    return map;
  }

  getProjectEvidence(projectName) {
    return this.prepareCached(`
      SELECT origin_project AS origin, target_project AS target, file_path AS file, line, level, signal, snippet
      FROM link_evidence
      WHERE origin_project = ? AND signal <> 'git-remote'
      ORDER BY id ASC
    `).all(projectName);
  }

  getProjectRemotes(projectName) {
    const row = this.prepareCached(
      "SELECT remotes_json FROM link_search_runs WHERE run_kind = 'project' AND project_name = ?"
    ).get(projectName);
    if (!row?.remotes_json) return [];
    try {
      const parsed = JSON.parse(row.remotes_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveProjectSearch(projectName, { files = new Map(), evidence = [], remotes = [], stats = {} } = {}) {
    const now = new Date().toISOString();
    const fileEntries = files instanceof Map ? [...files.entries()] : Object.entries(files || {});
    const fileLookup = new Map(fileEntries);

    this._inTransaction(() => {
      this.prepareCached("DELETE FROM link_evidence WHERE origin_project = ? AND signal <> 'git-remote'").run(projectName);
      const insEv = this.prepareCached(`
        INSERT INTO link_evidence (
          origin_project, target_project, file_path, line, level, signal, snippet, file_size, file_mtime_ms, detected_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ev of evidence || []) {
        if (!ev || ev.signal === 'git-remote') continue;
        const fInfo = fileLookup.get(ev.file);
        insEv.run(
          ev.origin || projectName,
          ev.target,
          ev.file,
          ev.line ?? 1,
          ev.level,
          ev.signal,
          ev.snippet || '',
          fInfo?.size ?? null,
          fInfo?.mtimeMs ?? null,
          now
        );
      }

      this.prepareCached('DELETE FROM link_search_files WHERE project_name = ?').run(projectName);
      const insFile = this.prepareCached(
        'INSERT INTO link_search_files (project_name, file_path, file_size, file_mtime_ms) VALUES (?, ?, ?, ?)'
      );
      for (const [fileRel, info] of fileEntries) {
        if (!info) continue;
        insFile.run(projectName, fileRel, info.size ?? 0, info.mtimeMs ?? 0);
      }

      this.saveProjectRun(projectName, { remotes, stats, ranAt: now });
    });
  }

  saveProjectRun(projectName, { remotes = [], stats = {}, ranAt = new Date().toISOString() } = {}) {
    this.prepareCached(`
      INSERT INTO link_search_runs (
        run_kind, project_name, files_read, files_cached, skipped_large, skipped_dirs, skipped_links,
        errors, duration_ms, remotes_json, ran_at
      ) VALUES ('project', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(run_kind, project_name) DO UPDATE SET
        files_read = excluded.files_read,
        files_cached = excluded.files_cached,
        skipped_large = excluded.skipped_large,
        skipped_dirs = excluded.skipped_dirs,
        skipped_links = excluded.skipped_links,
        errors = excluded.errors,
        duration_ms = excluded.duration_ms,
        remotes_json = excluded.remotes_json,
        ran_at = excluded.ran_at
    `).run(
      projectName,
      stats.filesRead ?? 0,
      stats.filesCached ?? 0,
      stats.skippedLarge ?? 0,
      stats.skippedDirs ?? 0,
      stats.skippedLinks ?? 0,
      stats.errors ?? 0,
      stats.durationMs ?? 0,
      JSON.stringify(remotes || []),
      ranAt
    );
  }

  saveRemoteEvidence(list = []) {
    const now = new Date().toISOString();
    this._inTransaction(() => {
      this.prepareCached("DELETE FROM link_evidence WHERE signal = 'git-remote'").run();
      const insEv = this.prepareCached(`
        INSERT INTO link_evidence (
          origin_project, target_project, file_path, line, level, signal, snippet, file_size, file_mtime_ms, detected_at
        ) VALUES (?, ?, ?, ?, ?, 'git-remote', ?, NULL, NULL, ?)
      `);
      for (const ev of list || []) {
        if (!ev) continue;
        insEv.run(
          ev.origin,
          ev.target,
          ev.file || '.git/config',
          ev.line ?? 1,
          ev.level || 'cited_in_doc',
          ev.snippet || '',
          now
        );
      }
    });
  }

  getAllLinkEvidence() {
    return this.prepareCached(`
      SELECT origin_project AS origin, target_project AS target, file_path AS file, line, level, signal, snippet
      FROM link_evidence
      ORDER BY id ASC
    `).all();
  }

  getPairLinkEvidence(fromProject, toProject) {
    const fromLow = String(fromProject || '').trim().toLowerCase();
    const toLow = String(toProject || '').trim().toLowerCase();
    const rows = this.prepareCached(`
      SELECT origin_project AS origin, target_project AS target, file_path AS file, line, level, signal, snippet
      FROM link_evidence
      ORDER BY CASE level WHEN 'confirmed_in_code' THEN 3 WHEN 'cited_in_doc' THEN 2 WHEN 'name_only' THEN 1 ELSE 0 END DESC,
        file_path ASC, line ASC
    `).all();
    return rows.filter(
      (r) => String(r.origin || '').trim().toLowerCase() === fromLow
        && String(r.target || '').trim().toLowerCase() === toLow,
    );
  }

  saveLinkSearchSummary(summary = {}) {
    const now = summary.ranAt || new Date().toISOString();
    this.prepareCached(`
      INSERT INTO link_search_runs (
        run_kind, project_name, projects_scanned, files_read, files_cached,
        skipped_large, skipped_dirs, skipped_links, errors, duration_ms, full_rescan,
        portfolio_signature, ran_at
      ) VALUES ('summary', '__portfolio__', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(run_kind, project_name) DO UPDATE SET
        projects_scanned = excluded.projects_scanned,
        files_read = excluded.files_read,
        files_cached = excluded.files_cached,
        skipped_large = excluded.skipped_large,
        skipped_dirs = excluded.skipped_dirs,
        skipped_links = excluded.skipped_links,
        errors = excluded.errors,
        duration_ms = excluded.duration_ms,
        full_rescan = excluded.full_rescan,
        portfolio_signature = COALESCE(excluded.portfolio_signature, link_search_runs.portfolio_signature),
        ran_at = excluded.ran_at
    `).run(
      summary.projectsScanned ?? 0,
      summary.filesRead ?? 0,
      summary.filesCached ?? 0,
      summary.skippedLarge ?? 0,
      summary.skippedDirs ?? 0,
      summary.skippedLinks ?? 0,
      summary.errors ?? 0,
      summary.durationMs ?? 0,
      summary.fullRescan ? 1 : 0,
      summary.portfolioSignature || null,
      now
    );
  }

  getLastLinkSearchSummary() {
    const sum = this.prepareCached(
      "SELECT * FROM link_search_runs WHERE run_kind = 'summary' AND project_name = '__portfolio__'"
    ).get();
    const perProject = this.prepareCached(`
      SELECT project_name AS project, files_read AS filesRead, files_cached AS filesCached,
             skipped_large AS skippedLarge, skipped_dirs AS skippedDirs, skipped_links AS skippedLinks,
             errors, duration_ms AS durationMs, ran_at AS ranAt
      FROM link_search_runs
      WHERE run_kind = 'project'
      ORDER BY project_name ASC
    `).all();
    if (!sum && perProject.length === 0) return null;
    if (sum) {
      return {
        ranAt: sum.ran_at,
        projectsScanned: sum.projects_scanned,
        filesRead: sum.files_read,
        filesCached: sum.files_cached,
        skippedLarge: sum.skipped_large,
        skippedDirs: sum.skipped_dirs,
        skippedLinks: sum.skipped_links,
        errors: sum.errors,
        durationMs: sum.duration_ms,
        fullRescan: Boolean(sum.full_rescan),
        portfolioSignature: sum.portfolio_signature || null,
        perProject,
      };
    }
    return {
      ranAt: perProject[0].ranAt,
      projectsScanned: perProject.length,
      filesRead: perProject.reduce((s, r) => s + r.filesRead, 0),
      filesCached: perProject.reduce((s, r) => s + r.filesCached, 0),
      skippedLarge: perProject.reduce((s, r) => s + r.skippedLarge, 0),
      skippedDirs: perProject.reduce((s, r) => s + r.skippedDirs, 0),
      skippedLinks: perProject.reduce((s, r) => s + r.skippedLinks, 0),
      errors: perProject.reduce((s, r) => s + r.errors, 0),
      durationMs: +perProject.reduce((s, r) => s + r.durationMs, 0).toFixed(2),
      fullRescan: false,
      portfolioSignature: null,
      perProject,
    };
  }

  // Remove apenas tabelas derivadas de projetos ausentes; NUNCA toca marcas, log ou preferencias do usuario.
  purgeRemovedLinkProjects(activeNames = []) {
    const names = [...new Set((activeNames || []).filter(Boolean))];
    this._inTransaction(() => {
      if (names.length === 0) {
        this.db.exec('DELETE FROM link_evidence');
        this.db.exec('DELETE FROM link_search_files');
        this.db.exec("DELETE FROM link_search_runs WHERE run_kind = 'project'");
        return;
      }
      const placeholders = names.map(() => '?').join(',');
      this.db.prepare(
        `DELETE FROM link_evidence WHERE origin_project NOT IN (${placeholders}) OR target_project NOT IN (${placeholders})`
      ).run(...names, ...names);
      this.db.prepare(`DELETE FROM link_search_files WHERE project_name NOT IN (${placeholders})`).run(...names);
      this.db.prepare(
        `DELETE FROM link_search_runs WHERE run_kind = 'project' AND project_name NOT IN (${placeholders})`
      ).run(...names);
    });
  }

  getLinkSearchRepo() {
    return {
      getPortfolioSignature: () => this.getPortfolioSignature(),
      setPortfolioSignature: (sig) => this.setPortfolioSignature(sig),
      getCachedFiles: (name) => this.getCachedFiles(name),
      getProjectEvidence: (name) => this.getProjectEvidence(name),
      getProjectRemotes: (name) => this.getProjectRemotes(name),
      saveProjectSearch: (name, payload) => this.saveProjectSearch(name, payload),
      saveProjectRun: (name, payload) => this.saveProjectRun(name, payload),
      saveRemoteEvidence: (list) => this.saveRemoteEvidence(list),
      getAllEvidence: () => this.getAllLinkEvidence(),
      purgeRemovedProjects: (names) => this.purgeRemovedLinkProjects(names),
      saveSearchSummary: (summary) => this.saveLinkSearchSummary(summary),
    };
  }

  rejectLinkSuggestion({ from, to, level, reason = '' }) {
    const now = new Date().toISOString();
    const fromKey = String(from || '').trim().toLowerCase();
    const toKey = String(to || '').trim().toLowerCase();
    const cleanReason = String(reason || '').trim();
    this._inTransaction(() => {
      this.prepareCached(`
        INSERT INTO link_suggestion_marks (mark_type, from_key, to_key, from_project, to_project, rejected_level, reason, created_at)
        VALUES ('rejected', ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(mark_type, from_key, to_key) DO UPDATE SET
          from_project = excluded.from_project,
          to_project = excluded.to_project,
          rejected_level = excluded.rejected_level,
          reason = excluded.reason,
          created_at = excluded.created_at
      `).run(fromKey, toKey, from, to, level, cleanReason, now);

      this.prepareCached(`
        INSERT INTO link_suggestion_log (decision, from_project, to_project, level, reason, created_at)
        VALUES ('rejected', ?, ?, ?, ?, ?)
      `).run(from, to, level, cleanReason, now);
    });
  }

  reopenLinkSuggestion({ from, to, level = null }) {
    const now = new Date().toISOString();
    const fromKey = String(from || '').trim().toLowerCase();
    const toKey = String(to || '').trim().toLowerCase();
    return this._inTransaction(() => {
      const existing = this.prepareCached(
        "SELECT from_project, to_project, rejected_level FROM link_suggestion_marks WHERE mark_type = 'rejected' AND from_key = ? AND to_key = ?"
      ).get(fromKey, toKey);
      if (!existing) return { reopened: false };

      this.prepareCached(
        "DELETE FROM link_suggestion_marks WHERE mark_type = 'rejected' AND from_key = ? AND to_key = ?"
      ).run(fromKey, toKey);

      this.prepareCached(`
        INSERT INTO link_suggestion_log (decision, from_project, to_project, level, reason, created_at)
        VALUES ('reopened', ?, ?, ?, '', ?)
      `).run(existing.from_project || from, existing.to_project || to, level || existing.rejected_level || 'name_only', now);

      return { reopened: true };
    });
  }

  getRejectedLinkSuggestions() {
    return this.prepareCached(`
      SELECT from_project AS "from", to_project AS "to", rejected_level AS level, reason, created_at
      FROM link_suggestion_marks
      WHERE mark_type = 'rejected'
      ORDER BY created_at DESC
    `).all();
  }

  silenceLinkTarget(projectName) {
    const now = new Date().toISOString();
    const clean = String(projectName || '').trim();
    const toKey = clean.toLowerCase();
    this.prepareCached(`
      INSERT INTO link_suggestion_marks (mark_type, from_key, to_key, from_project, to_project, rejected_level, reason, created_at)
      VALUES ('silenced', '', ?, '', ?, NULL, '', ?)
      ON CONFLICT(mark_type, from_key, to_key) DO UPDATE SET
        to_project = excluded.to_project,
        created_at = excluded.created_at
    `).run(toKey, clean, now);
  }

  unsilenceLinkTarget(projectName) {
    const toKey = String(projectName || '').trim().toLowerCase();
    const info = this.prepareCached(
      "DELETE FROM link_suggestion_marks WHERE mark_type = 'silenced' AND from_key = '' AND to_key = ?"
    ).run(toKey);
    return { unsilenced: info.changes > 0 };
  }

  getSilencedLinkTargets() {
    return this.prepareCached(`
      SELECT to_project AS project, created_at
      FROM link_suggestion_marks
      WHERE mark_type = 'silenced'
      ORDER BY created_at DESC
    `).all();
  }

  getLinkPref(key, defaultValue = null) {
    const row = this.prepareCached('SELECT value_json FROM link_prefs WHERE key = ?').get(key);
    if (!row) return defaultValue;
    try {
      return JSON.parse(row.value_json);
    } catch {
      return defaultValue;
    }
  }

  setLinkPref(key, value) {
    const now = new Date().toISOString();
    this.prepareCached(`
      INSERT INTO link_prefs (key, value_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value_json = excluded.value_json,
        updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), now);
    return value;
  }

  getAllLinkPrefs() {
    const prefs = { show_name_mentions: false };
    const rows = this.prepareCached('SELECT key, value_json FROM link_prefs').all();
    for (const r of rows) {
      try {
        prefs[r.key] = JSON.parse(r.value_json);
      } catch {}
    }
    return prefs;
  }

  appendLinkSuggestionLog({ decision, from, to, level, reason = '', createdAt = new Date().toISOString() }) {
    this.prepareCached(`
      INSERT INTO link_suggestion_log (decision, from_project, to_project, level, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(decision, from, to, level, String(reason || ''), createdAt);
  }

  getLinkSuggestionAcceptanceRates() {
    const rows = this.prepareCached(
      'SELECT decision, from_project, to_project, level FROM link_suggestion_log ORDER BY id ASC'
    ).all();
    const latestByPair = new Map();
    for (const r of rows) {
      const pairKey = `${String(r.from_project || '').toLowerCase()}\0${String(r.to_project || '').toLowerCase()}`;
      latestByPair.set(pairKey, r);
    }
    const byLevel = {
      confirmed_in_code: { accepted: 0, rejected: 0, decided: 0 },
      cited_in_doc: { accepted: 0, rejected: 0, decided: 0 },
      name_only: { accepted: 0, rejected: 0, decided: 0 },
    };
    for (const r of latestByPair.values()) {
      const bucket = byLevel[r.level];
      if (!bucket) continue;
      if (r.decision === 'accepted') {
        bucket.accepted++;
        bucket.decided++;
      } else if (r.decision === 'rejected') {
        bucket.rejected++;
        bucket.decided++;
      }
    }
    return { byLevel, totalEvents: rows.length };
  }
}
