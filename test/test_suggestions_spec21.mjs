import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { AppDb } from '../src/db.js';
import { linkKey, mergeLinks, normalizeLink } from '../src/project-links.js';
import { buildLinksFooter, renderLinksSvg } from '../public/js/links.js';
import {
  buildBoard,
  classifyFile,
  COMMON_TOOL_MIN_ORIGINS,
  findEvidence,
  HYPOTHESIS_PHRASES,
  maskSecrets,
  MAX_PROOFS,
  normalizeRemote,
  snippetAround,
} from '../src/link-detect.js';
import {
  createMemorySearchRepo,
  MAX_FILE_BYTES,
  repoGroupOf,
  searchPortfolioLinks,
} from '../src/link-search.js';

console.log('=== SPEC-0021: Testes do núcleo puro das provas (T1) ===');

// Sem fs nem child_process em src/link-detect.js
const srcText = fs.readFileSync(new URL('../src/link-detect.js', import.meta.url), 'utf8');
assert.equal(/from\s+['"](?:node:)?(?:fs|child_process)['"]/.test(srcText), false, 'link-detect.js deve ser puro (sem fs/child_process)');

// Lockfiles ignorados
assert.equal(classifyFile('package-lock.json'), 'ignore');
assert.equal(classifyFile('yarn.lock'), 'ignore');
assert.equal(classifyFile('pnpm-lock.yaml'), 'ignore');
assert.equal(classifyFile('sub/package.json'), 'manifest');
assert.equal(classifyFile('tools/run.ps1'), 'code');
assert.equal(classifyFile('README.md'), 'doc');

const ctx = {
  originProject: 'ProjA',
  originPath: 'c:/base/ProjA',
  targets: [
    { name: 'ProjA', path: 'c:/base/ProjA' },
    { name: 'ProjB', path: 'c:/base/ProjB' },
    { name: 'Kyra', path: 'c:/base/Kyra' },
    { name: 'Vivere', path: 'c:/base/Vivere' },
    { name: 'Vivere-App', path: 'c:/base/Vivere-App' },
    { name: 'relatorios', path: 'c:/desenv/utils/relatorios' },
    { name: 'RootProj', path: 'd:/RootProj' },
  ],
};

// [0021:FR-004][0021:AC-2] Manifestos resolvidos a partir da pasta do arquivo
const csprojEv = findEvidence(
  `<Project><ItemGroup><ProjectReference Include="..\\ProjB\\ProjB.csproj" /></ItemGroup></Project>`,
  'src/ProjA.csproj',
  { ...ctx, originPath: 'c:/base/ProjA' },
);
// src/ProjA.csproj -> ..\\ProjB\\ProjB.csproj resolve para c:/base/ProjA/ProjB (dentro de ProjA, não ProjB!)
assert.equal(csprojEv.length, 0, 'caminho relativo a partir de src/ que não sai do projeto não deve virar prova');

const csprojOut = findEvidence(
  `<Project><ItemGroup><ProjectReference Include="..\\..\\ProjB\\ProjB.csproj" /></ItemGroup></Project>`,
  'src/ProjA.csproj',
  ctx,
);
assert.equal(csprojOut.length, 1);
assert.equal(csprojOut[0].target, 'ProjB');
assert.equal(csprojOut[0].level, 'confirmed_in_code');

const pkgEv = findEvidence(
  JSON.stringify({ dependencies: { b: 'file:../ProjB', self: 'file:./local' } }),
  'package.json',
  ctx,
);
assert.equal(pkgEv.length, 1);
assert.equal(pkgEv[0].target, 'ProjB');
assert.equal(pkgEv[0].level, 'confirmed_in_code');

const pubEv = findEvidence('dependencies:\n  proj_b:\n    path: ../ProjB\n', 'pubspec.yaml', ctx);
assert.equal(pubEv.length, 1);
assert.equal(pubEv[0].target, 'ProjB');
assert.equal(pubEv[0].level, 'confirmed_in_code');

// Manifestos extras: pubspec com aspas duplas/simples, package.json com BOM, ProjectReference com Condition antes de Include
const pubDQ = findEvidence('dependencies:\n  proj_b:\n    path: "../ProjB"\n', 'pubspec.yaml', ctx);
assert.equal(pubDQ.length, 1);
assert.equal(pubDQ[0].target, 'ProjB');
assert.equal(pubDQ[0].level, 'confirmed_in_code');

const pubSQ = findEvidence("dependencies:\n  proj_b:\n    path: '../ProjB'\n", 'pubspec.yaml', ctx);
assert.equal(pubSQ.length, 1);
assert.equal(pubSQ[0].target, 'ProjB');
assert.equal(pubSQ[0].level, 'confirmed_in_code');

const pkgBom = findEvidence(
  '\uFEFF' + JSON.stringify({ dependencies: { b: 'file:../ProjB' } }),
  'package.json',
  ctx,
);
assert.equal(pkgBom.length, 1);
assert.equal(pkgBom[0].target, 'ProjB');
assert.equal(pkgBom[0].level, 'confirmed_in_code');

const csprojCond = findEvidence(
  `<Project><ItemGroup><ProjectReference Condition="'$(Configuration)'=='Debug'" Include="..\\..\\ProjB\\ProjB.csproj" /></ItemGroup></Project>`,
  'src/ProjA.csproj',
  ctx,
);
assert.equal(csprojCond.length, 1);
assert.equal(csprojCond[0].target, 'ProjB');
assert.equal(csprojCond[0].level, 'confirmed_in_code');

// Item 4 (auditoria): 20 mil "<ProjectReference " sem fechar nao pode ser quadratico
const unclosedOnly = '<ProjectReference '.repeat(20_000);
const tProjRefOnly0 = performance.now();
assert.equal(findEvidence(unclosedOnly, 'src/ProjA.csproj', ctx).length, 0);
const projRefOnlyMs = performance.now() - tProjRefOnly0;
assert.ok(projRefOnlyMs < 500, `20k <ProjectReference sem nenhum > deve ser linear (foi ${projRefOnlyMs.toFixed(1)} ms)`);

const unclosedProjRefs = unclosedOnly + '<ProjectReference Include="..\\..\\ProjB\\ProjB.csproj" />';
const tProjRef0 = performance.now();
const projRefPerfEv = findEvidence(unclosedProjRefs, 'src/ProjA.csproj', ctx);
const projRefMs = performance.now() - tProjRef0;
assert.equal(projRefPerfEv.length, 1);
assert.ok(projRefMs < 500, `20k <ProjectReference sem fechar deve ser linear (foi ${projRefMs.toFixed(1)} ms)`);

const gitmodEv = findEvidence('[submodule "b"]\n  path = vendor/b\n  url = ../ProjB\n', '.gitmodules', ctx);
assert.equal(gitmodEv.length, 1);
assert.equal(gitmodEv[0].target, 'ProjB');
assert.equal(gitmodEv[0].level, 'confirmed_in_code');
console.log('PASS [0021:FR-004][0021:AC-2] manifestos (.csproj + Condition, package.json + BOM, pubspec.yaml + aspas, .gitmodules)');

// [0021:FR-003][0021:AC-3][0021:AC-4] Caminho em .ps1 (confirmada) vs .md (citada)
const ps1Ev = findEvidence('Invoke-Item "c:\\base\\ProjB\\run.ps1"', 'tools/deploy.ps1', ctx);
assert.equal(ps1Ev.length, 1);
assert.equal(ps1Ev[0].level, 'confirmed_in_code');

const mdPathEv = findEvidence('Veja também base/ProjB para detalhes.', 'docs/notas.md', ctx);
assert.equal(mdPathEv.length, 1);
assert.equal(mdPathEv[0].level, 'cited_in_doc');

// Caminho completo sem unidade: ../src/utils/relatorios.js NAO pode casar c:/desenv/utils/relatorios
const falseRelPath = findEvidence("import x from '../src/utils/relatorios.js';", 'src/index.js', ctx);
assert.equal(falseRelPath.length, 0, '../src/utils/relatorios.js não é c:/desenv/utils/relatorios');

const realRelPath = findEvidence('const r = "c:/desenv/utils/relatorios/run.js";', 'src/index.js', ctx);
assert.equal(realRelPath.length, 1);
assert.equal(realRelPath[0].target, 'relatorios');
assert.equal(realRelPath[0].level, 'confirmed_in_code');

// Projeto na raiz da unidade exige a unidade
const rootWrongDrive = findEvidence('Invoke-Item "c:\\RootProj\\run.ps1"', 'tools/a.ps1', ctx);
assert.equal(rootWrongDrive.length, 0, 'projeto na raiz da unidade deve exigir a unidade certa');
const rootRightDrive = findEvidence('Invoke-Item "d:\\RootProj\\run.ps1"', 'tools/a.ps1', ctx);
assert.equal(rootRightDrive.length, 1);
assert.equal(rootRightDrive[0].target, 'RootProj');
console.log('PASS [0021:FR-003][0021:AC-3][0021:AC-4] caminho completo (sem unidade ou com unidade na raiz) em código e doc');

// [0021:AC-5] Nome em README.md vs src/x.js; < 6 letras; prefixo 6+ letras (Vivere x Vivere-App); palavra comum
const readmeEv = findEvidence('Integra com Vivere-App e Kyra e ProjB.', 'README.md', ctx);
assert.equal(readmeEv.length, 1, 'apenas Vivere-App tem >= 6 letras e não dispara prefixo Vivere');
assert.equal(readmeEv[0].target, 'Vivere-App');
assert.equal(readmeEv[0].level, 'name_only');

const readmeVivere = findEvidence('Integra com Vivere apenas.', 'README.md', ctx);
assert.equal(readmeVivere.length, 1);
assert.equal(readmeVivere[0].target, 'Vivere');

const commonWordReadme = findEvidence('Gera relatorios mensais.', 'README.md', ctx);
assert.equal(commonWordReadme.length, 0, 'palavra comum como relatorios nunca vira name_only');

const commonWordPath = findEvidence('Veja desenv/utils/relatorios para detalhes.', 'README.md', ctx);
assert.equal(commonWordPath.length, 1);
assert.equal(commonWordPath[0].target, 'relatorios');
assert.equal(commonWordPath[0].level, 'cited_in_doc');

const codeMention = findEvidence('// usa Vivere-App aqui', 'src/x.js', ctx);
assert.equal(codeMention.length, 0, 'só o nome em código não gera prova');

// Referência ao próprio projeto nunca gera prova
const selfRef = findEvidence('Veja base/ProjA e ProjA.', 'README.md', ctx);
assert.equal(selfRef.length, 0, 'referência ao próprio projeto não gera prova');
console.log('PASS [0021:AC-5] nome em README (>=6 letras, Vivere x Vivere-App, sem palavra comum) e sem auto-referência');

// [0021:AC-6] normalizeRemote
const expectedRemote = 'github.com/alexandre/vivere';
assert.equal(normalizeRemote('https://github.com/Alexandre/Vivere.git'), expectedRemote);
assert.equal(normalizeRemote('git@github.com:alexandre/vivere.git'), expectedRemote);
assert.equal(normalizeRemote('ssh://git@github.com/alexandre/vivere'), expectedRemote);
assert.equal(normalizeRemote('https://user:s3nh4@github.com/alexandre/vivere.git/'), expectedRemote);
assert.equal(normalizeRemote('https://u:ab@cd@github.com/alexandre/vivere.git'), expectedRemote);
assert.equal(normalizeRemote('ssh://host:22/a/b'), normalizeRemote('https://host/a/b'));
console.log('PASS [0021:AC-6] normalizeRemote com ssh, https, porta, @ na senha, .git, caixa e credenciais');

// [0021:FR-016][0021:AC-27] maskSecrets (segredos montados em tempo de execução por concatenação)
const fakeGh = 'ghp' + '_' + 'AbCdEf1234567890';
const fakeGhPat = 'github' + '_pat_' + '11AA22BB33CC44DD';
const fakeSk = 'sk' + '-' + 'test1234567890abcdef';
const fakeAk = 'AKIA' + 'IOSFODNN7EXAMPLE';
const fakeXox = 'xox' + 'b-' + '1234567890-abcdef';
const fakeHex = 'a1b2c3d4'.repeat(4);
const fakeB64 = 'dGhpcyBpcyBhIHNlY3JldCBrZXkgdGhhdCBpcyBsb25n' + '==';
const fakePem = '-----BEGIN ' + 'PRIVATE KEY-----\nMIIEvQIBADAN\n-----END PRIVATE KEY-----';

assert.ok(!maskSecrets(`token=${fakeGh}`).includes(fakeGh));
assert.ok(!maskSecrets(`pat=${fakeGhPat}`).includes(fakeGhPat));
assert.ok(!maskSecrets(`api_key: "${fakeSk}"`).includes(fakeSk));
assert.ok(!maskSecrets(`key=${fakeAk}`).includes(fakeAk));
assert.ok(!maskSecrets(`slack=${fakeXox}`).includes(fakeXox));
assert.ok(!maskSecrets(`secret=${fakeHex}`).includes(fakeHex));
assert.ok(!maskSecrets(fakeB64).includes('dGhpcyBpcy'));
assert.ok(!maskSecrets(`https://admin:minhasenha@host.local/repo`).includes('minhasenha'));
assert.equal(maskSecrets(fakePem), '(trecho omitido: parece conter segredo)');

// Casos de vazamento bloqueados pela auditoria
const secVal = 'SegredoSuperX99';
assert.ok(!maskSecrets(`{"password": "${secVal}"}`).includes(secVal), 'JSON "password": "X"');
assert.ok(!maskSecrets(`{"password": "${secVal}", "host": "localhost"}`).includes(secVal), 'JSON "password": "X", seguido de virgula');
assert.ok(!maskSecrets(`DB_PASSWORD=${secVal}`).includes(secVal), 'DB_PASSWORD=X');
assert.ok(!maskSecrets(`GITHUB_TOKEN=${secVal}`).includes(secVal), 'GITHUB_TOKEN=X');
assert.ok(!maskSecrets(`client_secret=${secVal}`).includes(secVal), 'client_secret=X');
assert.ok(!maskSecrets(`passwd=${secVal}`).includes(secVal), 'passwd=X');
assert.ok(!maskSecrets(`pwd=${secVal}`).includes(secVal), 'pwd=X');
assert.ok(!maskSecrets(`Authorization: Bearer ${secVal}`).includes(secVal), 'Authorization: Bearer X');
assert.ok(!maskSecrets(`Bearer ${secVal}`).includes(secVal), 'Bearer X');
assert.ok(!maskSecrets(`-Password "${secVal}"`).includes(secVal), '-Password "X"');
const maskedSpace = maskSecrets(`senha: abc ${secVal}`);
assert.ok(!maskedSpace.includes('abc') && !maskedSpace.includes(secVal), 'senha: abc X');
assert.ok(!maskSecrets(`https://${secVal}@host.local/repo`).includes(secVal), 'https://TOKEN@host');
const maskedAt = maskSecrets(`https://u:ab@cd@host.local/repo`);
assert.ok(!maskedAt.includes('ab') && !maskedAt.includes('cd'), 'https://u:ab@cd@host');

// Formas complexas ou delimitadores internos devem omitir o trecho inteiro sem vazar resto do valor
const OMIT_TXT = '(trecho omitido: parece conter segredo)';
assert.equal(maskSecrets(`PASSWORD=Ab1;${secVal}`), OMIT_TXT, 'PASSWORD=Ab1;X omite trecho inteiro');
assert.equal(maskSecrets(`senha=Ab1,${secVal}`), OMIT_TXT, 'senha=Ab1,X omite trecho inteiro');
assert.equal(maskSecrets(`DB_PASSWORD=Ab1)${secVal}`), OMIT_TXT, 'DB_PASSWORD=Ab1)X omite trecho inteiro');
assert.equal(maskSecrets(`token: Ab1}${secVal}`), OMIT_TXT, 'token: Ab1}X omite trecho inteiro');
assert.equal(maskSecrets(`token = os.getenv("K", "${secVal}")`), OMIT_TXT, 'os.getenv omite trecho inteiro');
assert.equal(maskSecrets(`password=getEnv('A')||'${secVal}'`), OMIT_TXT, 'getEnv|| omite trecho inteiro');
assert.equal(maskSecrets(`<add key="Password" value="${secVal}"/>`), OMIT_TXT, 'XML add key Password omite trecho inteiro');
assert.equal(maskSecrets(`ConvertTo-SecureString "${secVal}" -AsPlainText`), OMIT_TXT, 'ConvertTo-SecureString omite trecho inteiro');

// Caminhos e nomes longos (>=32 chars com dígitos e hífens) NÃO podem ser engolidos
const pathForward = 'c:/desenv/utils/AppDevelopmentControl-spec-0021/src';
assert.equal(maskSecrets(pathForward), pathForward, 'caminho com / deve permanecer visível');
const pathBack = 'c:\\desenv\\utils\\AppDevelopmentControl-spec-0021\\src';
assert.equal(maskSecrets(pathBack), pathBack, 'caminho com \\ deve permanecer visível');
const longProjName = 'AppDevelopmentControl-spec-0021-v2';
assert.equal(maskSecrets(longProjName), longProjName, 'nome >=32 chars com dígitos e hífens não pode ser mascarado');

const longLine = `const x = "base/ProjB"; const token = "${fakeGh}"; ` + 'a'.repeat(200);
const snip = snippetAround(longLine, 10);
assert.ok(snip.length <= 160);
assert.ok(!snip.includes(fakeGh));

// Linha > 2000 chars com caminho no fim nao trava nem passa por maskSecrets (AC-27, NFR-001)
const giantLine = 'token=a,'.repeat(20000) + 'c:/base/ProjB';
const tGiant0 = performance.now();
const giantEv = findEvidence(giantLine, 'src/huge.js', ctx);
const giantElapsed = performance.now() - tGiant0;
assert.equal(giantEv.length, 1);
assert.ok(giantEv[0].snippet.includes('base/ProjB'), 'linha > 2000 chars deve preservar apenas trecho casado');
assert.ok(!giantEv[0].snippet.includes('token=a'), 'linha > 2000 chars nao deve vazar o resto da linha');
assert.ok(giantElapsed < 1000, `findEvidence em linha > 160 KB deve ser rapido (foi ${giantElapsed.toFixed(1)} ms)`);

// Linha com indentação grande e casamento no fim deve garantir o trecho casado dentro dos 160 chars
const indentedLine = ' '.repeat(220) + 'const prefixo = "' + 'z'.repeat(180) + '"; const p = "c:/desenv/utils/relatorios";';
const matchPos = indentedLine.indexOf('desenv/utils/relatorios');
const indentedSnip = snippetAround(indentedLine, matchPos);
assert.ok(indentedSnip.length <= 160);
assert.ok(indentedSnip.includes('desenv/utils/relatorios'), 'snippetAround deve preservar o trecho casado mesmo após indentação grande');

// Item 1 (auditoria T3): linha > 2000 chars com matchLen=0 ou package.json minificado com \/ nao vaza segredo
const pkgSecret = 'SegredoPkg' + 'Min99';
const pad2k = 'x'.repeat(2100);
const minifiedPkgEscaped = `{"config":{"password":"${pkgSecret}"},"pad":"${pad2k}","dependencies":{"b":"file:..\\/ProjB"}}`;
assert.equal(snippetAround(minifiedPkgEscaped, 0, 0).includes(pkgSecret), false, 'snippetAround >2000 sem matchLen nao pode vazar inicio da linha');
const minPkgEv = findEvidence(minifiedPkgEscaped, 'package.json', ctx);
assert.equal(minPkgEv.length, 1);
assert.equal(minPkgEv[0].snippet.includes(pkgSecret), false, 'package.json minificado com \\/ nao pode vazar password');
const minifiedPkgUni = `{"config":{"password":"${pkgSecret}"},"pad":"${pad2k}","dependencies":{"b":"file:..\\u002fProjB"}}`;
const minPkgUniEv = findEvidence(minifiedPkgUni, 'package.json', ctx);
assert.equal(minPkgUniEv.length, 1);
assert.equal(minPkgUniEv[0].snippet.includes(pkgSecret), false, 'package.json minificado com \\u002f nao pode vazar password');

// Item 5 (auditoria T3): pubspec.yaml e .gitmodules com 120 mil linhas em branco nao travam (O(N^2))
const blank120k = '\n'.repeat(120_000);
const tPub0 = performance.now();
const pubBlankEv = findEvidence(`${blank120k}dependencies:\n  b:\n    path: ../ProjB\n`, 'pubspec.yaml', ctx);
const pubBlankMs = performance.now() - tPub0;
assert.equal(pubBlankEv.length, 1);
assert.ok(pubBlankMs < 500, `pubspec.yaml com 120k linhas vazias deve ser rapido (foi ${pubBlankMs.toFixed(1)} ms)`);
const tGm0 = performance.now();
const gmBlankEv = findEvidence(`${blank120k}[submodule "b"]\n  url = ../ProjB\n`, '.gitmodules', ctx);
const gmBlankMs = performance.now() - tGm0;
assert.equal(gmBlankEv.length, 1);
assert.ok(gmBlankMs < 500, `.gitmodules com 120k linhas vazias deve ser rapido (foi ${gmBlankMs.toFixed(1)} ms)`);
console.log('PASS [0021:FR-016][0021:AC-27] maskSecrets (sem vazamentos e sem apagar provas) e snippetAround (<= 160 chars)');

// =====================================================================
// T2: Busca somente leitura com cache em fixture real no %TEMP%
// =====================================================================
console.log('\n=== SPEC-0021: Testes de busca somente leitura com cache (T2) ===');

// [0021:FR-005] Verificação estática: link-search.js não importa child_process nem usa APIs de escrita
const searchSrc = fs.readFileSync(new URL('../src/link-search.js', import.meta.url), 'utf8');
assert.equal(/child_process/.test(searchSrc), false, 'link-search.js não pode importar child_process');
assert.equal(/\b(writeFile|writeFileSync|appendFile|rename|unlink|rmSync|mkdir)\b/.test(searchSrc), false, 'link-search.js não pode conter escrita/remoção');
console.log('PASS [0021:FR-005] link-search.js estritamente somente leitura (sem child_process nem escrita)');

function hashTree(rootDir) {
  const map = new Map();
  function walk(dir) {
    const ents = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of ents) {
      if (e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === '.git') continue;
        walk(full);
      } else if (e.isFile()) {
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        const h = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        map.set(rel, h);
      }
    }
  }
  walk(rootDir);
  return map;
}

