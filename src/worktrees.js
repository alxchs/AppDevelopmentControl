import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_OPTIONAL_LOCKS: '0'
};

function safeGit(args, cwd) {
  try {
    const res = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: GIT_ENV,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return res.status === 0 ? (res.stdout || '').trim() : '';
  } catch (e) {
    return '';
  }
}

export const worktreePathKey = value => path.resolve(value.replaceAll('/', path.sep)).toLowerCase();

/**
 * Parse `git worktree list --porcelain` output into structured data.
 * Returns array of { path, head, branch, detached, bare, locked, prunable }
 */
export function parseWorktreeList(porcelainOutput) {
  const worktrees = [];
  const blocks = porcelainOutput.split('\n\n').filter(b => b.trim());

  for (const block of blocks) {
    const lines = block.split('\n');
    const wt = { path: null, head: null, branch: null, detached: false, bare: false, locked: false, prunable: false };

    for (const line of lines) {
      if (line.startsWith('worktree ')) {
        wt.path = line.slice(9).trim();
      } else if (line.startsWith('HEAD ')) {
        wt.head = line.slice(5).trim();
      } else if (line.startsWith('branch ')) {
        wt.branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
      } else if (line === 'detached') {
        wt.detached = true;
      } else if (line === 'bare') {
        wt.bare = true;
      } else if (line === 'locked') {
        wt.locked = true;
      } else if (line === 'prunable') {
        wt.prunable = true;
      }
    }

    if (wt.path) {
      worktrees.push(wt);
    }
  }

  return worktrees;
}

/**
 * Get worktrees for a repository using `git worktree list --porcelain`.
 * T1 reads repository membership, branch and working-tree state.
 * Commit comparison and spec enrichment are deferred to T2/T3.
 */
export function getWorktreesForRepo(repoPath) {
  const output = safeGit(['worktree', 'list', '--porcelain'], repoPath);
  if (!output) return [];

  const worktrees = parseWorktreeList(output);
  return worktrees.map(wt => {
    const headWt = wt.head;
    const cacheKey = worktreePathKey(wt.path);
    let branch = wt.branch;
    if (wt.detached || !branch) {
      branch = headWt ? `detached@${headWt.slice(0, 7)}` : 'detached';
    }

    // T1 needs the working-tree state. Commit and spec enrichment belongs to T2/T3.
    const statusOut = cacheKey === worktreePathKey(repoPath) || wt.prunable || !fs.existsSync(wt.path)
      ? '' : safeGit(['status', '--porcelain'], wt.path);
    const uncommittedCount = statusOut ? statusOut.split('\n').filter(l => l.trim()).length : 0;

    // Determine type
    let type = 'worktree';
    if (cacheKey === worktreePathKey(repoPath)) type = 'main';
    else if (wt.prunable) type = 'missing';
    else if (!fs.existsSync(wt.path)) type = 'gone';

    const data = {
      path: wt.path,
      branch,
      head: headWt,
      type,
      ahead: null,
      behind: null,
      lastCommit: null,
      lastCommitAuthor: null,
      lastCommitDate: null,
      uncommittedCount,
      prunable: wt.prunable,
      locked: wt.locked
    };

    return data;
  });
}

function getMainBranch(repoPath) {
  // Tenta main primeiro (mais comum), depois master, depois origin/main
  // Reduz de 3 para 1 subprocess na maioria dos repositórios
  const main = safeGit(['rev-parse', '--verify', 'main'], repoPath);
  if (main) return 'main';
  const master = safeGit(['rev-parse', '--verify', 'master'], repoPath);
  if (master) return 'master';
  const originMain = safeGit(['rev-parse', '--verify', 'origin/main'], repoPath);
  if (originMain) return 'origin/main';
  return null;
}

/**
 * Extract spec IDs from branch name, commit messages, and changed files.
 * Returns array of { specId, source, title } with origin tracking.
 */
