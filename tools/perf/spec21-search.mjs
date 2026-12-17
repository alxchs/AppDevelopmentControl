// Medição de linha de base (T0) e pós-implementação (T11) para SPEC-0021.
// Uso:
//   node tools/perf/spec21-search.mjs --baseline         (varredura completa em fixture >= 30 projetos em %TEMP%)
//   node tools/perf/spec21-search.mjs --walk             (só stat na mesma fixture >= 30 projetos)
//   node tools/perf/spec21-search.mjs --walk <dir>       (só stat somente-leitura num diretório alvo)
//   node tools/perf/spec21-search.mjs --fixture-nfr      (NFR-001 e NFR-003 na fixture de 30 projetos)
//   node tools/perf/spec21-search.mjs --scale            (NFR-002: 100 projetos e 500 sugestões + headless)
//   node tools/perf/spec21-search.mjs --real <dir>       (somente leitura no portfólio real: NFR-001/003 + AC-19/24)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { AppDb } from '../../src/db.js';
import { ProjectScanner } from '../../src/scanner.js';
import { searchPortfolioLinks } from '../../src/link-search.js';
import { buildBoard } from '../../src/link-detect.js';
import { createServer } from '../../src/server.js';
import { launch } from '../headless/cdp.mjs';

const SKIP = new Set([
  'node_modules', '.git', 'bin', 'obj', 'dist', 'build', '.dart_tool', 'evidencia',
  'packages', '.vs', 'out', 'coverage', 'tmp', 'temp', 'logs', 'backups', 'release',
  'Win32', 'Win64', '__pycache__', 'venv', '.venv',
]);
const EXT = new Set([
  '.md', '.json', '.csproj', '.sln', '.ps1', '.psm1', '.cmd', '.bat', '.js', '.mjs',
  '.cjs', '.ts', '.yml', '.yaml', '.txt', '.dpr', '.dpk', '.dproj', '.props', '.targets',
  '.py', '.toml', '.gitmodules',
]);

function walkStatOnly(dir, depth = 0, acc = { files: 0, dirs: 0, skippedLarge: 0 }) {
  if (depth > 6) return acc;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  acc.dirs++;
  for (const e of ents) {
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (!SKIP.has(e.name)) walkStatOnly(path.join(dir, e.name), depth + 1, acc);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (!EXT.has(ext) && e.name !== '.gitmodules') continue;
      try {
        const st = fs.statSync(path.join(dir, e.name));
        if (st.size > 400_000) acc.skippedLarge++;
        else acc.files++;
      } catch {}
    }
  }
  return acc;
}

