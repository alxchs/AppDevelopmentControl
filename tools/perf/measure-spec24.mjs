import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const baseDir = process.argv[2] || 'C:\\desenv\\utils';
const rounds = Number(process.argv[3] || 1);
const sourceDir = process.argv[4] || path.resolve(import.meta.dirname, '../..');
const { AppDb } = await import(pathToFileURL(path.join(sourceDir, 'src', 'db.js')));
const { ProjectScanner } = await import(pathToFileURL(path.join(sourceDir, 'src', 'scanner.js')));
const tempRoot = path.join(os.tmpdir(), 'claude', randomUUID(), 'AppDevelopmentControl');
fs.mkdirSync(tempRoot, { recursive: true });

try {
  const db = new AppDb(path.join(tempRoot, 'rounds.db'));
  try {
  for (let round = 1; round <= rounds; round++) {
      const start = performance.now();
      const scanner = new ProjectScanner(db, baseDir);
      if (process.env.SPEC24_PROJECT_TIMES === '1') {
        const original = scanner.scanCanonicalProject.bind(scanner);
        scanner.scanCanonicalProject = project => {
          const started = performance.now();
          const result = original(project);
          console.log(JSON.stringify({ project: project.name, elapsed_ms: Math.round(performance.now() - started), worktrees: project.worktrees.length }));
          return result;
        };
      }
      const projects = scanner.scanAll();
      console.log(JSON.stringify({ round, source: sourceDir, elapsed_ms: Math.round(performance.now() - start), projects: projects.length, database: round === 1 ? 'empty' : 'populated' }));
      if (typeof scanner.enrichWorktrees === 'function') {
        const detailStart = performance.now();
        await scanner.enrichWorktrees();
        console.log(JSON.stringify({ round, source: sourceDir, details_ms: Math.round(performance.now() - detailStart) }));
      }
    }
  } finally {
    db.close();
  }
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