export function detectSpecFromWorktree(worktree, projectSpecsMap, projectLegacyIdsMap) {
  const results = [];

  // 1. From branch name
  if (worktree.branch && worktree.branch !== 'main' && worktree.branch !== 'master' && !worktree.branch.startsWith('detached@')) {
    const specIds = extractSpecIds(worktree.branch);
    for (const specId of specIds) {
      results.push({
        specId,
        source: 'branch',
        title: projectSpecsMap.get(specId) || projectLegacyIdsMap.get(specId) || specId
      });
    }
  }

  // 2. From commits unique to this branch (if we have ahead > 0)
  if (worktree.ahead > 0 && worktree.branch && !worktree.branch.startsWith('detached@')) {
    const mainBranch = getMainBranch(worktree.path);
    if (mainBranch) {
      const logOut = safeGit(['log', '--format=%H|%s', `${mainBranch}..${worktree.branch}`], worktree.path);
      if (logOut) {
        const lines = logOut.split('\n').filter(l => l.trim());
        for (const line of lines) {
          const [hash, msg] = line.split('|');
          const specIds = extractSpecIds(msg);
          for (const specId of specIds) {
            results.push({
              specId,
              source: 'commits',
              title: projectSpecsMap.get(specId) || projectLegacyIdsMap.get(specId) || specId
            });
          }
        }
      }
    }
  }

  // 3. From changed files in this branch
  if (worktree.ahead > 0 && worktree.branch && !worktree.branch.startsWith('detached@')) {
    const mainBranch = getMainBranch(worktree.path);
    if (mainBranch) {
      const diffOut = safeGit(['diff', '--name-only', `${mainBranch}..${worktree.branch}`], worktree.path);
      if (diffOut) {
        const files = diffOut.split('\n').filter(f => f.trim());
        for (const file of files) {
          const specIds = extractSpecIds(file);
          for (const specId of specIds) {
            results.push({
              specId,
              source: 'files',
              title: projectSpecsMap.get(specId) || projectLegacyIdsMap.get(specId) || specId
            });
          }
        }
      }
    }
  }

  // Deduplicate by specId, preferring order: branch > commits > files
  const seen = new Map();
  for (const r of results) {
    if (!seen.has(r.specId) || sourcePriority(r.source) < sourcePriority(seen.get(r.specId).source)) {
      seen.set(r.specId, r);
    }
  }

  return Array.from(seen.values());
}

function extractSpecIds(text) {
  if (!text) return [];
  const patterns = [
    /SPEC-(\d{4})/gi,
    /\b(\d{3,4})\b/g,
    /Q(\d+)/gi,
    /F(\d+)/gi,
    /ADR-(\d+)/gi,
    /BUG-(\d+)/gi
  ];
  const ids = new Set();
  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const m of matches) {
        const normalized = m.toUpperCase().replace(/^0+/, '');
        ids.add(normalized);
      }
    }
  }
  return Array.from(ids);
}

function sourcePriority(source) {
  const priorities = { branch: 1, commits: 2, files: 3, context: 4 };
  return priorities[source] || 99;
}

/**
 * Check if worktree content is already in main branch.
 * Returns 'integrated' | 'ahead' | 'unknown'
 */
export function checkIntegrationStatus(worktree) {
  if (worktree.type === 'main') return 'integrated';
  if (worktree.ahead === 0) return 'integrated';
  if (worktree.ahead > 0) return 'ahead';
  return 'unknown';
}

/**
 * Calculate days since last activity for a worktree.
 */
export function getDaysSinceLastActivity(worktree) {
  if (worktree.lastCommitDate) {
    const lastMs = new Date(worktree.lastCommitDate).getTime();
    return Math.max(0, Math.floor((Date.now() - lastMs) / (1000 * 86400)));
  }
  if (worktree.uncommittedCount > 0) {
    return 0;
  }
  return null;
}
