import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { linkKey } from './project-links.js';
import { resolveInside } from './paths.js';
import { readProductionControl } from './production.js';

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_CONFIG_SYSTEM: 'NUL',
  GIT_TERMINAL_PROMPT: '0',
};

function stripBom(text) {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/**
 * Detecta BOM, fim de linha (CRLF ou LF) e recuo (2, 4 espaços ou tabulação) do texto JSON.
 */
export function detectFormat(text) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = bom ? text.slice(1) : text;
  const sample = body.slice(0, 4096);
  const eol = sample.includes('\r\n') ? '\r\n' : '\n';
  let indent = '  ';
  const m = sample.match(/\r?\n([ \t]+)"/);
  if (m) indent = m[1];
  return { bom, eol, indent };
}

/**
 * Escâner de JSON que respeita strings e escapes.
 * Localiza o objeto raiz, suas propriedades de topo e os elementos de `external_dependencies`.
 */
export function scanJson(text) {
  const len = text.length;
  let pos = text.startsWith('\uFEFF') ? 1 : 0;

  const skipWs = (i) => {
    while (i < len) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') i++;
      else break;
    }
    return i;
  };

  const scanString = (i) => {
    if (text[i] !== '"') throw new Error(`Esperado '"' na posição ${i}`);
    i++;
    while (i < len) {
      const c = text[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '"') return i + 1;
      i++;
    }
    throw new Error('String JSON não fechada');
  };

  const scanValue = (i) => {
    const c = text[i];
    if (c === '"') return scanString(i);
    if (c === '{' || c === '[') {
      const open = c;
      const close = c === '{' ? '}' : ']';
      let depth = 1;
      i++;
      while (i < len && depth > 0) {
        const ch = text[i];
        if (ch === '"') {
          i = scanString(i);
        } else if (ch === open) {
          depth++;
          i++;
        } else if (ch === close) {
          depth--;
          i++;
        } else {
          i++;
        }
      }
      if (depth !== 0) throw new Error(`Bloco ${open} não fechado`);
      return i;
    }
    while (i < len) {
      const ch = text[i];
      if (ch === ',' || ch === '}' || ch === ']' || ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break;
      i++;
    }
    return i;
  };

  const scanArrayElements = (arrStart, arrEnd) => {
    const elements = [];
    let i = skipWs(arrStart + 1);
    if (i < arrEnd && text[i] === ']') return elements;
    while (i < arrEnd) {
      const elStart = i;
      const elEnd = scanValue(elStart);
      elements.push({ start: elStart, end: elEnd, text: text.slice(elStart, elEnd) });
      i = skipWs(elEnd);
      if (i < arrEnd && text[i] === ',') {
        i = skipWs(i + 1);
      } else {
        break;
      }
    }
    return elements;
  };

  pos = skipWs(pos);
  if (text[pos] !== '{') throw new Error('Raiz do JSON não é um objeto');
  const rootStart = pos;
  const rootEnd = scanValue(rootStart) - 1;
  const rootProps = [];
  let externalDeps = null;

  let cur = skipWs(rootStart + 1);
  while (cur < rootEnd) {
    if (text[cur] === '}') break;
    const keyStart = cur;
    const keyEnd = scanString(keyStart);
    const key = JSON.parse(text.slice(keyStart, keyEnd));
    cur = skipWs(keyEnd);
    if (text[cur] !== ':') throw new Error(`Esperado ':' após chave "${key}"`);
    const colonPos = cur;
    const valueStart = skipWs(colonPos + 1);
    const valueEnd = scanValue(valueStart);
    const valueType = text[valueStart] === '[' ? 'array' : text[valueStart] === '{' ? 'object' : 'scalar';

    const prop = { key, keyStart, keyEnd, colonPos, valueStart, valueEnd, valueType };
    rootProps.push(prop);

    if (key === 'external_dependencies' && valueType === 'array') {
      externalDeps = {
        ...prop,
        arrayStart: valueStart,
        arrayEnd: valueEnd - 1,
        elements: scanArrayElements(valueStart, valueEnd - 1),
      };
    }

    cur = skipWs(valueEnd);
    if (cur < rootEnd && text[cur] === ',') {
      cur = skipWs(cur + 1);
    } else {
      break;
    }
  }

  return { rootStart, rootEnd, rootProps, externalDeps };
}

function formatIndented(value, indent, eol, baseLevel) {
  const raw = JSON.stringify(value, null, indent);
  const pad = indent.repeat(baseLevel);
  return raw
    .split('\n')
    .map((line) => pad + line)
    .join(eol);
}

function deepEqual(a, b) {
  try {
    assert.deepStrictEqual(a, b);
    return true;
  } catch {
    return false;
  }
}

/**
 * Acrescenta uma ligação em `external_dependencies` preservando formatação, BOM e fim de linha.
 * Executa tripla verificação (parse, igualdade profunda, remoção devolve original byte a byte).
 */
export function addExternalDependency(text, item) {
  let oldObj;
  try {
    oldObj = JSON.parse(stripBom(text));
  } catch (e) {
    return { ok: false, reason: `JSON inválido: ${e.message}` };
  }
  if (!oldObj || typeof oldObj !== 'object' || Array.isArray(oldObj)) {
    return { ok: false, reason: 'O arquivo de controle não tem um objeto na raiz.' };
  }
  if (oldObj.external_dependencies !== undefined && !Array.isArray(oldObj.external_dependencies)) {
    return { ok: false, reason: 'O campo external_dependencies existente não é uma lista.' };
  }

  let scan;
  try {
    scan = scanJson(text);
  } catch (e) {
    return { ok: false, reason: `Falha ao analisar estrutura JSON: ${e.message}` };
  }

  const { eol, indent } = detectFormat(text);
  const entryStr = formatIndented(item, indent, eol, 2);

  let insertStart;
  let insertText;

  if (!scan.externalDeps) {
    if (scan.rootProps.length === 0) {
      insertStart = scan.rootStart + 1;
      insertText = `${eol}${indent}"external_dependencies": [${eol}${entryStr}${eol}${indent}]${eol}`;
    } else {
      const lastProp = scan.rootProps[scan.rootProps.length - 1];
      insertStart = lastProp.valueEnd;
      insertText = `,${eol}${indent}"external_dependencies": [${eol}${entryStr}${eol}${indent}]`;
    }
  } else {
    const { arrayStart, elements } = scan.externalDeps;
    if (elements.length === 0) {
      insertStart = arrayStart + 1;
      insertText = `${eol}${entryStr}${eol}${indent}`;
    } else {
      const lastEl = elements[elements.length - 1];
      insertStart = lastEl.end;
      insertText = `,${eol}${entryStr}`;
    }
  }

  const insertEnd = insertStart + insertText.length;
  const newText = text.slice(0, insertStart) + insertText + text.slice(insertStart);

  // Tripla verificação (D-5.2)
  let newObj;
  try {
    newObj = JSON.parse(stripBom(newText));
  } catch (e) {
    return { ok: false, reason: `Verificação 1 falhou (JSON inválido após edição): ${e.message}` };
  }

  const expectedDeps = [...(oldObj.external_dependencies || []), JSON.parse(JSON.stringify(item))];
  const oldKeys = Object.keys(oldObj).filter((k) => k !== 'external_dependencies');
  const newKeys = Object.keys(newObj).filter((k) => k !== 'external_dependencies');
  if (!deepEqual(newKeys, oldKeys) || !deepEqual(newObj.external_dependencies, expectedDeps)) {
    return { ok: false, reason: 'Verificação 2 falhou (conteúdo alterado além da ligação).' };
  }

  const reverted = newText.slice(0, insertStart) + newText.slice(insertEnd);
  if (reverted !== text) {
    return { ok: false, reason: 'Verificação 3 falhou (remoção do trecho não devolve o original).' };
  }

  return {
    ok: true,
    newText,
    insertText,
    insertStart,
    insertEnd,
    item,
  };
}

/**
 * Remove uma ligação de `external_dependencies` preservando o resto do arquivo intacto.
 */
export function removeExternalDependency(text, matcherOrKey, sourceProject = null) {
  let oldObj;
  try {
    oldObj = JSON.parse(stripBom(text));
  } catch (e) {
    return { ok: false, reason: `JSON inválido: ${e.message}` };
  }

  let scan;
  try {
    scan = scanJson(text);
  } catch (e) {
    return { ok: false, reason: `Falha ao analisar estrutura JSON: ${e.message}` };
  }

  if (!scan.externalDeps || scan.externalDeps.elements.length === 0) {
    return { ok: false, reason: 'Nenhuma ligação encontrada no arquivo.' };
  }

  const matchFn = typeof matcherOrKey === 'function'
    ? matcherOrKey
    : (elObj) => {
        if (!elObj || typeof elObj !== 'object') return false;
        const to = elObj.to ?? elObj.project;
        if (!to || !elObj.kind) return false;
        return linkKey(sourceProject, elObj.kind, to) === matcherOrKey;
      };

  const { elements, arrayStart, arrayEnd } = scan.externalDeps;
  let targetIdx = -1;
  let removedItem = null;
  for (let i = 0; i < elements.length; i++) {
    try {
      const parsed = JSON.parse(elements[i].text);
      if (matchFn(parsed)) {
        targetIdx = i;
        removedItem = parsed;
        break;
      }
    } catch {
      // ignora elemento inválido
    }
  }

  if (targetIdx === -1) {
    return { ok: false, reason: 'Ligação não encontrada em external_dependencies.' };
  }

  let removeStart;
  let removeEnd;
  if (elements.length === 1) {
    removeStart = arrayStart + 1;
    removeEnd = arrayEnd;
  } else if (targetIdx < elements.length - 1) {
    removeStart = elements[targetIdx].start;
    removeEnd = elements[targetIdx + 1].start;
  } else {
    removeStart = elements[targetIdx - 1].end;
    removeEnd = elements[targetIdx].end;
  }

  const newText = text.slice(0, removeStart) + text.slice(removeEnd);

  let newObj;
  try {
    newObj = JSON.parse(stripBom(newText));
  } catch (e) {
    return { ok: false, reason: `Verificação falhou após remoção: ${e.message}` };
  }

  const expectedDeps = [...(oldObj.external_dependencies || [])];
  expectedDeps.splice(targetIdx, 1);
  const expectedObj = { ...oldObj, external_dependencies: expectedDeps };
  if (!deepEqual(newObj, expectedObj)) {
    return { ok: false, reason: 'Verificação falhou (remoção alterou outros campos).' };
  }

  return {
    ok: true,
    newText,
    removedItem,
  };
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Verifica pré-condições para gravar/remover/desfazer em um projeto (FR-011, FR-012, FR-019, AC-14, NFR-004).
 */
export function checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly = false, allowDirty = false }) {
  if (!projectPath || typeof projectPath !== 'string') {
    return { ok: false, code: 'no_project', reason: 'Projeto não encontrado no portfólio.' };
  }
  if (isWorktreeOnly) {
    return {
      ok: false,
      code: 'worktree_only',
      reason: 'O controle de produção deste projeto existe apenas em uma worktree; integre na pasta principal para gravar.',
    };
  }

  const controlRel = path.join('docs', 'production', 'production-control.json');
  const eventsRel = path.join('docs', 'production', 'production-events.jsonl');
  const controlTarget = path.join(projectPath, controlRel);
  const eventsTarget = path.join(projectPath, eventsRel);

  const resControlPath = resolveInside(allowedRoots, controlTarget);
  if (!resControlPath.ok) {
    return { ok: false, code: 'outside_roots', reason: resControlPath.reason };
  }
  const resEventsPath = resolveInside(allowedRoots, eventsTarget);
  if (!resEventsPath.ok) {
    return { ok: false, code: 'outside_roots', reason: resEventsPath.reason };
  }

  if (!fs.existsSync(resControlPath.realPath)) {
    return {
      ok: false,
      code: 'no_control',
      reason: 'Este projeto ainda não possui docs/production/production-control.json (o painel não cria controles novos).',
    };
  }

  const prod = readProductionControl(projectPath);
  if (prod.status !== 'valid' && prod.status !== 'valid_with_alerts') {
    return {
      ok: false,
      code: 'invalid_control',
      reason: 'O arquivo production-control.json está inválido; corrija os erros de validação antes de gravar.',
    };
  }

  let gitNote = null;
  if (!allowDirty) {
    const hasGitMarker = fs.existsSync(path.join(projectPath, '.git'));
    const insideGit = hasGitMarker
      ? spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
          cwd: projectPath,
          encoding: 'utf8',
          env: GIT_ENV,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        })
      : { status: 1, stdout: '' };
    if (insideGit.status === 0 && (insideGit.stdout || '').trim() === 'true') {
      const st = spawnSync(
        'git',
        ['status', '--porcelain', '--', 'docs/production/production-control.json', 'docs/production/production-events.jsonl'],
        {
          cwd: projectPath,
          encoding: 'utf8',
          env: GIT_ENV,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        },
      );
      if (st.status === 0 && (st.stdout || '').trim().length > 0) {
        return {
          ok: false,
          code: 'dirty_files',
          reason: 'O controle de produção tem alterações não commitadas; faça commit ou descarte antes de gravar pelo painel.',
        };
      }
    } else {
      gitNote = 'Sem repositório Git; não foi possível verificar alterações pendentes.';
    }
  }

  return {
    ok: true,
    controlPath: resControlPath.realPath,
    eventsPath: resEventsPath.realPath,
    controlObj: prod.control,
    gitNote,
  };
}

