import fs from 'fs';
import path from 'path';
import { pendingDecisionAt, actionFingerprint } from './actions.js';
import { countCommitDays } from './timeline.js';
import { computeHealthStatus, computeSddMaturityScore } from './evaluator.js';
import { readProductionControl, mapToLegacy, computeProductionMetrics } from './production.js';
import { getWorktreesForRepo, getWorktreeDetails, getMainHead, getBranchWork, readHeadBranch, worktreePathKey, getDaysSinceLastActivity } from './worktrees.js';
import { buildCatalog, linkSpecs, readBranchContext } from './spec-links.js';
import { GitBudget, gitSync } from './git-run.js';
import { fileURLToPath } from 'url';
import { resolveDefaultBaseDirs, normalizeProjectPath } from './paths.js';
import { assignProjectNames } from './project-names.js';

export const PANEL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SPECS_MASTER_CANDIDATES = ['docs/specs/SPECS.md', 'SPECS.md', 'docs/SPECS.md'];

function gitCommonDirForPath(projectPath) {
  const dotGit = path.join(projectPath, '.git');
  try {
    if (fs.statSync(dotGit).isDirectory()) return path.resolve(dotGit).toLowerCase();
    const pointer = fs.readFileSync(dotGit, 'utf8').trim().match(/^gitdir:\s*(.+)$/i)?.[1];
    if (!pointer) return null;
    const gitDir = path.resolve(projectPath, pointer);
    const commonFile = path.join(gitDir, 'commondir');
    const common = fs.existsSync(commonFile) ? fs.readFileSync(commonFile, 'utf8').trim() : gitDir;
    return path.resolve(gitDir, common).toLowerCase();
  } catch {
    return null;
  }
}

function pipelineStage(p) {
  if (p.alexandre_pending_count > 0) {
    return 'validation'; // 3. Aguardando validação / deliberação do Alexandre
  }
  if ((p.done_specs > 0 || (p.total_specs > 0 && p.pending_specs === 0)) && p.pending_specs === 0) {
    return 'stable'; // 4. Pronto / Publicado / Estável
  }
  if (
    (p.changes_7d > 0) ||
    (p.days_since_last_change !== undefined && p.days_since_last_change <= 7 && (p.pending_specs > 0 || p.changes_30d > 0)) ||
    (p.current_phase && /WIP|Execução|Andamento|Fase|Spec|F0/i.test(p.current_phase))
  ) {
    if (p.total_specs === 0 && !p.last_tag && (p.changes_total || 0) < 15) {
      return 'planning';
    }
    return 'active'; // 2. Em desenvolvimento ativo
  }
  if (p.days_since_last_change !== undefined && p.days_since_last_change > 30) {
    return 'idle'; // 5. Em espera / Hibernando
  }
  if ((p.total_specs > 0 && (p.done_specs || 0) === 0) || (p.total_specs === 0 && !p.last_tag)) {
    return 'planning'; // 1. Planejamento / Rascunho / Sem release
  }
  return 'idle'; // Em espera / Hibernando
}

// Pendencias abertas e o que depende delas (saude, maturidade, estagio). A aplicacao da varredura (SPEC-0025)
// refaz com as marcacoes atuais: o que o usuario marcou durante a leitura nao se perde.
export function finalizeRecord(record, openActions) {
  record.alexandre_pending_count = openActions;
  const health = computeHealthStatus(record);
  record.health_status = health.status;
  record.health_reason = health.reason;
  record.sdd_score = computeSddMaturityScore(record).score;
  record.pipeline_stage = pipelineStage(record);
  return record;
}

export class ProjectScanner {
  // baseDir: uma pasta fixa (testes, medicao). Sem ela, valem as pastas configuradas (SPEC-0022).
  constructor(db, baseDir = null, opts = {}) {
    this.db = db;
    this.baseDir = baseDir;
    this.fixedBaseDirs = opts.baseDirs; // ja resolvidas por quem chamou (varredura em outra linha de execucao)
    this.baseDirOpts = opts.baseDirOpts;
    this.nowIso = opts.now || (() => new Date().toISOString()); // relogio injetavel (testes deterministicos)
    this.fixedNow = opts.now; // a varredura em outra linha de execucao (SPEC-0025) recebe o valor, nao a funcao
    // SPEC-0025 (FR-005): limite de git por projeto e comando injetavel (testes).
    this.gitTimeoutMs = opts.gitTimeoutMs;
    this.gitCommand = opts.gitCommand;
    this.budgets = new Map(); // nome -> GitBudget da varredura atual
    this.failures = []; // [{ name, reason }] da varredura atual
  }

  // Situacao das pastas base: ativas, ausentes, recusadas e de onde vieram.
  baseDirState() {
    const fixed = this.fixedBaseDirs || (this.baseDir ? [this.baseDir] : null);
    if (fixed) return { source: 'fixed', effective: fixed, configured: [], missing: [], invalid: [], invalidExternal: [], fallbackRejected: null };
    return resolveDefaultBaseDirs(process.env, PANEL_ROOT, { ...this.baseDirOpts, savedDirs: this.db.getBaseDirs() });
  }

  activeBaseDirs() {
    return this.baseDirState().effective;
  }

  newBudget() {
    return new GitBudget(this.gitTimeoutMs, this.gitCommand);
  }

  failed(name, reason) {
    console.error(`Erro ao escanear projeto ${name}: ${reason}`);
    if (!this.failures.some(f => f.name === name)) this.failures.push({ name, reason });
  }

  safeGit(args, cwd) {
    return gitSync(args, cwd, this.budget || this.newBudget()) || '';
  }

  scanSingleProject(projectPath, label, isCustom = false) {
    const baseName = label || path.basename(projectPath);
    const [entry] = assignProjectNames([{ path: projectPath, baseName, baseDir: path.dirname(projectPath) }], this.db.getProjectNames(), { rebind: false });
    this.db.saveProjectNames([entry]);
    return this.scanCanonicalProject({
      name: entry.name,
      path: projectPath,
      worktrees: [],
      isCustom
    });
  }

  scanAll() {
    this.budgets = new Map();
    this.failures = [];
    const found = []; // projetos principais: { name (da pasta), path, baseDir, worktrees, isCustom }
    const candidateWorktrees = []; // worktrees que ainda precisam de pai

    // 1. Ler todas as subpastas de cada pasta base
    for (const baseDir of this.activeBaseDirs()) {
      if (!fs.existsSync(baseDir)) continue;
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
        if (entry.name === 'ProjectsDashboard') continue;

        const pPath = path.join(baseDir, entry.name);
        const gitPath = path.join(pPath, '.git');
        const isWorktree = fs.existsSync(gitPath) && !fs.statSync(gitPath).isDirectory();

        if (isWorktree) {
          candidateWorktrees.push({ name: entry.name, path: pPath, baseDir, gitCommonDir: gitCommonDirForPath(pPath) });
        } else {
          found.push({ name: entry.name, path: pPath, baseDir, worktrees: [], isCustom: false });
        }
      }
    }

    // 2. Associar pelo diretório Git comum (vale entre pastas base), sem inferir vínculo pelo nome.
    const projectByGitDir = new Map();
    for (const project of found) {
      const common = gitCommonDirForPath(project.path);
      if (common) projectByGitDir.set(common, project);
    }
    for (const wt of candidateWorktrees) {
      const parent = projectByGitDir.get(wt.gitCommonDir);
      if (parent) parent.worktrees.push({ name: wt.name, path: wt.path, gitCommonDir: wt.gitCommonDir });
      else found.push({ name: wt.name, path: wt.path, baseDir: wt.baseDir, worktrees: [] });
    }

    // 3. Pastas sem Git com padrão <NomePrincipal>-<sufixo> são avisos de pasta sobrando, só dentro da mesma base.
    const mainProjects = [...found];
    for (const p of found) {
      if (fs.existsSync(path.join(p.path, '.git'))) continue;
      const parent = mainProjects
        .filter(c => c !== p && c.baseDir === p.baseDir && (p.name.startsWith(`${c.name}-`) || p.name.startsWith(`${c.name}_`)))
        .sort((a, b) => b.name.length - a.name.length)[0];
      if (parent) {
        parent.worktrees.push({ name: p.name, path: p.path, type: 'leftover' });
        mainProjects.splice(mainProjects.indexOf(p), 1);
      }
    }

