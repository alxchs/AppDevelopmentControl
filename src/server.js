import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getLanAddresses } from './lan.js';
import { generateNotebookLmDoc } from './notebooklm.js';
import { listProjectSpecs, readSpecDoc } from './spec-reader.js';
import { actionHints } from './actions.js';
import { buildDependencyGraph } from './dependencies.js';
import { specDates } from './timeline.js';
import { mergeLinks, buildProjectGraph, validateNewLink, resolveProject } from './project-links.js';
import { buildBoard, MAX_PROOFS } from './link-detect.js';
import { repoGroupOf, searchPortfolioLinks } from './link-search.js';
import { isPathWithinAllowedRoots, resolveInside, resolveAllowedRoots, resolveDefaultBaseDirs, validateBaseDirCandidate, normalizeProjectPath } from './paths.js';
import { planWrite, applyWrite, planRemove, applyRemove, undoWrite } from './project-writer.js';
import { ProjectScanner, PANEL_ROOT } from './scanner.js';
import { runScanJob } from './scan-runner.js';
import { applyScan } from './scan-apply.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(path.join(__dirname, '..', 'public'));
const PKG_PATH = path.resolve(path.join(__dirname, '..', 'package.json'));
const BACKEND_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
})();
const PORT = parseInt(process.env.PORT || '3333', 10);
const DOS_DEVICE_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const AUTO_SCAN_INTERVAL_MS = parseInt(process.env.ADC_AUTOSCAN_MS || String(10 * 60 * 1000), 10);

// Banco e scanner padrao so nascem quando preciso (importar este modulo nao abre o banco real); testes injetam os seus.
let defaultDeps = null;
async function getDefaultDeps() {
  if (!defaultDeps) {
    const { AppDb } = await import('./db.js');
    const d = new AppDb();
    defaultDeps = { db: d, scanner: new ProjectScanner(d) };
  }
  return defaultDeps;
}

// Helper para ler body JSON com limite defensivo contra estouro de memoria (OOM)
function parseJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let bytesReceived = 0;
    let destroyed = false;

    req.on('data', chunk => {
      if (destroyed) return;
      bytesReceived += chunk.length;
      if (bytesReceived > maxBytes) {
        destroyed = true;
        const err = new Error('Payload Too Large');
        err.statusCode = 413;
        req.removeAllListeners('data');
        req.resume();
        reject(err);
        return;
      }
      body += chunk;
    });

    req.on('end', () => {
      if (destroyed) return;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        e.statusCode = 400;
        reject(e);
      }
    });

    req.on('error', err => {
      if (!destroyed) reject(err);
    });
  });
}

// Helper para resposta JSON
function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

function sendNoCorsJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isLoopbackHost(hostHeader) {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  const raw = hostHeader.trim().toLowerCase();
  const hostOnly = raw.startsWith('[')
    ? raw.slice(0, raw.indexOf(']') + 1)
    : raw.split(':')[0];
  return hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly === '[::1]' || hostOnly === '::1';
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch {
    return false;
  }
}

// Helper para entrega segura de arquivos estaticos com tratamento de streams
function serveStaticFile(res, filePath, fallbackToIndex = true) {
  try {
    if (!fs.existsSync(filePath)) {
      if (fallbackToIndex && !path.extname(filePath)) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        return serveStaticFile(res, indexPath, false);
      }
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'Not Found' }));
    }

    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      if (fallbackToIndex) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        return serveStaticFile(res, indexPath, false);
      }
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'Forbidden' }));
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png'
    };
    const contentType = contentTypes[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: 'File read error' }));
    });
    res.on('close', () => {
      stream.destroy();
    });
    return stream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      const code = err.code === 'EACCES' || err.code === 'EPERM' ? 403 : 500;
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    return res.end(JSON.stringify({ error: err.message }));
  }
}