const guid = crypto.randomUUID();
const tmpBase = path.join(os.tmpdir(), 'agy', guid, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpBase, 'repos');
const outsideRoot = path.join(tmpBase, 'outside');
fs.mkdirSync(reposRoot, { recursive: true });
fs.mkdirSync(outsideRoot, { recursive: true });

const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function runGit(args, cwd) {
  return execFileSync('git', args, { cwd, env: gitEnv, windowsHide: true, stdio: 'pipe', encoding: 'utf8' });
}

try {
  // Pasta fora das raízes permitidas para testar junção
  fs.writeFileSync(path.join(outsideRoot, 'fora.md'), 'Contém SegredoFora e ProjBeta\n');

  // 3 projetos git temporários
  const dirA = path.join(reposRoot, 'ProjAlpha');
  const dirB = path.join(reposRoot, 'ProjBeta');
  const dirG = path.join(reposRoot, 'ProjGamma');
  fs.mkdirSync(path.join(dirA, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirA, 'node_modules', 'dep-pkg'), { recursive: true });
  fs.mkdirSync(path.join(dirA, 'Bin', 'Debug'), { recursive: true });
  fs.mkdirSync(path.join(dirA, 'Obj'), { recursive: true });
  fs.mkdirSync(path.join(dirB, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dirG, 'src'), { recursive: true });

  fs.writeFileSync(path.join(dirA, 'README.md'), `# ProjAlpha\nVeja ${dirB} para detalhes.\n`);
  fs.writeFileSync(path.join(dirA, 'src', 'run.ps1'), `Write-Host "${dirB}"\n`);
  fs.writeFileSync(path.join(dirA, 'node_modules', 'dep-pkg', 'README.md'), `${dirG} não deve ser lido\n`);
  fs.writeFileSync(path.join(dirA, 'Bin', 'Debug', 'app.js'), `const p = "${dirG}"; // Bin/ deve ser ignorado\n`);
  fs.writeFileSync(path.join(dirA, 'Obj', 'gen.js'), `const p = "${dirG}"; // Obj/ deve ser ignorado\n`);
  fs.writeFileSync(path.join(dirA, 'gigante.md'), `${dirG} `.repeat(30_000)); // > 400 KB
  fs.writeFileSync(path.join(dirA, 'atalho.lnk'), 'fake-shortcut-outside');

  // Junção real apontando para fora do projeto (Windows) ou symlink (outros SOs)
  const juncPath = path.join(dirA, 'junc_fora');
  if (process.platform === 'win32') {
    execFileSync('cmd', ['/c', 'mklink', '/J', juncPath, outsideRoot], { windowsHide: true, stdio: 'ignore' });
  } else {
    fs.symlinkSync(outsideRoot, juncPath, 'dir');
  }

  fs.writeFileSync(path.join(dirB, 'README.md'), '# ProjBeta\nProjeto independente.\n');
  fs.writeFileSync(path.join(dirB, 'src', 'index.js'), 'export const b = 1;\n');

  fs.writeFileSync(path.join(dirG, 'README.md'), '# ProjGamma\nIntegra com ProjBeta aqui.\n');
  fs.writeFileSync(path.join(dirG, 'src', 'index.js'), 'export const g = 1;\n');

  for (const d of [dirA, dirB, dirG]) {
    runGit(['init', '-b', 'agy/fixture'], d);
    runGit(['add', '.'], d);
    runGit(['commit', '-m', 'init'], d);
  }

  // Remotos compartilhados (com credencial em um e porta/ssh no outro) para AC-6
  runGit(['remote', 'add', 'origin', 'https://usuario:s3nh4F0rt3@github.com/Org/SharedRepo.git'], dirB);
  runGit(['remote', 'add', 'origin', 'ssh://git@github.com:22/org/sharedrepo.git'], dirG);

  // Worktree real criada com git worktree add (AC-7)
  const dirAwt = path.join(reposRoot, 'ProjAlpha-wt');
  runGit(['worktree', 'add', '-b', 'agy/wt', dirAwt], dirA);
  // Mesmo citando ProjAlpha, pertence ao mesmo grupo e NÃO pode gerar auto-sugestão
  fs.writeFileSync(path.join(dirAwt, 'src', 'ref.js'), `const a = "${dirA.replace(/\\/g, '/')}"; const b = "${dirB.replace(/\\/g, '/')}";\n`);

  // Pasta órfã com arquivo .git apontando para worktree de ProjAlpha
  const dirOrphan = path.join(reposRoot, 'ProjOrphan');
  fs.mkdirSync(path.join(dirOrphan, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dirOrphan, '.git'), 'gitdir: ../ProjAlpha/.git/worktrees/orphan-missing\n');
  fs.writeFileSync(path.join(dirOrphan, 'README.md'), `# Órfã\nCita ${dirA} que é do mesmo grupo.\n`);

  // Conferir repoGroupOf
  const gA = await repoGroupOf(dirA, [reposRoot]);
  const gWt = await repoGroupOf(dirAwt, [reposRoot]);
  const gOrph = await repoGroupOf(dirOrphan, [reposRoot]);
  assert.equal(gA.groupId, gWt.groupId, 'worktree real deve compartilhar grupo git com o principal');
  assert.equal(gA.groupId, gOrph.groupId, 'pasta órfã com arquivo .git deve compartilhar grupo git');

  const projects = [
    { name: 'ProjAlpha', path: dirA, worktrees: [{ name: 'ProjAlpha-wt', path: dirAwt }] },
    { name: 'ProjAlpha-wt', path: dirAwt, isWorktree: true },
    { name: 'ProjOrphan', path: dirOrphan, isWorktree: true },
    { name: 'ProjBeta', path: dirB },
    { name: 'ProjGamma', path: dirG },
  ];

  const hashesBefore = hashTree(reposRoot);
  const repo = createMemorySearchRepo();

  // 1ª busca: lê todos os elegíveis, pula gigante (>400KB), node_modules, atalho .lnk e junção
  const r1 = await searchPortfolioLinks({ projects, repo, allowedRoots: [reposRoot] });
  assert.ok(r1.stats.filesRead > 0, '1ª busca deve ler arquivos elegíveis');
  assert.ok(r1.stats.skippedLarge >= 1, 'arquivo > 400 KB deve ser contado em pulados');
  assert.ok(r1.stats.skippedDirs >= 1, 'node_modules deve ser contado em pastas ignoradas');
  assert.ok(r1.stats.skippedLinks >= 2, 'junção e atalho .lnk devem ser recusados e contados');

  assert.ok(
    r1.evidence.some((e) => e.origin === 'ProjAlpha' && e.target === 'ProjBeta' && e.level === 'confirmed_in_code'),
    'deve detectar prova confirmada de ProjAlpha -> ProjBeta em src/run.ps1',
  );
  // Nenhuma prova vinda de fora (junção), de node_modules, Bin/, Obj/, gigante.md ou do mesmo grupo git
  assert.equal(r1.evidence.some((e) => e.file.includes('fora.md')), false, 'junção não pode ser lida');
  assert.equal(r1.evidence.some((e) => e.file.includes('node_modules')), false, 'node_modules não pode ser lido');
  assert.equal(r1.evidence.some((e) => /^Bin\//i.test(e.file) || /^Obj\//i.test(e.file)), false, 'Bin/ e Obj/ devem ser ignorados sem diferenciar maiusculas');
  assert.equal(r1.evidence.some((e) => e.file === 'gigante.md'), false, 'arquivo > 400KB não pode gerar prova');
  assert.equal(
    r1.evidence.some((e) => e.origin === 'ProjAlpha' && e.target === 'ProjAlpha'),
    false,
    'worktree/órfã do mesmo grupo nunca sugere o principal',
  );
  // Cópia no mesmo grupo NÃO pode duplicar prova do principal (AC-7/FR-013)
  const runPs1Evs = r1.evidence.filter((e) => e.origin === 'ProjAlpha' && e.target === 'ProjBeta' && e.file === 'src/run.ps1');
  assert.equal(runPs1Evs.length, 1, 'cópia listada no mesmo grupo não pode duplicar prova do principal');
  assert.equal(r1.projectStats.some((s) => s.project === 'ProjAlpha-wt' || s.project === 'ProjOrphan'), false, 'conteúdo é buscado apenas no canônico do grupo');
  // ProjBeta e ProjGamma compartilham remoto sem credencial exposta (AC-6)
  const remoteEv = r1.evidence.find((e) => e.signal === 'git-remote');
  assert.ok(remoteEv, 'deve detectar mesmo repositório remoto entre ProjBeta e ProjGamma');
  assert.equal(remoteEv.origin, 'ProjBeta');
  assert.equal(remoteEv.target, 'ProjGamma');
  assert.equal(remoteEv.snippet.includes('s3nh4F0rt3'), false, 'credencial nunca pode aparecer na prova do remoto');
  console.log('PASS [0021:FR-017][0021:NFR-005][0021:AC-6][0021:AC-7] junção, .lnk, >400KB, node_modules, worktree/órfã e remoto');

  // 2ª busca sem mudanças: 0 arquivos lidos (tudo no cache)
  const r2 = await searchPortfolioLinks({ projects, repo, allowedRoots: [reposRoot] });
  assert.equal(r2.stats.filesRead, 0, '2ª busca sem alterações deve ler 0 arquivos');
  assert.ok(r2.stats.filesCached >= r1.stats.filesRead, 'arquivos devem vir do cache');
  assert.equal(r2.evidence.length, r1.evidence.length, 'provas devem permanecer idênticas via cache');
  console.log('PASS [0021:FR-001] 2ª busca sem mudanças lê 0 arquivos (cache incremental)');

  // Alterar 1 arquivo em ProjBeta -> relê apenas esse 1 arquivo
  const betaReadme = path.join(dirB, 'README.md');
  const prevStat = fs.statSync(betaReadme);
  fs.writeFileSync(betaReadme, `# ProjBeta\nAtualizado agora com ${dirA}.\n`);
  const bumpedMtime = new Date(prevStat.mtimeMs + 5000);
  fs.utimesSync(betaReadme, bumpedMtime, bumpedMtime);

  const r3 = await searchPortfolioLinks({ projects, repo, allowedRoots: [reposRoot] });
  assert.equal(r3.stats.filesRead, 1, 'arquivo alterado deve ser o único relido');
  assert.ok(
    r3.evidence.some((e) => e.origin === 'ProjBeta' && e.target === 'ProjAlpha' && e.level === 'cited_in_doc'),
    'nova citação após edição deve aparecer nas provas',
  );
  console.log('PASS [0021:FR-001] arquivo alterado relê apenas 1 arquivo');

  // Adicionar projeto novo -> assinatura do portfólio muda e relê tudo
  const dirD = path.join(reposRoot, 'ProjDelta');
  fs.mkdirSync(dirD, { recursive: true });
  fs.writeFileSync(path.join(dirD, 'README.md'), '# ProjDelta\nNovo projeto.\n');
  const projectsWithDelta = [...projects, { name: 'ProjDelta', path: dirD }];
  const r4 = await searchPortfolioLinks({ projects: projectsWithDelta, repo, allowedRoots: [reposRoot] });
  assert.equal(r4.stats.fullRescan, true, 'projeto novo deve invalidar assinatura e reler tudo');
  assert.ok(r4.stats.filesRead >= r1.stats.filesRead + 1, 'todos os arquivos elegíveis devem ser relidos');
  console.log('PASS [0021:FR-001] projeto novo invalida assinatura do portfólio e relê tudo');

  // onlyProject (AC-26): ignora cache só de ProjAlpha e não toca os outros; membro não canônico resolve para o canônico
  const r5 = await searchPortfolioLinks({
    projects: projectsWithDelta,
    repo,
    allowedRoots: [reposRoot],
    onlyProject: 'ProjAlpha',
  });
  assert.equal(r5.stats.projectsScanned, 1, 'onlyProject deve varrer apenas 1 projeto');
  assert.equal(r5.projectStats.length, 1);
  assert.equal(r5.projectStats[0].project, 'ProjAlpha');
  assert.ok(r5.projectStats[0].filesRead > 0, 'onlyProject deve ignorar cache do projeto pedido');
  assert.equal(r5.stats.filesRead, r5.projectStats[0].filesRead, 'nenhum outro projeto pode ter arquivo lido');

  const r5Wt = await searchPortfolioLinks({
    projects: projectsWithDelta,
    repo,
    allowedRoots: [reposRoot],
    onlyProject: 'ProjAlpha-wt',
  });
  assert.equal(r5Wt.projectStats.length, 1);
  assert.equal(r5Wt.projectStats[0].project, 'ProjAlpha', 'onlyProject de um membro deve resolver para o canônico');
  console.log('PASS [0021:AC-26][0021:NFR-003] onlyProject reexamina somente o projeto pedido (inclusive via membro do grupo)');

  // Item 2 (auditoria): arquivo de ~400 KB em uma única linha ('token=a,' repetido + caminho) termina em < 2 s e não lança RangeError
  const bigLineFile = path.join(dirD, 'src', 'minified.js');
  fs.mkdirSync(path.dirname(bigLineFile), { recursive: true });
  fs.writeFileSync(bigLineFile, 'token=a,'.repeat(20_000) + `const x = "${dirB.replace(/\\/g, '/')}";` + 'x'.repeat(230_000));
  const tBig0 = performance.now();
  const rBig = await searchPortfolioLinks({
    projects: projectsWithDelta,
    repo,
    allowedRoots: [reposRoot],
    onlyProject: 'ProjDelta',
  });
  const bigMs = performance.now() - tBig0;
  assert.ok(bigMs < 2000, `arquivo ~400 KB em uma linha deve terminar em < 2 s (foi ${bigMs.toFixed(1)} ms)`);
  assert.ok(
    rBig.evidence.some((e) => e.origin === 'ProjDelta' && e.target === 'ProjBeta' && e.file === 'src/minified.js'),
    'deve achar prova em arquivo grande de uma linha sem quebrar',
  );
  console.log(`PASS [0021:NFR-001] arquivo ~400 KB em uma linha concluido em ${bigMs.toFixed(1)} ms (< 2000 ms)`);

  // Item 3 (auditoria): erro de leitura (EBUSY) na 1ª busca não pode gravar o arquivo no cache
  const retryFile = path.join(dirD, 'src', 'retry.js');
  fs.writeFileSync(retryFile, `const ref = "${dirB.replace(/\\/g, '/')}";\n`);
  const origReadFile = fs.promises.readFile;
  let injectedEbusy = false;
  fs.promises.readFile = async (target, ...args) => {
    if (!injectedEbusy && path.resolve(String(target)) === path.resolve(retryFile)) {
      injectedEbusy = true;
      const err = new Error('EBUSY: resource busy');
      err.code = 'EBUSY';
      throw err;
    }
    return origReadFile.call(fs.promises, target, ...args);
  };
  let rEbusy1;
  try {
    rEbusy1 = await searchPortfolioLinks({ projects: projectsWithDelta, repo, allowedRoots: [reposRoot] });
  } finally {
    fs.promises.readFile = origReadFile;
  }
  assert.ok(rEbusy1.stats.errors >= 1, 'EBUSY deve ser contado em errors');
  assert.equal(rEbusy1.evidence.some((e) => e.file === 'src/retry.js'), false);
  const rEbusy2 = await searchPortfolioLinks({ projects: projectsWithDelta, repo, allowedRoots: [reposRoot] });
  assert.ok(
    rEbusy2.evidence.some((e) => e.origin === 'ProjDelta' && e.target === 'ProjBeta' && e.file === 'src/retry.js'),
    'arquivo que falhou ao ler na 1a busca nao pode ficar preso no cache e deve ser lido na 2a',
  );
  console.log('PASS [0021:FR-001] falha EBUSY nao entra no cache e e reprocessada na busca seguinte');

  // Item 4 (auditoria): projeto indisponivel durante releitura geral tem seu cache zerado para reler quando voltar
  const dirE = path.join(reposRoot, 'ProjEpsilon');
  fs.mkdirSync(dirE, { recursive: true });
  const dirDReal = path.join(reposRoot, 'ProjDelta');
  // ProjGamma já existe; vamos criar ProjZeta depois enquanto ProjDelta fica indisponivel
  const dirDeltaHidden = path.join(tmpBase, 'ProjDelta-hidden');
  fs.writeFileSync(path.join(dirD, 'README.md'), `# ProjDelta\nCita ${dirE} antes de sumir.\n`);
  // Primeiro busca com ProjDelta presente (cacheado)
  await searchPortfolioLinks({ projects: projectsWithDelta, repo, allowedRoots: [reposRoot] });
  // Agora move ProjDelta para fora (indisponivel) e adiciona ProjEpsilon (muda assinatura do portfolio)
  fs.renameSync(dirD, dirDeltaHidden);
  try {
    const projectsMissingDelta = [...projectsWithDelta, { name: 'ProjEpsilon', path: dirE }];
    const rMissing = await searchPortfolioLinks({ projects: projectsMissingDelta, repo, allowedRoots: [reposRoot] });
    assert.ok(rMissing.stats.errors >= 1, 'projeto indisponivel deve registrar erro');
  } finally {
    fs.renameSync(dirDeltaHidden, dirDReal);
  }
  const rBack = await searchPortfolioLinks({
    projects: [...projectsWithDelta, { name: 'ProjEpsilon', path: dirE }],
    repo,
    allowedRoots: [reposRoot],
  });
  assert.ok(
    rBack.evidence.some((e) => e.origin === 'ProjDelta' && e.target === 'ProjEpsilon'),
    'ao voltar apos indisponibilidade durante releitura geral, projeto deve reler arquivos e achar o novo alvo',
  );
  console.log('PASS [0021:FR-001] projeto indisponivel durante releitura geral tem cache zerado e rele ao voltar');

  // Integridade total dos arquivos da fixture (FR-005): hashes idênticos antes e depois (excluindo README.md alterado de propósito para o teste)
  const hashesAfter = hashTree(reposRoot);
  for (const [rel, h] of hashesBefore.entries()) {
    if (rel === 'ProjBeta/README.md') continue;
    assert.equal(hashesAfter.get(rel), h, `arquivo da fixture não pode ser modificado pela busca: ${rel}`);
  }
  console.log('PASS [0021:FR-005] hashes da fixture idênticos antes e depois da busca');

  // =====================================================================
  // T3: Persistência SQLite (provas, cache, marcas, log, prefs e prova na ligação)
  // =====================================================================
  console.log('\n=== SPEC-0021: Testes de persistência em SQLite e normalizeLink/mergeLinks (T3) ===');

  const dbNewPath = path.join(tmpBase, 't3-fresh.db');
  const db1 = new AppDb(dbNewPath);
  try {
    // Migração idempotente (rodar init duas vezes)
    db1.init();

    const tables = new Set(
      db1.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name),
    );
    for (const t of [
      'link_evidence',
      'link_search_files',
      'link_search_runs',
      'link_suggestion_marks',
      'link_suggestion_log',
      'link_prefs',
    ]) {
      assert.ok(tables.has(t), `tabela ${t} deve existir no banco novo`);
    }
    const linkCols = new Set(db1.db.prepare('PRAGMA table_info(project_links)').all().map((c) => c.name));
    assert.ok(linkCols.has('evidence_json') && linkCols.has('evidence_level'), 'project_links deve ter colunas de prova');
    console.log('PASS [0021:T3] banco novo criado com 6 tabelas e colunas de prova (init idempotente)');

    // Busca com repositório SQLite real (1ª busca lê; 2ª busca usa cache e lê 0)
    const dbRepo = db1.getLinkSearchRepo();
    const s1 = await searchPortfolioLinks({
      projects: [...projectsWithDelta, { name: 'ProjEpsilon', path: dirE }],
      repo: dbRepo,
      allowedRoots: [reposRoot],
    });
    assert.ok(s1.stats.filesRead > 0);
    const summary1 = db1.getLastLinkSearchSummary();
    assert.ok(summary1 && summary1.projectsScanned >= 3 && summary1.filesRead === s1.stats.filesRead);
    assert.ok(db1.getAllLinkEvidence().length > 0);
    const pairEv = db1.getPairLinkEvidence('ProjAlpha', 'ProjBeta');
    assert.ok(pairEv.length >= 1 && pairEv[0].level === 'confirmed_in_code');

    const s2 = await searchPortfolioLinks({
      projects: [...projectsWithDelta, { name: 'ProjEpsilon', path: dirE }],
      repo: dbRepo,
      allowedRoots: [reposRoot],
    });
    assert.equal(s2.stats.filesRead, 0, '2a busca com repositorio SQLite deve ler 0 arquivos');
    assert.ok(s2.stats.filesCached >= s1.stats.filesRead);
    const summary2 = db1.getLastLinkSearchSummary();
    assert.ok(summary2 && summary2.projectsScanned >= 3 && summary2.filesRead === 0 && summary2.filesCached >= s1.stats.filesRead);
    console.log('PASS [0021:T3] busca incremental persistida no SQLite (cache e resumo da ultima busca)');

    // Marcas do usuário (recusa, desfazer, silenciar), preferências e log só-acrescenta
    db1.rejectLinkSuggestion({ from: 'ProjAlpha', to: 'ProjBeta', level: 'confirmed_in_code', reason: 'nao depende' });
    assert.equal(db1.getRejectedLinkSuggestions().length, 1);
    assert.equal(db1.getRejectedLinkSuggestions()[0].reason, 'nao depende');

    const reopened = db1.reopenLinkSuggestion({ from: 'ProjAlpha', to: 'ProjBeta' });
    assert.equal(reopened.reopened, true);
    assert.equal(db1.getRejectedLinkSuggestions().length, 0);

    db1.appendLinkSuggestionLog({ decision: 'accepted', from: 'ProjAlpha', to: 'ProjBeta', level: 'confirmed_in_code' });
    db1.rejectLinkSuggestion({ from: 'ProjGamma', to: 'ProjBeta', level: 'cited_in_doc', reason: 'exemplo' });

    const logCount = db1.db.prepare('SELECT COUNT(*) AS n FROM link_suggestion_log').get().n;
    assert.equal(logCount, 4, 'log deve ser estritamente so-acrescenta (rejected, reopened, accepted, rejected)');

    const rates = db1.getLinkSuggestionAcceptanceRates();
    assert.deepEqual(rates.byLevel.confirmed_in_code, { accepted: 1, rejected: 0, decided: 1 });
    assert.deepEqual(rates.byLevel.cited_in_doc, { accepted: 0, rejected: 1, decided: 1 });

    db1.silenceLinkTarget('ProjGamma');
    assert.equal(db1.getSilencedLinkTargets().length, 1);
    assert.equal(db1.unsilenceLinkTarget('ProjGamma').unsilenced, true);
    assert.equal(db1.getSilencedLinkTargets().length, 0);
    db1.silenceLinkTarget('ProjGamma');

    db1.setLinkPref('show_name_mentions', true);
    assert.equal(db1.getLinkPref('show_name_mentions'), true);
    assert.equal(db1.getAllLinkPrefs().show_name_mentions, true);

    // Recriar tabelas derivadas e purgar projetos removidos NÃO pode apagar marcas do usuário, log ou prefs
    db1.db.exec('DROP TABLE link_evidence; DROP TABLE link_search_files; DROP TABLE link_search_runs;');
    db1.initLinkSuggestionTables();
    db1.saveProjectSearch('ProjAlpha', {
      files: new Map([['README.md', { size: 10, mtimeMs: 1 }]]),
      evidence: [{ origin: 'ProjAlpha', target: 'ProjBeta', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'x' }],
      remotes: [],
      stats: { filesRead: 1 },
    });
    db1.purgeRemovedLinkProjects(['ProjAlpha']);

    assert.equal(db1.getRejectedLinkSuggestions().length, 1, 'recusa deve sobreviver a recriacao de derivadas e purga');
    assert.equal(db1.getSilencedLinkTargets().length, 1, 'silenciado deve sobreviver a recriacao de derivadas e purga');
    assert.equal(db1.db.prepare('SELECT COUNT(*) AS n FROM link_suggestion_log').get().n, 4, 'log deve sobreviver');
    assert.equal(db1.getLinkPref('show_name_mentions'), true, 'preferencia deve sobreviver');
    console.log('PASS [0021:FR-010][0021:FR-011][0021:FR-015][0021:AC-25] marcas, silenciados, prefs e log preservados');

    // Prova na ligação (rascunho -> gravada -> declarada no projeto) em db + normalizeLink/mergeLinks
    const draftEvidence = {
      level: 'confirmed_in_code',
      proofs: [{ file: 'src/run.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'Write-Host ...' }],
    };
    const draftLink = {
      link_key: linkKey('ProjAlpha', 'depends_on', 'ProjBeta'),
      from: 'ProjAlpha',
      to: 'ProjBeta',
      kind: 'depends_on',
      strength: 'soft',
      note: 'via sugestao',
      evidence: draftEvidence,
    };
    assert.deepEqual(normalizeLink(draftLink).link.evidence, draftEvidence, 'normalizeLink deve carregar campo opcional evidence');
    db1.createLinkDraft(draftLink);
    const inpDraft = db1.getLinkInputs();
    assert.equal(inpDraft.rascunhos.length, 1);
    assert.deepEqual(inpDraft.rascunhos[0].evidence, draftEvidence);
    const mergedDraft = mergeLinks(inpDraft.declaradas, inpDraft.rascunhos, inpDraft.gravadas, [
      { name: 'ProjAlpha' },
      { name: 'ProjBeta' },
    ]);
    assert.deepEqual(mergedDraft.links[0].evidence, draftEvidence);

    db1.markLinkWritten(draftLink, { writtenAt: '2026-12-08T12:00:00Z', sha256: 'abc123' });
    const inpWritten = db1.getLinkInputs();
    assert.equal(inpWritten.gravadas.length, 1);
    assert.deepEqual(inpWritten.gravadas[0].evidence, draftEvidence);
    const mergedWritten = mergeLinks(
      [{ project: 'ProjAlpha', dirty: true, links: [{ project: 'ProjBeta', kind: 'depends_on', strength: 'soft' }] }],
      inpWritten.rascunhos,
      inpWritten.gravadas,
      [{ name: 'ProjAlpha' }, { name: 'ProjBeta' }],
    );
    assert.deepEqual(mergedWritten.links[0].evidence, draftEvidence, 'mergeLinks deve manter prova da ligacao gravada');

    // Item 2 (auditoria T3): mergeLinks ignora evidence vinda de declarada (external_dependencies) e prefere written.evidence
    const mergedDeclaredLeak = mergeLinks(
      [{
        project: 'ProjAlpha',
        dirty: false,
        links: [{
          project: 'ProjGamma',
          kind: 'related',
          evidence: { level: 'confirmed_in_code', proofs: [{ snippet: 'segredo-cru-no-arquivo' }] },
        }],
      }],
      [],
      [],
      [{ name: 'ProjAlpha' }, { name: 'ProjGamma' }],
    );
    assert.equal(mergedDeclaredLeak.links[0].evidence, undefined, 'prova em arquivo declarado deve ser ignorada');

    const dbWrittenEv = { level: 'cited_in_doc', proofs: [{ file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'do banco' }] };
    const mergedDeclaredAndWritten = mergeLinks(
      [{
        project: 'ProjAlpha',
        dirty: false,
        links: [{
          project: 'ProjBeta',
          kind: 'depends_on',
          strength: 'soft',
          evidence: { level: 'confirmed_in_code', proofs: [{ snippet: 'arquivo-injetado' }] },
        }],
      }],
      [],
      [{ from: 'ProjAlpha', to: 'ProjBeta', kind: 'depends_on', strength: 'soft', evidence: dbWrittenEv }],
      [{ name: 'ProjAlpha' }, { name: 'ProjBeta' }],
    );
    assert.deepEqual(mergedDeclaredAndWritten.links[0].evidence, dbWrittenEv, 'ligacao declarada gravada pelo painel deve usar written.evidence do banco');

    // Item 3 (auditoria T3): getPairLinkEvidence com maiuscula acentuada (ex.: Ebano -> Agua)
    db1.saveProjectSearch('Ébano', {
      files: new Map([['README.md', { size: 10, mtimeMs: 1 }]]),
      evidence: [{ origin: 'Ébano', target: 'Água', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'agua' }],
      remotes: [],
      stats: { filesRead: 1 },
    });
    assert.equal(db1.getPairLinkEvidence('Ébano', 'Água').length, 1, 'getPairLinkEvidence deve casar maiuscula acentuada');
    assert.equal(db1.getPairLinkEvidence('ébano', 'água').length, 1, 'getPairLinkEvidence deve ser case-insensitive com acento');

    // Item 4 (auditoria T3): rascunho com prova -> gravar -> desfazer -> novo rascunho manual NAO herda prova antiga
    const manualKey = linkKey('ProjGamma', 'depends_on', 'ProjAlpha');
    const draftWithEv = {
      link_key: manualKey,
      from: 'ProjGamma',
      to: 'ProjAlpha',
      kind: 'depends_on',
      strength: 'soft',
      evidence: { level: 'cited_in_doc', proofs: [{ file: 'README.md', line: 2, level: 'cited_in_doc', signal: 'path', snippet: 'old' }] },
    };
    db1.createLinkDraft(draftWithEv);
    // markLinkWritten sem passar evidence preserva a do rascunho
    const writtenPreserved = db1.markLinkWritten({
      link_key: manualKey,
      from: 'ProjGamma',
      to: 'ProjAlpha',
      kind: 'depends_on',
      strength: 'soft',
    }, { writtenAt: '2026-12-08T12:10:00Z', sha256: 'sha1' });
    assert.equal(writtenPreserved.evidence_level, 'cited_in_doc', 'markLinkWritten preserva prova do rascunho');
    db1.markLinkUndone(manualKey);
    const manualDraft = db1.createLinkDraft({
      link_key: manualKey,
      from: 'ProjGamma',
      to: 'ProjAlpha',
      kind: 'depends_on',
      strength: 'soft',
      note: 'manual',
    });
    assert.equal(manualDraft.evidence_json, null, 'novo rascunho manual apos desfazer nao pode herdar evidence_json antigo');
    assert.equal(manualDraft.evidence_level, null, 'novo rascunho manual apos desfazer nao pode herdar evidence_level antigo');
    console.log('PASS [0021:AC-12] prova guardada em project_links e carregada em getLinkInputs/normalizeLink/mergeLinks');
  } finally {
    db1.close();
  }

  // Migração de banco legado da SPEC-0020 (sem colunas evidence_json / evidence_level) sem perder rascunho nem gravada
  const db0020Path = path.join(tmpBase, 't3-legacy-0020.db');
  const rawLegacy = new DatabaseSync(db0020Path);
  rawLegacy.exec(`
    CREATE TABLE project_links (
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
      undone_at TEXT
    );
  `);
  rawLegacy.prepare(`
    INSERT INTO project_links (link_key, from_project, to_project, kind, strength, note, status, created_at)
    VALUES (?, 'ProjAlpha', 'ProjBeta', 'depends_on', 'soft', 'rascunho antigo', 'draft', '2026-12-07T10:00:00Z')
  `).run(linkKey('ProjAlpha', 'depends_on', 'ProjBeta'));
  rawLegacy.prepare(`
    INSERT INTO project_links (link_key, from_project, to_project, kind, strength, note, status, created_at, written_at, write_sha256)
    VALUES (?, 'ProjGamma', 'ProjBeta', 'related', NULL, 'gravada antiga', 'written', '2026-12-07T10:00:00Z', '2026-12-07T10:05:00Z', 'sha0020')
  `).run(linkKey('ProjGamma', 'related', 'ProjBeta'));
  rawLegacy.close();

  const dbMigrated = new AppDb(db0020Path);
  try {
    dbMigrated.init(); // 2a chamada para garantir idempotência na migração
    const migCols = new Set(dbMigrated.db.prepare('PRAGMA table_info(project_links)').all().map((c) => c.name));
    assert.ok(migCols.has('evidence_json') && migCols.has('evidence_level'), 'migracao 0020 deve adicionar colunas de prova');
    const migInputs = dbMigrated.getLinkInputs();
    assert.equal(migInputs.rascunhos.length, 1, 'rascunho da 0020 deve ser preservado');
    assert.equal(migInputs.gravadas.length, 1, 'ligacao gravada da 0020 deve ser preservada');
    assert.equal(migInputs.rascunhos[0].note, 'rascunho antigo');
    assert.equal(migInputs.gravadas[0].write_sha256, 'sha0020');
    console.log('PASS [0021:T3] migracao idempotente de banco SPEC-0020 preserva rascunhos e gravadas');
  } finally {
    dbMigrated.close();
  }
} finally {
  try {
    fs.rmSync(path.join(os.tmpdir(), 'agy', guid), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {}
}

// =====================================================================
// T4: Quadro de sugestoes puro (buildBoard, D-7 passos 1 a 9)
// =====================================================================
console.log('\n=== SPEC-0021: Testes do quadro de sugestoes (T4) ===');

assert.equal(COMMON_TOOL_MIN_ORIGINS, 5);
assert.equal(MAX_PROOFS, 3);

// D-7 Passo 1: agrupamento por par ordenado, melhor nivel, contagem de arquivos e ate MAX_PROOFS (3) provas ordenadas
const t4Projs = [
  { name: 'A', groupId: 'g-a' },
  { name: 'A-wt', groupId: 'g-a' },
  { name: 'B', groupId: 'g-b' },
  { name: 'C', groupId: 'g-c' },
  { name: 'D', groupId: 'g-d' },
  { name: 'E', groupId: 'g-e' },
  { name: 'F', groupId: 'g-f' },
  { name: 'Tool4', groupId: 'g-t4' },
  { name: 'Tool5', groupId: 'g-t5' },
  { name: 'SilencedProj', groupId: 'g-sil' },
];

const step1Board = buildBoard({
  projetos: t4Projs,
  evidence: [
    { origin: 'A', target: 'B', file: 'README.md', line: 10, level: 'cited_in_doc', signal: 'path', snippet: 'doc1' },
    { origin: 'A', target: 'B', file: 'src/z.ps1', line: 5, level: 'confirmed_in_code', signal: 'path', snippet: 'code-z' },
    { origin: 'A', target: 'B', file: 'src/a.ps1', line: 2, level: 'confirmed_in_code', signal: 'path', snippet: 'code-a' },
    { origin: 'A', target: 'B', file: 'docs/b.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'doc2' },
    { origin: 'A', target: 'B', file: 'CHANGELOG.md', line: 3, level: 'name_only', signal: 'mention-doc', snippet: 'B' },
    // FR-002: prova sem snippet ou sem file deve ser descartada
    { origin: 'C', target: 'B', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: '' },
    { origin: 'D', target: 'B', file: '', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'x' },
  ],
});
assert.equal(step1Board.totalCount, 1);
const abCard = step1Board.suggestions[0];
assert.equal(abCard.from, 'A');
assert.equal(abCard.to, 'B');
assert.equal(abCard.level, 'confirmed_in_code');
assert.equal(abCard.fileCount, 5);
assert.equal(abCard.proofs.length, 3, 'no maximo MAX_PROOFS=3 provas por cartao');
assert.equal(abCard.proofs[0].file, 'src/a.ps1', 'maior nivel primeiro, depois ordem de arquivo');
assert.equal(abCard.proofs[1].file, 'src/z.ps1');
assert.equal(abCard.proofs[2].file, 'docs/b.md');
console.log('PASS [0021:D-7.1][0021:FR-002][0021:AC-9] melhor nivel, contagem de arquivos, ate 3 provas ordenadas e descarte sem prova');

// D-7 Passo 2: mesmo grupo (AC-7), par ja ligado (rascunho, outro tipo, sentido invertido - AC-8/FR-014), silenciado (AC-17), fora da lista
const step2Board = buildBoard({
  projetos: t4Projs,
  evidence: [
    // Mesmo grupo git
    { origin: 'A', target: 'A-wt', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'wt' },
    // Par com rascunho existente (mesmo sentido)
    { origin: 'A', target: 'B', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'ab' },
    // Par com ligacao de outro tipo e sentido invertido (D -> C existe como part_of, evidencia e C -> D)
    { origin: 'C', target: 'D', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'cd' },
    // Alvo silenciado
    { origin: 'A', target: 'SilencedProj', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'sil' },
    // Projeto fora da lista
    { origin: 'A', target: 'GhostProj', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'ghost' },
    { origin: 'GhostProj', target: 'B', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'ghost2' },
    // Unico sobrevivente valido
    { origin: 'E', target: 'F', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'ef' },
  ],
  links: [
    { link_key: 'k-draft', from: 'A', to: 'B', kind: 'related', state: 'draft' },
    { link_key: 'k-rev', from: 'D', to: 'C', kind: 'part_of', state: 'in_project' },
  ],
  silenced: [{ project: 'SilencedProj' }],
});
assert.equal(step2Board.suggestions.length, 1);
assert.equal(step2Board.suggestions[0].from, 'E');
assert.equal(step2Board.suggestions[0].to, 'F');
console.log('PASS [0021:D-7.2][0021:AC-7][0021:AC-8][0021:AC-17][0021:FR-014] filtra mesmo grupo, rascunho, outro tipo/invertido, silenciado e removido');

// D-7 Passo 3: recusa lembrada (mesmo nivel/inferior nao volta; nivel maior volta marcada)
const step3Board = buildBoard({
  projetos: t4Projs,
  evidence: [
    // Recusado como cited_in_doc, continua cited_in_doc -> some
    { origin: 'A', target: 'B', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'b' },
    // Recusado como cited_in_doc, agora tem confirmed_in_code -> volta marcada!
    { origin: 'C', target: 'D', file: 'src/run.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'd' },
    // Direcao invertida (B -> A nao foi recusada) -> aparece normal
    { origin: 'B', target: 'A', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'a' },
  ],
  marks: [
    { from: 'A', to: 'B', level: 'cited_in_doc', reason: 'nao e' },
    { from: 'C', to: 'D', level: 'cited_in_doc', reason: 'era doc' },
  ],
});
assert.equal(step3Board.suggestions.length, 2);
const cdReappeared = step3Board.suggestions.find((s) => s.from === 'C' && s.to === 'D');
const baNormal = step3Board.suggestions.find((s) => s.from === 'B' && s.to === 'A');
assert.ok(cdReappeared && cdReappeared.reappeared === true && cdReappeared.reappearedLabel === 'Reapareceu com prova nova');
assert.ok(baNormal && baNormal.reappeared === false);
console.log('PASS [0021:D-7.3][0021:FR-010][0021:AC-14][0021:AC-15] recusa igual some, direcao oposta fica e nivel maior volta marcada');

// D-7 Passo 4: "So o nome" escondida e contada por padrao; visivel quando prefs.show_name_mentions = true
const nameEvs = [
  { origin: 'A', target: 'Tool5', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'Tool5' },
  { origin: 'B', target: 'Tool5', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'Tool5' },
  { origin: 'C', target: 'Tool5', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'Tool5' },
  { origin: 'D', target: 'Tool5', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'Tool5' },
  { origin: 'E', target: 'Tool5', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'Tool5' },
];
const step4Hidden = buildBoard({ projetos: t4Projs, evidence: nameEvs, prefs: { show_name_mentions: false } });
assert.equal(step4Hidden.suggestions.length, 0, 'name_only fica escondido por padrao');
assert.equal(step4Hidden.hiddenNameMentionsCount, 5, 'mencoes por nome escondidas devem ser contadas');
const step4Shown = buildBoard({ projetos: t4Projs, evidence: nameEvs, prefs: { show_name_mentions: true } });
assert.equal(step4Shown.hiddenNameMentionsCount, 0);
assert.equal(step4Shown.suggestions.length, 1, 'com show_name_mentions ligado, 5 origens agrupam em 1 common_tool');
assert.equal(step4Shown.suggestions[0].isCommonTool, true);
console.log('PASS [0021:D-7.4][0021:AC-5][0021:AC-20] name_only escondida e contada; visivel quando preferida');

// D-7 Passo 5: 4 origens -> cartoes soltos; 5 origens -> um cartao common_tool com a lista e maior nivel
const groupBoard = buildBoard({
  projetos: t4Projs,
  evidence: [
    // 4 origens para Tool4 -> 4 cartoes soltos
    { origin: 'A', target: 'Tool4', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't4' },
    { origin: 'B', target: 'Tool4', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't4' },
    { origin: 'C', target: 'Tool4', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't4' },
    { origin: 'D', target: 'Tool4', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't4' },
    // 5 origens para Tool5 -> 1 cartao common_tool com lista de 5 e maior nivel (confirmed_in_code)
    { origin: 'A', target: 'Tool5', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't5' },
    { origin: 'B', target: 'Tool5', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't5' },
    { origin: 'C', target: 'Tool5', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't5' },
    { origin: 'D', target: 'Tool5', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 't5' },
    { origin: 'E', target: 'Tool5', file: 'src/run.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 't5' },
  ],
});
const tool4Cards = groupBoard.suggestions.filter((s) => !s.isCommonTool && s.to === 'Tool4');
const tool5Cards = groupBoard.suggestions.filter((s) => s.isCommonTool && s.to === 'Tool5');
assert.equal(tool4Cards.length, 4, '4 origens devem permanecer 4 cartoes soltos');
assert.equal(tool5Cards.length, 1, '5 origens devem virar 1 cartao common_tool');
assert.equal(tool5Cards[0].type, 'common_tool');
assert.equal(tool5Cards[0].originCount, 5);
assert.equal(tool5Cards[0].items.length, 5);
assert.equal(tool5Cards[0].level, 'confirmed_in_code', 'nivel do common_tool e o maior dos membros');
console.log('PASS [0021:D-7.5][0021:AC-18] 4 origens soltas vs 5 origens em 1 cartao common_tool');

// D-7 Passo 6: "tambem encontrado em..." so para cited_in_doc ou mais forte, passando do nivel guardado na ligacao
const step6Board = buildBoard({
  projetos: t4Projs,
  evidence: [
    // Ligacao manual (sem prova) com prova cited_in_doc -> gera alsoFoundIn
    { origin: 'A', target: 'B', file: 'docs/guia.md', line: 4, level: 'cited_in_doc', signal: 'path', snippet: 'b' },
    // Ligacao manual com apenas name_only -> NAO gera alsoFoundIn
    { origin: 'C', target: 'D', file: 'README.md', line: 2, level: 'name_only', signal: 'mention-doc', snippet: 'D' },
    // Ligacao ja com prova cited_in_doc e busca acha apenas cited_in_doc -> NAO gera alsoFoundIn
    { origin: 'E', target: 'F', file: 'README.md', line: 2, level: 'cited_in_doc', signal: 'path', snippet: 'f' },
    // Ligacao ja com prova cited_in_doc e busca acha confirmed_in_code -> gera alsoFoundIn!
    { origin: 'B', target: 'C', file: 'src/run.ps1', line: 9, level: 'confirmed_in_code', signal: 'path', snippet: 'c' },
  ],
  links: [
    { link_key: 'k-ab', from: 'A', to: 'B', kind: 'depends_on', strength: 'soft', state: 'in_project' },
    { link_key: 'k-cd', from: 'C', to: 'D', kind: 'related', state: 'in_project' },
    { link_key: 'k-ef', from: 'E', to: 'F', kind: 'related', state: 'in_project', evidence: { level: 'cited_in_doc', proofs: [] } },
    { link_key: 'k-bc', from: 'B', to: 'C', kind: 'related', state: 'draft', evidence: { level: 'cited_in_doc', proofs: [] } },
  ],
});
assert.equal(step6Board.suggestions.length, 0);
assert.ok(step6Board.alsoFoundIn['k-ab']?.text.startsWith('também encontrado em docs/guia.md'));
assert.equal(step6Board.alsoFoundIn['k-cd'], undefined, 'name_only nao gera tambem encontrado em');
assert.equal(step6Board.alsoFoundIn['k-ef'], undefined, 'mesmo nivel nao gera tambem encontrado em');
assert.ok(step6Board.alsoFoundIn['k-bc']?.text.startsWith('também encontrado em src/run.ps1'));
console.log('PASS [0021:D-7.6][0021:AC-8] tambem encontrado em somente para cited_in_doc+ mais forte que a gravada');

// D-7 Passos 7, 8 e 9: tipo sugerido sem hard, frases sem afirmativas, ordenacao (nivel -> arquivos -> nome)
const step789Board = buildBoard({
  projetos: t4Projs,
  prefs: { show_name_mentions: true },
  evidence: [
    { origin: 'D', target: 'E', file: 'README.md', line: 1, level: 'name_only', signal: 'mention-doc', snippet: 'E' },
    { origin: 'C', target: 'D', file: 'README.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'd' },
    { origin: 'A', target: 'B', file: '.git/config', line: 1, level: 'cited_in_doc', signal: 'git-remote', snippet: 'Mesmo repositorio' },
    { origin: 'B', target: 'C', file: 'docs/a.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'c1' },
    { origin: 'B', target: 'C', file: 'docs/b.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: 'c2' },
    { origin: 'E', target: 'F', file: 'src/x.ps1', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: 'f' },
  ],
});
assert.equal(step789Board.suggestions.length, 5);
// Ordem: confirmed_in_code (E->F) -> cited_in_doc 2 arq (B->C) -> cited_in_doc 1 arq alfa (A->B antes C->D) -> name_only (D->E)
assert.deepEqual(
  step789Board.suggestions.map((s) => `${s.from}->${s.to}`),
  ['E->F', 'B->C', 'A->B', 'C->D', 'D->E'],
  'ordenacao deve ser maior nivel, mais arquivos, nome',
);
assert.equal(step789Board.suggestions[0].suggestedKind, 'depends_on');
assert.equal(step789Board.suggestions[0].suggestedStrength, 'soft');
assert.equal(step789Board.suggestions[1].suggestedKind, 'related');
assert.equal(step789Board.suggestions[1].suggestedStrength, null);
assert.ok(step789Board.suggestions[2].phrase.includes('mesmo repositório'));
// Item 2 (auditoria): git-remote exclusivo deve exibir rotulo "Mesmo repositório" e nota "pode ser cópia ou renomeação" (mantendo level cited_in_doc)
assert.equal(step789Board.suggestions[2].level, 'cited_in_doc');
assert.equal(step789Board.suggestions[2].levelLabel, 'Mesmo repositório');
assert.equal(step789Board.suggestions[2].levelNote, 'pode ser cópia ou renomeação');
assert.equal(step789Board.suggestions[1].levelLabel, 'Citada em documento');
assert.equal(step789Board.suggestions[1].levelNote, 'pode ser só uma citação');

// Item 3 (auditoria): "tambem encontrado em" lista ate 3 arquivos DISTINTOS e conta +N sobre os distintos
const alsoDistinctBoard = buildBoard({
  projetos: t4Projs,
  evidence: [
    // 5 arquivos distintos onde a.md tem 3 linhas (todos confirmed_in_code) -> "a.md, b.md, c.md (+2)"
    { origin: 'A', target: 'B', file: 'a.md', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: '1' },
    { origin: 'A', target: 'B', file: 'a.md', line: 2, level: 'confirmed_in_code', signal: 'path', snippet: '2' },
    { origin: 'A', target: 'B', file: 'a.md', line: 3, level: 'confirmed_in_code', signal: 'path', snippet: '3' },
    { origin: 'A', target: 'B', file: 'b.md', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: '4' },
    { origin: 'A', target: 'B', file: 'c.md', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: '5' },
    { origin: 'A', target: 'B', file: 'd.md', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: '6' },
    { origin: 'A', target: 'B', file: 'e.md', line: 1, level: 'confirmed_in_code', signal: 'path', snippet: '7' },
    // 1 arquivo com 3 linhas -> "a.md"
    { origin: 'C', target: 'D', file: 'a.md', line: 1, level: 'cited_in_doc', signal: 'path', snippet: '1' },
    { origin: 'C', target: 'D', file: 'a.md', line: 2, level: 'cited_in_doc', signal: 'path', snippet: '2' },
    { origin: 'C', target: 'D', file: 'a.md', line: 3, level: 'cited_in_doc', signal: 'path', snippet: '3' },
  ],
  links: [
    { link_key: 'k-ab-5', from: 'A', to: 'B', kind: 'related', state: 'in_project' },
    { link_key: 'k-cd-1', from: 'C', to: 'D', kind: 'related', state: 'in_project' },
  ],
});
assert.equal(alsoDistinctBoard.alsoFoundIn['k-ab-5']?.text, 'também encontrado em a.md, b.md, c.md (+2)');
assert.equal(alsoDistinctBoard.alsoFoundIn['k-cd-1']?.text, 'também encontrado em a.md');

// Nenhuma frase afirmativa (/\b(depende de|usa)\b/i) e strength nunca 'hard'
const allPhrases = [
  ...step789Board.suggestions.map((s) => s.phrase),
  HYPOTHESIS_PHRASES.confirmed_in_code('X', 'Y', 2),
  HYPOTHESIS_PHRASES.cited_in_doc('X', 'Y', 2),
  HYPOTHESIS_PHRASES.name_only('X', 'Y', 1),
  HYPOTHESIS_PHRASES.git_remote('X', 'Y'),
  HYPOTHESIS_PHRASES.common_tool('Y', 5),
];
for (const ph of allPhrases) {
  assert.equal(/\b(depende de|usa)\b/i.test(ph), false, `frase afirmativa proibida: ${ph}`);
}
for (const card of [...step789Board.suggestions, ...groupBoard.suggestions]) {
  assert.notEqual(card.suggestedStrength, 'hard', 'strength nunca pode ser hard');
}
console.log('PASS [0021:D-7.7][0021:D-7.8][0021:D-7.9][0021:AC-9][0021:AC-11] hipoteses sem afirmativa, sem hard e ordenacao correta');

// === T9: renderLinksSvg com sugestões (US5, AC-21) ===
console.log('\n=== SPEC-0021: Testes de unidade das sugestões no mapa (T9) ===');
const mapDataT9 = {
  nodes: [
    { id: 'ProjA', name: 'ProjA', missing: false },
    { id: 'ProjB', name: 'ProjB', missing: false },
  ],
  edges: [
    {
      link_key: 'real-ab',
      from: 'ProjB',
      to: 'ProjA',
      sourceProject: 'ProjA',
      targetProject: 'ProjB',
      kind: 'depends_on',
      strength: 'soft',
      state: 'in_project',
      bidirectional: false,
    },
  ],
  cycles: [],
  mostUsed: { project: 'ProjB', count: 1 },
  isolatedCount: 2,
};
const svgBaseT9 = renderLinksSvg(mapDataT9);
assert.equal(svgBaseT9.includes('ux-lk-edge-suggestion'), false, 'sem caixa marcada nao desenha sugestoes');
assert.equal(svgBaseT9, renderLinksSvg(mapDataT9, { suggestions: [] }), 'suggestions vazio igual a sem options');

const svgWithSugT9 = renderLinksSvg(mapDataT9, {
  suggestions: [
    {
      type: 'suggestion',
      from: 'ProjExtra',
      to: 'ProjA',
      level: 'confirmed_in_code',
      suggestedKind: 'depends_on',
      suggestedStrength: 'soft',
      phrase: 'ProjExtra parece depender de ProjA',
    },
    {
      type: 'common_tool',
      to: 'ProjComumExtra',
      items: [
        {
          type: 'suggestion',
          from: 'ProjB',
          to: 'ProjComumExtra',
          level: 'cited_in_doc',
          suggestedKind: 'related',
          suggestedStrength: null,
          phrase: 'ProjB cita ProjComumExtra',
        },
      ],
    },
  ],
});
assert.ok(svgWithSugT9.includes('data-project="ProjExtra"'), 'AC-21: no so de sugestao entra no desenho');
assert.ok(svgWithSugT9.includes('data-project="ProjComumExtra"'), 'AC-21: no de common_tool entra no desenho');
assert.ok(svgWithSugT9.includes('ux-lk-box-suggestion'), 'no so de sugestao recebe classe propria');
assert.equal(svgWithSugT9.includes('ux-lk-box is-draft ux-flag-draft" x="'), false, 'no so de sugestao nao vira rascunho ambar');
const sugPathMatches = svgWithSugT9.match(/<path class="ux-lk-edge-suggestion"[^>]*>/g) || [];
assert.equal(sugPathMatches.length, 2, 'AC-21: duas linhas de sugestao no SVG');
for (const tag of sugPathMatches) {
  assert.equal(tag.includes('marker-end='), false, 'AC-21: sugestao no mapa nunca tem seta');
  assert.equal(tag.includes('ux-lk-edge '), false, 'sugestao nao entra na classe de ligacao real');
}
assert.equal((svgWithSugT9.match(/<path class="ux-lk-edge /g) || []).length, 1, 'ligacao real preservada');
assert.equal(
  buildLinksFooter(mapDataT9),
  'ProjB é usado por 1 projeto(s) · 2 projeto(s) sem ligação (normal)',
  'AC-21: rodape usa somente ligacoes reais',
);
console.log('PASS [0021:AC-21] renderLinksSvg com sugestoes, nos proprios, sem setas e rodape intacto');