    // 4. Incorporar caminhos registrados à mão
    const listed = new Set(mainProjects.flatMap(p => [p.path, ...p.worktrees.map(w => w.path)]).map(normalizeProjectPath));
    for (const cp of this.db.getMonitoredPaths()) {
      if (!fs.existsSync(cp.path) || listed.has(normalizeProjectPath(cp.path))) continue;
      const common = gitCommonDirForPath(cp.path);
      // AC-1: pasta monitorada que e paralela de um projeto ja listado fica dentro dele.
      if (common && projectByGitDir.has(common)) continue;
      listed.add(normalizeProjectPath(cp.path));
      mainProjects.push({ name: cp.label || path.basename(cp.path), path: cp.path, baseDir: path.dirname(cp.path), worktrees: [], isCustom: true });
    }

    // 5. Nome de cada projeto preso ao caminho (SPEC-0022), decidido com a varredura inteira na mão.
    const names = assignProjectNames(
      mainProjects.map(p => ({ path: p.path, baseName: p.name, baseDir: p.baseDir })), this.db.getProjectNames());
    this.db.saveProjectNames(names);
    mainProjects.forEach((p, i) => { p.name = names[i].name; });

    // Limpar projetos legados no SQLite que não existem fisicamente ou eram worktrees
    const canonicalNames = mainProjects.map(p => p.name);
    this.db.purgeNonExistentProjects(canonicalNames);

    // 6. Escanear cada projeto principal consolidado
    const results = [];
    for (const projectDef of mainProjects) {
      const info = this.scanCanonicalProject(projectDef);
      if (info) results.push(info);
    }

    try {
      this.db.saveDailySnapshot(this.nowIso());
    } catch (e) {
      console.error('Erro ao salvar snapshot diario:', e.message);
    }

