// SPEC-0024: repositorios git de mentira em pasta temporaria, compartilhados pelos testes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export function makeFixture() {
  const root = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
  const base = path.join(root, 'portfolio');
  fs.mkdirSync(base, { recursive: true });
  return { root, base, outside: path.join(root, 'outside'), dispose: () => fs.rmSync(path.dirname(root), { recursive: true, force: true }) };
}

export function git(args, cwd) {
  const result = spawnSync('git', args, {
    cwd, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_SYSTEM: 'NUL' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

export function write(dir, rel, content) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

export function commit(dir, message, files = {}) {
  for (const [rel, content] of Object.entries(files)) write(dir, rel, content);
  git(['add', '-A'], dir);
  git(['commit', '-q', '--allow-empty', '-m', message], dir);
}

export function initRepo(dir, files = { 'README.md': '# Fixture\n' }) {
  fs.mkdirSync(dir, { recursive: true });
  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.name', 'Fixture'], dir);
  git(['config', 'user.email', 'fixture@example.invalid'], dir);
  git(['config', 'core.autocrlf', 'false'], dir);
  commit(dir, 'initial', files);
}

export const samePath = (a, b) => path.resolve(a).replaceAll('/', '\\').toLowerCase() === path.resolve(b).replaceAll('/', '\\').toLowerCase();
