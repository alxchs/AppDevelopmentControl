import { spawnSync, execFile } from 'child_process';
import { promisify } from 'util';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_OPTIONAL_LOCKS: '0'
};
const execFileAsync = promisify(execFile);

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

// Principal (remota, senao local) lida direto do .git, sem processo do git.
export function readMainRef(repoPath) {
  try {
    let gitDir = path.join(repoPath, '.git');
    if (!fs.statSync(gitDir).isDirectory()) {
      gitDir = path.resolve(repoPath, fs.readFileSync(gitDir, 'utf8').trim().replace(/^gitdir:\s*/i, ''));
      const common = path.join(gitDir, 'commondir');
      if (fs.existsSync(common)) gitDir = path.resolve(gitDir, fs.readFileSync(common, 'utf8').trim());
    }
    const packed = fs.existsSync(path.join(gitDir, 'packed-refs')) ? fs.readFileSync(path.join(gitDir, 'packed-refs'), 'utf8') : '';
    for (const ref of ['refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master']) {
      const loose = path.join(gitDir, ref);
      if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim();
      const line = packed.split('\n').find(l => l.trim().endsWith(` ${ref}`));
      if (line) return line.split(' ')[0];
    }
  } catch { /* sem principal conhecida */ }
  return null;
}

// Caminhos com alteracao nao gravada, a partir da saida de "status --porcelain".
const dirtyPaths = statusOut => statusOut.split('\n').filter(l => l.trim())
  .map(l => l.replace(/^\s*\S{1,2}\s+/, '').split(' -> ').pop().trim().replace(/^"|"$/g, ''));

/**
 * Get worktrees for a repository using `git worktree list --porcelain`.
 * T1 reads repository membership, branch and working-tree state.
 * Commit comparison and spec enrichment are deferred to T2/T3.
 */
export function getWorktreesForRepo(repoPath, previous = []) {
  const output = safeGit(['worktree', 'list', '--porcelain'], repoPath);
  if (!output) return [];

  const worktrees = parseWorktreeList(output);
  const previousByPath = new Map(previous.map(w => [worktreePathKey(w.path), w]));
  const mainSha = readMainRef(repoPath);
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
    const statusHash = createHash('sha256').update(statusOut).digest('hex');

    // Determine type
    let type = 'worktree';
    if (cacheKey === worktreePathKey(repoPath)) type = 'main';
    else if (wt.prunable) type = 'missing';
    else if (!fs.existsSync(wt.path)) type = 'gone';

    const old = previousByPath.get(cacheKey);

    // Arquivos que a branch mudou (commits proprios): so recalcula quando a pasta ou a principal andam.
    let changedFiles = null;
    let changesKey = null;
    if (type === 'worktree' && headWt && mainSha) {
      changesKey = `${headWt}:${mainSha}`;
      if (old?.changes_key === changesKey && old.changed_files) changedFiles = old.changed_files;
      else if (headWt === mainSha) changedFiles = [];
      else {
        const out = safeGit(['-c', 'core.quotepath=false', 'diff', '--name-only', '--no-renames', `${mainSha}...${headWt}`], wt.path);
        changedFiles = out.split('\n').map(l => l.trim()).filter(Boolean);
      }
    }
    const unchanged = old && old.head === headWt && old.status_hash === statusHash;
    const data = {
      path: wt.path,
      branch,
      head: headWt,
      type,
      ahead: unchanged ? old.ahead : null,
      behind: unchanged ? old.behind : null,
      lastCommit: unchanged ? old.lastCommit : null,
      lastCommitAuthor: unchanged ? old.lastCommitAuthor : null,
      lastCommitDate: unchanged ? old.lastCommitDate : null,
      integration: unchanged ? old.integration : 'unknown',
      comparison_head: unchanged ? old.comparison_head : null,
      specs: unchanged ? old.specs : null,
      status_hash: statusHash,
      uncommittedCount,
      changes_key: changesKey,
      changed_files: changedFiles,
      dirty_files: dirtyPaths(statusOut),
      prunable: wt.prunable,
      locked: wt.locked
    };

    return data;
  });
}