    return results;
  }

  enrichWorktrees() {
    this.enrichmentQueue = (this.enrichmentQueue || Promise.resolve()).catch(() => {}).then(async () => {
      if (!this.db.db) return;
      for (const project of this.db.getAllProjects()) {
        await new Promise(resolve => setImmediate(resolve)); // devolve a vez ao servidor entre projetos
        if (!this.db.db) return;
        if (!project.has_git) continue;
        try {
          await this.enrichProject(project);
        } catch (err) {
          this.failed(project.name, err.message); // um projeto nao derruba o detalhamento dos outros
        }
      }
    });
    return this.enrichmentQueue;
  }

  // Dados de cada pasta de trabalho (principal e paralelas). So leitura nos projetos monitorados.
  async enrichProject(project) {
    const branch = readHeadBranch(project.path);
    const onMain = !branch || /^(main|master)$/.test(branch);
    const parallels = project.worktrees.filter(w => w.type === 'worktree' && w.head);
    const budget = this.budgets.get(project.name) || this.newBudget();
    if (budget.expired) return;
    const mainHead = parallels.length || !onMain ? await getMainHead(project.path, budget) : null;
    if (!this.db.db) return;
    const known = this.db.getKnownSpecs(project.name);

    const work = !onMain && mainHead ? await getBranchWork(project.path, mainHead, 'HEAD', budget) : null;
    if (!this.db.db) return;
    const mainSpecs = linkSpecs({
      catalog: buildCatalog(project.path, known),
      branch: branch || '',
      ...(work || {}),
      context: readBranchContext(project.path, branch)
    });

    const updates = [];
    for (const worktree of parallels) {
      if (!mainHead) break;
      if (worktree.comparison_head === mainHead && worktree.ahead !== null && worktree.last_commit_hash && worktree.specs_json !== null) continue;
      const details = await getWorktreeDetails(worktree, mainHead, budget);
      if (!this.db.db) return;
      if (!details) continue;
      const own = details.ahead > 0 ? await getBranchWork(worktree.path, mainHead, worktree.head, budget) : null;
      if (!this.db.db) return;
      const specs = linkSpecs({
        catalog: buildCatalog(worktree.path, known),
        branch: worktree.branch,
        ...(own || {}),
        context: readBranchContext(worktree.path, worktree.branch)
      });
      updates.push([worktree, { ...details, specs }]);
    }

    // Tudo do projeto entra junto; se o git estourou no meio, nada entra.
    if (budget.expired) return this.failed(project.name, budget.reason);
    this.db.setMainFolder(project.name, branch, mainSpecs);
    for (const [worktree, details] of updates) this.db.updateWorktreeDetails(project.name, worktree, details);
  }

  scanCanonicalProject(projectDef) {
    try {
      const { name, path: projectPath, worktrees = [], isCustom = false } = projectDef;
      const budget = this.newBudget();
      this.budgets.set(name, budget);
      this.budget = budget;
      const gitPath = path.join(projectPath, '.git');
      const hasGit = fs.existsSync(gitPath);

      // Enriquecer worktrees com dados do git worktree list.
      // A lista do Git também inclui pastas fora da base e pastas apagadas.
      let enrichedWorktrees = [];
      const hasWorktrees = worktrees.length > 0 || (hasGit && fs.existsSync(path.join(gitPath, 'worktrees')));

      if (hasGit && hasWorktrees) {
        const wtList = getWorktreesForRepo(projectPath, this.db.getWorktreeCache(name), budget);
        // O primeiro worktree é o principal; os demais são as pastas de trabalho
        const otherWorktrees = wtList.filter(w => w.type !== 'main');

        // Enriquecer worktrees já descobertas com dados do git worktree list
        enrichedWorktrees = worktrees.map(wt => {
          const enriched = wtList.find(w => worktreePathKey(w.path) === worktreePathKey(wt.path));
          const data = enriched || {
            path: wt.path,
            branch: wt.branch || 'unknown',
            type: wt.type || 'worktree',
            ahead: null, behind: null,
            lastCommit: null, lastCommitAuthor: null, lastCommitDate: null,
            uncommittedCount: wt.uncommittedCount || 0,
            prunable: wt.prunable, locked: wt.locked, head: null
          };

          // Days since last activity
          const daysSinceActivity = getDaysSinceLastActivity({
            lastCommitDate: data.lastCommitDate,
            uncommittedCount: data.uncommittedCount
          });

          // Get creator from branch prefix (omni/, claude/, agy/, alex/)
          let creator = 'unknown';
          if (data.branch) {
            const prefixMatch = data.branch.match(/^(omni|claude|agy|codex|alex)[-\/]/);
            if (prefixMatch) creator = prefixMatch[1];
          }

          return {
            name: path.basename(data.path),
            path: data.path,
            branch: data.branch || 'unknown',
            type: data.type || 'worktree',
            ahead: data.ahead ?? null,
            behind: data.behind ?? null,
            lastCommit: data.lastCommit,
            lastCommitAuthor: data.lastCommitAuthor,
            lastCommitDate: data.lastCommitDate,
            uncommitted_count: data.uncommittedCount || 0,
            last_modified: data.lastCommitDate || null,
            specs: data.specs ?? null,
            changes_key: data.changes_key || null,
            changed_files: data.changed_files || null,
            dirty_files: data.dirty_files || [],
            only_specs: [],
            integration: data.integration || 'unknown',
            comparison_head: data.comparison_head || null,
            status_hash: data.status_hash || null,
            days_since_activity: daysSinceActivity,
            creator,
            prunable: data.prunable,
            locked: data.locked,
            head: data.head
          };
        });

        // Adicionar worktrees do git que ainda não estavam na lista (fora da pasta base)
        const existingPaths = new Set(enrichedWorktrees.map(w => worktreePathKey(w.path)));
        for (const wt of otherWorktrees) {
          if (!existingPaths.has(worktreePathKey(wt.path))) {
            const daysSinceActivity = getDaysSinceLastActivity({
              lastCommitDate: wt.lastCommitDate,
              uncommittedCount: wt.uncommittedCount
            });

            let creator = 'unknown';
            if (wt.branch) {
              const prefixMatch = wt.branch.match(/^(omni|claude|agy|codex|alex)[-\/]/);
              if (prefixMatch) creator = prefixMatch[1];
            }

            enrichedWorktrees.push({
              name: path.basename(wt.path),
              path: wt.path,
              branch: wt.branch || 'unknown',
              type: wt.type || 'worktree',
              ahead: wt.ahead ?? null,
              behind: wt.behind ?? null,
              lastCommit: wt.lastCommit,
              lastCommitAuthor: wt.lastCommitAuthor,
              lastCommitDate: wt.lastCommitDate,
              uncommitted_count: wt.uncommittedCount || 0,
              last_modified: wt.lastCommitDate || null,
              specs: wt.specs ?? null,
              changes_key: wt.changes_key || null,
              changed_files: wt.changed_files || null,
              dirty_files: wt.dirty_files || [],
              only_specs: [],
              integration: wt.integration || 'unknown',
              comparison_head: wt.comparison_head || null,
              status_hash: wt.status_hash || null,
              days_since_activity: daysSinceActivity,
              creator,
              prunable: wt.prunable,
              locked: wt.locked,
              head: wt.head
            });
          }
        }
      } else {
        // Sem worktrees ou sem git: preserva worktrees antigas sem enriquecimento
        enrichedWorktrees = worktrees.map(wt => ({
          name: wt.name,
          path: wt.path,
          branch: wt.branch || 'worktree',
          type: wt.type || 'worktree',
          ahead: null,
          behind: null,
          lastCommit: null,
          lastCommitAuthor: null,
          lastCommitDate: null,
          uncommitted_count: wt.uncommittedCount || 0,
          last_modified: new Date().toISOString(),
          specs: [],
          integration: 'unknown',
          days_since_activity: null,
          creator: 'unknown',
          prunable: false,
          locked: false
        }));
      }

      // Detecção de Stack Tecnológica
      const stack = this.detectStack(projectPath);

      // Metadados do AGENT_CONTEXT.md
      const agentContext = this.extractAgentContext(projectPath);

      // Governança Documental (Doc Health)
      const docHealth = this.extractDocHealth(projectPath);

      // Extrair comandos úteis (build, test, run)
      const commands = this.extractCommands(projectPath);

      // Extrair propósito (AGENT_CONTEXT -> README -> Package -> Csproj)
      let { purpose, purposeSource } = this.extractPurpose(projectPath, agentContext);
      if ((!purpose || purpose === 'Propósito não documentado') && worktrees.length > 0) {
        for (const wt of worktrees) {
          const wtPurpose = this.extractPurpose(wt.path);
          if (wtPurpose.purpose && wtPurpose.purpose !== 'Propósito não documentado') {
            purpose = wtPurpose.purpose;
            purposeSource = `${wtPurpose.purposeSource} (${wt.name})`;
            break;
          }
        }
      }

      // Extrair métricas Git a partir do projeto principal (evita duplicação!)
      const recentCommits = hasGit ? this.extractRecentCommits(projectPath, 5) : [];
      const gitMetrics = hasGit ? this.extractGitMetrics(projectPath, recentCommits) : this.extractFsMetrics(projectPath);
      const mainTreeStatus = hasGit ? this.checkWorkingTreeStatus(projectPath) : { is_clean: true, uncommitted_count: 0 };
      const worktreeDirtyCount = enrichedWorktrees.reduce((sum, w) => sum + (w.uncommitted_count || 0), 0);
      // SPEC-0017: commits por dia (fuso de Sao Paulo) das ultimas 26 semanas, tirados da mesma leitura do historico que ja
      // calcula os commits em 30 dias (sem outro processo git). Um commit por hash; worktrees dividem o repositorio e
      // entram quando integradas ao historico principal (FR-003, NFR-001).
      const dailyCommits = gitMetrics.daily_commits || {};

      // Status da Árvore de Trabalho (Clean vs Dirty)
      const treeStatus = mainTreeStatus;

      // Consolidar specs e ações do Alexandre do principal e de todas as worktrees
      const allPathsToScan = [
        { path: projectPath, label: 'Principal' },
        ...enrichedWorktrees.filter(w => w.type === 'worktree').map(w => ({ path: w.path, label: w.name, worktree: w }))
      ];
      const legacy = this.consolidateSpecsAndActions(allPathsToScan, name);
      let { specs, specsMetrics } = legacy;
      // Decisoes pendentes nao estao no control.json: sempre da leitura atual. SPEC-0015: uma por impressao digital
      // (mesmo texto em duas worktrees vira um item so) e "nao e pendencia" fica fora da contagem.
      const alexandreActions = [];
      const seenFp = new Set();
      for (const a of legacy.alexandreActions) {
        a.fingerprint = actionFingerprint(name, a);
        if (seenFp.has(a.fingerprint)) continue;
        seenFp.add(a.fingerprint);
        alexandreActions.push(a);
      }
      const dismissedFp = this.db.getDismissedFingerprints(name);
      const openActionsCount = alexandreActions.filter(a => !dismissedFp.has(a.fingerprint)).length;

      // Controle de producao v2 (SPEC-0007): principal primeiro, worktree so como fallback (D-006). Aceito
      // (valido ou valido com alertas) vence o SPECS.md (FR-012); rejeitado/ausente: caminho da spec 006 intacto.
      const production = this.resolveProduction(projectPath, worktrees);
      const accepted = production.prod.status === 'valid' || production.prod.status === 'valid_with_alerts';
      if (accepted) {
        const mapped = mapToLegacy(production.prod.control);
        specs = mapped.specs.map(s => ({ ...s, source_worktree: production.sourceWorktree }));
        specsMetrics = mapped.specsMetrics;
      }
      const specsSource = accepted
        ? (production.sourceWorktree ? 'production_v2_worktree' : 'production_v2')
        : (this.hasSpecsMaster(allPathsToScan) ? 'specs_md' : 'none');

      const totalSpecs = specsMetrics?.total_specs || specs.length;
      const doneSpecs = specsMetrics?.finalizadas?.quantidade !== undefined ? specsMetrics.finalizadas.quantidade : specs.filter(s => s.status === 'done').length;
      const pendingSpecs = Math.max(0, totalSpecs - doneSpecs);

      const totalPoints = specsMetrics?.total_pontos || specs.reduce((acc, s) => acc + (s.weight || 1), 0);
      const donePoints = specsMetrics?.finalizadas?.pontos !== undefined ? specsMetrics.finalizadas.pontos : specs.filter(s => s.status === 'done').reduce((acc, s) => acc + (s.weight || 1), 0);
      const pendingPoints = Math.max(0, totalPoints - donePoints);

      const prodMetrics = accepted ? (production.prod.metrics || computeProductionMetrics(production.prod.control, production.prod.events, production.prod.baseline, { now: this.nowIso(), issues: production.prod.issues, eventStats: production.prod.eventStats })) : null;
      if (accepted) production.prod.metrics = prodMetrics;
      const divergenceAlerts = this.detectDivergences(projectPath, agentContext, production, treeStatus, enrichedWorktrees, gitMetrics, hasGit);

      const projectRecord = {
        name,
        path: projectPath,
        type: 'main',
        purpose: purpose || 'Propósito não documentado',
        purpose_source: purposeSource,
        has_git: hasGit,
        created_local: gitMetrics.created_local,
        created_github: gitMetrics.created_github,
        github_url: gitMetrics.github_url,
        changes_24h: gitMetrics.changes_24h,
        changes_7d: gitMetrics.changes_7d,
        changes_30d: gitMetrics.changes_30d,
        changes_total: gitMetrics.changes_total,
        max_inactive_days: gitMetrics.max_inactive_days,
        days_since_last_change: gitMetrics.days_since_last_change,
        last_commit_date: gitMetrics.last_commit_date,
        last_commit_message: gitMetrics.last_commit_message,
        last_tag: gitMetrics.last_tag || null,
        last_tag_date: gitMetrics.last_tag_date || null,
        last_agent: gitMetrics.last_agent || (recentCommits[0]?.agent) || null,
        stack,
        current_phase: agentContext.current_phase || null,
        next_action: agentContext.next_action || null,
        last_decision: agentContext.last_decision || null,
        worktree_clean: treeStatus.is_clean ? 1 : 0,
        uncommitted_count: treeStatus.uncommitted_count,
        worktree_dirty_count: worktreeDirtyCount,
        divergence_alerts: divergenceAlerts,
        doc_health: docHealth,
        commands,
        total_specs: totalSpecs,
        done_specs: doneSpecs,
        pending_specs: pendingSpecs,
        total_points: totalPoints,
        done_points: donePoints,
        pending_points: pendingPoints,
        specs_summary_json: specsMetrics ? JSON.stringify(specsMetrics) : null,
        alexandre_pending_count: openActionsCount,
        worktrees_count: enrichedWorktrees.filter(w => w.type === 'worktree').length,
        prod_status: production.prod.status,
        prod_blocked_points: prodMetrics?.blockers?.blocked_points || 0,
        prod_awaiting_alexandre_points: prodMetrics?.blockers?.awaiting_alexandre_points || 0,
        is_custom: isCustom
      };

      // Avaliação de Saúde e Maturidade SDD
      finalizeRecord(projectRecord, openActionsCount);

      // SPEC-0020: verifica se production-control.json tem alteracao nao commitada apenas quando declara ligacoes.
      if (accepted && Array.isArray(production.prod.control?.external_dependencies) && production.prod.control.external_dependencies.length > 0 && hasGit && !production.sourceWorktree) {
        const dirtyOut = this.safeGit(['status', '--porcelain', '--', 'docs/production/production-control.json'], projectPath);
        production.prod.links_dirty = Boolean(dirtyOut && dirtyOut.trim().length > 0);
      } else {
        production.prod.links_dirty = false;
      }

      // Leitura incompleta nunca vira dado: o projeto mantem o que ja tinha.
      if (budget.expired) {
        this.failed(name, budget.reason);
        return null;
      }

      // Persistir no SQLite
      this.db.upsertProject(projectRecord);
      this.db.saveWorktrees(name, enrichedWorktrees);
      this.db.saveSpecs(name, specs);
      this.db.saveAlexandreActions(name, alexandreActions);
      this.persistProduction(name, production, specsSource);
      this.db.saveRecentCommits(name, recentCommits);
      this.db.saveDailyCommits(name, dailyCommits);
      this.db.updateFtsIndex(name, projectRecord.purpose, specs, alexandreActions, enrichedWorktrees);

      return {
        ...projectRecord,
        worktrees: enrichedWorktrees,
        recent_commits: recentCommits,
        specs
      };
    } catch (err) {
      this.failed(projectDef.name, err.message);
      return null;
    } finally {
      this.budget = null;
    }
  }

  // Le (somente leitura) o controle v2: o checkout principal primeiro; so se ele NAO tiver
  // docs/production/production-control.json, a primeira worktree (ordem de nome) que tiver. Nunca mescla (D-006).
  resolveProduction(projectPath, worktrees = []) {
    const main = readProductionControl(projectPath);
    if (main.found) return { prod: main, sourceWorktree: null };
    const sorted = [...worktrees].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    for (const wt of sorted) {
      const r = readProductionControl(wt.path);
      if (r.found) return { prod: r, sourceWorktree: wt.name };
    }
    return { prod: main, sourceWorktree: null };
  }

  hasSpecsMaster(paths) {
    for (const { path: p } of paths) {
      for (const rel of SPECS_MASTER_CANDIDATES) {
        try { if (fs.existsSync(path.join(p, rel))) return true; } catch (e) { /* ilegivel: ignora */ }
      }
    }
    return false;
  }

  // Persiste a importacao v2 sem nunca derrubar o projeto (NFR-003): falha vira log e o resto segue.
  persistProduction(name, production, specsSource) {
    try {
      const { prod, sourceWorktree } = production;
      if ((prod.status === 'valid' || prod.status === 'valid_with_alerts') && !prod.metrics) {
        prod.metrics = computeProductionMetrics(prod.control, prod.events, prod.baseline, { now: this.nowIso(), issues: prod.issues, eventStats: prod.eventStats });
      }
      this.db.replaceProductionImport(name, prod, { sourceKind: sourceWorktree ? 'production_v2_worktree' : 'production_v2' });
      this.db.setSpecsSource(name, specsSource);
    } catch (e) {
      console.error(`Erro ao gravar producao v2 de ${name}:`, e.message);
    }
  }

  detectDivergences(projectPath, agentContext, production, treeStatus, enrichedWorktrees, gitMetrics, hasGit) {
    const alerts = [];
    const prod = production?.prod;

    if (prod && prod.status === 'rejected') {
      alerts.push({
        code: 'PROD_REJECTED',
        severity: 'error',
        message: 'Controle docs/production v2 rejeitado por erro de schema'
      });
    }

    if (prod && prod.declared_updated_at && gitMetrics?.last_commit_date) {
      const declaredMs = Date.parse(prod.declared_updated_at);
      const commitMs = Date.parse(gitMetrics.last_commit_date);
      if (Number.isFinite(declaredMs) && Number.isFinite(commitMs) && (commitMs - declaredMs) > 3 * 86400 * 1000) {
        alerts.push({
          code: 'STALE_CONTROL',
          severity: 'warning',
          message: 'Commits recentes posteriores à última atualização do production-control.json'
        });
      }
    }

    const wtDirty = enrichedWorktrees.reduce((s, w) => s + (w.uncommitted_count || 0), 0);
    if (wtDirty > 0 && treeStatus.is_clean) {
      alerts.push({
        code: 'WORKTREE_DIRTY',
        severity: 'info',
        message: `Principal limpo, mas há ${wtDirty} alteração(ões) não commitada(s) em worktree`
      });
    }

    if (hasGit && agentContext?.current_phase) {
      const branchMatch = agentContext.current_phase.match(/branch\s+([a-zA-Z0-9_.\-\/]+)/i);
      if (branchMatch) {
        const citedBranch = branchMatch[1];
        const exists = this.safeGit(['branch', '--list', citedBranch], projectPath);
        if (!exists) {
          alerts.push({
            code: 'STALE_CONTEXT_BRANCH',
            severity: 'warning',
            message: `Contexto cita branch '${citedBranch}' que não existe mais localmente`
          });
        }
      }
    }

    return alerts;
  }

  computePipelineStage(p) {
    return pipelineStage(p);
  }

  extractCommands(projectPath) {
    const cmds = [];

    try {
      if (!fs.existsSync(projectPath)) return cmds;
      const files = fs.readdirSync(projectPath);

      // 1. Procurar em AGENTS.md
      const agentsPath = path.join(projectPath, 'AGENTS.md');
      if (fs.existsSync(agentsPath)) {
        try {
          const content = fs.readFileSync(agentsPath, 'utf8');
          const mkfileMatch = content.match(/mkfile\s+([a-zA-Z0-9_\-\.\/]+)?/i);
          if (mkfileMatch) {
            cmds.push(mkfileMatch[0].trim());
          }
          const testMatch = content.match(/(npm test|dotnet test|flutter test|pytest)/i);
          if (testMatch && !cmds.includes(testMatch[0].trim())) {
            cmds.push(testMatch[0].trim());
          }
        } catch (e) {}
      }

      // 2. Scripts dedicados na raiz
      if (files.includes('start.cmd') && !cmds.includes('start.cmd')) cmds.push('start.cmd');
      else if (files.includes('run.cmd') && !cmds.includes('run.cmd')) cmds.push('run.cmd');

      if (files.includes('build.cmd') && !cmds.includes('build.cmd')) cmds.push('build.cmd');

      // 3. Tecnologias canônicas
      if (!cmds.some(c => c.startsWith('mkfile') || c.startsWith('dotnet') || c.startsWith('npm'))) {
        if (files.some(f => f.endsWith('.dpr') || f.endsWith('.dpk'))) cmds.push('mkfile d');
        else if (files.some(f => f.endsWith('.sln') || f.endsWith('.slnx') || f.endsWith('.csproj'))) cmds.push('dotnet build');
        else if (files.includes('package.json')) cmds.push('npm test');
      }

      if (!cmds.some(c => c.includes('test'))) {
        if (files.includes('package.json') && !cmds.includes('npm test')) cmds.push('npm test');
        else if (files.some(f => f.endsWith('.sln') || f.endsWith('.csproj')) && !cmds.includes('dotnet test')) cmds.push('dotnet test');
      }
    } catch (e) {}

    return cmds;
  }

  detectStack(projectPath) {
    try {
      if (!fs.existsSync(projectPath)) return 'Indefinida';
      const files = fs.readdirSync(projectPath);

      // Delphi
      if (files.some(f => f.endsWith('.dpr') || f.endsWith('.dpk'))) {
        return 'Delphi (VCL/FMX)';
      }

      // Flutter
      if (files.includes('pubspec.yaml')) {
        try {
          const c = fs.readFileSync(path.join(projectPath, 'pubspec.yaml'), 'utf8');
          if (c.includes('flutter:')) return 'Flutter / Dart';
        } catch (e) {}
        return 'Dart';
      }

      // C# / .NET (reconhece .slnx, .sln, .csproj, subpasta backend)
      const hasDotNet = files.some(f => f.endsWith('.slnx') || f.endsWith('.sln') || f.endsWith('.csproj') || f === 'Directory.Build.props' || f.toLowerCase() === 'nuget.config') ||
        (fs.existsSync(path.join(projectPath, 'backend')) && fs.readdirSync(path.join(projectPath, 'backend')).some(f => f.endsWith('.sln') || f.endsWith('.slnx')));

      if (hasDotNet) {
        // Fullstack .NET + Frontend Web
        const hasFrontend = fs.existsSync(path.join(projectPath, 'frontend')) &&
          (fs.existsSync(path.join(projectPath, 'frontend', 'vite.config.ts')) || fs.existsSync(path.join(projectPath, 'frontend', 'package.json')));
        if (hasFrontend) {
          return '.NET / C# + Vite / React';
        }

        // WinUI 3 vs WPF vs .NET
        const hasWinUI = files.includes('Settings.XamlStyler') ||
          (fs.existsSync(path.join(projectPath, 'src')) && fs.readdirSync(path.join(projectPath, 'src')).some(f => f.endsWith('.xaml')));
        if (hasWinUI) {
          return 'C# / WinUI 3';
        }

        return 'C# / .NET';
      }

      // Node.js / TypeScript / Electron
      if (files.includes('package.json')) {
        try {
          const pkg = JSON.parse(fs.readFileSync(path.join(projectPath, 'package.json'), 'utf8'));
          const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
          if (deps['electron']) return 'Electron / Node.js';
          if (deps['typescript'] || files.includes('tsconfig.json')) return 'TypeScript / Node';
        } catch (e) {}
        return 'Node.js';
      }

      // Python
      if (files.includes('pyproject.toml') || files.includes('requirements.txt') || files.some(f => f.endsWith('.py'))) {
        return 'Python';
      }

      // Rust / Go / C++
      if (files.includes('Cargo.toml')) return 'Rust';
      if (files.includes('go.mod')) return 'Go';
      if (files.some(f => f.endsWith('.vcxproj') || f.endsWith('.cpp') || f.endsWith('.c'))) return 'C / C++';

      // Scripts PowerShell / Shell
      if (files.some(f => f.endsWith('.ps1') || f.endsWith('.cmd') || f.endsWith('.bat'))) {
        return 'PowerShell / Scripts';
      }

      return 'Utilitário';
    } catch (e) {
      return 'Indefinida';
    }
  }

  extractAgentContext(projectPath) {
    const context = {
      project: null,
      objective: null,
      current_phase: null,
      next_action: null,
      last_decision: null
    };

    const targetFile = path.join(projectPath, 'AGENT_CONTEXT.md');
    if (fs.existsSync(targetFile)) {
      try {
        const text = fs.readFileSync(targetFile, 'utf8');
        const projMatch = text.match(/PROJECT\s+([^\r\n]+)/i);
        if (projMatch) context.project = projMatch[1].trim();

        const objMatch = text.match(/OBJECTIVE\s+([^\r\n]+)/i);
        if (objMatch) context.objective = objMatch[1].trim();

        const phaseMatch = text.match(/CURRENT PHASE\s+([^\r\n]+)/i);
        if (phaseMatch) context.current_phase = phaseMatch[1].trim();

        const nextMatch = text.match(/NEXT ACTION\s+([^\r\n]+)/i);
        if (nextMatch) context.next_action = nextMatch[1].trim();

        const lastMatch = text.match(/LAST DECISION\s+([^\r\n]+)/i);
        if (lastMatch) context.last_decision = lastMatch[1].trim();
      } catch (e) {}
    } else {
      // Fallback: plano/STATUS.md ou STATUS.md
      const statusCandidates = ['plano/STATUS.md', 'STATUS.md'];
      for (const relStatus of statusCandidates) {
        const sPath = path.join(projectPath, relStatus);
        if (fs.existsSync(sPath)) {
          try {
            const sContent = fs.readFileSync(sPath, 'utf8');
            // Procurar ficha em andamento (🟦)
            const lines = sContent.split('\n');
            const inProgressLine = lines.find(l => l.includes('🟦') && l.includes('|'));
            if (inProgressLine) {
              const parts = inProgressLine.split('|').map(p => p.trim()).filter(p => p);
              if (parts.length >= 2) {
                const ficha = parts[0];
                const obs = parts[parts.length - 1] || '';
                context.current_phase = `Ficha em andamento: ${ficha}`;
                context.next_action = obs.slice(0, 150);
              }
            } else {
              // Se não houver em andamento, pegar a última aprovada (✅)
              const approvedLines = lines.filter(l => l.includes('✅') && l.includes('|'));
              if (approvedLines.length > 0) {
                const lastApproved = approvedLines[approvedLines.length - 1];
                const parts = lastApproved.split('|').map(p => p.trim()).filter(p => p);
                if (parts.length >= 2) {
                  context.current_phase = `Última ficha entregue: ${parts[0]}`;
                }
              }
            }
            if (context.current_phase) break;
          } catch (e) {}
        }
      }
    }

    return context;
  }

  extractDocHealth(projectPath) {
    const checkFile = (f) => fs.existsSync(path.join(projectPath, f));
    return {
      has_agents: checkFile('AGENTS.md'),
      has_agent_context: checkFile('AGENT_CONTEXT.md') || checkFile('plano/STATUS.md'),
      has_status: checkFile('STATUS.md') || checkFile('plano/STATUS.md'),
      has_decisions: checkFile('DECISIONS.md') || checkFile('docs/12-decisoes.md') || checkFile('docs/decisoes.md'),
      has_changelog: checkFile('CHANGELOG.md'),
      has_playbook: checkFile('docs/agents/PLAYBOOK.md') || checkFile('PLAYBOOK.md'),
      has_specs: fs.existsSync(path.join(projectPath, 'docs', 'specs')) || fs.existsSync(path.join(projectPath, 'plano', 'tarefas'))
    };
  }

  extractPurpose(projectPath, agentContext = null) {
    if (agentContext && agentContext.objective) {
      return { purpose: agentContext.objective.slice(0, 300), purposeSource: 'AGENT_CONTEXT.md' };
    }

    const readmeCandidates = ['README.md', 'readme.md', 'Readme.md'];
    for (const r of readmeCandidates) {
      const rPath = path.join(projectPath, r);
      if (fs.existsSync(rPath)) {
        try {
          const content = fs.readFileSync(rPath, 'utf8');
          const lines = content.split('\n')
            .map(l => l.trim())
            .filter(l => l && !l.startsWith('#') && !l.startsWith('!') && !l.startsWith('[') && !l.startsWith('`') && !l.startsWith('---'));
          if (lines.length > 0) {
            return { purpose: lines[0].slice(0, 300), purposeSource: r };
          }
        } catch (e) {}
      }
    }

    const pkgPath = path.join(projectPath, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg.description && typeof pkg.description === 'string' && pkg.description.trim()) {
          return { purpose: pkg.description.trim(), purposeSource: 'package.json' };
        }
      } catch (e) {}
    }

    const pubspecPath = path.join(projectPath, 'pubspec.yaml');
    if (fs.existsSync(pubspecPath)) {
      try {
        const content = fs.readFileSync(pubspecPath, 'utf8');
        const match = content.match(/^description:\s*(.+)$/m);
        if (match && match[1]) {
          return { purpose: match[1].trim(), purposeSource: 'pubspec.yaml' };
        }
      } catch (e) {}
    }

    try {
      const files = fs.readdirSync(projectPath);
      const csproj = files.find(f => f.endsWith('.csproj'));
      if (csproj) {
        const content = fs.readFileSync(path.join(projectPath, csproj), 'utf8');
        const descMatch = content.match(/<Description>([^<]+)<\/Description>/i);
        if (descMatch && descMatch[1]) {
          return { purpose: descMatch[1].trim(), purposeSource: csproj };
        }
      }
    } catch (e) {}

    return { purpose: 'Propósito não documentado', purposeSource: '' };
  }

  extractRecentCommits(projectPath, limit = 5) {
    const commits = [];
    try {
      const out = this.safeGit(['log', '-n', String(limit), '--format=%H|%h|%an|%ae|%aI|%ar|%s'], projectPath);

      if (out) {
        const lines = out.split('\n').filter(l => l.trim());
        for (const line of lines) {
          const [hash, short_hash, author_name, author_email, date_iso, date_relative, ...msgParts] = line.split('|');
          const message = msgParts.join('|');

          let agent = 'Alexandre';
          const combined = `${author_name} ${author_email} ${message}`.toLowerCase();
          if (combined.includes('claude')) {
            agent = 'Claude';
          } else if (combined.includes('antigravity') || combined.includes('agy')) {
            agent = 'AGY';
          } else if (combined.includes('alexandre') || combined.includes('alxch')) {
            agent = 'Alexandre';
          }

          commits.push({
            hash: hash || '',
            short_hash: short_hash || (hash ? hash.substring(0, 7) : ''),
            author_name: author_name || 'Desconhecido',
            agent,
            date_iso: date_iso || null,
            date_relative: date_relative || '',
            message: message || ''
          });
        }
      }
    } catch (e) {}
    return commits;
  }

  checkWorkingTreeStatus(projectPath) {
    try {
      const out = this.safeGit(['status', '--porcelain'], projectPath);

      if (!out) {
        return { is_clean: true, uncommitted_count: 0 };
      }
      const count = out.split('\n').filter(l => l.trim()).length;
      return { is_clean: count === 0, uncommitted_count: count };
    } catch (e) {
      return { is_clean: true, uncommitted_count: 0 };
    }
  }

  extractGitMetrics(projectPath, recentCommits = []) {
    const metrics = {
      created_local: null,
      created_github: null,
      github_url: null,
      changes_24h: 0,
      changes_7d: 0,
      changes_30d: 0,
      changes_total: 0,
      max_inactive_days: 0,
      days_since_last_change: 0,
      last_commit_date: recentCommits[0]?.date_iso || null,
      last_commit_message: recentCommits[0]?.message || null,
      last_tag: null,
      last_tag_date: null,
      last_agent: recentCommits[0]?.agent || null
    };

    try {
      const remote = this.safeGit(['config', '--get', 'remote.origin.url'], projectPath);
      if (remote) metrics.github_url = remote;

      const tag = this.safeGit(['describe', '--tags', '--abbrev=0'], projectPath)
        || (this.safeGit(['tag', '--sort=-creatordate'], projectPath).split('\n')[0] || '').trim();
      if (tag) {
        metrics.last_tag = tag;
        const tagDate = this.safeGit(['log', '-1', '--format=%aI', tag], projectPath);
        if (tagDate) metrics.last_tag_date = tagDate;
      }

      if (!metrics.last_agent && recentCommits.length > 0) {
        metrics.last_agent = recentCommits[0].agent || 'Alexandre';
      }

      const first = this.safeGit(['log', '--reverse', '--format=%aI', '-n', '1'], projectPath);
      if (first) metrics.created_local = first;

      if (metrics.github_url) {
        const remoteFirst = this.safeGit(['log', '--reverse', '--format=%aI', 'origin/main', '-n', '1'], projectPath);
        metrics.created_github = remoteFirst || metrics.created_local;
      }

      if (!metrics.last_commit_date) {
        const lastOut = this.safeGit(['log', '-n', '1', '--format=%aI%x1f%s'], projectPath);
        if (lastOut) {
          const parts = lastOut.split('\x1f');
          metrics.last_commit_date = parts[0] || null;
          metrics.last_commit_message = parts[1] || null;
        }
      }

      try {
        const allTimestampsStr = this.safeGit(['log', '--format=%H%x1f%at'], projectPath);

        if (allTimestampsStr) {
          metrics.daily_commits = countCommitDays(allTimestampsStr, Date.parse(this.nowIso()));
          const rawList = allTimestampsStr.split('\n')
            .map(t => parseInt(t.trim().split('\x1f')[1], 10))
            .filter(t => !isNaN(t));

          metrics.changes_total = rawList.length;

          const nowSec = Math.floor(Date.now() / 1000);
          const sec24h = 24 * 3600;
          const sec7d = 7 * sec24h;
          const sec30d = 30 * sec24h;

          metrics.changes_24h = rawList.filter(t => (nowSec - t) <= sec24h).length;
          metrics.changes_7d = rawList.filter(t => (nowSec - t) <= sec7d).length;
          metrics.changes_30d = rawList.filter(t => (nowSec - t) <= sec30d).length;

          const chronological = [...rawList].reverse();
          let maxGapSec = 0;
          for (let i = 1; i < chronological.length; i++) {
            const gap = chronological[i] - chronological[i - 1];
            if (gap > maxGapSec) {
              maxGapSec = gap;
            }
          }
          metrics.max_inactive_days = Math.floor(maxGapSec / sec24h);

          if (metrics.last_commit_date) {
            const lastMs = new Date(metrics.last_commit_date).getTime();
            metrics.days_since_last_change = Math.max(0, Math.floor((Date.now() - lastMs) / (1000 * 86400)));
          }
        }
      } catch (e) {}
    } catch (err) {
      console.error(`Erro nas métricas git de ${projectPath}:`, err.message);
    }

    return metrics;
  }

  extractFsMetrics(projectPath) {
    try {
      const stat = fs.statSync(projectPath);
      const created = (stat.birthtime || stat.ctime || new Date()).toISOString();
      const lastModified = (stat.mtime || new Date()).toISOString();
      const daysSince = Math.max(0, Math.floor((Date.now() - new Date(lastModified).getTime()) / (1000 * 86400)));

      return {
        created_local: created,
        created_github: null,
        github_url: null,
        changes_24h: 0,
        changes_7d: 0,
        changes_30d: 0,
        changes_total: 0,
        max_inactive_days: 0,
        days_since_last_change: daysSince,
        last_commit_date: lastModified,
        last_commit_message: 'Diretório sem Git'
      };
    } catch (e) {
      return {
        created_local: null,
        created_github: null,
        github_url: null,
        changes_24h: 0,
        changes_7d: 0,
        changes_30d: 0,
        changes_total: 0,
        max_inactive_days: 0,
        days_since_last_change: 0,
        last_commit_date: null,
        last_commit_message: null
      };
    }
  }

  consolidateSpecsAndActions(pathsToScan, projectName) {
    const specsMap = new Map(); // spec_id -> spec
    const actions = [];
    const seenActionKeys = new Set();
    let detectedSpecsMetrics = null;
    const mainPath = pathsToScan[0]?.path;
    const mainHasIndex = mainPath ? this.hasSpecsMaster([{ path: mainPath }]) : false;

    for (const { path: pPath, label, worktree } of pathsToScan) {
      // SPEC-0024 (FR-004): a principal e a verdade. De uma paralela so vale o arquivo que ela mesma mudou.
      const own = worktree ? [...(worktree.changed_files || []), ...(worktree.dirty_files || [])] : null;
      const changed = rel => !own || own.some(f => f === rel || (f.endsWith('/') && rel.startsWith(f)));
      const onlySpecs = [];
      // 1. Decisões em caminhos conhecidos (DECISIONS.md, docs/12-decisoes.md, docs/decisoes.md)
      const decisionCandidates = ['DECISIONS.md', 'docs/12-decisoes.md', 'docs/decisoes.md', 'docs/DECISIONS.md'];
      for (const relDec of decisionCandidates) {
        const decisionsPath = path.join(pPath, relDec);
        if (changed(relDec) && fs.existsSync(decisionsPath)) {
          try {
            const dContent = fs.readFileSync(decisionsPath, 'utf8');
            const lines = dContent.split('\n');
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i];
              // Detecta PENDING DECISION com conteudo real (SPEC-0015 FR-001: titulo-modelo vazio nao conta)
              const pending = pendingDecisionAt(lines, i);
              const isAwaitingAlexandre = !pending && /Aguardando Alexandre/i.test(line.replace(/`[^`]*`/g, '')) && !/APROVAD[AO]|autorizad[ao]|concluíd[ao]|Decisão do Alexandre:/i.test(line);

              if (pending || isAwaitingAlexandre) {
                const body = pending ? pending.body : lines.slice(i, Math.min(lines.length, i + 3)).map(l => l.trim()).filter(Boolean).join('\n');
                const snippet = body.replace(/\s+/g, ' ').trim();
                let title = line.replace(/[#*_]/g, '').trim();
                // Tenta extrair o código da decisão (ex: D-26, D-27)
                const decMatch = title.match(/(D-?\d+[^—\(]*(?:\([^)]+\))?)/i);
                if (decMatch) {
                  title = decMatch[1].trim();
                } else if (title.length > 80) {
                  title = title.slice(0, 80) + '...';
                }
                const key = `${relDec}_${title.slice(0, 40)}_${snippet.slice(0, 80)}`;
                if (!seenActionKeys.has(key)) {
                  seenActionKeys.add(key);
                  actions.push({
                    file_path: relDec,
                    title,
                    snippet: snippet.slice(0, 200),
                    body: body.slice(0, 1500),
                    line: i + 1,
                    source_worktree: label !== 'Principal' ? label : null
                  });
                }
              }
            }
          } catch (e) {}
        }
      }

      // 2. Bloqueios em FILA.md / docs/qualidade/FILA.md
      const filaCandidates = ['docs/qualidade/FILA.md', 'FILA.md', 'docs/FILA.md'];
      for (const relFila of filaCandidates) {
        const filaPath = path.join(pPath, relFila);
        if (changed(relFila) && fs.existsSync(filaPath)) {
          try {
            const fContent = fs.readFileSync(filaPath, 'utf8');
            const lines = fContent.split('\n');
            for (let li = 0; li < lines.length; li++) {
              const line = lines[li];
              if (/\[BLOQUEADO\]/i.test(line) && /Alexandre/i.test(line)) {
                const title = line.replace(/[#*_-]/g, '').replace(/\[BLOQUEADO\]/i, '').trim();
                const key = `${relFila}_${title}`;
                if (!seenActionKeys.has(key)) {
                  seenActionKeys.add(key);
                  actions.push({
                    file_path: relFila,
                    title: `Bloqueio: ${title}`,
                    snippet: line.trim().slice(0, 200),
                    body: line.trim().slice(0, 1500),
                    line: li + 1,
                    source_worktree: label !== 'Principal' ? label : null
                  });
                }
              }
            }
          } catch (e) {}
        }
      }

      // 3. Status prévio de fichas de plano/STATUS.md
      const statusFichasMap = new Map();
      const statusCandidates = ['plano/STATUS.md', 'STATUS.md'];
      for (const relStatus of statusCandidates) {
        const sPath = path.join(pPath, relStatus);
        if (fs.existsSync(sPath)) {
          try {
            const sContent = fs.readFileSync(sPath, 'utf8');
            const lines = sContent.split('\n');
            for (const l of lines) {
              if (l.includes('|')) {
                const parts = l.split('|').map(p => p.trim()).filter(p => p);
                if (parts.length >= 2) {
                  const fichaName = parts[0].replace(/[*_`]/g, '').trim();
                  const icon = parts[1];
                  if (icon.includes('✅') || /aprovad[ao]/i.test(icon)) {
                    statusFichasMap.set(fichaName.toLowerCase(), 'done');
                  } else if (icon.includes('🟦') || /andamento/i.test(icon)) {
                    statusFichasMap.set(fichaName.toLowerCase(), 'in_progress');
                  }
                }
              }
            }
          } catch (e) {}
        }
      }

      // 4. docs/specs
      const specsDir = path.join(pPath, 'docs', 'specs');
      if (fs.existsSync(specsDir) && fs.statSync(specsDir).isDirectory()) {
        try {
          const entries = fs.readdirSync(specsDir, { withFileTypes: true }).filter(d => d.isDirectory());
          for (const entry of entries) {
            const specFolder = entry.name;
            const tasksPath = path.join(specsDir, specFolder, 'tasks.md');
            const specPath = path.join(specsDir, specFolder, 'spec.md');
            const specChanged = changed(`docs/specs/${specFolder}/spec.md`);
            const tasksChanged = changed(`docs/specs/${specFolder}/tasks.md`);
            if (worktree && !specChanged && !tasksChanged && !changed(`docs/specs/${specFolder}/plan.md`)) continue;

            let totalTasks = 0;
            let completedTasks = 0;
            let pendingTasks = 0;
            let status = 'pending';
            let summary = '';
            const pendingTasksList = [];

            let specWeight = 1;
            let isApprovedInHeader = false;

            if (fs.existsSync(specPath)) {
              try {
                const specContent = fs.readFileSync(specPath, 'utf8');
                const titleMatch = specContent.match(/^#\s*(.+)$/m);
                if (titleMatch) summary = titleMatch[1].trim();

                const pesoMatch = specContent.match(/Peso:\s*(\d+)/i);
                if (pesoMatch) {
                  specWeight = parseInt(pesoMatch[1], 10) || 1;
                }

                // Spec aprovada no cabeçalho significa pronta para iniciar (nao concluida)
                isApprovedInHeader = /Estado:\s*\*\*APROVAD[AO]\*\*|Status:\s*APROVAD[AO]|✅/i.test(specContent);

                // Checa mapeamento em plano/STATUS.md
                const folderShort = specFolder.split('-')[0].toLowerCase();
                if (statusFichasMap.has(folderShort)) {
                  status = statusFichasMap.get(folderShort);
                }

                // Pendências reais do Alexandre em spec.md (descartando menções de aprovação passada ou decisões já capturadas em D-xx)
                const hasExplicitPendingDecision = /PENDING DECISION/i.test(specContent) && !/\((D-\d+)/i.test(specContent);
                const hasAguardandoAlexandre = /Aguardando Alexandre/i.test(specContent) && !/Estado:\s*\*\*APROVAD[AO]\*\*|aprovad[ao] pelo Alexandre|autorizado pelo Alexandre/i.test(specContent);

                // SPEC-0015: so conta com trecho real (titulo-modelo vazio e mencao entre crases nao contam) e guarda a linha
                let found = null;
                if (hasExplicitPendingDecision || hasAguardandoAlexandre) {
                  const specLines = specContent.split('\n');
                  for (let si = 0; si < specLines.length && !found; si++) {
                    if (hasExplicitPendingDecision) found = pendingDecisionAt(specLines, si);
                    if (!found && hasAguardandoAlexandre && /Aguardando Alexandre/i.test(specLines[si].replace(/`[^`]*`/g, ''))) {
                      found = { body: specLines.slice(si, si + 3).map(l => l.trim()).filter(Boolean).join('\n'), line: si + 1 };
                    }
                  }
                }
                if (found && specChanged) {
                  const title = `Aprovação/Decisão Pendente em ${specFolder}`;
                  const key = `${specFolder}_${title}`;
                  if (!seenActionKeys.has(key)) {
                    seenActionKeys.add(key);
                    actions.push({
                      spec_id: specFolder,
                      file_path: `docs/specs/${specFolder}/spec.md`,
                      title,
                      snippet: found.body.replace(/\s+/g, ' ').slice(0, 200),
                      body: found.body.slice(0, 1500),
                      line: found.line,
                      source_worktree: label !== 'Principal' ? label : null
                    });
                  }
                }
              } catch (e) {}
            }

            if (fs.existsSync(tasksPath)) {
              try {
                const tasksContent = fs.readFileSync(tasksPath, 'utf8');
                const allBoxes = tasksContent.match(/- \[[ xX]\]/g) || [];
                const pendingBoxes = tasksContent.match(/- \[ \]/g) || [];

                totalTasks = allBoxes.length;
                pendingTasks = pendingBoxes.length;
                completedTasks = totalTasks - pendingTasks;

                // Se houver caixas de tarefa, elas definem o status; sem tasks, spec aprovada permanece pendente
                if (totalTasks > 0) {
                  status = pendingTasks === 0 ? 'done' : 'pending';
                }

                const taskLines = tasksContent.split('\n');
                for (let tli = 0; tli < taskLines.length; tli++) {
                  const tl = taskLines[tli];
                  if (/- \[[ ]\]/i.test(tl)) {
                    const taskName = tl.replace(/^- \[[ ]\]\s*/, '').replace(/[*_`]/g, '').trim();
                    if (taskName && pendingTasksList.length < 5) {
                      pendingTasksList.push(taskName);
                    }
                    if (tasksChanged && /Alexandre|Aprovação|Decisão/i.test(tl) && !/aprovad[ao]|autorizad[ao]/i.test(tl)) {
                      const title = taskName;
                      const key = `${specFolder}_${title}`;
                      if (!seenActionKeys.has(key)) {
                        seenActionKeys.add(key);
                        actions.push({
                          spec_id: specFolder,
                          file_path: `docs/specs/${specFolder}/tasks.md`,
                          title,
                          snippet: `Spec ${specFolder}: Tarefa pendente dependendo do Alexandre`,
                          body: tl.trim().slice(0, 1500),
                          line: tli + 1,
                          source_worktree: label !== 'Principal' ? label : null
                        });
                      }
                    }
                  }
                }
              } catch (e) {}
            }

            // Spec de paralela nunca soma: so e listada quando a principal nao a tem (AC-10).
            if (worktree) {
              if (!fs.existsSync(path.join(mainPath, 'docs', 'specs', specFolder))) {
                onlySpecs.push({ id: specFolder, title: summary || specFolder, state: status });
              }
              continue;
            }
            if (!specsMap.has(specFolder)) {
              const prev = specsMap.get(specFolder);
              specsMap.set(specFolder, {
                spec_id: specFolder,
                spec_name: summary || specFolder,
                status,
                weight: (prev && prev.weight > 1) ? prev.weight : specWeight,
                category: (prev && prev.category) ? prev.category : (status === 'done' ? 'finalizada' : 'em_andamento'),
                total_tasks: totalTasks,
                completed_tasks: completedTasks,
                pending_tasks: pendingTasks,
                pending_tasks_json: pendingTasksList,
                summary,
                source_worktree: label !== 'Principal' ? label : null
              });
            }
          }
        } catch (e) {}
      }

      // 5. Ingestão de docs/specs/SPECS.md ou SPECS.md (Mestre de Pesos e Categorias)
      const specsMasterCandidates = ['docs/specs/SPECS.md', 'SPECS.md', 'docs/SPECS.md'];
      // Indice de paralela so quando a principal nao tem nenhum (D-006).
      for (const relSpecs of (worktree && mainHasIndex ? [] : specsMasterCandidates)) {
        const specsMasterPath = path.join(pPath, relSpecs);
        if (fs.existsSync(specsMasterPath)) {
          try {
            const masterContent = fs.readFileSync(specsMasterPath, 'utf8');
            // Bloco JSON estruturado
            const jsonMatch = masterContent.match(/```json\s*(\{[\s\S]*?\})\s*```/);
            if (jsonMatch) {
              try {
                const parsedJson = JSON.parse(jsonMatch[1]);
                if (parsedJson && parsedJson.metricas) {
                  if (!detectedSpecsMetrics || (parsedJson.metricas.total_specs || 0) >= (detectedSpecsMetrics.total_specs || 0)) {
                    detectedSpecsMetrics = parsedJson.metricas;
                  }
                }
              } catch (e) {}
            }

            // Tabela Mestra de Specs (ex: | **Q08** | Nome | 2 | ⚪ Finalizada | ...)
            const tableLines = masterContent.split('\n');
            for (const line of tableLines) {
              if (line.includes('|')) {
                const cols = line.split('|').map(c => c.trim()).filter(c => c !== '');
                if (cols.length >= 4) {
                  const idRaw = cols[0].replace(/[*_`]/g, '').trim();
                  if (/^(ID|#|Spec|Código|---|:---:)/i.test(idRaw)) continue;

                  const nameRaw = cols[1].replace(/[*_`]/g, '').trim();
                  const weightRaw = parseInt(cols[2].replace(/[^\d]/g, ''), 10);
                  const weight = (!isNaN(weightRaw) && weightRaw > 0) ? weightRaw : 1;
                  const categoryRaw = cols[3].toLowerCase();

                  let status = 'pending';
                  let category = 'fila';
                  if (/finalizad[ao]|concluíd[ao]|done|⚪|✅/i.test(categoryRaw)) {
                    status = 'done';
                    category = 'finalizada';
                  } else if (/andamento|wip|progress|🔴|🟦/i.test(categoryRaw)) {
                    status = 'in_progress';
                    category = 'em_andamento';
                  } else if (/dependendo|alexandre|mim|🟡|⏳/i.test(categoryRaw)) {
                    status = 'awaiting_alexandre';
                    category = 'dependendo_alexandre';
                  } else if (/impedid[ao]|block|bloquead[ao]|⛔/i.test(categoryRaw)) {
                    status = 'blocked';
                    category = 'impedida';
                  } else if (/inválid[ao]|descartad[ao]|cancelad[ao]|➖/i.test(categoryRaw)) {
                    status = 'invalid';
                    category = 'invalida';
                  }

                  // Normaliza o spec_id (tanto exato quanto compatível com pastas)
                  const cleanId = idRaw;
                  let matchedKey = null;
                  for (const key of specsMap.keys()) {
                    if (key.toLowerCase() === cleanId.toLowerCase() ||
                        key.toLowerCase().startsWith(cleanId.toLowerCase() + '-') ||
                        cleanId.toLowerCase().startsWith(key.toLowerCase() + '-')) {
                      matchedKey = key;
                      break;
                    }
                  }

                  if (matchedKey) {
                    const existing = specsMap.get(matchedKey);
                    existing.weight = weight;
                    existing.category = category;
                    if (status === 'done') existing.status = 'done';
                    else if (existing.status !== 'done' && status === 'in_progress') existing.status = 'in_progress';
                  } else {
                    specsMap.set(cleanId, {
                      spec_id: cleanId,
                      spec_name: nameRaw || cleanId,
                      status,
                      weight,
                      category,
                      total_tasks: 0,
                      completed_tasks: status === 'done' ? 1 : 0,
                      pending_tasks: status === 'done' ? 0 : 1,
                      pending_tasks_json: [],
                      summary: nameRaw,
                      source_worktree: label !== 'Principal' ? label : null
                    });
                  }
                }
              }
            }
          } catch (e) {}
        }
      }
      if (worktree) worktree.only_specs = onlySpecs;
    }

    return { specs: Array.from(specsMap.values()), alexandreActions: actions, specsMetrics: detectedSpecsMetrics };
  }
}
