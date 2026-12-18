// SPEC-0021 T1: Núcleo puro de detecção de provas de ligação (sem fs, sem child_process).
import path from 'node:path';

export const LEVEL_RANK = {
  confirmed_in_code: 3,
  cited_in_doc: 2,
  name_only: 1,
};

export const COMMON_NAME_WORDS = new Set([
  'relatorio', 'relatorios', 'documento', 'documentos', 'arquivo', 'arquivos',
  'sistema', 'sistemas', 'projeto', 'projetos', 'ferramenta', 'ferramentas',
  'utilitario', 'utilitarios', 'modelo', 'modelos', 'configuracao', 'configuracoes',
  'backup', 'backups', 'teste', 'testes', 'script', 'scripts', 'modulo', 'modulos',
  'servico', 'servicos', 'cliente', 'clientes', 'painel', 'manual', 'report', 'reports',
  'document', 'documents', 'files', 'tools', 'utils', 'common', 'shared', 'system',
  'project', 'projects', 'tests', 'dashboard', 'settings', 'config',
]);

function normalizeWordKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

const LOCKFILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const MANIFEST_NAMES = new Set(['package.json', 'pubspec.yaml', '.gitmodules']);
const MANIFEST_EXTS = new Set(['.csproj', '.props', '.targets']);
const CODE_EXTS = new Set([
  '.ps1', '.psm1', '.cmd', '.bat', '.js', '.mjs', '.cjs', '.ts',
  '.py', '.json', '.yml', '.yaml', '.toml', '.dpr', '.dpk', '.dproj',
  '.props', '.targets', '.sln', '.csproj',
]);
const DOC_EXTS = new Set(['.md', '.txt']);
const NAME_MENTION_DOCS_RE = /^(AGENTS|README|STATUS|AGENT_CONTEXT|DECISIONS|CHANGELOG)\.md$/i;

/**
 * Classifica um arquivo relativo em: 'ignore' | 'manifest' | 'code' | 'doc' | 'other'.
 */
export function classifyFile(rel) {
  const normRel = String(rel || '').replace(/\\/g, '/');
  const base = path.posix.basename(normRel).toLowerCase();
  if (LOCKFILES.has(base)) return 'ignore';
  const ext = path.posix.extname(base);
  if (MANIFEST_NAMES.has(base) || MANIFEST_EXTS.has(ext)) return 'manifest';
  if (CODE_EXTS.has(ext)) return 'code';
  if (DOC_EXTS.has(ext)) return 'doc';
  return 'other';
}