// null = o git falhou (nunca confundir com "saida vazia", que seria lido como "sem diferenca").
async function gitAsync(args, cwd) {
  try {
    const result = await execFileAsync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd, env: GIT_ENV, maxBuffer: 10 * 1024 * 1024, windowsHide: true
    });
    return (typeof result === 'string' ? result : result.stdout).trim();
  } catch {
    return null;
  }
}

const lines = text => String(text || '').split('\n').map(l => l.trim()).filter(Boolean);

// "Conteudo ja na principal": todo arquivo que a branch mudou esta igual na principal (cobre squash).
// Nao usa merge-tree --write-tree, que escreveria objetos no repositorio monitorado. Na duvida, 'unknown'.
async function checkContent(worktree, mainHead) {
  const base = await gitAsync(['merge-base', mainHead, worktree.head], worktree.path);
  if (!base) return 'unknown';
  const changed = await gitAsync(['diff', '--name-only', '--no-renames', base, worktree.head], worktree.path);
  const differing = await gitAsync(['diff', '--name-only', '--no-renames', mainHead, worktree.head], worktree.path);
  if (changed === null || differing === null) return 'unknown';
  const differ = new Set(lines(differing));
  return lines(changed).every(file => !differ.has(file)) ? 'integrated' : 'ahead';
}

/** One folder at a time, after scanAll has returned. No monitored file is written. */
export async function getWorktreeDetails(worktree, mainHead) {
  if (!worktree.head || !mainHead || !fs.existsSync(worktree.path)) return null;
  const countsText = await gitAsync(['rev-list', '--left-right', '--count', `${mainHead}...${worktree.head}`], worktree.path);
  const counts = String(countsText || '').split(/\s+/).map(Number);
  const fields = String(await gitAsync(['log', '-1', '--format=%H%x1f%s%x1f%an%x1f%aI', worktree.head], worktree.path) || '').split('\x1f');
  if (counts.length !== 2 || !counts.every(Number.isFinite) || fields.length !== 4) return null;
  const [behind, ahead] = counts;
  return {
    ahead, behind,
    integration: ahead === 0 ? 'integrated' : await checkContent(worktree, mainHead),
    comparison_head: mainHead,
    last_commit_hash: fields[0], last_commit_message: fields[1],
    last_commit_author: fields[2], last_commit_date: fields[3]
  };
}

// Principal remota primeiro; sem ela, a local (borda da spec).
export async function getMainHead(repoPath) {
  for (const branch of ['origin/main', 'origin/master', 'main', 'master']) {
    const head = await gitAsync(['rev-parse', '--verify', '--quiet', branch], repoPath);
    if (head) return head;
  }
  return null;
}

// Arquivos e assuntos proprios da branch (para ligar com a spec). null = o git falhou.
export async function getBranchWork(folder, mainHead, head = 'HEAD') {
  const files = await gitAsync(['diff', '--name-only', '--no-renames', `${mainHead}...${head}`], folder);
  const subjects = await gitAsync(['log', '--format=%s', `${mainHead}..${head}`], folder);
  return files === null || subjects === null ? null : { changedFiles: lines(files), subjects: lines(subjects) };
}

// Branch da pasta lida direto do .git (sem processo do git).
export function readHeadBranch(folder) {
  try {
    let gitDir = path.join(folder, '.git');
    if (!fs.statSync(gitDir).isDirectory()) {
      gitDir = path.resolve(folder, fs.readFileSync(gitDir, 'utf8').trim().replace(/^gitdir:\s*/i, ''));
    }
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    const ref = head.match(/^ref:\s*refs\/heads\/(.+)$/);
    return ref ? ref[1] : `detached@${head.slice(0, 7)}`;
  } catch {
    return null;
  }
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
