// SPEC-0021 T2: Busca somente leitura de provas de ligação entre projetos com cache incremental.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { classifyFile, findEvidence, normalizeRemote } from './link-detect.js';
import { isPathWithinAllowedRoots, resolveInside } from './paths.js';

export const SKIP_DIRS = new Set([
  'node_modules', '.git', 'bin', 'obj', 'dist', 'build', '.dart_tool', 'evidencia',
  'packages', '.vs', 'out', 'coverage', 'tmp', 'temp', 'logs', 'backups', 'release',
  'Win32', 'Win64', '__pycache__', 'venv', '.venv',
]);
const SKIP_DIRS_LOWER = new Set([...SKIP_DIRS].map((d) => d.toLowerCase()));

export const MAX_FILE_BYTES = 400_000;
export const MAX_DEPTH = 6;
// Maior trecho de trabalho sincrono antes de devolver o controle ao servidor.
export const YIELD_AFTER_MS = 20;

function normKeyPath(p) {
  const abs = path.resolve(String(p || ''));
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

function sameDirOrInside(candidate, root) {
  return isPathWithinAllowedRoots(candidate, [root]);
}

async function safeRealpath(targetPath) {
  try {
    return await fs.promises.realpath(targetPath);
  } catch {
    return null;
  }
}

/**
 * Determina o grupo de repositório git comum de um projeto sem iniciar processos (D-4).
 * Projetos sem git formam grupo único pelo caminho.
 */
export async function repoGroupOf(projectPath, allowedRoots = null) {
  const absProj = path.resolve(String(projectPath || ''));
  const dotGit = path.join(absProj, '.git');
  try {
    const st = await fs.promises.lstat(dotGit);
    if (st.isSymbolicLink()) {
      return { groupId: `nogit:${normKeyPath(absProj)}`, commonGitDir: null };
    }
    if (st.isDirectory()) {
      const realGit = (await safeRealpath(dotGit)) || dotGit;
      return { groupId: `git:${normKeyPath(realGit)}`, commonGitDir: realGit };
    }
    if (st.isFile() && st.size <= 16_384) {
      const raw = await fs.promises.readFile(dotGit, 'utf8');
      const m = raw.match(/^\s*gitdir:\s*(.+)\s*$/mi);
      if (m) {
        let gitDir = path.resolve(absProj, m[1].trim());
        const wtMatch = gitDir.match(/^(.*)[\\/]+worktrees[\\/]+[^\\/]+$/i);
        let commonDir = wtMatch ? wtMatch[1] : gitDir;

        const commondirFile = path.join(gitDir, 'commondir');
        if (!allowedRoots || isPathWithinAllowedRoots(commondirFile, allowedRoots)) {
          try {
            const cst = await fs.promises.lstat(commondirFile);
            if (cst.isFile() && !cst.isSymbolicLink() && cst.size <= 4096) {
              const relCommon = (await fs.promises.readFile(commondirFile, 'utf8')).trim();
              if (relCommon) commonDir = path.resolve(gitDir, relCommon);
            }
          } catch {}
        }

        const realCommon = (await safeRealpath(commonDir)) || commonDir;
        return { groupId: `git:${normKeyPath(realCommon)}`, commonGitDir: realCommon };
      }
    }
  } catch {}
  return { groupId: `nogit:${normKeyPath(absProj)}`, commonGitDir: null };
}

/**
 * Lê [remote "origin"] e [remote "upstream"] do arquivo config do diretório git comum (D-5).
 * Retorna apenas URLs já normalizadas (nunca devolve credenciais).
 */
export async function readGitRemotes(commonGitDir, allowedRoots = null) {
  if (!commonGitDir) return [];
  const cfgPath = path.join(commonGitDir, 'config');
  if (allowedRoots && !resolveInside(allowedRoots, cfgPath).ok) {
    return [];
  }
  try {
    const st = await fs.promises.lstat(cfgPath);
    if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_FILE_BYTES) return [];
    const realCfg = await safeRealpath(cfgPath);
    if (!realCfg) return [];
    if (allowedRoots && !resolveInside(allowedRoots, realCfg).ok) return [];

    const text = await fs.promises.readFile(realCfg, 'utf8');
    const remotes = new Set();
    let inTargetRemote = false;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      if (line.startsWith('[')) {
        const sec = line.match(/^\[\s*remote\s+"(origin|upstream)"\s*\]$/i);
        inTargetRemote = Boolean(sec);
        continue;
      }
      if (inTargetRemote) {
        const um = line.match(/^url\s*=\s*(.+)$/i);
        if (um) {
          const norm = normalizeRemote(um[1].trim());
          if (norm) remotes.add(norm);
        }
      }
    }
    return [...remotes];
  } catch {
    return [];
  }
}