function buildExternalEntry(link, nowIso) {
  const entry = {
    project: link.to,
    ...(link.to_project_id ? { project_id: link.to_project_id } : {}),
    kind: link.kind,
    ...(link.kind === 'depends_on' ? { strength: link.strength || 'soft' } : {}),
    ...(link.note ? { note: link.note } : {}),
    declared_at: nowIso,
    declared_by: 'Alexandre (via AppDevelopmentControl)',
  };
  return entry;
}

function atomicWriteFile(filePath, content, writeHooks = {}) {
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o666);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    const renameFn = writeHooks.renameSync || fs.renameSync;
    renameFn(tmpPath, filePath);
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }
}

function appendEventLine({ eventsPath, controlObj, eventType, summary, afterObj, nowIso, defaultEol, writeHooks = {} }) {
  if (typeof writeHooks.appendEvent === 'function') {
    writeHooks.appendEvent({ eventsPath, eventType, summary, afterObj, nowIso });
    return;
  }
  const projectId = controlObj?.project?.project_id || 'PRJ-unknown';
  const evt = {
    event_id: `EVT-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: nowIso,
    project_id: projectId,
    entity_type: 'project',
    entity_id: projectId,
    event_type: eventType,
    actor: 'AppDevelopmentControl (pedido do Alexandre)',
    summary,
    after: afterObj,
  };
  let existing = '';
  let eol = defaultEol || '\n';
  if (fs.existsSync(eventsPath)) {
    existing = fs.readFileSync(eventsPath, 'utf8');
    if (existing.includes('\r\n')) eol = '\r\n';
    else if (existing.includes('\n')) eol = '\n';
  }
  const prefix = existing.length > 0 && !existing.endsWith('\n') ? eol : '';
  const line = `${prefix}${JSON.stringify(evt)}${eol}`;
  fs.appendFileSync(eventsPath, line, 'utf8');
}

function formatLocalIso(nowFn) {
  const d = typeof nowFn === 'function' ? new Date(nowFn()) : new Date();
  return d.toISOString();
}

export function planWrite({ projectPath, allowedRoots, isWorktreeOnly = false, link, now }) {
  const pre = checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly });
  if (!pre.ok) return pre;

  const beforeText = fs.readFileSync(pre.controlPath, 'utf8');
  const fileSha256 = sha256Hex(beforeText);
  const nowIso = formatLocalIso(now);
  const entry = buildExternalEntry(link, nowIso);
  const edit = addExternalDependency(beforeText, entry);
  if (!edit.ok) return { ok: false, code: 'edit_failed', reason: edit.reason };

  return {
    ok: true,
    file: pre.controlPath,
    eventsFile: pre.eventsPath,
    sha256: fileSha256,
    beforeText,
    afterText: edit.newText,
    insertText: edit.insertText,
    insertStart: edit.insertStart,
    insertEnd: edit.insertEnd,
    entry,
    gitNote: pre.gitNote,
  };
}

export function applyWrite({ projectPath, allowedRoots, isWorktreeOnly = false, link, expectedSha256, now, writeHooks = {} }) {
  const pre = checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly });
  if (!pre.ok) return pre;

  const currentText = fs.readFileSync(pre.controlPath, 'utf8');
  const currentSha = sha256Hex(currentText);
  if (expectedSha256 && currentSha !== expectedSha256) {
    return {
      ok: false,
      code: 'file_changed',
      reason: 'O arquivo mudou desde a pré-visualização; veja de novo antes de gravar.',
    };
  }

  const nowIso = formatLocalIso(now);
  const entry = buildExternalEntry(link, nowIso);
  const edit = addExternalDependency(currentText, entry);
  if (!edit.ok) return { ok: false, code: 'edit_failed', reason: edit.reason };

  try {
    atomicWriteFile(pre.controlPath, edit.newText, writeHooks);
  } catch (err) {
    return {
      ok: false,
      code: 'write_failed',
      reason: `Não foi possível gravar no arquivo (${err.message}); o original permaneceu intacto.`,
    };
  }

  const { eol } = detectFormat(currentText);
  try {
    appendEventLine({
      eventsPath: pre.eventsPath,
      controlObj: pre.controlObj,
      eventType: 'project.link_added',
      summary: `Ligação (${link.kind}) para ${link.to} gravada pelo painel a pedido do Alexandre.`,
      afterObj: entry,
      nowIso,
      defaultEol: eol,
      writeHooks,
    });
  } catch (err) {
    try {
      atomicWriteFile(pre.controlPath, currentText);
    } catch {}
    return {
      ok: false,
      code: 'event_write_failed',
      reason: `Falha ao registrar no histórico (${err.message}); o controle foi restaurado como estava.`,
    };
  }

  return {
    ok: true,
    file: pre.controlPath,
    newSha256: sha256Hex(edit.newText),
    insertText: edit.insertText,
    insertStart: edit.insertStart,
    insertEnd: edit.insertEnd,
    writtenAt: nowIso,
    entry,
  };
}

export function planRemove({ projectPath, allowedRoots, isWorktreeOnly = false, linkKeyToRemove, sourceProject }) {
  const pre = checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly });
  if (!pre.ok) return pre;

  const beforeText = fs.readFileSync(pre.controlPath, 'utf8');
  const fileSha256 = sha256Hex(beforeText);
  const edit = removeExternalDependency(beforeText, linkKeyToRemove, sourceProject);
  if (!edit.ok) return { ok: false, code: 'remove_failed', reason: edit.reason };

  return {
    ok: true,
    file: pre.controlPath,
    eventsFile: pre.eventsPath,
    sha256: fileSha256,
    beforeText,
    afterText: edit.newText,
    removedItem: edit.removedItem,
    gitNote: pre.gitNote,
  };
}

export function applyRemove({ projectPath, allowedRoots, isWorktreeOnly = false, linkKeyToRemove, sourceProject, expectedSha256, now, writeHooks = {} }) {
  const pre = checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly });
  if (!pre.ok) return pre;

  const currentText = fs.readFileSync(pre.controlPath, 'utf8');
  const currentSha = sha256Hex(currentText);
  if (expectedSha256 && currentSha !== expectedSha256) {
    return {
      ok: false,
      code: 'file_changed',
      reason: 'O arquivo mudou desde a pré-visualização; veja de novo antes de remover.',
    };
  }

  const edit = removeExternalDependency(currentText, linkKeyToRemove, sourceProject);
  if (!edit.ok) return { ok: false, code: 'remove_failed', reason: edit.reason };

  const nowIso = formatLocalIso(now);
  try {
    atomicWriteFile(pre.controlPath, edit.newText, writeHooks);
  } catch (err) {
    return {
      ok: false,
      code: 'write_failed',
      reason: `Não foi possível atualizar o arquivo (${err.message}); o original permaneceu intacto.`,
    };
  }

  const { eol } = detectFormat(currentText);
  try {
    appendEventLine({
      eventsPath: pre.eventsPath,
      controlObj: pre.controlObj,
      eventType: 'project.link_removed',
      summary: `Ligação (${edit.removedItem.kind}) para ${edit.removedItem.to ?? edit.removedItem.project} removida pelo painel a pedido do Alexandre.`,
      afterObj: edit.removedItem,
      nowIso,
      defaultEol: eol,
      writeHooks,
    });
  } catch (err) {
    try {
      atomicWriteFile(pre.controlPath, currentText);
    } catch {}
    return {
      ok: false,
      code: 'event_write_failed',
      reason: `Falha ao registrar remoção no histórico (${err.message}); o controle foi restaurado como estava.`,
    };
  }

  return {
    ok: true,
    file: pre.controlPath,
    newSha256: sha256Hex(edit.newText),
    removedItem: edit.removedItem,
    removedAt: nowIso,
  };
}

export function undoWrite({ projectPath, allowedRoots, isWorktreeOnly = false, writeRecord, now, writeHooks = {} }) {
  if (!writeRecord || writeRecord.insert_start == null || writeRecord.insert_end == null || !writeRecord.write_sha256) {
    return { ok: false, code: 'no_undo_record', reason: 'Não há registro de gravação recente para desfazer.' };
  }

  const pre = checkPreconditions({ projectPath, allowedRoots, isWorktreeOnly, allowDirty: true });
  if (!pre.ok) return pre;

  const currentText = fs.readFileSync(pre.controlPath, 'utf8');
  if (sha256Hex(currentText) !== writeRecord.write_sha256) {
    return {
      ok: false,
      code: 'file_changed',
      reason: 'O arquivo foi alterado depois da gravação; não é possível desfazer automaticamente.',
    };
  }

  const revertedText = currentText.slice(0, writeRecord.insert_start) + currentText.slice(writeRecord.insert_end);
  try {
    JSON.parse(stripBom(revertedText));
  } catch (e) {
    return { ok: false, code: 'undo_invalid_json', reason: `Desfazer geraria JSON inválido: ${e.message}` };
  }

  const nowIso = formatLocalIso(now);
  try {
    atomicWriteFile(pre.controlPath, revertedText, writeHooks);
  } catch (err) {
    return {
      ok: false,
      code: 'write_failed',
      reason: `Falha ao desfazer no arquivo (${err.message}); o arquivo permaneceu como estava.`,
    };
  }

  const { eol } = detectFormat(currentText);
  try {
    appendEventLine({
      eventsPath: pre.eventsPath,
      controlObj: pre.controlObj,
      eventType: 'project.link_write_undone',
      summary: `Gravação da ligação (${writeRecord.kind}) para ${writeRecord.to_project} desfeita pelo painel a pedido do Alexandre.`,
      afterObj: { project: writeRecord.to_project, kind: writeRecord.kind },
      nowIso,
      defaultEol: eol,
      writeHooks,
    });
  } catch (err) {
    try {
      atomicWriteFile(pre.controlPath, currentText);
    } catch {}
    return {
      ok: false,
      code: 'event_write_failed',
      reason: `Falha ao registrar desfazer no histórico (${err.message}); operação revertida.`,
    };
  }

  return {
    ok: true,
    file: pre.controlPath,
    newSha256: sha256Hex(revertedText),
    undoneAt: nowIso,
  };
}
