import fs from 'node:fs';
import path from 'node:path';
const sp = process.argv[2];
const o = JSON.parse(fs.readFileSync(path.join(sp, 'survey-out.json'), 'utf8'));
const P = JSON.parse(fs.readFileSync(path.join(sp, 'projects.json'), 'utf8')).filter(p => !/^AppDevelopmentControl-spec/.test(p.name));
const root = n => P.find(p => p.name === n).path;
let cross = 0; const refs = o.found.filter(x => x.signal.startsWith('manifest:projectref'));
for (const f of refs) {
  const r = path.resolve(path.dirname(path.join(root(f.origin), f.file)), f.target.replaceAll('\\', '/'));
  const inside = r.toLowerCase().startsWith(root(f.origin).toLowerCase() + path.sep);
  if (!inside) { cross++; const other = P.find(p => p.name !== f.origin && r.toLowerCase().startsWith(p.path.toLowerCase() + path.sep)); console.log('FORA do projeto:', f.origin, '->', r, other ? '(dentro de ' + other.name + ')' : ''); }
}
console.log('projectref fora do proprio projeto:', cross, 'de', refs.length);
const kind = f => /\.(md|txt)$/i.test(f) ? 'doc' : /\.(ps1|psm1|cmd|bat|js|mjs|ts|py|json|yml|yaml|csproj|toml|props|targets)$/i.test(f) ? 'codigo/config' : 'outro';
const g = {};
for (const f of o.found.filter(x => x.signal === 'path')) { const k = f.origin + ' -> ' + f.target + ' [' + kind(f.file) + ']'; g[k] = (g[k] || 0) + 1; }
Object.entries(g).sort().forEach(([k, v]) => console.log('  path', k, 'x' + v));
const rem = {};
for (const f of o.found.filter(x => x.signal === 'git-remote')) (rem[f.target.toLowerCase()] ??= []).push(f.origin);
console.log('remoto compartilhado entre projetos:', JSON.stringify(Object.entries(rem).filter(([, v]) => v.length > 1)));
// nomes de projeto como palavra comum (ruido): quantos projetos citam cada alvo por mencao
const m = {};
for (const f of o.found.filter(x => x.signal === 'mention-doc')) (m[f.target] ??= new Set()).add(f.origin);
console.log('alvos mais citados por mencao:', JSON.stringify(Object.entries(m).map(([k, v]) => [k, v.size]).sort((a, b) => b[1] - a[1]).slice(0, 5)));
