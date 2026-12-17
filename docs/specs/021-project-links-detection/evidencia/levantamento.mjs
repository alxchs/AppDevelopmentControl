// Levantamento SOMENTE LEITURA dos sinais de ligacao entre projetos do portfolio.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const projects = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  .filter(p => !/^AppDevelopmentControl-spec/.test(p.name));
const SKIP = new Set(['node_modules', '.git', 'bin', 'obj', 'dist', 'build', '.dart_tool', 'evidencia', 'packages', '.vs', 'out', 'coverage', 'tmp', 'temp', 'logs', 'backups', 'release', 'Win32', 'Win64', '__pycache__', 'venv', '.venv']);
const EXT = new Set(['.md', '.json', '.csproj', '.sln', '.ps1', '.psm1', '.cmd', '.bat', '.js', '.mjs', '.cjs', '.ts', '.yml', '.yaml', '.txt', '.dpr', '.dpk', '.dproj', '.props', '.targets', '.py', '.toml', '.gitmodules']);
const names = projects.map(p => p.name);
const norm = s => s.toLowerCase();

function* walk(dir, depth = 0) {
  if (depth > 6) return;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) yield* walk(path.join(dir, e.name), depth + 1); }
    else yield path.join(dir, e.name);
  }
}

const found = []; // {origin,target,signal,file}
const stats = {};
for (const p of projects) {
  let nfiles = 0;
  for (const f of walk(p.path)) {
    const ext = path.extname(f).toLowerCase();
    const base = path.basename(f);
    if (!EXT.has(ext) && base !== '.gitmodules') continue;
    let st; try { st = fs.statSync(f); } catch { continue; }
    if (st.size > 400_000) continue;
    nfiles++;
    let txt; try { txt = fs.readFileSync(f, 'utf8'); } catch { continue; }
    const rel = path.relative(p.path, f);
    // manifestos
    if (base === 'package.json') {
      try { const j = JSON.parse(txt); for (const sec of ['dependencies', 'devDependencies']) for (const [k, v] of Object.entries(j[sec] || {})) if (/^(file|link):/.test(v)) found.push({ origin: p.name, target: v, signal: 'manifest:npm-file', file: rel }); } catch { }
    }
    if (ext === '.csproj' || ext === '.props' || ext === '.targets') {
      for (const m of txt.matchAll(/<ProjectReference\s+Include="([^"]+)"/g)) if (/^\.\.[\\/]\.\./.test(m[1]) || /utils/i.test(m[1])) found.push({ origin: p.name, target: m[1], signal: 'manifest:projectref-out', file: rel });
    }
    if (base === 'pubspec.yaml') for (const m of txt.matchAll(/path:\s*([^\s]+)/g)) found.push({ origin: p.name, target: m[1], signal: 'manifest:pub-path', file: rel });
    if (base === '.gitmodules') for (const m of txt.matchAll(/url\s*=\s*(\S+)/g)) found.push({ origin: p.name, target: m[1], signal: 'manifest:submodule', file: rel });
    // caminhos explicitos para outro projeto
    for (const t of names) {
      if (t === p.name) continue;
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pathRe = new RegExp('desenv[\\\\/]+utils[\\\\/]+' + esc + '(?![A-Za-z0-9_-])', 'i');
      if (pathRe.test(txt)) found.push({ origin: p.name, target: t, signal: 'path', file: rel });
      else if (t.length >= 6 && /^(AGENTS|README|STATUS|AGENT_CONTEXT|DECISIONS|CHANGELOG)\.md$/i.test(base)) {
        const wordRe = new RegExp('(?<![A-Za-z0-9_-])' + esc + '(?![A-Za-z0-9_-])');
        if (wordRe.test(txt)) found.push({ origin: p.name, target: t, signal: 'mention-doc', file: rel });
      }
    }
  }
  stats[p.name] = nfiles;
  // remoto git
  try {
    const url = execFileSync('git', ['-C', p.path, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    found.push({ origin: p.name, target: url, signal: 'git-remote', file: '.git/config' });
  } catch { }
  try {
    const up = execFileSync('git', ['-C', p.path, 'config', '--get', 'remote.upstream.url'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (up) found.push({ origin: p.name, target: up, signal: 'git-upstream', file: '.git/config' });
  } catch { }
}
fs.writeFileSync(process.argv[3], JSON.stringify({ stats, found }, null, 1));
console.log('projetos', projects.length, 'sinais', found.length);