// Servidor HTTP
export function createServer(deps = {}) {
  let resolvedDeps = deps.db ? { db: deps.db, scanner: deps.scanner || { scanAll: () => [], scanSingleProject: () => null } } : null;
  const fixedRoots = deps.allowedRoots?.map(r => path.resolve(r));
  const baseDirOpts = () => deps.baseDirOpts || resolvedDeps?.scanner?.baseDirOpts || {};
  // SPEC-0022: situacao das pastas base e area permitida, recalculadas a cada uso (sem reiniciar).
  const baseDirState = () => resolvedDeps?.scanner?.baseDirState?.()
    || resolveDefaultBaseDirs(process.env, PANEL_ROOT, { ...baseDirOpts(), savedDirs: resolvedDeps?.db?.getBaseDirs?.() || [] });
  const allowedRootsNow = () => fixedRoots || resolveAllowedRoots(baseDirState().effective, process.env);
  const nowFn = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const getRemoteAddress = typeof deps.getRemoteAddress === 'function'
    ? deps.getRemoteAddress
    : (req) => req.socket?.remoteAddress || '';
  const searchLinksFn = typeof deps.searchLinks === 'function' ? deps.searchLinks : searchPortfolioLinks;
  const linkTokens = new Map();
  const TOKEN_TTL_MS = 2 * 60 * 1000;
  let activeLinkSearchPromise = null;
  let serverClosing = false;

  const linkSearchState = {
    searching: false,
    pendingRerun: false,
    progress: null,
    lastError: null,
  };

  function scheduleLinkSearch() {
    if (serverClosing) return Promise.resolve();
    if (linkSearchState.searching) {
      linkSearchState.pendingRerun = true;
      return activeLinkSearchPromise || Promise.resolve();
    }
    linkSearchState.searching = true;
    linkSearchState.pendingRerun = false;
    linkSearchState.progress = { done: 0, total: 0, project: null };

    activeLinkSearchPromise = (async () => {
      try {
        await new Promise((r) => setImmediate(r));
        do {
          linkSearchState.pendingRerun = false;
          if (serverClosing || !resolvedDeps?.db?.db?.isOpen) break;
          const { db } = resolvedDeps;
          try {
            linkSearchState.lastError = null;
            const inputs = db.getLinkInputs();
            const repo = db.getLinkSearchRepo();
            await searchLinksFn({
              projects: inputs.projetos,
              repo,
              allowedRoots: allowedRootsNow(),
              onProgress: (prog) => {
                linkSearchState.progress = prog;
              },
            });
          } catch (e) {
            if (!serverClosing && resolvedDeps?.db?.db?.isOpen) {
              linkSearchState.lastError = e.message;
              console.error('Erro na busca de sugestões:', e.message);
            }
          }
        } while (linkSearchState.pendingRerun && !serverClosing && resolvedDeps?.db?.db?.isOpen);
      } finally {
        linkSearchState.searching = false;
        linkSearchState.pendingRerun = false;
        linkSearchState.progress = null;
        activeLinkSearchPromise = null;
      }
    })();
    return activeLinkSearchPromise;
  }

  async function runSingleProjectLinkSearch(projectName) {
    while (activeLinkSearchPromise) {
      await activeLinkSearchPromise;
    }
    linkSearchState.searching = true;
    linkSearchState.progress = { done: 0, total: 1, project: projectName };
    try {
      const { db } = resolvedDeps;
      const inputs = db.getLinkInputs();
      const repo = db.getLinkSearchRepo();
      const runPromise = searchLinksFn({
        projects: inputs.projetos,
        repo,
        allowedRoots: allowedRootsNow(),
        onlyProject: projectName,
        onProgress: (prog) => {
          linkSearchState.progress = prog;
        },
      });
      activeLinkSearchPromise = runPromise.catch(() => {});
      return await runPromise;
    } finally {
      const needRerun = linkSearchState.pendingRerun;
      linkSearchState.searching = false;
      linkSearchState.pendingRerun = false;
      linkSearchState.progress = null;
      activeLinkSearchPromise = null;
      if (needRerun && !serverClosing && resolvedDeps?.db?.db?.isOpen) {
        scheduleLinkSearch();
      }
    }
  }

  async function buildSuggestionsPayload(db) {
    const roots = allowedRootsNow();
    const inputs = db.getLinkInputs();
    const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
    const projetosWithGroups = await Promise.all(
      inputs.projetos.map(async (p) => {
        if (p.groupId) return p;
        if (!p.path) return { ...p, groupId: null };
        const grp = await repoGroupOf(p.path, roots);
        return { ...p, groupId: grp.groupId };
      }),
    );
    const evidence = db.getAllLinkEvidence();
    const marks = db.getRejectedLinkSuggestions();
    const silenced = db.getSilencedLinkTargets();
    const prefs = db.getAllLinkPrefs();
    const board = buildBoard({
      evidence,
      projetos: projetosWithGroups,
      links: merged.links,
      marks,
      silenced,
      prefs,
    });
    const summary = db.getLastLinkSearchSummary();
    const rates = db.getLinkSuggestionAcceptanceRates();
    const activeNames = new Set(
      inputs.projetos.map((p) => String(p.name || '').trim().toLowerCase()).filter(Boolean),
    );
    const visibleRejected = marks.filter(
      (m) => activeNames.has(String(m.from || '').trim().toLowerCase())
        && activeNames.has(String(m.to || '').trim().toLowerCase()),
    );
    const visibleSilenced = silenced.filter(
      (s) => activeNames.has(String(s.project || '').trim().toLowerCase()),
    );
    return {
      ...board,
      rejected: visibleRejected,
      silenced: visibleSilenced,
      prefs,
      rates,
      summary,
      searching: Boolean(linkSearchState.searching),
      progress: linkSearchState.progress,
      lastSearchError: linkSearchState.lastError,
    };
  }

  async function readSuggestionPostBody(req, res) {
    const g = guardMutation(req, { requireLoopback: false });
    if (!g.ok) {
      sendNoCorsJson(res, g.status, { error: g.error });
      return null;
    }
    try {
      const body = await parseJsonBody(req, 16 * 1024);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendNoCorsJson(res, 400, { error: 'Corpo JSON inválido.' });
        return null;
      }
      return body;
    } catch (e) {
      sendNoCorsJson(res, e.statusCode || 400, { error: e.message });
      return null;
    }
  }

  function resolvePairInPortfolio(fromRaw, toRaw, projetos) {
    if (typeof fromRaw !== 'string' || !fromRaw.trim() || typeof toRaw !== 'string' || !toRaw.trim()) {
      return { ok: false, error: 'Campos from e to são obrigatórios.' };
    }
    const rFrom = resolveProject(fromRaw, null, projetos);
    if (!rFrom.found) return { ok: false, error: `Projeto de origem "${fromRaw}" não encontrado no portfólio.` };
    const rTo = resolveProject(toRaw, null, projetos);
    if (!rTo.found) return { ok: false, error: `Projeto de destino "${toRaw}" não encontrado no portfólio.` };
    if (rFrom.project.name.toLowerCase() === rTo.project.name.toLowerCase()) {
      return { ok: false, error: 'Origem e destino não podem ser o mesmo projeto.' };
    }
    return { ok: true, from: rFrom.project.name, to: rTo.project.name };
  }

  function canWriteFromRequest(req) {
    return isLoopbackAddress(getRemoteAddress(req)) && isLoopbackHost(req.headers.host);
  }

  function guardMutation(req, { requireLoopback = false, loopbackError = 'Abra o painel no computador onde ele roda para gravar, remover ou desfazer no projeto.' } = {}) {
    if (!isSameOrigin(req)) {
      return { ok: false, status: 403, error: 'Requisição bloqueada: origem diferente do painel.' };
    }
    if (requireLoopback && !canWriteFromRequest(req)) {
      return {
        ok: false,
        status: 403,
        error: loopbackError,
      };
    }
    return { ok: true };
  }

  function baseDirsPayload(req) {
    const state = baseDirState();
    return {
      configured: resolvedDeps.db.getBaseDirs(),
      effective: state.effective,
      source: state.source,
      missing: state.missing,
      invalid: state.invalid,
      invalid_external: state.invalidExternal,
      fallback_rejected: state.fallbackRejected,
      can_write: canWriteFromRequest(req)
    };
  }

  // A situacao e pedida a cada poucos segundos: conferir as pastas no disco toda vez custaria 2,5 ms por pedido.
  let warningCache = null;
  function foldersWarning() {
    const key = JSON.stringify(resolvedDeps.db.getBaseDirs?.() || []);
    if (warningCache?.key !== key || nowFn() - warningCache.at >= 10_000) warningCache = { key, at: nowFn(), text: buildFoldersWarning() };
    return warningCache.text;
  }

  // Frase para a tela quando ha algo errado com as pastas; null quando esta tudo certo.
  function buildFoldersWarning() {
    const state = baseDirState();
    if (!state.effective.length) {
      return `Nenhuma pasta monitorada. ${state.fallbackRejected?.reason || ''} Configure uma em "Novo projeto".`.replace('  ', ' ');
    }
    const parts = [];
    if (state.missing.length) parts.push(`Pasta monitorada ausente neste computador: ${state.missing.join(', ')}.`);
    for (const bad of [...state.invalid, ...state.invalidExternal]) parts.push(`Pasta ignorada (${bad.path}): ${bad.reason}`);
    return parts.join(' ') || null;
  }

  // Confere a lista pedida na tela. Pasta ja salva que sumiu (drive desligado) continua na lista.
  function checkBaseDirs(dirs) {
    const saved = new Set(resolvedDeps.db.getBaseDirs().map(normalizeProjectPath));
    const accepted = [];
    const errors = [];
    for (const dir of dirs) {
      if (saved.has(normalizeProjectPath(dir)) && !fs.existsSync(dir)) {
        accepted.push(dir);
        continue;
      }
      const r = validateBaseDirCandidate(dir, accepted, baseDirOpts());
      if (r.ok) accepted.push(r.path);
      else errors.push({ path: dir, reason: r.reason });
    }
    return { accepted, errors };
  }

  function issueLinkToken({ project, op, linkKey, sha256 }) {
    const token = crypto.randomBytes(16).toString('hex');
    linkTokens.set(token, { project, op, linkKey, sha256, expiresAt: nowFn() + TOKEN_TTL_MS });
    return token;
  }

  function consumeLinkToken(token, { project, op, linkKey }) {
    if (!token || typeof token !== 'string') {
      return { ok: false, error: 'Token de confirmação obrigatório.' };
    }
    const entry = linkTokens.get(token);
    if (!entry) {
      return { ok: false, error: 'Token inválido ou já utilizado.' };
    }
    if (nowFn() > entry.expiresAt) {
      linkTokens.delete(token);
      return { ok: false, error: 'Token expirado; gere a pré-visualização novamente.' };
    }
    if (entry.project !== project || entry.op !== op || entry.linkKey !== linkKey) {
      return { ok: false, error: 'Token não corresponde a esta operação.' };
    }
    linkTokens.delete(token);
    return { ok: true, sha256: entry.sha256 };
  }
  // SPEC-0025: a varredura do scanner de verdade roda em outra linha de execucao e e aplicada de uma vez;
  // um scanner simulado (testes) continua rodando direto.
  const scanState = {
    isScanning: false,
    scanStartedAt: null,
    lastScanAt: null, // hora dos dados mostrados: a ultima varredura APLICADA, guardada no banco
    lastScanDurationMs: null,
    lastScanCount: null,
    lastScanError: null,
    failedProjects: []
  };
  const scanJob = typeof deps.runScanJob === 'function' ? deps.runScanJob : runScanJob;
  const scanAbort = new AbortController();
  let duringScan = null; // o que o usuario gravou enquanto a varredura roda (FR-003)
  let scanStateRestored = false;

  function restoreScanState(db) {
    if (scanStateRestored || typeof db?.getSetting !== 'function' || !db.db) return;
    scanStateRestored = true;
    const last = db.getSetting('last_scan');
    if (!last) return;
    scanState.lastScanAt = last.at;
    scanState.lastScanDurationMs = last.durationMs;
    scanState.lastScanCount = last.count;
    scanState.failedProjects = last.failures || [];
  }

  const scanOptions = scanner => ({
    baseDirs: scanner.activeBaseDirs(),
    now: scanner.fixedNow?.(),
    gitTimeoutMs: scanner.gitTimeoutMs,
    gitCommand: scanner.gitCommand
  });

  // Uma varredura inteira; devolve quantos projetos leu.
  async function scanAndApply(scanner, startTime) {
    const { db } = resolvedDeps;
    if (!(scanner instanceof ProjectScanner)) {
      const count = scanner.scanAll().length;
      if (typeof scanner.enrichWorktrees === 'function') {
        setImmediate(() => scanner.enrichWorktrees().catch(e => console.error('Erro nos dados das pastas:', e.message)));
      }
      scanState.lastScanAt = new Date().toISOString();
      scanState.lastScanDurationMs = Date.now() - startTime;
      scanState.lastScanCount = count;
      return count;
    }
    const scan = await scanJob({ kind: 'all', snapshot: db.getScanSnapshot(), options: scanOptions(scanner), signal: scanAbort.signal });
    if (serverClosing || !db.db) throw new Error('varredura interrompida');
    const meta = { at: new Date().toISOString(), durationMs: Date.now() - startTime, count: scan.count, failures: scan.failures };
    applyScan(db, scan, { keep: duringScan.registered, skipImport: duringScan.linked, meta });
    scanState.lastScanAt = meta.at;
    scanState.lastScanDurationMs = meta.durationMs;
    scanState.lastScanCount = meta.count;
    scanState.failedProjects = meta.failures;
    return meta.count;
  }

  let rescanRequested = false;

  // Depois de mudar as pastas: varre ja, ou assim que a varredura em andamento acabar.
  function requestRescan() {
    if (scanState.isScanning) {
      rescanRequested = true;
      return;
    }
    runScan(resolvedDeps.scanner).catch(e => console.error('Erro na varredura pedida:', e.message));
  }

  async function runScan(scanner) {
    restoreScanState(resolvedDeps.db);
    if (scanState.isScanning) {
      return { alreadyRunning: true, count: scanState.lastScanCount ?? 0, durationMs: scanState.lastScanDurationMs ?? 0 };
    }
    scanState.isScanning = true;
    scanState.scanStartedAt = new Date().toISOString();
    scanState.lastScanError = null;
    duringScan = { registered: new Set(), linked: new Set() };
    const startTime = Date.now();
    try {
      const count = await scanAndApply(scanner, startTime);
      // Dispara busca incremental de sugestoes em background sem atrasar nem derrubar a varredura (D-6)
      scheduleLinkSearch();
      return { alreadyRunning: false, count, durationMs: scanState.lastScanDurationMs };
    } catch (e) {
      scanState.lastScanError = e.message;
      throw e;
    } finally {
      scanState.isScanning = false;
      scanState.scanStartedAt = null;
      duringScan = null;
      if (rescanRequested && !serverClosing) {
        rescanRequested = false;
        setImmediate(requestRescan);
      }
    }
  }

  // Registro manual de uma pasta, sem segurar o painel (A7).
  async function scanOneProject(scanner, projectPath, label) {
    const { db } = resolvedDeps;
    if (!(scanner instanceof ProjectScanner)) return scanner.scanSingleProject(projectPath, label, true);
    duringScan?.registered.add(label);
    const options = { ...scanOptions(scanner), path: projectPath, label };
    const scan = await scanJob({ kind: 'project', snapshot: db.getScanSnapshot(), options, signal: scanAbort.signal });
    applyScan(db, scan);
    duringScan?.registered.add(scan.project?.name || label); // a varredura pode ter comecado enquanto a pasta era lida
    return scan.project;
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!resolvedDeps) {
        resolvedDeps = await getDefaultDeps();
      }
      const { db, scanner } = resolvedDeps;
      restoreScanState(db);
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      } catch (e) {
        const err = new URIError('URL inválida');
        err.statusCode = 400;
        throw err;
      }

      const pathname = parsedUrl.pathname;
      const method = req.method;

      // Tratar CORS pre-flight (rotas /api/links* e /api/link-suggestions* nunca liberam CORS)
      if (method === 'OPTIONS') {
        if (pathname.startsWith('/api/links') || pathname.startsWith('/api/link-suggestions')) {
          return sendNoCorsJson(res, 403, { error: 'CORS não permitido para rotas de ligações.' });
        }
        if (pathname.startsWith('/api/settings') || pathname === '/api/projects/register') {
          return sendNoCorsJson(res, 403, { error: 'CORS não permitido para pastas e registro.' });
        }
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        });
        return res.end();
      }

      // --- API ENDPOINTS ---

      // 1. LAN Info
      if (pathname === '/api/lan-info' && method === 'GET') {
        const lanInfo = getLanAddresses(PORT);
        return sendJson(res, 200, lanInfo);
      }

      // 2. KPIs
      if (pathname === '/api/kpis' && method === 'GET') {
        const kpis = db.getKpis();
        return sendJson(res, 200, kpis);
      }

      // 3. Projetos (Lista)
      if (pathname === '/api/projects' && method === 'GET') {
        const projects = db.getAllProjects();
        return sendJson(res, 200, projects);
      }

      // 4. Detalhes de um projeto específico
      const projectDetailMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
      if (projectDetailMatch && method === 'GET') {
        let name;
        try {
          name = decodeURIComponent(projectDetailMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        const project = db.getProjectByName(name);
        if (!project) return sendJson(res, 404, { error: 'Projeto não encontrado' });
        return sendJson(res, 200, project);
      }

      // 4b. Producao v2 de um projeto (SPEC-0007 FR-017): origem, importacao, SPECs, problemas e indicadores
      const productionMatch = pathname.match(/^\/api\/projects\/([^/]+)\/production$/);
      if (productionMatch && method === 'GET') {
        let name;
        try {
          name = decodeURIComponent(productionMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        const project = db.getProjectByName(name);
        if (!project) return sendJson(res, 404, { error: 'Projeto não encontrado' });
        const detail = db.getProductionDetail(name);
        const summary = db.getProductionSummary(name, project.specs_source);
        return sendJson(res, 200, detail
          ? { name, source: summary.source, ...detail }
          : { name, source: summary.source, import: null, specs: [], issues: [], event_count: 0, metrics: null, baseline: null });
      }

      // 4c. SPEC-0013: specs do projeto agrupadas e leitura de spec/plan/tasks (so dentro de docs/specs)
      const specsListMatch = pathname.match(/^\/api\/projects\/([^/]+)\/specs$/);
      const specDocMatch = pathname.match(/^\/api\/projects\/([^/]+)\/specs\/([^/]+)\/([^/]+)$/);
      if ((specsListMatch || specDocMatch) && method === 'GET') {
        let parts;
        try {
          parts = (specsListMatch || specDocMatch).slice(1).map(decodeURIComponent);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        if (specsListMatch) {
          const list = listProjectSpecs(db, parts[0]);
          if (!list) return sendJson(res, 404, { error: 'Projeto não encontrado' });
          return sendJson(res, 200, list);
        }
        try {
          return sendJson(res, 200, readSpecDoc(db, parts[0], parts[1], parts[2]));
        } catch (e) {
          return sendJson(res, e.statusCode || 500, { error: e.message });
        }
      }

      // 4d. SPEC-0018: mapa de dependencias entre specs (so o que o controle de producao registra)
      const depsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/dependencies$/);
      if (depsMatch && method === 'GET') {
        let name;
        try {
          name = decodeURIComponent(depsMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        const input = db.getDependencyInputs(name);
        if (!input) return sendJson(res, 404, { error: 'Projeto não encontrado' });
        return sendJson(res, 200, { name, ...buildDependencyGraph(input.specs, input.topDeps) });
      }

      // 4f. SPEC-0020: ligacoes entre projetos (leitura, rascunhos, gravacao, remocao e desfazer)
      if (pathname === '/api/links' && method === 'GET') {
        const inputs = db.getLinkInputs();
        const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
        const graph = buildProjectGraph(merged.links, inputs.projetos);
        return sendNoCorsJson(res, 200, {
          nodes: graph.nodes,
          edges: graph.edges,
          links: merged.links,
          missingTargets: graph.missingTargets,
          cycles: graph.cycles,
          mostUsed: graph.mostUsed,
          isolatedCount: graph.isolatedCount,
          draftsCount: merged.draftsCount,
          problemas: merged.problemas,
          can_write: canWriteFromRequest(req),
        });
      }

      if (pathname === '/api/links' && method === 'POST') {
        const g = guardMutation(req, { requireLoopback: false });
        if (!g.ok) return sendNoCorsJson(res, g.status, { error: g.error });
        try {
          const body = await parseJsonBody(req, 32 * 1024);
          const inputs = db.getLinkInputs();
          const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
          const val = validateNewLink(body, merged.links, inputs.projetos);
          if (!val.valid) return sendNoCorsJson(res, 400, { error: val.error, code: val.code });

          let acceptedSuggestion = null;
          if (body?.suggestion != null) {
            if (typeof body.suggestion !== 'object' || Array.isArray(body.suggestion)) {
              return sendNoCorsJson(res, 400, { error: 'Campo suggestion inválido.' });
            }
            const pair = resolvePairInPortfolio(body.suggestion.from, body.suggestion.to, inputs.projetos);
            if (!pair.ok) return sendNoCorsJson(res, 400, { error: pair.error });
            const linkFromLow = val.link.from.toLowerCase();
            const linkToLow = val.link.to.toLowerCase();
            const sugFromLow = pair.from.toLowerCase();
            const sugToLow = pair.to.toLowerCase();
            const isSamePair = (linkFromLow === sugFromLow && linkToLow === sugToLow)
              || (linkFromLow === sugToLow && linkToLow === sugFromLow);
            if (isSamePair) {
              // Busca a prova real apenas no banco (nunca confia em prova enviada pelo navegador - D-8)
              const dbProofs = db.getPairLinkEvidence(pair.from, pair.to);
              if (dbProofs.length > 0) {
                const bestLevel = dbProofs[0].level;
                val.link.evidence = {
                  level: bestLevel,
                  proofs: dbProofs.slice(0, MAX_PROOFS).map((r) => ({
                    file: r.file,
                    line: r.line,
                    level: r.level,
                    signal: r.signal,
                    snippet: r.snippet,
                  })),
                };
                acceptedSuggestion = { from: pair.from, to: pair.to, level: bestLevel };
              }
            }
          }

          db.createLinkDraft(val.link);
          if (acceptedSuggestion) {
            db.appendLinkSuggestionLog({
              decision: 'accepted',
              from: acceptedSuggestion.from,
              to: acceptedSuggestion.to,
              level: acceptedSuggestion.level,
            });
          }
          return sendNoCorsJson(res, 201, {
            success: true,
            link: { ...val.link, state: 'draft' },
          });
        } catch (e) {
          return sendNoCorsJson(res, e.statusCode || 400, { error: e.message });
        }
      }

      const linkDeleteMatch = pathname.match(/^\/api\/links\/([0-9a-f]{12})$/);
      if (linkDeleteMatch && method === 'DELETE') {
        const g = guardMutation(req, { requireLoopback: false });
        if (!g.ok) return sendNoCorsJson(res, g.status, { error: g.error });
        const removed = db.deleteLinkDraft(linkDeleteMatch[1]);
        if (!removed) {
          return sendNoCorsJson(res, 404, { error: 'Rascunho não encontrado.' });
        }
        return sendNoCorsJson(res, 200, { success: true, link_key: linkDeleteMatch[1] });
      }

      const linkActionMatch = pathname.match(/^\/api\/links\/([0-9a-f]{12})\/(write-preview|write|remove-preview|remove|undo)$/);
      if (linkActionMatch && method === 'POST') {
        const key = linkActionMatch[1];
        const action = linkActionMatch[2];
        const requireLoopback = action === 'write' || action === 'remove' || action === 'undo';
        const g = guardMutation(req, { requireLoopback });
        if (!g.ok) return sendNoCorsJson(res, g.status, { error: g.error });

        let body = {};
        try {
          body = await parseJsonBody(req, 16 * 1024);
        } catch (e) {
          return sendNoCorsJson(res, e.statusCode || 400, { error: e.message });
        }

        const inputs = db.getLinkInputs();
        const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
        const link = merged.links.find(l => l.link_key === key);
        const rec = db.getLinkRecord(key);
        const projName = link?.from || rec?.from_project;
        const proj = projName ? inputs.projetos.find(p => p.name.toLowerCase() === projName.toLowerCase()) : null;

        if (!proj) {
          return sendNoCorsJson(res, 404, { error: 'Ligação ou projeto de origem não encontrado.' });
        }
        const isWorktreeOnly = proj.specs_source === 'production_v2_worktree';

        if (action === 'write-preview') {
          if (!canWriteFromRequest(req)) {
            return sendNoCorsJson(res, 200, {
              ok: false,
              code: 'remote_client',
              reason: 'Abra o painel no computador onde ele roda para gravar no projeto.',
            });
          }
          if (!link) return sendNoCorsJson(res, 404, { error: 'Ligação não encontrada.' });
          const plan = planWrite({ projectPath: proj.path, allowedRoots: allowedRootsNow(), isWorktreeOnly, link, now: nowFn });
          if (!plan.ok) return sendNoCorsJson(res, 200, plan);
          const token = issueLinkToken({ project: proj.name, op: 'write', linkKey: key, sha256: plan.sha256 });
          return sendNoCorsJson(res, 200, { ...plan, token });
        }

        if (action === 'write') {
          if (!link) return sendNoCorsJson(res, 404, { error: 'Ligação não encontrada.' });
          const tok = consumeLinkToken(body?.token, { project: proj.name, op: 'write', linkKey: key });
          if (!tok.ok) return sendNoCorsJson(res, 403, { error: tok.error, code: 'invalid_token' });
          const resW = applyWrite({
            projectPath: proj.path,
            allowedRoots: allowedRootsNow(),
            isWorktreeOnly,
            link,
            expectedSha256: tok.sha256,
            now: nowFn,
          });
          if (!resW.ok) {
            const st = resW.code === 'file_changed' ? 409 : 400;
            return sendNoCorsJson(res, st, { error: resW.reason, code: resW.code });
          }
          db.markLinkWritten(link, {
            writtenAt: resW.writtenAt,
            sha256: resW.newSha256,
            insertText: resW.insertText,
            insertStart: resW.insertStart,
            insertEnd: resW.insertEnd,
          });
          duringScan?.linked.add(link.from);
          const undoToken = issueLinkToken({ project: proj.name, op: 'undo', linkKey: key, sha256: resW.newSha256 });
          return sendNoCorsJson(res, 200, {
            success: true,
            link_key: key,
            state: 'awaiting_commit',
            file: resW.file,
            writtenAt: resW.writtenAt,
            undoToken,
          });
        }

        if (action === 'remove-preview') {
          if (!canWriteFromRequest(req)) {
            return sendNoCorsJson(res, 200, {
              ok: false,
              code: 'remote_client',
              reason: 'Abra o painel no computador onde ele roda para remover do projeto.',
            });
          }
          if (!link) return sendNoCorsJson(res, 404, { error: 'Ligação não encontrada.' });
          const plan = planRemove({
            projectPath: proj.path,
            allowedRoots: allowedRootsNow(),
            isWorktreeOnly,
            linkKeyToRemove: key,
            sourceProject: proj.name,
          });
          if (!plan.ok) return sendNoCorsJson(res, 200, plan);
          const token = issueLinkToken({ project: proj.name, op: 'remove', linkKey: key, sha256: plan.sha256 });
          return sendNoCorsJson(res, 200, { ...plan, token });
        }

        if (action === 'remove') {
          if (!link) return sendNoCorsJson(res, 404, { error: 'Ligação não encontrada.' });
          const tok = consumeLinkToken(body?.token, { project: proj.name, op: 'remove', linkKey: key });
          if (!tok.ok) return sendNoCorsJson(res, 403, { error: tok.error, code: 'invalid_token' });
          const resR = applyRemove({
            projectPath: proj.path,
            allowedRoots: allowedRootsNow(),
            isWorktreeOnly,
            linkKeyToRemove: key,
            sourceProject: proj.name,
            expectedSha256: tok.sha256,
            now: nowFn,
          });
          if (!resR.ok) {
            const st = resR.code === 'file_changed' ? 409 : 400;
            return sendNoCorsJson(res, st, { error: resR.reason, code: resR.code });
          }
          db.markLinkUndone(key, resR.removedAt);
          duringScan?.linked.add(projName);
          return sendNoCorsJson(res, 200, { success: true, link_key: key, removedAt: resR.removedAt });
        }

        if (action === 'undo') {
          const tok = consumeLinkToken(body?.token, { project: proj.name, op: 'undo', linkKey: key });
          if (!tok.ok) return sendNoCorsJson(res, 403, { error: tok.error, code: 'invalid_token' });
          if (!rec || rec.status !== 'written') {
            return sendNoCorsJson(res, 404, { error: 'Nenhuma gravação ativa para desfazer.' });
          }
          const resU = undoWrite({
            projectPath: proj.path,
            allowedRoots: allowedRootsNow(),
            isWorktreeOnly,
            writeRecord: rec,
            now: nowFn,
          });
          if (!resU.ok) {
            const st = resU.code === 'file_changed' ? 409 : 400;
            return sendNoCorsJson(res, st, { error: resU.reason, code: resU.code });
          }
          db.markLinkUndone(key, resU.undoneAt);
          duringScan?.linked.add(projName);
          return sendNoCorsJson(res, 200, { success: true, link_key: key, undoneAt: resU.undoneAt });
        }
      }

      const projLinksMatch = pathname.match(/^\/api\/projects\/([^/]+)\/links$/);
      if (projLinksMatch && method === 'GET') {
        let name;
        try {
          name = decodeURIComponent(projLinksMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        const inputs = db.getLinkInputs();
        const proj = inputs.projetos.find(p => p.name.toLowerCase() === name.toLowerCase());
        if (!proj) return sendNoCorsJson(res, 404, { error: 'Projeto não encontrado' });
        const merged = mergeLinks(inputs.declaradas, inputs.rascunhos, inputs.gravadas, inputs.projetos);
        const pName = proj.name;
        const mine = merged.links.filter(l => l.from === pName || l.to === pName);
        return sendNoCorsJson(res, 200, {
          name: pName,
          depends_on: mine.filter(l => l.from === pName && l.kind === 'depends_on'),
          used_by: mine.filter(l => l.to === pName && l.kind === 'depends_on'),
          derived_from: mine.filter(l => l.from === pName && l.kind === 'derived_from'),
          part_of: mine.filter(l => l.from === pName && l.kind === 'part_of'),
          related: mine.filter(l => l.kind === 'related'),
          links: mine,
        });
      }

      // 4h. SPEC-0021: sugestoes de ligacoes (leitura, recusar, desfazer, silenciar, prefs e rebusca)
      if (pathname === '/api/link-suggestions' && method === 'GET') {
        const payload = await buildSuggestionsPayload(db);
        return sendNoCorsJson(res, 200, payload);
      }

      if (pathname === '/api/link-suggestions/reject' && method === 'POST') {
        const body = await readSuggestionPostBody(req, res);
        if (!body) return;
        const inputs = db.getLinkInputs();
        const pair = resolvePairInPortfolio(body.from, body.to, inputs.projetos);
        if (!pair.ok) return sendNoCorsJson(res, 400, { error: pair.error });
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        const pairProofs = db.getPairLinkEvidence(pair.from, pair.to);
        if (pairProofs.length === 0) {
          return sendNoCorsJson(res, 404, { error: 'Nenhuma sugestão encontrada para este par.' });
        }
        const level = pairProofs[0].level;
        db.rejectLinkSuggestion({ from: pair.from, to: pair.to, level, reason });
        return sendNoCorsJson(res, 200, { success: true, from: pair.from, to: pair.to, level, reason });
      }

      if (pathname === '/api/link-suggestions/reopen' && method === 'POST') {
        const body = await readSuggestionPostBody(req, res);
        if (!body) return;
        const inputs = db.getLinkInputs();
        const pair = resolvePairInPortfolio(body.from, body.to, inputs.projetos);
        if (!pair.ok) return sendNoCorsJson(res, 400, { error: pair.error });
        const r = db.reopenLinkSuggestion({ from: pair.from, to: pair.to });
        if (!r.reopened) return sendNoCorsJson(res, 404, { error: 'Recusa não encontrada para este par.' });
        return sendNoCorsJson(res, 200, { success: true, from: pair.from, to: pair.to });
      }

      if ((pathname === '/api/link-suggestions/silence' || pathname === '/api/link-suggestions/unsilence') && method === 'POST') {
        const body = await readSuggestionPostBody(req, res);
        if (!body) return;
        if (typeof body.project !== 'string' || !body.project.trim()) {
          return sendNoCorsJson(res, 400, { error: 'Campo project é obrigatório.' });
        }
        const inputs = db.getLinkInputs();
        const rProj = resolveProject(body.project, null, inputs.projetos);
        if (!rProj.found) return sendNoCorsJson(res, 400, { error: `Projeto "${body.project}" não encontrado no portfólio.` });
        if (pathname.endsWith('/silence')) {
          db.silenceLinkTarget(rProj.project.name);
          return sendNoCorsJson(res, 200, { success: true, project: rProj.project.name });
        }
        const rUnsil = db.unsilenceLinkTarget(rProj.project.name);
        if (!rUnsil.unsilenced) return sendNoCorsJson(res, 404, { error: 'Projeto não está silenciado.' });
        return sendNoCorsJson(res, 200, { success: true, project: rProj.project.name });
      }

      if (pathname === '/api/link-suggestions/prefs' && method === 'POST') {
        const body = await readSuggestionPostBody(req, res);
        if (!body) return;
        if (typeof body.show_name_mentions !== 'boolean') {
          return sendNoCorsJson(res, 400, { error: 'Campo show_name_mentions deve ser booleano (true ou false).' });
        }
        db.setLinkPref('show_name_mentions', body.show_name_mentions);
        return sendNoCorsJson(res, 200, { success: true, prefs: db.getAllLinkPrefs() });
      }

      if (pathname === '/api/link-suggestions/rescan' && method === 'POST') {
        const body = await readSuggestionPostBody(req, res);
        if (!body) return;
        if (typeof body.project !== 'string' || !body.project.trim()) {
          return sendNoCorsJson(res, 400, { error: 'Campo project é obrigatório.' });
        }
        const inputs = db.getLinkInputs();
        const rProj = resolveProject(body.project, null, inputs.projetos);
        if (!rProj.found) return sendNoCorsJson(res, 400, { error: `Projeto "${body.project}" não encontrado no portfólio.` });
        try {
          const result = await runSingleProjectLinkSearch(rProj.project.name);
          return sendNoCorsJson(res, 200, {
            success: true,
            project: rProj.project.name,
            stats: result.stats,
            projectStats: result.projectStats,
          });
        } catch (e) {
          return sendNoCorsJson(res, 500, { error: e.message });
        }
      }

      // 4g. SPEC-0020: manual de ligacoes (fonte unica em docs/manual-ligacoes.md, FR-018)
      if (pathname === '/api/manual/links' && method === 'GET') {
        const manualPath = path.resolve(path.join(__dirname, '..', 'docs', 'manual-ligacoes.md'));
        if (!fs.existsSync(manualPath)) {
          return sendNoCorsJson(res, 404, { error: 'Manual de ligações não encontrado.' });
        }
        const text = fs.readFileSync(manualPath, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        return res.end(text);
      }

      // 4e. SPEC-0017: linha do tempo de um projeto (commits por dia e datas das specs)
      const timelineMatch = pathname.match(/^\/api\/projects\/([^/]+)\/timeline$/);
      if (timelineMatch && method === 'GET') {
        let name;
        try {
          name = decodeURIComponent(timelineMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        const input = db.getTimelineInputs(name);
        if (!input) return sendJson(res, 404, { error: 'Projeto não encontrado' });
        const project = db.getProjectByName(name);
        return sendJson(res, 200, { name, has_git: !!project.has_git, days: input.days, ...specDates(input.specs, input.events, Date.now()) });
      }

      // 5. Update do Propósito de um projeto
      const purposeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/purpose$/);
      if (purposeMatch && method === 'PUT') {
        let name;
        try {
          name = decodeURIComponent(purposeMatch[1]);
        } catch (e) {
          const err = new URIError('URI malformed');
          err.statusCode = 400;
          throw err;
        }
        try {
          const body = await parseJsonBody(req);
          if (!body.purpose || typeof body.purpose !== 'string') {
            return sendJson(res, 400, { error: 'Campo purpose é obrigatório' });
          }
          db.updatePurposeOverride(name, body.purpose.trim());
          return sendJson(res, 200, { success: true, name, purpose: body.purpose.trim() });
        } catch (e) {
          const status = e.statusCode || 400;
          return sendJson(res, status, { error: e.message });
        }
      }

      // 6. Registrar novo projeto / pasta customizada
      if (pathname === '/api/settings/base-dirs' && method === 'GET') {
        return sendNoCorsJson(res, 200, baseDirsPayload(req));
      }

      if (pathname === '/api/settings/base-dirs' && method === 'PUT') {
        const guard = guardMutation(req, { requireLoopback: true, loopbackError: 'Abra o painel no computador onde ele roda para mudar as pastas monitoradas.' });
        if (!guard.ok) return sendNoCorsJson(res, guard.status, { error: guard.error });
        try {
          const body = await parseJsonBody(req, 16 * 1024);
          const dirs = body?.dirs;
          if (!Array.isArray(dirs) || dirs.length > 20 || dirs.some(d => typeof d !== 'string' || !d.trim())) {
            return sendNoCorsJson(res, 400, { error: 'Envie dirs como uma lista de até 20 caminhos.' });
          }
          const { accepted, errors } = checkBaseDirs(dirs.map(d => d.trim()));
          if (errors.length) return sendNoCorsJson(res, 400, { error: `${errors[0].path}: ${errors[0].reason}`, errors });
          db.setBaseDirs(accepted);
          requestRescan(); // a lista passa a refletir a mudanca (AC-3)
          return sendNoCorsJson(res, 200, baseDirsPayload(req));
        } catch (e) {
          return sendNoCorsJson(res, e.statusCode || 500, { error: e.message });
        }
      }

      if (pathname === '/api/projects/register' && method === 'POST') {
        const guard = guardMutation(req, { requireLoopback: true, loopbackError: 'Abra o painel no computador onde ele roda para registrar projetos.' });
        if (!guard.ok) return sendNoCorsJson(res, guard.status, { error: guard.error });
        try {
          const body = await parseJsonBody(req);
          if (!body.path || typeof body.path !== 'string') {
            return sendNoCorsJson(res, 400, { error: 'Campo path é obrigatório' });
          }
          const resolvedPath = path.resolve(body.path);
          const roots = allowedRootsNow();
          const refused = `Caminho '${resolvedPath}' fora das raízes autorizadas. Inclua a pasta nas pastas monitoradas para registrar projetos dela.`;
          if (!isPathWithinAllowedRoots(resolvedPath, roots)) return sendNoCorsJson(res, 403, { error: refused });
          if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isDirectory()) {
            return sendNoCorsJson(res, 400, { error: `Diretório '${resolvedPath}' não existe no disco.` });
          }
          if (!resolveInside(roots, resolvedPath).ok) return sendNoCorsJson(res, 403, { error: refused }); // juncao para fora
          const label = body.label || path.basename(resolvedPath);
          db.addMonitoredPath(resolvedPath, label);
          const scanned = await scanOneProject(scanner, resolvedPath, label);
          return sendNoCorsJson(res, 200, { success: true, project: scanned });
        } catch (e) {
          const status = e.statusCode || 500;
          return sendNoCorsJson(res, status, { error: e.message });
        }
      }

      // 7. Disparar Varredura Manual
      if ((pathname === '/api/scan' || pathname === '/api/rescan') && method === 'POST') {
        try {
          const result = await runScan(scanner);
          const kpis = db.getKpis();
          return sendJson(res, 200, { success: true, ...result, kpis, scanState });
        } catch (e) {
          return sendJson(res, 500, { error: e.message });
        }
      }

      // 7b. Status da varredura e servidor
      if (pathname === '/api/status' && method === 'GET') {
        return sendJson(res, 200, {
          ...scanState,
          // tempo da varredura medido no servidor: o relogio de quem abre pela rede pode estar errado
          scanElapsedMs: scanState.isScanning ? Date.now() - Date.parse(scanState.scanStartedAt) : null,
          foldersWarning: foldersWarning(),
          backendVersion: BACKEND_VERSION,
          autoScanIntervalMs: AUTO_SCAN_INTERVAL_MS
        });
      }

      // 7c. Snapshots históricos diários
      if (pathname === '/api/snapshots' && method === 'GET') {
        const limit = Math.min(90, Math.max(1, parseInt(parsedUrl.searchParams.get('limit') || '30', 10) || 30));
        return sendJson(res, 200, db.getSnapshots(limit));
      }

      // 8. Lista de Ações do Alexandre (SPEC-0015: ?all=1 inclui "nao e pendencia"; dicas e dias parado)
      if (pathname === '/api/alexandre-actions' && method === 'GET') {
        const includeDismissed = parsedUrl.searchParams.get('all') === '1';
        const now = Date.now();
        const actions = db.getAllAlexandreActions({ includeDismissed }).map(a => ({
          ...a,
          hints: actionHints(a.body || a.snippet),
          days_waiting: a.detected_at ? Math.max(0, Math.floor((now - Date.parse(a.detected_at)) / 86400000)) : null
        }));
        return sendJson(res, 200, actions);
      }

      // 8b. Marcar pendencia: { project, fingerprint, mark: 'seen' | 'dismissed' | null }
      if (pathname === '/api/actions/mark' && method === 'POST') {
        try {
          const body = await parseJsonBody(req, 16 * 1024);
          const { project, fingerprint, mark } = body || {};
          if (typeof project !== 'string' || !project || typeof fingerprint !== 'string' || !/^[0-9a-f]{8,64}$/.test(fingerprint)) {
            return sendJson(res, 400, { error: 'Campos project e fingerprint são obrigatórios' });
          }
          if (!(mark === null || mark === 'seen' || mark === 'dismissed')) {
            return sendJson(res, 400, { error: "mark deve ser 'seen', 'dismissed' ou null" });
          }
          const updated = db.setActionMark(project, fingerprint, mark);
          if (!updated) return sendJson(res, 404, { error: 'Pendência não encontrada' });
          return sendJson(res, 200, { success: true, project, fingerprint, mark, open_count: updated.open_count });
        } catch (e) {
          return sendJson(res, e.statusCode || 400, { error: e.message });
        }
      }

      // 8d. SPEC-0017: commits por dia de todos os projetos (calendario do portfolio)
      if (pathname === '/api/timeline' && method === 'GET') {
        return sendJson(res, 200, { rows: db.getDailyCommits() });
      }

      // 8c. SPEC-0019: indice local da busca Ctrl+K (sem IA, sem rede)
      if (pathname === '/api/search-index' && method === 'GET') {
        return sendJson(res, 200, db.getSearchIndex());
      }

      // 9. Busca FTS5 no SQLite (Complementar)
      if (pathname === '/api/search' && method === 'GET') {
        const q = parsedUrl.searchParams.get('q') || '';
        const results = db.searchFts(q);
        return sendJson(res, 200, results);
      }

      // 10. Exportar Dossiê para Google NotebookLM
      if (pathname === '/api/export/notebooklm' && method === 'GET') {
        const doc = generateNotebookLmDoc(db, { baseDirs: scanner.activeBaseDirs?.() });
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': 'attachment; filename="portfolio-briefing-notebooklm.md"',
          'Access-Control-Allow-Origin': '*'
        });
        return res.end(doc);
      }

      // Qualquer outra rota /api/* inexistente retorna 404 JSON (nunca index.html)
      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: `Endpoint não encontrado: ${method} ${pathname}` });
      }

      // --- ARQUIVOS ESTÁTICOS (FRONTEND) ---
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(pathname);
      } catch (e) {
        const err = new URIError('URI malformed');
        err.statusCode = 400;
        throw err;
      }

      // Rejeitar DOS devices e Alternate Data Streams (ADS) antes de tocar o filesystem
      const segments = decodedPath.split(/[\\\/]/);
      for (const seg of segments) {
        const trimmed = seg.trim();
        if (trimmed && (DOS_DEVICE_RE.test(trimmed) || trimmed.includes(':'))) {
          const err = new Error('Bad Request: invalid path segment');
          err.statusCode = 400;
          throw err;
        }
      }

      // Resolver o caminho com path.resolve e exigir PUBLIC_DIR + path.sep
      const safeRel = decodedPath.replace(/^[\\\/]+/, '');
      const targetPath = safeRel === '' ? path.join(PUBLIC_DIR, 'index.html') : path.resolve(PUBLIC_DIR, safeRel);
      const publicDirWithSep = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : PUBLIC_DIR + path.sep;

      if (!targetPath.startsWith(publicDirWithSep)) {
        const err = new Error('Forbidden');
        err.statusCode = 403;
        throw err;
      }

      return serveStaticFile(res, targetPath, true);

    } catch (err) {
      if (!res.headersSent) {
        const status = err.statusCode || (err instanceof URIError ? 400 : 500);
        sendJson(res, status, { error: err.message || 'Internal Server Error' });
      } else {
        res.end();
      }
    }
  });

  // Ao fechar, a varredura em andamento e encerrada ja (o evento 'close' so vem depois do ultimo pedido).
  const closeServer = server.close.bind(server);
  server.close = callback => {
    serverClosing = true;
    scanAbort.abort();
    return closeServer(callback);
  };

  server.runScan = async () => {
    if (!resolvedDeps) resolvedDeps = await getDefaultDeps();
    return runScan(resolvedDeps.scanner);
  };
  server.getScanState = () => ({ ...scanState });
  server.getLinkSearchState = () => ({ ...linkSearchState });
  server.waitForLinkSearch = async () => {
    while (activeLinkSearchPromise) {
      await activeLinkSearchPromise;
    }
  };

  return server;
}

// Iniciar se chamado diretamente
if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  const server = createServer();
  server.listen(PORT, '0.0.0.0', () => {
    const lan = getLanAddresses(PORT);
    console.log(`=======================================================`);
    console.log(`  AppDevelopmentControl - Executive LAN Dashboard`);
    console.log(`  Local:   ${lan.localhostUrl}`);
    if (lan.networkUrls.length > 0) {
      lan.networkUrls.forEach(n => console.log(`  Rede:    ${n.url} (${n.interface})`));
    }
    console.log(`=======================================================`);

    // Auto-scan em background (inicializacao + intervalo periodico)
    setTimeout(() => {
      server.runScan().catch(e => console.error('Erro no auto-scan inicial:', e.message));
    }, 500);

    if (AUTO_SCAN_INTERVAL_MS > 0) {
      const timer = setInterval(() => {
        server.runScan().catch(e => console.error('Erro no auto-scan periodico:', e.message));
      }, AUTO_SCAN_INTERVAL_MS);
      timer.unref();
    }
  });
}