/**
 * Assinatura determinística do portfólio (nomes, caminhos e grupos) para invalidar o cache
 * quando projetos são adicionados, removidos ou renomeados (D-6).
 */
export function computePortfolioSignature(entries) {
  const normalized = (entries || [])
    .map((e) => `${e.name || ''}\0${normKeyPath(e.path || '')}\0${e.groupId || ''}`)
    .sort()
    .join('\n');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Repositório em memória compatível com o contrato de persistência da busca (T2; T3 implementa no SQLite).
 */
export function createMemorySearchRepo() {
  let portfolioSignature = null;
  let lastSummary = null;
  const filesByProject = new Map();
  const evidenceByProject = new Map();
  const remotesByProject = new Map();
  let remoteEvidence = [];

  return {
    getPortfolioSignature() {
      return portfolioSignature;
    },
    setPortfolioSignature(sig) {
      portfolioSignature = sig;
    },
    saveSearchSummary(summary) {
      lastSummary = summary ? { ...summary } : null;
    },
    getLastSearchSummary() {
      return lastSummary;
    },
    getCachedFiles(projectName) {
      return filesByProject.get(projectName) || new Map();
    },
    getProjectEvidence(projectName) {
      return evidenceByProject.get(projectName) || [];
    },
    getProjectRemotes(projectName) {
      return remotesByProject.get(projectName) || [];
    },
    saveProjectSearch(projectName, { files, evidence, remotes }) {
      filesByProject.set(projectName, new Map(files));
      evidenceByProject.set(projectName, [...evidence]);
      remotesByProject.set(projectName, [...(remotes || [])]);
    },
    saveRemoteEvidence(list) {
      remoteEvidence = [...(list || [])];
    },
    getAllEvidence() {
      const out = [];
      for (const list of evidenceByProject.values()) out.push(...list);
      out.push(...remoteEvidence);
      return out;
    },
    purgeRemovedProjects(activeNames) {
      const active = new Set(activeNames || []);
      for (const k of [...filesByProject.keys()]) {
        if (!active.has(k)) filesByProject.delete(k);
      }
      for (const k of [...evidenceByProject.keys()]) {
        if (!active.has(k)) evidenceByProject.delete(k);
      }
      for (const k of [...remotesByProject.keys()]) {
        if (!active.has(k)) remotesByProject.delete(k);
      }
    },
  };
}

function chooseCanonicalForGroup(members, commonGitDir) {
  const nonWt = members.filter((m) => !m.isWorktree);
  const pool = nonWt.length > 0 ? nonWt : members;
  if (commonGitDir) {
    const repoFolder = path.basename(path.dirname(commonGitDir)).toLowerCase();
    const byFolder = pool.find((m) => path.basename(path.resolve(m.path)).toLowerCase() === repoFolder);
    if (byFolder) return byFolder;
  }
  return [...pool].sort((a, b) => a.name.localeCompare(b.name))[0];
}

async function breathe(clock) {
  if (performance.now() - clock.since >= YIELD_AFTER_MS) {
    await new Promise((resolve) => setImmediate(resolve));
    clock.since = performance.now();
  }
}

// Chamadas sincronas de proposito (NFR-001): no Windows custam uma fracao das assincronas em serie.
// Um arquivo que nao e atalho, dentro de uma pasta ja conferida por realpath, esta dentro da raiz:
// por isso basta um lstat por arquivo (o realpath dele so e conferido antes de ler o conteudo).
async function walkProjectFiles(dir, realRoot, depth, acc, clock) {
  if (depth > MAX_DEPTH) return;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    acc.errors++;
    return;
  }

  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink() || e.name.toLowerCase().endsWith('.lnk')) {
      acc.skippedLinks++;
      continue;
    }

    if (e.isDirectory()) {
      if (SKIP_DIRS_LOWER.has(e.name.toLowerCase())) {
        acc.skippedDirs++;
        continue;
      }
      await breathe(clock);
      let realSub;
      try {
        realSub = fs.realpathSync.native(full);
      } catch {
        realSub = null;
      }
      if (!realSub || !sameDirOrInside(realSub, realRoot)) {
        acc.skippedLinks++;
        continue;
      }
      if (depth + 1 <= MAX_DEPTH) {
        await walkProjectFiles(realSub, realRoot, depth + 1, acc, clock);
      }
      continue;
    }

    if (e.isFile()) {
      const rel = path.relative(realRoot, full).replace(/\\/g, '/');
      const cls = classifyFile(rel);
      if (cls === 'ignore' || cls === 'other') continue;

      await breathe(clock);
      let st;
      try {
        st = fs.lstatSync(full);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) {
        acc.skippedLinks++;
        continue;
      }
      if (st.size > MAX_FILE_BYTES) {
        acc.skippedLarge++;
        continue;
      }
      acc.eligible.push({ rel, full, size: st.size, mtimeMs: st.mtimeMs });
    }
  }
}