const OMITTED_SECRET = '(trecho omitido: parece conter segredo)';
const PEM_RE = /-----BEGIN\s+[A-Z0-9\s]+KEY-----[\s\S]*?(?:-----END\s+[A-Z0-9\s]+KEY-----|$)/gi;
const SECRET_KW = '(?:senha|password|passwd|pwd|secret|token|api[_-]?key|authorization|bearer|securestring)';
const SECRET_ANY_RE = new RegExp(
  `(?:^|[^A-Za-z0-9_-])["']?[A-Za-z0-9_-]{0,64}${SECRET_KW}[A-Za-z0-9_-]{0,64}["']?`,
  'i',
);
const SECRET_PREFIX_RE = new RegExp(
  `(?:^|[^A-Za-z0-9_-])(?:(["']?[A-Za-z0-9_-]{0,64}${SECRET_KW}[A-Za-z0-9_-]{0,64}["']?\\s*[:=]\\s*(?:bearer\\s+)?)|(-{1,2}[A-Za-z0-9_-]{0,64}${SECRET_KW}[A-Za-z0-9_-]{0,64}\\s+)|(bearer\\s+))`,
  'gi',
);
const URL_CRED_RE = /(?<![A-Za-z0-9+.-])([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s/"'<>?#]+)@/gi;
const KNOWN_PREFIX_RE = /\b(ghp_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|sk-[A-Za-z0-9_-]{12,}|AKIA[0-9A-Z]{12,}|xox[a-z]-[A-Za-z0-9-]{8,})/g;
const LONG_SECRET_RE = /(?<![/\\A-Za-z0-9_-])(?=[A-Za-z0-9+/=]{32,}(?![/\\A-Za-z0-9_=-]))[A-Za-z0-9+/]{30,}={0,2}(?![/\\A-Za-z0-9_=-])/g;

/**
 * Mascara segredos antes de qualquer trecho ser guardado ou devolvido (FR-016, AC-27, D-10).
 * Sem recursao: mascara apenas string entre aspas completa seguida de fim, virgula ou fecha-bloco,
 * ou token sem aspas ate o fim da linha sem ; , ) } ] ( | dentro; qualquer outra forma com marcador
 * de segredo omite o trecho inteiro.
 */
export function maskSecrets(texto) {
  const raw = String(texto ?? '');
  if (!raw) return '';
  if (raw.includes('-----BEGIN')) {
    if (PEM_RE.test(raw) || /-----BEGIN\s+/i.test(raw)) {
      PEM_RE.lastIndex = 0;
      return OMITTED_SECRET;
    }
    PEM_RE.lastIndex = 0;
  }

  let out = raw;

  if (out.includes('://') && out.includes('@')) {
    out = out.replace(URL_CRED_RE, (_, scheme, auth) => {
      const colonIdx = auth.indexOf(':');
      if (colonIdx >= 0) return `${scheme}${auth.slice(0, colonIdx)}:••••@`;
      return `${scheme}••••@`;
    });
  }

  if (SECRET_ANY_RE.test(out)) {
    SECRET_PREFIX_RE.lastIndex = 0;
    let cursor = 0;
    let rebuilt = '';
    let m;
    while ((m = SECRET_PREFIX_RE.exec(out)) !== null) {
      const gap = out.slice(cursor, m.index);
      if (gap && SECRET_ANY_RE.test(gap)) {
        return OMITTED_SECRET;
      }
      const matchEnd = m.index + m[0].length;
      const rest = out.slice(matchEnd);

      if (rest.startsWith('"') || rest.startsWith("'")) {
        const q = rest[0];
        const qm = rest.match(/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')([ \t]*(?:\r?\n|$|[,}\])]))/);
        if (!qm) return OMITTED_SECRET;
        rebuilt += out.slice(cursor, matchEnd) + `${q}••••${q}`;
        cursor = matchEnd + qm[1].length;
      } else {
        const um = rest.match(/^([^\s;,)}\](|]+)(?=[ \t]*(?:\r?\n|$))/);
        if (!um) return OMITTED_SECRET;
        rebuilt += out.slice(cursor, matchEnd) + '••••';
        cursor = matchEnd + um[1].length;
      }
      SECRET_PREFIX_RE.lastIndex = cursor;
    }
    const tail = out.slice(cursor);
    if (tail && SECRET_ANY_RE.test(tail)) {
      return OMITTED_SECRET;
    }
    out = rebuilt + tail;
  }

  out = out.replace(KNOWN_PREFIX_RE, '••••');
  out = out.replace(LONG_SECRET_RE, (m) => {
    if (m.includes('/') && !m.includes('+') && !m.endsWith('=')) return m;
    if (/^[0-9a-f]{32,}$/i.test(m)) return '••••';
    if (/[0-9]/.test(m) && /[A-Za-z]/.test(m)) return '••••';
    if (m.endsWith('=') && /[a-z]/.test(m) && /[A-Z]/.test(m)) return '••••';
    return m;
  });

  if (/-----BEGIN\s+/i.test(out)) {
    return OMITTED_SECRET;
  }
  return out;
}

/**
 * Extrai até 160 caracteres ao redor da posição na linha, já mascarado,
 * garantindo que o ponto casado esteja dentro da janela.
 * Linhas > 2000 caracteres não passam por maskSecrets: mostram apenas o trecho casado com reticências.
 */
export function snippetAround(linha, posicao = 0, matchLen = 0) {
  const flat = String(linha ?? '').replace(/\r?\n/g, ' ');
  if (flat.length > 2000) {
    if (matchLen <= 0) return '…';
    const mStart = Math.max(0, Math.min(flat.length, posicao));
    const mEnd = Math.min(flat.length, mStart + matchLen);
    const matched = flat.slice(mStart, mEnd).trim();
    if (!matched) return '…';
    const masked = maskSecrets(matched);
    if (masked === OMITTED_SECRET) return OMITTED_SECRET;
    const pre = mStart > 0 ? '…' : '';
    const suf = mEnd < flat.length ? '…' : '';
    const maxBody = 160 - pre.length - suf.length;
    const body = masked.length > maxBody ? masked.slice(0, maxBody) : masked;
    return `${pre}${body}${suf}`;
  }

  const leadTrim = flat.length - flat.trimStart().length;
  const trimmed = flat.trim();
  const masked = maskSecrets(trimmed);
  if (masked.length <= 160) return masked;

  const posInTrimmed = Math.max(0, Math.min(trimmed.length, posicao - leadTrim));
  let posInMasked = Math.min(posInTrimmed, masked.length);
  const anchor = trimmed.slice(posInTrimmed, posInTrimmed + 16);
  if (anchor && anchor.trim()) {
    let bestIdx = -1;
    let bestDist = Infinity;
    let from = 0;
    while (from <= masked.length) {
      const idx = masked.indexOf(anchor, from);
      if (idx === -1) break;
      const dist = Math.abs(idx - posInTrimmed);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
      from = idx + 1;
    }
    if (bestIdx !== -1) posInMasked = bestIdx;
  }

  const start = Math.max(0, Math.min(masked.length - 160, Math.max(0, posInMasked - 60)));
  const end = start + 160;
  const slice = masked.slice(start, end);
  return (start > 0 ? '…' : '') + slice.slice(start > 0 ? 1 : 0, slice.length - (end < masked.length ? 1 : 0)) + (end < masked.length ? '…' : '');
}

/**
 * Normaliza URL de remoto git para comparar ssh, https, porta, .git, caixa e remover credenciais (D-5).
 */
export function normalizeRemote(url) {
  let s = String(url ?? '').trim();
  if (!s) return '';
  // Remove esquema (https://, http://, ssh://, git+https://, git://)
  s = s.replace(/^[a-z0-9+.-]+:\/\//i, '');
  // Remove credenciais até o ÚLTIMO @ da autoridade (antes da primeira /)
  s = s.replace(/^[^/]*@/, '');
  // Remove porta numérica na autoridade (ex.: host:22/a/b -> host/a/b)
  s = s.replace(/^([^/:]+):\d+(?=\/|$)/, '$1');
  // Converte sintaxe scp-like git@host:org/repo -> host/org/repo
  const colonIdx = s.indexOf(':');
  const slashIdx = s.indexOf('/');
  if (colonIdx > 0 && (slashIdx === -1 || colonIdx < slashIdx)) {
    s = s.slice(0, colonIdx) + '/' + s.slice(colonIdx + 1);
  }
  s = s.replace(/\/+$/, '');
  s = s.replace(/\.git$/i, '');
  return s.toLowerCase();
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizePosixPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function resolveRelativeTarget(originRoot, fileRel, refPath, targets) {
  const cleanRef = String(refPath || '').trim().replace(/\\/g, '/');
  if (!cleanRef || /^[a-z][a-z0-9+.-]*:\/\//i.test(cleanRef) || cleanRef.startsWith('#')) {
    return null;
  }
  const origNorm = normalizePosixPath(originRoot);
  const fileDirRel = path.posix.dirname(normalizePosixPath(fileRel));
  const baseDir = fileDirRel === '.' ? origNorm : path.posix.join(origNorm, fileDirRel);
  const resolved = path.posix.resolve('/', baseDir, cleanRef).replace(/^\/([a-zA-Z]:)/, '$1');
  const resolvedLow = resolved.toLowerCase();

  for (const t of targets) {
    if (!t || !t.path) continue;
    const tNorm = normalizePosixPath(t.path).toLowerCase();
    if (resolvedLow === tNorm || resolvedLow.startsWith(tNorm + '/')) {
      return t;
    }
  }
  return null;
}

function buildTargetPathRegex(targetPath) {
  const norm = normalizePosixPath(targetPath);
  if (!norm) return null;
  const boundaryEnd = '(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])';
  const driveMatch = norm.match(/^([A-Za-z]:)(?:\/(.*))?$/);
  if (driveMatch) {
    const drive = driveMatch[1];
    const rest = (driveMatch[2] || '').split('/').filter(Boolean);
    if (rest.length === 0) return null;
    if (rest.length === 1) {
      return new RegExp(
        `(?<![A-Za-z0-9_-])${escapeRegex(drive)}[\\\\/]+${escapeRegex(rest[0])}${boundaryEnd}`,
        'i',
      );
    }
    const joined = rest.map(escapeRegex).join('[\\\\/]+');
    return new RegExp(`(?<![A-Za-z0-9_-])${joined}${boundaryEnd}`, 'i');
  }
  const segs = norm.split('/').filter(Boolean);
  if (segs.length === 0) return null;
  if (segs.length === 1) {
    return new RegExp(`(?<![A-Za-z0-9_-])[\\\\/]+${escapeRegex(segs[0])}${boundaryEnd}`, 'i');
  }
  const joined = segs.map(escapeRegex).join('[\\\\/]+');
  return new RegExp(`(?<![A-Za-z0-9_-])${joined}${boundaryEnd}`, 'i');
}

// Um casador por caminho de alvo: a regex e compilada uma vez, e a ultima pasta do caminho serve de
// filtro barato (qualquer casamento da regex contem esse trecho).
const pathMatchers = new Map();
function targetPathMatcher(targetPath) {
  let matcher = pathMatchers.get(targetPath);
  if (matcher === undefined) {
    const re = buildTargetPathRegex(targetPath);
    const needle = normalizePosixPath(targetPath).split('/').filter(Boolean).pop() || '';
    matcher = re ? { re, needle: needle.toLowerCase() } : null;
    pathMatchers.set(targetPath, matcher);
  }
  return matcher;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function lineAt(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  const endIdx = text.indexOf('\n', index);
  const end = endIdx === -1 ? text.length : endIdx;
  return { lineText: text.slice(start, end), col: index - start };
}

/**
 * Procura provas de ligação em um arquivo já lido (puro, sem fs).
 * ctx = { originProject, originPath, targets: [{ name, path }] }
 */
export function findEvidence(texto, rel, ctx = {}) {
  const cls = classifyFile(rel);
  if (cls === 'ignore' || cls === 'other') return [];

  const text = String(texto ?? '');
  if (!text) return [];

  const originName = ctx.originProject || '';
  const originPath = ctx.originPath || `/${originName}`;
  const targets = (ctx.targets || []).filter(
    (t) => t && t.name && t.name.toLowerCase() !== originName.toLowerCase(),
  );
  if (targets.length === 0) return [];

  const normRel = normalizePosixPath(rel);
  const base = path.posix.basename(normRel);
  const ext = path.posix.extname(base).toLowerCase();
  const evidences = [];
  const seen = new Set();

  const pushEv = (targetName, level, signal, matchIdx, matchLen = 0) => {
    const line = lineNumberAt(text, matchIdx);
    const key = `${targetName.toLowerCase()}\0${signal}\0${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { lineText, col } = lineAt(text, matchIdx);
    evidences.push({
      origin: originName,
      target: targetName,
      file: normRel,
      line,
      level,
      signal,
      snippet: snippetAround(lineText, col, matchLen),
    });
  };

  // 1. Manifestos (FR-004: resolve relativo a partir da pasta do arquivo; só vale se cair dentro de outro projeto)
  if (cls === 'manifest') {
    if (base.toLowerCase() === 'package.json') {
      try {
        const j = JSON.parse(text.replace(/^\uFEFF/, ''));
        for (const sec of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
          for (const [, v] of Object.entries(j?.[sec] || {})) {
            if (typeof v !== 'string') continue;
            const m = v.match(/^(?:file|link):(.+)$/i);
            if (!m) continue;
            const hit = resolveRelativeTarget(originPath, normRel, m[1], targets);
            if (hit) {
              let idx = text.indexOf(v);
              let mLen = idx >= 0 ? v.length : 0;
              if (idx < 0 && v.includes('/')) {
                const escaped = v.replace(/\//g, '\\/');
                idx = text.indexOf(escaped);
                if (idx >= 0) mLen = escaped.length;
              }
              pushEv(hit.name, 'confirmed_in_code', 'manifest:npm-file', Math.max(0, idx), mLen);
            }
          }
        }
      } catch {}
    } else if (ext === '.csproj' || ext === '.props' || ext === '.targets') {
      for (const m of text.matchAll(/<ProjectReference\b([^<>]*)>/gi)) {
        const inc = m[1].match(/\bInclude\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
        const refPath = inc && (inc[1] ?? inc[2]);
        if (!refPath) continue;
        const hit = resolveRelativeTarget(originPath, normRel, refPath, targets);
        if (hit) pushEv(hit.name, 'confirmed_in_code', 'manifest:projectref', m.index ?? 0, m[0].length);
      }
    } else if (base.toLowerCase() === 'pubspec.yaml') {
      for (const m of text.matchAll(/^[ \t]*path:[ \t]*(?:"([^"]+)"|'([^']+)'|([^\s#]+))/gm)) {
        const refPath = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (!refPath) continue;
        const hit = resolveRelativeTarget(originPath, normRel, refPath, targets);
        if (hit) pushEv(hit.name, 'confirmed_in_code', 'manifest:pub-path', m.index ?? 0, m[0].length);
      }
    } else if (base.toLowerCase() === '.gitmodules') {
      for (const m of text.matchAll(/^[ \t]*url[ \t]*=[ \t]*(?:"([^"]+)"|'([^']+)'|([^\s#]+))/gm)) {
        const refPath = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (!refPath) continue;
        const hit = resolveRelativeTarget(originPath, normRel, refPath, targets);
        if (hit) pushEv(hit.name, 'confirmed_in_code', 'manifest:submodule', m.index ?? 0, m[0].length);
      }
    }
  }

  // 2. Caminhos explícitos pelo caminho real do alvo sem a unidade (D-2)
  const pathLevel = cls === 'doc' ? 'cited_in_doc' : 'confirmed_in_code';
  const isMainDoc = cls === 'doc' && NAME_MENTION_DOCS_RE.test(base);

  const lowerText = text.toLowerCase();
  for (const t of targets) {
    const matcher = targetPathMatcher(t.path || '');
    if (matcher && lowerText.includes(matcher.needle)) {
      const pm = matcher.re.exec(text);
      if (pm) {
        pushEv(t.name, pathLevel, 'path', pm.index, pm[0].length);
        continue;
      }
    }

    // 3. Menção só por nome: apenas em documentos principais, nomes com 6+ letras e fora de palavras comuns
    if (isMainDoc && t.name.length >= 6 && text.includes(t.name) && !COMMON_NAME_WORDS.has(normalizeWordKey(t.name))) {
      const wordRe = new RegExp(`(?<![A-Za-z0-9_-])${escapeRegex(t.name)}(?![A-Za-z0-9_-])`);
      const wm = wordRe.exec(text);
      if (wm) {
        pushEv(t.name, 'name_only', 'mention-doc', wm.index, wm[0].length);
      }
    }
  }

  return evidences;
}

export const COMMON_TOOL_MIN_ORIGINS = 5;
export const MAX_PROOFS = 3;

export const LEVEL_LABELS = {
  confirmed_in_code: {
    label: 'Confirmada no código',
    note: '',
  },
  cited_in_doc: {
    label: 'Citada em documento',
    note: 'pode ser só uma citação',
  },
  git_remote: {
    label: 'Mesmo repositório',
    note: 'pode ser cópia ou renomeação',
  },
  name_only: {
    label: 'Só o nome',
    note: 'pode ser coincidência de nome',
  },
};

function levelDisplayFor(level, allRemote = false) {
  if (level === 'cited_in_doc' && allRemote) {
    return LEVEL_LABELS.git_remote;
  }
  return LEVEL_LABELS[level] || { label: '', note: '' };
}

export const HYPOTHESIS_PHRASES = {
  confirmed_in_code: (from, to, fileCount) =>
    `${from} parece depender de ${to} (${fileCount} ${fileCount === 1 ? 'arquivo' : 'arquivos'})`,
  cited_in_doc: (from, to, fileCount) =>
    `${from} cita ${to} em ${fileCount} ${fileCount === 1 ? 'arquivo' : 'arquivos'}`,
  name_only: (from, to, fileCount) =>
    `${from} menciona o nome ${to} em ${fileCount} ${fileCount === 1 ? 'arquivo' : 'arquivos'}`,
  git_remote: (from, to) =>
    `${from} e ${to} parecem ser o mesmo repositório`,
  common_tool: (to, originCount) =>
    `${to} é citado por ${originCount} projetos (parece uma ferramenta comum)`,
};

function compareProofs(a, b) {
  const rankDiff = (LEVEL_RANK[b.level] || 0) - (LEVEL_RANK[a.level] || 0);
  if (rankDiff !== 0) return rankDiff;
  const fileDiff = String(a.file || '').localeCompare(String(b.file || ''));
  if (fileDiff !== 0) return fileDiff;
  return (a.line || 0) - (b.line || 0);
}

function compareBoardCards(a, b) {
  const rankDiff = (LEVEL_RANK[b.level] || 0) - (LEVEL_RANK[a.level] || 0);
  if (rankDiff !== 0) return rankDiff;
  const filesDiff = (b.fileCount || 0) - (a.fileCount || 0);
  if (filesDiff !== 0) return filesDiff;
  const primaryA = a.from || a.to || '';
  const primaryB = b.from || b.to || '';
  const pDiff = primaryA.localeCompare(primaryB);
  if (pDiff !== 0) return pDiff;
  return (a.to || '').localeCompare(b.to || '');
}

/**
 * Monta o quadro de sugestões seguindo exatamente a ordem do D-7 (passos 1 a 9).
 * Função 100% pura (FR-008 a FR-014, AC-8, AC-9, AC-11, AC-13 a AC-20).
 */
export function buildBoard({
  evidence = [],
  projetos = [],
  links = [],
  marks = [],
  silenced = [],
  prefs = {},
} = {}) {
  const projectByLow = new Map();
  for (const p of projetos || []) {
    if (!p || !p.name) continue;
    const name = String(p.name).trim();
    const low = name.toLowerCase();
    if (!low || projectByLow.has(low)) continue;
    projectByLow.set(low, {
      name,
      groupId: p.groupId || null,
    });
  }

  const silencedSet = new Set();
  for (const s of silenced || []) {
    const name = typeof s === 'string' ? s : s?.project;
    const low = String(name || '').trim().toLowerCase();
    if (low) silencedSet.add(low);
  }

  const rejectedByPair = new Map();
  for (const m of marks || []) {
    if (!m || (m.mark_type && m.mark_type !== 'rejected')) continue;
    const fLow = String(m.from ?? m.from_project ?? '').trim().toLowerCase();
    const tLow = String(m.to ?? m.to_project ?? '').trim().toLowerCase();
    const lvl = m.level ?? m.rejected_level ?? null;
    const rank = LEVEL_RANK[lvl] || 0;
    if (!fLow || !tLow || !rank) continue;
    const key = `${fLow}\0${tLow}`;
    const prev = rejectedByPair.get(key);
    if (!prev || rank > prev.rank) {
      rejectedByPair.set(key, {
        level: lvl,
        rank,
        reason: m.reason || '',
        created_at: m.created_at || null,
      });
    }
  }

  const existingUndirected = new Set();
  for (const l of links || []) {
    if (!l || typeof l !== 'object') continue;
    const fLow = String(l.from || '').trim().toLowerCase();
    const tLow = String(l.to || '').trim().toLowerCase();
    if (!fLow || !tLow) continue;
    existingUndirected.add(`${fLow}\0${tLow}`);
    existingUndirected.add(`${tLow}\0${fLow}`);
  }

  // Passo 1: agrupar provas por par ordenado (A cita B)
  const rawPairs = new Map();
  for (const ev of evidence || []) {
    if (!ev || typeof ev !== 'object') continue;
    const originLow = String(ev.origin || '').trim().toLowerCase();
    const targetLow = String(ev.target || '').trim().toLowerCase();
    const rank = LEVEL_RANK[ev.level] || 0;
    const file = String(ev.file || '').trim();
    const snippet = String(ev.snippet ?? '').trim();
    if (!originLow || !targetLow || !rank || !file || !snippet) continue; // FR-002: sem prova descarta

    const originProj = projectByLow.get(originLow);
    const targetProj = projectByLow.get(targetLow);
    if (!originProj || !targetProj) continue; // Passo 2: fora da lista atual

    if (originLow === targetLow) continue;
    if (originProj.groupId && targetProj.groupId && originProj.groupId === targetProj.groupId) {
      continue; // Passo 2: mesmo grupo de repositório (AC-7)
    }

    const pairKey = `${originLow}\0${targetLow}`;
    let entry = rawPairs.get(pairKey);
    if (!entry) {
      entry = {
        from: originProj.name,
        to: targetProj.name,
        fromLow: originLow,
        toLow: targetLow,
        proofs: [],
        seenProofKeys: new Set(),
        files: new Set(),
        bestLevel: ev.level,
        bestRank: rank,
      };
      rawPairs.set(pairKey, entry);
    }

    const line = Number.isFinite(ev.line) ? ev.line : 1;
    const signal = String(ev.signal || 'path');
    const proofKey = `${file}\0${line}\0${signal}\0${ev.level}`;
    if (!entry.seenProofKeys.has(proofKey)) {
      entry.seenProofKeys.add(proofKey);
      entry.proofs.push({ file, line, level: ev.level, signal, snippet });
    }
    entry.files.add(file);
    if (rank > entry.bestRank) {
      entry.bestRank = rank;
      entry.bestLevel = ev.level;
    }
  }

  const pairSummaries = new Map();
  for (const [pairKey, entry] of rawPairs.entries()) {
    const sortedProofs = [...entry.proofs].sort(compareProofs);
    const topProofs = sortedProofs.slice(0, MAX_PROOFS);
    const distinctFiles = [];
    const seenFiles = new Set();
    for (const p of sortedProofs) {
      if (seenFiles.has(p.file)) continue;
      seenFiles.add(p.file);
      distinctFiles.push(p.file);
      if (distinctFiles.length >= MAX_PROOFS) break;
    }
    const fileCount = entry.files.size;
    const allRemote = sortedProofs.length > 0 && sortedProofs.every((p) => p.signal === 'git-remote');
    pairSummaries.set(pairKey, {
      from: entry.from,
      to: entry.to,
      fromLow: entry.fromLow,
      toLow: entry.toLow,
      bestLevel: entry.bestLevel,
      bestRank: entry.bestRank,
      fileCount,
      distinctFiles,
      proofs: topProofs,
      allRemote,
    });
  }

  // Passo 6 (sobre ligações existentes): "Também encontrado em…" (AC-8)
  const alsoFoundIn = {};
  for (const l of links || []) {
    if (!l || typeof l !== 'object') continue;
    const fLow = String(l.from || '').trim().toLowerCase();
    const tLow = String(l.to || '').trim().toLowerCase();
    if (!fLow || !tLow) continue;

    const direct = pairSummaries.get(`${fLow}\0${tLow}`);
    const reverse = pairSummaries.get(`${tLow}\0${fLow}`);
    let cand = direct;
    if (reverse && (!cand || reverse.bestRank > cand.bestRank)) {
      cand = reverse;
    }
    if (!cand) continue;
    if (cand.bestRank < LEVEL_RANK.cited_in_doc) continue;

    const storedLevel = l.evidence?.level || l.evidence_level || null;
    const storedRank = LEVEL_RANK[storedLevel] || 0;
    if (cand.bestRank <= storedRank) continue;

    const key = l.link_key || `${fLow}:${l.kind || ''}:${tLow}`;
    const fileList = cand.distinctFiles;
    const extraCount = cand.fileCount - fileList.length;
    const filesDesc = extraCount > 0
      ? `${fileList.join(', ')} (+${extraCount})`
      : fileList.join(', ');
    alsoFoundIn[key] = {
      link_key: key,
      from: l.from,
      to: l.to,
      level: cand.bestLevel,
      levelLabel: levelDisplayFor(cand.bestLevel, cand.allRemote).label,
      fileCount: cand.fileCount,
      proofs: cand.proofs,
      text: `também encontrado em ${filesDesc}`,
    };
  }

  // Passos 2, 3, 4, 7 e 8
  const showNameMentions = Boolean(prefs?.show_name_mentions);
  let hiddenNameMentionsCount = 0;
  const visibleItems = [];

  for (const cand of pairSummaries.values()) {
    // Passo 2: já ligado em qualquer estado nos dois sentidos, ou alvo silenciado
    if (existingUndirected.has(`${cand.fromLow}\0${cand.toLow}`)) continue;
    if (silencedSet.has(cand.toLow)) continue;

    // Passo 3: recusa lembrada
    const rej = rejectedByPair.get(`${cand.fromLow}\0${cand.toLow}`);
    let reappeared = false;
    let previousRejectedLevel = null;
    if (rej) {
      if (cand.bestRank <= rej.rank) continue;
      reappeared = true;
      previousRejectedLevel = rej.level;
    }

    // Passo 4: "Só o nome" escondido por padrão e contado
    if (cand.bestLevel === 'name_only' && !showNameMentions) {
      hiddenNameMentionsCount++;
      continue;
    }

    // Passo 7: tipo sugerido sem hard nunca
    const suggestedKind = cand.bestLevel === 'confirmed_in_code' ? 'depends_on' : 'related';
    const suggestedStrength = suggestedKind === 'depends_on' ? 'soft' : null;

    // Passo 8: frase em tom de hipótese
    let phrase;
    if (cand.bestLevel === 'confirmed_in_code') {
      phrase = HYPOTHESIS_PHRASES.confirmed_in_code(cand.from, cand.to, cand.fileCount);
    } else if (cand.bestLevel === 'cited_in_doc') {
      phrase = cand.allRemote
        ? HYPOTHESIS_PHRASES.git_remote(cand.from, cand.to)
        : HYPOTHESIS_PHRASES.cited_in_doc(cand.from, cand.to, cand.fileCount);
    } else {
      phrase = HYPOTHESIS_PHRASES.name_only(cand.from, cand.to, cand.fileCount);
    }

    const display = levelDisplayFor(cand.bestLevel, cand.allRemote);

    visibleItems.push({
      type: 'suggestion',
      isCommonTool: false,
      from: cand.from,
      to: cand.to,
      level: cand.bestLevel,
      levelLabel: display.label,
      levelNote: display.note,
      allRemote: cand.allRemote,
      suggestedKind,
      suggestedStrength,
      phrase,
      fileCount: cand.fileCount,
      proofs: cand.proofs,
      reappeared,
      reappearedLabel: reappeared ? 'Reapareceu com prova nova' : null,
      previousRejectedLevel,
    });
  }

  // Passo 5: agrupar alvo com >= COMMON_TOOL_MIN_ORIGINS origens distintas entre as visíveis
  const byTarget = new Map();
  for (const item of visibleItems) {
    const tLow = item.to.toLowerCase();
    if (!byTarget.has(tLow)) byTarget.set(tLow, []);
    byTarget.get(tLow).push(item);
  }

  const board = [];
  for (const group of byTarget.values()) {
    if (group.length >= COMMON_TOOL_MIN_ORIGINS) {
      const sortedMembers = [...group].sort(compareBoardCards);
      const maxLevel = sortedMembers[0].level;
      const suggestedKind = maxLevel === 'confirmed_in_code' ? 'depends_on' : 'related';
      const suggestedStrength = suggestedKind === 'depends_on' ? 'soft' : null;
      const groupAllRemote = sortedMembers.every((m) => m.level === maxLevel && m.allRemote);
      const groupDisplay = levelDisplayFor(maxLevel, groupAllRemote);
      board.push({
        type: 'common_tool',
        isCommonTool: true,
        to: sortedMembers[0].to,
        level: maxLevel,
        levelLabel: groupDisplay.label,
        levelNote: groupDisplay.note,
        suggestedKind,
        suggestedStrength,
        phrase: HYPOTHESIS_PHRASES.common_tool(sortedMembers[0].to, sortedMembers.length),
        originCount: sortedMembers.length,
        origins: sortedMembers.map((m) => m.from),
        fileCount: sortedMembers.reduce((sum, m) => sum + m.fileCount, 0),
        reappeared: sortedMembers.some((m) => m.reappeared),
        items: sortedMembers,
      });
    } else {
      board.push(...group);
    }
  }

  // Passo 9: ordenação final (maior nível, mais arquivos, nome)
  board.sort(compareBoardCards);

  return {
    suggestions: board,
    totalCount: board.length,
    hiddenNameMentionsCount,
    alsoFoundIn,
  };
}