function createFixture(baseDir, count = 30) {
  const gitEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: 'NUL',
    GIT_CONFIG_SYSTEM: 'NUL',
    GIT_AUTHOR_NAME: 'Perf',
    GIT_AUTHOR_EMAIL: 'perf@example.com',
    GIT_COMMITTER_NAME: 'Perf',
    GIT_COMMITTER_EMAIL: 'perf@example.com',
  };
  for (let i = 0; i < count; i++) {
    const name = `ProjPerf${String(i + 1).padStart(2, '0')}`;
    const dir = path.join(baseDir, name);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\nProjeto de teste.\n`);
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: name.toLowerCase(), version: '1.0.0' }, null, 2));
    for (let f = 0; f < 10; f++) {
      fs.writeFileSync(path.join(dir, 'src', `mod${f}.js`), `export const v${f} = ${f};\n`);
    }
    execFileSync('git', ['init'], { cwd: dir, env: gitEnv, windowsHide: true, stdio: 'ignore' });
    execFileSync('git', ['add', '.'], { cwd: dir, env: gitEnv, windowsHide: true, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, env: gitEnv, windowsHide: true, stdio: 'ignore' });
  }
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : +((s[mid - 1] + s[mid]) / 2).toFixed(2);
}

function summarizeBoard(board) {
  const byLevel = { confirmed_in_code: 0, cited_in_doc: 0, name_only: 0 };
  const commonTools = [];
  const items = [];
  let totalPairs = 0;

  for (const s of board.suggestions || []) {
    if (s.type === 'common_tool') {
      commonTools.push({
        to: s.to,
        level: s.level,
        originCount: s.originCount,
        origins: (s.items || []).map((m) => m.from),
      });
      for (const m of s.items || []) {
        byLevel[m.level] = (byLevel[m.level] || 0) + 1;
        totalPairs++;
      }
      items.push({ type: 'common_tool', to: s.to, level: s.level, originCount: s.originCount });
    } else {
      byLevel[s.level] = (byLevel[s.level] || 0) + 1;
      totalPairs++;
      items.push({
        type: 'suggestion',
        from: s.from,
        to: s.to,
        level: s.level,
        fileCount: s.fileCount,
        firstFile: s.proofs?.[0]?.file || null,
        signal: s.proofs?.[0]?.signal || null,
      });
    }
  }
  return {
    renderedCards: (board.suggestions || []).length,
    totalPairs,
    byLevel,
    hiddenNameMentionsCount: board.hiddenNameMentionsCount || 0,
    commonTools,
    items,
  };
}

const args = process.argv.slice(2);
const mode = args[0] || '--baseline';
const targetDirArg = args[1] || null;

if (mode === '--walk' && targetDirArg) {
  const abs = path.resolve(targetDirArg);
  const subs = fs.readdirSync(abs, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'));
  const t0 = performance.now();
  const total = { files: 0, dirs: 0, skippedLarge: 0, projects: 0 };
  for (const s of subs) {
    total.projects++;
    walkStatOnly(path.join(abs, s.name), 0, total);
  }
  const ms = performance.now() - t0;
  console.log(JSON.stringify({ mode: 'walk-target', target: abs, ...total, ms: +ms.toFixed(2) }));
  process.exit(0);
}

const guid = crypto.randomUUID();
const tmpBase = path.join(os.tmpdir(), 'agy', guid);
const tmpRoot = path.join(tmpBase, 'desenv', 'utils', 'AppDevelopmentControl');
const reposRoot = path.join(tmpRoot, 'repos');
fs.mkdirSync(reposRoot, { recursive: true });
process.env.CDP_TMP = path.join(tmpBase, 'cdp');

let db = null;
let server = null;
let browser = null;
try {
  if (mode === '--baseline') {
    createFixture(reposRoot, 30);
    db = new AppDb(path.join(tmpRoot, 'perf.db'));
    const scanner = new ProjectScanner(db, reposRoot);
    const t0 = performance.now();
    const res = scanner.scanAll();
    const ms = performance.now() - t0;
    console.log(JSON.stringify({ mode: 'baseline', projects: res.length, ms: +ms.toFixed(2) }));
  } else if (mode === '--walk') {
    createFixture(reposRoot, 30);
    const subs = fs.readdirSync(reposRoot, { withFileTypes: true }).filter((e) => e.isDirectory());
    const t0 = performance.now();
    const total = { files: 0, dirs: 0, skippedLarge: 0, projects: 0 };
    for (const s of subs) {
      total.projects++;
      walkStatOnly(path.join(reposRoot, s.name), 0, total);
    }
    const ms = performance.now() - t0;
    console.log(JSON.stringify({ mode: 'walk-fixture', ...total, ms: +ms.toFixed(2) }));
  } else if (mode === '--fixture-nfr') {
    createFixture(reposRoot, 30);
    db = new AppDb(path.join(tmpRoot, 'perf-nfr.db'));
    const scanner = new ProjectScanner(db, reposRoot);
    const tScan0 = performance.now();
    const scanned = scanner.scanAll();
    const scanMs = +(performance.now() - tScan0).toFixed(2);

    const inputs = db.getLinkInputs();
    const repo = db.getLinkSearchRepo();

    const tCold0 = performance.now();
    const coldRes = await searchPortfolioLinks({
      projects: inputs.projetos,
      repo,
      allowedRoots: [reposRoot],
    });
    const coldMs = +(performance.now() - tCold0).toFixed(2);

    const warmRunsMs = [];
    let warmLastStats = null;
    for (let i = 0; i < 3; i++) {
      const tW0 = performance.now();
      const wRes = await searchPortfolioLinks({
        projects: inputs.projetos,
        repo,
        allowedRoots: [reposRoot],
      });
      warmRunsMs.push(+(performance.now() - tW0).toFixed(2));
      warmLastStats = wRes.stats;
    }
    const warmMedianMs = median(warmRunsMs);

    const tRescanDirect0 = performance.now();
    const rescanDirect = await searchPortfolioLinks({
      projects: inputs.projetos,
      repo,
      allowedRoots: [reposRoot],
      onlyProject: 'ProjPerf01',
    });
    const rescanDirectMs = +(performance.now() - tRescanDirect0).toFixed(2);

    server = createServer({
      db,
      scanner: { scanAll: () => [], scanSingleProject: () => null },
      allowedRoots: [reposRoot],
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const tRescanHttp0 = performance.now();
    const httpResp = await fetch(`${baseUrl}/api/link-suggestions/rescan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Host: `127.0.0.1:${port}`,
      },
      body: JSON.stringify({ project: 'ProjPerf01' }),
    });
    const httpBody = await httpResp.json();
    const rescanHttpMs = +(performance.now() - tRescanHttp0).toFixed(2);

    const coldPct = +((coldMs / scanMs) * 100).toFixed(2);
    const warmPct = +((warmMedianMs / scanMs) * 100).toFixed(2);
    console.log(JSON.stringify({
      mode: 'fixture-nfr',
      projects: scanned.length,
      scanMs,
      coldSearchMs: coldMs,
      coldPctOfScan: coldPct,
      coldStats: coldRes.stats,
      warmRunsMs,
      warmMedianMs,
      warmPctOfScan: warmPct,
      warmStats: warmLastStats,
      rescanProject: 'ProjPerf01',
      rescanDirectMs,
      rescanDirectFilesRead: rescanDirect.stats.filesRead,
      rescanHttpStatus: httpResp.status,
      rescanHttpMs,
      rescanHttpFilesRead: httpBody.stats?.filesRead ?? null,
      nfr001Pass: warmPct <= 10,
      nfr003Pass: rescanHttpMs <= 3000,
    }, null, 2));
  } else if (mode === '--scale') {
    const numProjects = 100;
    db = new AppDb(path.join(tmpRoot, 'perf-scale.db'));
    const projNames = [];
    for (let i = 1; i <= numProjects; i++) {
      const name = `ProjScale${String(i).padStart(3, '0')}`;
      const pDir = path.join(reposRoot, name);
      fs.mkdirSync(pDir, { recursive: true });
      fs.writeFileSync(path.join(pDir, 'README.md'), `# ${name}\nProjeto de escala.\n`);
      db.upsertProject({ name, path: pDir });
      projNames.push(name);
    }

    // 500 pares distintos:
    // - 90 alvos (ProjScale001..090) x 4 origens cada = 360 cartoes individuais
    // - 10 alvos (ProjScale091..100) x 14 origens cada = 140 pares agrupados em 10 cartoes common_tool
    // Total: 500 sugestoes visiveis (370 cartoes na tela).
    const evByOrigin = new Map(projNames.map((n) => [n, []]));
    let totalPairsSeeded = 0;
    for (let tIdx = 0; tIdx < 90; tIdx++) {
      const target = projNames[tIdx];
      for (let k = 1; k <= 4; k++) {
        const origin = projNames[(tIdx + k) % numProjects];
        const isCode = totalPairsSeeded % 2 === 0;
        evByOrigin.get(origin).push({
          origin,
          target,
          file: isCode ? 'src/config.json' : 'docs/arquitetura.md',
          line: 10 + k,
          level: isCode ? 'confirmed_in_code' : 'cited_in_doc',
          signal: isCode ? 'path-code' : 'path-doc',
          snippet: `Referencia simulada para ${target} (${origin} -> ${target})`,
          size: 120,
          mtimeMs: 1700000000000,
        });
        totalPairsSeeded++;
      }
    }
    for (let tIdx = 90; tIdx < 100; tIdx++) {
      const target = projNames[tIdx];
      for (let k = 1; k <= 14; k++) {
        const origin = projNames[(tIdx + k) % numProjects];
        evByOrigin.get(origin).push({
          origin,
          target,
          file: 'scripts/setup.ps1',
          line: 20 + k,
          level: 'confirmed_in_code',
          signal: 'path-code',
          snippet: `Ferramenta comum ${target} referenciada por ${origin}`,
          size: 140,
          mtimeMs: 1700000000000,
        });
        totalPairsSeeded++;
      }
    }
    for (const [origin, evs] of evByOrigin.entries()) {
      db.saveProjectSearch(origin, {
        files: new Map([['README.md', { size: 40, mtimeMs: 1700000000000 }]]),
        evidence: evs,
        remotes: [],
        stats: { filesRead: 1, filesCached: 0, skippedLarge: 0, skippedDirs: 0, skippedLinks: 0, errors: 0, durationMs: 1 },
      });
    }
    db.saveLinkSearchSummary({
      projectsScanned: numProjects,
      filesRead: numProjects,
      filesCached: 0,
      skippedLarge: 0,
      skippedDirs: 0,
      skippedLinks: 0,
      errors: 0,
      durationMs: 100,
      fullRescan: true,
      portfolioSignature: 'scale-fixture',
    });

    server = createServer({
      db,
      scanner: { scanAll: () => [], scanSingleProject: () => null },
      allowedRoots: [reposRoot],
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const apiRuns = [];
    let payloadMeta = null;
    for (let i = 0; i < 6; i++) {
      const t0 = performance.now();
      const resp = await fetch(`${baseUrl}/api/link-suggestions`);
      const text = await resp.text();
      const ms = +(performance.now() - t0).toFixed(2);
      apiRuns.push(ms);
      if (i === 0) {
        const data = JSON.parse(text);
        const sb = summarizeBoard(data);
        payloadMeta = {
          status: resp.status,
          bytes: Buffer.byteLength(text, 'utf8'),
          renderedCards: sb.renderedCards,
          totalPairs: sb.totalPairs,
          commonToolCards: sb.commonTools.length,
        };
      }
    }

    browser = await launch({ width: 1440, height: 900 });
    // Aquecer cache de assets na raiz #/ antes de medir a abertura de #/links
    await browser.goto(`${baseUrl}/#/`, 1200);
    await browser.eval(`new Promise((resolve) => {
      const t0 = performance.now();
      const check = () => {
        if (document.getElementById('app') && !document.body.textContent.includes('Carregando dados do portfólio') || performance.now() - t0 > 5000) resolve();
        else setTimeout(check, 25);
      };
      check();
    })`);

    const routeSwitchRunsMs = [];
    let domCheck = null;
    for (let r = 0; r < 3; r++) {
      await browser.eval(`location.hash = '#/'; new Promise(res => setTimeout(res, 150));`);
      const res = await browser.eval(`new Promise((resolve, reject) => {
        const expectedCards = ${payloadMeta.renderedCards};
        const t0 = performance.now();
        const poll = () => {
          const sec = document.getElementById('ux-lk-suggestions');
          const cards = sec ? sec.querySelectorAll('[data-sg-card]').length : 0;
          const badge = sec?.querySelector('[data-sg-count]')?.textContent?.trim() || '';
          if (cards === expectedCards && badge.includes(String(expectedCards))) {
            requestAnimationFrame(() => {
              resolve({ ms: +(performance.now() - t0).toFixed(2), cards, badge });
            });
            return;
          }
          if (performance.now() - t0 > 15000) {
            reject(new Error('Timeout esperando 500 sugestoes: cards=' + cards + ' badge=' + badge));
            return;
          }
          setTimeout(poll, 8);
        };
        location.hash = '#/links';
        setTimeout(poll, 0);
      })`);
      routeSwitchRunsMs.push(res.ms);
      domCheck = res;
    }

    // Medicao fria de navegacao direta para #/links (carga completa da pagina + fetch + render)
    const tNav0 = performance.now();
    await browser.send('Page.navigate', { url: `${baseUrl}/?_cold=1#/links` });
    const coldNavResult = await browser.eval(`new Promise((resolve, reject) => {
      const expectedCards = ${payloadMeta.renderedCards};
      const tCheck0 = performance.now();
      const poll = () => {
        const sec = document.getElementById('ux-lk-suggestions');
        const cards = sec ? sec.querySelectorAll('[data-sg-card]').length : 0;
        const badge = sec?.querySelector('[data-sg-count]')?.textContent?.trim() || '';
        if (cards === expectedCards && badge.includes(String(expectedCards))) {
          requestAnimationFrame(() => resolve({ cards, badge, inPageMs: +(performance.now()).toFixed(2) }));
          return;
        }
        if (performance.now() - tCheck0 > 15000) {
          reject(new Error('Timeout cold nav: cards=' + cards));
          return;
        }
        setTimeout(poll, 8);
      };
      poll();
    })`);
    const coldPageLoadMs = +(performance.now() - tNav0).toFixed(2);

    const apiWarmMedianMs = median(apiRuns.slice(1));
    const routeSwitchMedianMs = median(routeSwitchRunsMs);
    console.log(JSON.stringify({
      mode: 'scale',
      projects: numProjects,
      pairsSeeded: totalPairsSeeded,
      payload: payloadMeta,
      apiColdMs: apiRuns[0],
      apiWarmRunsMs: apiRuns.slice(1),
      apiWarmMedianMs,
      apiWarmMaxMs: Math.max(...apiRuns.slice(1)),
      routeSwitchRunsMs,
      routeSwitchMedianMs,
      coldPageLoadMs,
      coldNavInPageMs: coldNavResult.inPageMs,
      domCardsRendered: domCheck.cards,
      domBadge: domCheck.badge,
      browserErrors: browser.logs,
      nfr002ApiPass: apiWarmMedianMs <= 300,
      nfr002ScreenSwitchPass: routeSwitchMedianMs <= 300,
      nfr002ColdPagePass: coldPageLoadMs <= 300,
    }, null, 2));
  } else if (mode === '--real') {
    const absTarget = path.resolve(targetDirArg || 'c:\\desenv\\utils');
    db = new AppDb(path.join(tmpRoot, 'real-perf.db'));
    const scanner = new ProjectScanner(db, absTarget);
    const tScan0 = performance.now();
    const scanned = scanner.scanAll();
    const scanMs = +(performance.now() - tScan0).toFixed(2);

    const inputs = db.getLinkInputs();
    const repo = db.getLinkSearchRepo();

    const tCold0 = performance.now();
    const coldRes = await searchPortfolioLinks({
      projects: inputs.projetos,
      repo,
      allowedRoots: [absTarget],
    });
    const coldMs = +(performance.now() - tCold0).toFixed(2);

    const warmRunsMs = [];
    let warmLast = null;
    for (let i = 0; i < 3; i++) {
      const tW0 = performance.now();
      warmLast = await searchPortfolioLinks({
        projects: inputs.projetos,
        repo,
        allowedRoots: [absTarget],
      });
      warmRunsMs.push(+(performance.now() - tW0).toFixed(2));
    }
    const warmMedianMs = median(warmRunsMs);

    // Escolher projeto tipico (mediana de filesRead > 0) e o maior projeto
    const nonEmpty = [...coldRes.projectStats]
      .filter((p) => p.filesRead > 0)
      .sort((a, b) => a.filesRead - b.filesRead);
    const typicalProj = nonEmpty[Math.floor(nonEmpty.length / 2)] || coldRes.projectStats[0];
    const largestProj = nonEmpty[nonEmpty.length - 1] || typicalProj;

    const tRescanTyp0 = performance.now();
    const rescanTyp = await searchPortfolioLinks({
      projects: inputs.projetos,
      repo,
      allowedRoots: [absTarget],
      onlyProject: typicalProj.project,
    });
    const rescanTypicalMs = +(performance.now() - tRescanTyp0).toFixed(2);

    const tRescanMax0 = performance.now();
    const rescanMax = await searchPortfolioLinks({
      projects: inputs.projetos,
      repo,
      allowedRoots: [absTarget],
      onlyProject: largestProj.project,
    });
    const rescanLargestMs = +(performance.now() - tRescanMax0).toFixed(2);

    server = createServer({
      db,
      scanner: { scanAll: () => [], scanSingleProject: () => null },
      allowedRoots: [absTarget],
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const tGet0 = performance.now();
    const getResp = await fetch(`${baseUrl}/api/link-suggestions`);
    const getPayload = await getResp.json();
    const getMs = +(performance.now() - tGet0).toFixed(2);

    const tPostRescan0 = performance.now();
    const postRescanResp = await fetch(`${baseUrl}/api/link-suggestions/rescan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Host: `127.0.0.1:${port}`,
      },
      body: JSON.stringify({ project: typicalProj.project }),
    });
    const postRescanData = await postRescanResp.json();
    const rescanTypicalHttpMs = +(performance.now() - tPostRescan0).toFixed(2);

    // AC-19: quadro padrao (show_name_mentions = false) e com nomes (true)
    const { mergeLinks } = await import('../../src/project-links.js');
    const { repoGroupOf } = await import('../../src/link-search.js');
    const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
    const projetosWithGroups = await Promise.all(
      inputs.projetos.map(async (p) => {
        const grp = await repoGroupOf(p.path, [absTarget]);
        return { ...p, groupId: grp.groupId };
      }),
    );
    const allEv = db.getAllLinkEvidence();
    const boardDefault = buildBoard({
      evidence: allEv,
      projetos: projetosWithGroups,
      links: merged.links,
      marks: [],
      silenced: [],
      prefs: { show_name_mentions: false },
    });
    const boardWithNames = buildBoard({
      evidence: allEv,
      projetos: projetosWithGroups,
      links: merged.links,
      marks: [],
      silenced: [],
      prefs: { show_name_mentions: true },
    });

    const coldPct = +((coldMs / scanMs) * 100).toFixed(2);
    const warmPct = +((warmMedianMs / scanMs) * 100).toFixed(2);

    console.log(JSON.stringify({
      mode: 'real-portfolio',
      readOnly: true,
      target: absTarget,
      projectsScannedByScanner: scanned.length,
      canonicalProjectsSearched: coldRes.stats.projectsScanned,
      scanMs,
      coldSearchMs: coldMs,
      coldPctOfScan: coldPct,
      coldStats: coldRes.stats,
      warmRunsMs,
      warmMedianMs,
      warmPctOfScan: warmPct,
      warmStats: warmLast.stats,
      typicalProject: {
        name: typicalProj.project,
        filesRead: typicalProj.filesRead,
        directMs: rescanTypicalMs,
        httpMs: rescanTypicalHttpMs,
        httpStatus: postRescanResp.status,
        httpFilesRead: postRescanData.stats?.filesRead ?? null,
      },
      largestProject: {
        name: largestProj.project,
        filesRead: largestProj.filesRead,
        directMs: rescanLargestMs,
        directFilesRead: rescanMax.stats.filesRead,
      },
      apiGetSuggestionsMs: getMs,
      apiGetSuggestionsCount: getPayload.suggestions?.length ?? 0,
      ac19: {
        boardDefault: summarizeBoard(boardDefault),
        boardWithNames: summarizeBoard(boardWithNames),
        existingLinksCount: merged.links.length,
      },
      nfr001Pass: warmPct <= 10,
      nfr003TypicalPass: rescanTypicalHttpMs <= 3000,
      nfr003LargestPass: rescanLargestMs <= 3000,
    }, null, 2));
  } else {
    throw new Error(`Modo desconhecido: ${mode}`);
  }
} finally {
  if (browser) { try { await browser.close(); } catch {} }
  if (server) { try { await new Promise((r) => server.close(r)); } catch {} }
  if (db) { try { db.close(); } catch {} }
  try { fs.rmSync(tmpBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}