/**
 * Executa a busca somente leitura sobre uma lista de projetos usando cache por arquivo.
 * Não escreve em nenhum arquivo de projeto (FR-005, FR-017, NFR-005).
 */
export async function searchPortfolioLinks({
  projects = [],
  repo = createMemorySearchRepo(),
  allowedRoots = null,
  onlyProject = null,
  onProgress = null,
} = {}) {
  const startedAt = performance.now();
  const validProjects = (projects || []).filter((p) => p && p.name && p.path);

  const enriched = [];
  for (const p of validProjects) {
    const grp = await repoGroupOf(p.path, allowedRoots);
    enriched.push({ ...p, groupId: grp.groupId, commonGitDir: grp.commonGitDir });
  }

  const byGroup = new Map();
  for (const p of enriched) {
    if (!byGroup.has(p.groupId)) byGroup.set(p.groupId, []);
    byGroup.get(p.groupId).push(p);
  }

  const canonicalByGroup = new Map();
  const targets = [];
  for (const [groupId, members] of byGroup.entries()) {
    const canonical = chooseCanonicalForGroup(members, members[0]?.commonGitDir);
    canonicalByGroup.set(groupId, canonical);
    for (const m of members) {
      targets.push({ name: canonical.name, path: m.path, groupId });
      for (const wt of m.worktrees || []) {
        if (wt && wt.path) {
          targets.push({ name: canonical.name, path: wt.path, groupId });
        }
      }
    }
  }

  // Conteúdo e remotos são lidos apenas no projeto canônico de cada grupo (D-4, decidido pela Claude 08/12/2026)
  const canonicalMembers = [...canonicalByGroup.values()];

  const signature = computePortfolioSignature(enriched);
  const lastSignature = await repo.getPortfolioSignature();
  const fullInvalidate = !onlyProject && lastSignature !== signature;

  if (!onlyProject) {
    await repo.purgeRemovedProjects(canonicalMembers.map((p) => p.name));
  }

  let scanList = canonicalMembers;
  if (onlyProject) {
    const needle = String(onlyProject).toLowerCase();
    const match = enriched.find((p) => p.name.toLowerCase() === needle);
    if (match) {
      const canon = canonicalByGroup.get(match.groupId);
      scanList = canon ? [canon] : [];
    } else {
      scanList = [];
    }
  }

  const totalStats = {
    projectsScanned: 0,
    filesRead: 0,
    filesCached: 0,
    skippedLarge: 0,
    skippedDirs: 0,
    skippedLinks: 0,
    errors: 0,
    fullRescan: fullInvalidate,
    durationMs: 0,
  };
  const projectStats = [];
  const clock = { since: performance.now() };

  for (let idx = 0; idx < scanList.length; idx++) {
    const p = scanList[idx];
    const pStart = performance.now();
    const pStats = {
      project: p.name,
      filesRead: 0,
      filesCached: 0,
      skippedLarge: 0,
      skippedDirs: 0,
      skippedLinks: 0,
      errors: 0,
      durationMs: 0,
    };

    if (allowedRoots && !resolveInside(allowedRoots, p.path).ok) {
      pStats.skippedLinks++;
      totalStats.skippedLinks++;
      await repo.saveProjectSearch(p.name, {
        files: new Map(),
        evidence: [],
        remotes: [],
        stats: pStats,
      });
      projectStats.push(pStats);
      continue;
    }

    const realRoot = await safeRealpath(p.path);
    if (!realRoot) {
      pStats.errors++;
      totalStats.errors++;
      await repo.saveProjectSearch(p.name, {
        files: new Map(),
        evidence: [],
        remotes: [],
        stats: pStats,
      });
      projectStats.push(pStats);
      continue;
    }

    const cachedFiles = fullInvalidate || onlyProject
      ? new Map()
      : new Map(await repo.getCachedFiles(p.name));
    const prevEvList = fullInvalidate || onlyProject
      ? []
      : (await repo.getProjectEvidence(p.name));

    const prevByFile = new Map();
    for (const ev of prevEvList) {
      if (ev.signal === 'git-remote') continue;
      if (!prevByFile.has(ev.file)) prevByFile.set(ev.file, []);
      prevByFile.get(ev.file).push(ev);
    }

    const walkAcc = {
      eligible: [],
      skippedLarge: 0,
      skippedDirs: 0,
      skippedLinks: 0,
      errors: 0,
    };
    await walkProjectFiles(realRoot, realRoot, 0, walkAcc, clock);

    pStats.skippedLarge = walkAcc.skippedLarge;
    pStats.skippedDirs = walkAcc.skippedDirs;
    pStats.skippedLinks = walkAcc.skippedLinks;
    pStats.errors = walkAcc.errors;

    const projectTargets = targets.filter((t) => t.groupId !== p.groupId);
    const originCanonical = canonicalByGroup.get(p.groupId)?.name || p.name;
    const newFilesMap = new Map();
    const projectEvidence = [];

    for (const f of walkAcc.eligible) {
      const cached = cachedFiles.get(f.rel);
      if (cached && cached.size === f.size && Math.abs(cached.mtimeMs - f.mtimeMs) < 1) {
        newFilesMap.set(f.rel, { size: f.size, mtimeMs: f.mtimeMs });
        pStats.filesCached++;
        const kept = prevByFile.get(f.rel);
        if (kept) projectEvidence.push(...kept);
      } else {
        const realFile = await safeRealpath(f.full);
        if (!realFile || !sameDirOrInside(realFile, realRoot)) {
          pStats.skippedLinks++;
          continue;
        }
        let text;
        try {
          text = await fs.promises.readFile(realFile, 'utf8');
        } catch {
          pStats.errors++;
          continue;
        }
        let evs;
        try {
          evs = findEvidence(text, f.rel, {
            originProject: originCanonical,
            originPath: p.path,
            targets: projectTargets,
          });
        } catch {
          pStats.errors++;
          continue;
        }
        newFilesMap.set(f.rel, { size: f.size, mtimeMs: f.mtimeMs });
        pStats.filesRead++;
        for (const ev of evs) {
          projectEvidence.push(ev);
        }
      }
    }

    const remotes = await readGitRemotes(p.commonGitDir, allowedRoots);
    pStats.durationMs = +(performance.now() - pStart).toFixed(2);

    // Projeto sem nenhuma mudanca: regrava so o resumo da execucao, nao a lista de arquivos e provas.
    const unchanged = !fullInvalidate && !onlyProject
      && pStats.filesRead === 0 && pStats.errors === 0
      && newFilesMap.size === cachedFiles.size;
    if (unchanged && typeof repo.saveProjectRun === 'function') {
      await repo.saveProjectRun(p.name, { remotes, stats: pStats });
    } else {
      await repo.saveProjectSearch(p.name, {
        files: newFilesMap,
        evidence: projectEvidence,
        remotes,
        stats: pStats,
      });
    }

    totalStats.projectsScanned++;
    totalStats.filesRead += pStats.filesRead;
    totalStats.filesCached += pStats.filesCached;
    totalStats.skippedLarge += pStats.skippedLarge;
    totalStats.skippedDirs += pStats.skippedDirs;
    totalStats.skippedLinks += pStats.skippedLinks;
    totalStats.errors += pStats.errors;
    projectStats.push(pStats);

    if (onProgress) {
      onProgress({ done: idx + 1, total: scanList.length, project: p.name });
    }
  }

  // Evidências por remoto git compartilhado entre grupos distintos (D-5, AC-6)
  const groupsByRemote = new Map();
  for (const p of canonicalMembers) {
    const remotes = (await repo.getProjectRemotes(p.name)) || [];
    for (const url of remotes) {
      if (!groupsByRemote.has(url)) groupsByRemote.set(url, new Set());
      groupsByRemote.get(url).add(p.groupId);
    }
  }

  const remoteEvidences = [];
  const seenRemotePairs = new Set();
  for (const [url, groupSet] of groupsByRemote.entries()) {
    const groups = [...groupSet];
    if (groups.length < 2) continue;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const repA = canonicalByGroup.get(groups[i]);
        const repB = canonicalByGroup.get(groups[j]);
        if (!repA || !repB || repA.name === repB.name) continue;
        const [a, b] = repA.name.localeCompare(repB.name) <= 0 ? [repA, repB] : [repB, repA];
        const key = `${a.name.toLowerCase()}\0${b.name.toLowerCase()}\0${url}`;
        if (seenRemotePairs.has(key)) continue;
        seenRemotePairs.add(key);
        remoteEvidences.push({
          origin: a.name,
          target: b.name,
          file: '.git/config',
          line: 1,
          level: 'cited_in_doc',
          signal: 'git-remote',
          snippet: `Mesmo repositório remoto: ${url}`,
        });
      }
    }
  }
  await repo.saveRemoteEvidence(remoteEvidences);

  totalStats.durationMs = +(performance.now() - startedAt).toFixed(2);

  if (!onlyProject) {
    await repo.setPortfolioSignature(signature);
    if (typeof repo.saveSearchSummary === 'function') {
      await repo.saveSearchSummary({ ...totalStats, portfolioSignature: signature });
    }
  }

  const allEvidence = [];
  for (const p of canonicalMembers) {
    const list = await repo.getProjectEvidence(p.name);
    if (list) allEvidence.push(...list);
  }
  allEvidence.push(...remoteEvidences);

  return {
    evidence: allEvidence,
    stats: totalStats,
    projectStats,
    portfolioSignature: signature,
  };
}
