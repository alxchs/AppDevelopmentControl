// SPEC-0025: git de mentira para os testes. Anota cada chamada e, quando a regra casa, "nao termina" ou demora.
// Regra: "<nome da pasta>|<argumento opcional>|<demora opcional em ms>"; o resto e repassado ao git de verdade.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [logFile, rule, ...args] = process.argv.slice(2);
fs.appendFileSync(logFile, JSON.stringify({ cwd: process.cwd(), args }) + '\n');
const [folder, word, delay] = rule.split('|');
const hit = path.basename(process.cwd()) === folder && (!word || args.includes(word));
if (hit && !delay) {
  setTimeout(() => {}, 60_000);
} else {
  if (hit) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(delay));
  const result = spawnSync('git', args, { stdio: 'inherit', windowsHide: true });
  process.exit(result.status ?? 1);
}
