import crypto from 'node:crypto';
import { findCycles } from './dependencies.js';

export const LINK_KINDS = ['depends_on', 'derived_from', 'part_of', 'related'];
export const LINK_STRENGTHS = ['hard', 'soft'];
export const LINK_STATES = [
  'in_project',
  'awaiting_commit',
  'draft',
  'missing_in_project',
  'target_missing',
];

/**
 * Chave estável de 12 hex para identificar uma ligação (origem + tipo + destino).
 */
export function linkKey(fromProject, kind, toProject) {
  const from = String(fromProject || '').trim().toLowerCase();
  const k = String(kind || '').trim().toLowerCase();
  const to = String(toProject || '').trim().toLowerCase();
  return crypto
    .createHash('sha1')
    .update(`${from}\0${k}\0${to}`)
    .digest('hex')
    .slice(0, 12);
}

/**
 * Normaliza um item de ligação (declarado no controle ou rascunho/gravado).
 * Nunca lança exceção; item malformado devolve { ok: false, reason }.
 */
export function normalizeLink(raw, sourceProject = null, opts = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'item_not_object', raw };
  }

  const from = String(raw.from ?? sourceProject ?? '').trim();
  if (!from) {
    return { ok: false, reason: 'missing_from', raw };
  }

  const to = String(raw.to ?? raw.project ?? '').trim();
  if (!to) {
    return { ok: false, reason: 'missing_to', raw };
  }

  const kind = String(raw.kind ?? '').trim();
  if (!LINK_KINDS.includes(kind)) {
    return { ok: false, reason: 'invalid_kind', raw };
  }

  let strength = null;
  if (kind === 'depends_on') {
    const rawStrength = raw.strength != null ? String(raw.strength).trim() : 'soft';
    if (!LINK_STRENGTHS.includes(rawStrength || 'soft')) {
      return { ok: false, reason: 'invalid_strength', raw };
    }
    strength = rawStrength || 'soft';
  }

  const toProjectIdRaw = raw.to_project_id ?? raw.project_id ?? null;
  const toProjectId = toProjectIdRaw != null && String(toProjectIdRaw).trim()
    ? String(toProjectIdRaw).trim()
    : null;

  const note = raw.note != null ? String(raw.note).trim() : '';
  const declaredAt = raw.declared_at ?? raw.created_at ?? null;
  const declaredBy = raw.declared_by ?? raw.created_by ?? null;

  let evidence = null;
  if (opts?.includeEvidence !== false) {
    if (raw.evidence && typeof raw.evidence === 'object' && !Array.isArray(raw.evidence)) {
      const level = typeof raw.evidence.level === 'string' && raw.evidence.level.trim()
        ? raw.evidence.level.trim()
        : null;
      const proofs = Array.isArray(raw.evidence.proofs) ? raw.evidence.proofs : [];
      if (level || proofs.length > 0) {
        evidence = { level, proofs };
      }
    } else if (Array.isArray(raw.evidence) && raw.evidence.length > 0) {
      evidence = { level: raw.evidence_level ? String(raw.evidence_level) : null, proofs: raw.evidence };
    }
  }

  const link = {
    link_key: linkKey(from, kind, to),
    from,
    to,
    to_project_id: toProjectId,
    kind,
    strength,
    note,
    declared_at: declaredAt ? String(declaredAt) : null,
    declared_by: declaredBy ? String(declaredBy) : null,
  };
  if (evidence) link.evidence = evidence;

  return {
    ok: true,
    link,
  };
}

/**
 * Resolve um projeto no portfólio: primeiro por project_id, depois por nome sem caixa.
 */
export function resolveProject(refName, refId, projetos = []) {
  const list = Array.isArray(projetos) ? projetos : [];
  const idClean = refId != null ? String(refId).trim().toLowerCase() : '';
  if (idClean) {
    const byId = list.filter((p) => {
      const pid = String(p.project_id ?? p.production_project_id ?? '').trim().toLowerCase();
      return pid && pid === idClean;
    });
    if (byId.length === 1) return { found: true, project: byId[0] };
    if (byId.length > 1) return { found: false, reason: 'ambiguous_id' };
  }

  const nameClean = String(refName ?? '').trim().toLowerCase();
  if (nameClean) {
    const byName = list.filter(
      (p) => String(p.name ?? '').trim().toLowerCase() === nameClean,
    );
    if (byName.length === 1) return { found: true, project: byName[0] };
    if (byName.length > 1) return { found: false, reason: 'ambiguous_name' };
  }

  return { found: false, reason: 'not_found' };
}

/**
 * Valida a criação de uma nova ligação (FR-001, FR-002, FR-004, FR-005).
 */
export function validateNewLink(input, existingLinks = [], projetos = []) {
  if (!input || typeof input !== 'object') {
    return { valid: false, code: 'invalid_input', error: 'Dados da ligação inválidos.' };
  }

  const fromRaw = String(input.from ?? '').trim();
  const toRaw = String(input.to ?? '').trim();
  const kind = String(input.kind ?? '').trim();

  if (!fromRaw) {
    return { valid: false, code: 'missing_from', error: 'Escolha o projeto de origem.' };
  }
  if (!toRaw) {
    return { valid: false, code: 'missing_to', error: 'Escolha o projeto de destino.' };
  }
  if (!LINK_KINDS.includes(kind)) {
    return {
      valid: false,
      code: 'invalid_kind',
      error: 'Tipo de ligação inválido. Use: Depende de, Veio de, Faz parte de ou Relacionado.',
    };
  }

  if (kind !== 'depends_on' && input.strength != null && String(input.strength).trim() !== '') {
    return {
      valid: false,
      code: 'strength_not_allowed',
      error: 'A força da ligação só se aplica ao tipo "Depende de".',
    };
  }

  if (kind === 'depends_on' && input.strength != null && String(input.strength).trim() !== '') {
    const st = String(input.strength).trim();
    if (!LINK_STRENGTHS.includes(st)) {
      return {
        valid: false,
        code: 'invalid_strength',
        error: 'Força inválida. Escolha forte (hard) ou referência (soft).',
      };
    }
  }

  let fromName = fromRaw;
  let toName = toRaw;
  let toProjectId = input.to_project_id ? String(input.to_project_id).trim() : null;

  if (Array.isArray(projetos) && projetos.length > 0) {
    const resFrom = resolveProject(fromRaw, input.from_project_id, projetos);
    if (!resFrom.found) {
      return {
        valid: false,
        code: 'from_not_found',
        error: `Projeto de origem "${fromRaw}" não encontrado no portfólio.`,
      };
    }
    const resTo = resolveProject(toRaw, toProjectId, projetos);
    if (!resTo.found) {
      return {
        valid: false,
        code: 'to_not_found',
        error: `Projeto de destino "${toRaw}" não encontrado no portfólio.`,
      };
    }
    fromName = resFrom.project.name;
    toName = resTo.project.name;
    toProjectId = resTo.project.project_id ?? resTo.project.production_project_id ?? toProjectId;
  }

  // FR-004: nunca ligar um projeto a ele mesmo
  if (fromName.toLowerCase() === toName.toLowerCase()) {
    return {
      valid: false,
      code: 'self_link',
      error: 'Um projeto não pode ser ligado a ele mesmo.',
    };
  }

  const key = linkKey(fromName, kind, toName);

  // FR-005: mesma origem, tipo e destino uma segunda vez é recusada
  const duplicate = (existingLinks || []).find(
    (l) => l.link_key === key && l.state !== 'missing_in_project',
  );
  if (duplicate) {
    return {
      valid: false,
      code: 'duplicate_link',
      error: `Já existe uma ligação "${kind}" de "${fromName}" para "${toName}".`,
    };
  }

  const normalized = normalizeLink({
    from: fromName,
    to: toName,
    to_project_id: toProjectId,
    kind,
    strength: kind === 'depends_on' ? (input.strength || 'soft') : null,
    note: input.note || '',
    declared_at: input.declared_at || null,
    declared_by: input.declared_by || null,
  });

  if (!normalized.ok) {
    return { valid: false, code: normalized.reason, error: 'Não foi possível validar a ligação.' };
  }

  return { valid: true, link: normalized.link };
}

/**
 * Junta ligações declaradas nos projetos, rascunhos do painel e histórico de gravações.
 * Devolve { links, problemas, draftsCount }.
 */
export function mergeLinks(declaradas = [], rascunhos = [], gravadas = [], projetos = []) {
  const problemas = [];
  const declaredByKey = new Map();
  const writtenByKey = new Map();

  for (const w of gravadas || []) {
    if (!w || typeof w !== 'object') continue;
    const norm = normalizeLink(w);
    if (!norm.ok) continue;
    writtenByKey.set(norm.link.link_key, { ...w, ...norm.link });
  }

  // Aceita tanto lista agrupada [{ project, links, dirty }] quanto lista plana de declarações
  const flatDeclared = [];
  for (const entry of declaradas || []) {
    if (!entry || typeof entry !== 'object') {
      problemas.push({ type: 'malformed_entry', reason: 'item_not_object', raw: entry });
      continue;
    }
    if (Array.isArray(entry.links)) {
      const src = entry.project || entry.from || null;
      const dirty = Boolean(entry.dirty);
      for (const item of entry.links) {
        flatDeclared.push({ item, sourceProject: src, dirty });
      }
    } else {
      flatDeclared.push({
        item: entry,
        sourceProject: entry.from || entry.sourceProject || null,
        dirty: Boolean(entry.dirty),
      });
    }
  }

  for (const { item, sourceProject, dirty } of flatDeclared) {
    const norm = normalizeLink(item, sourceProject, { includeEvidence: false });
    if (!norm.ok) {
      problemas.push({
        type: 'malformed_link',
        sourceProject,
        reason: norm.reason,
        raw: norm.raw,
      });
      continue;
    }

    const link = norm.link;
    if (link.from.toLowerCase() === link.to.toLowerCase()) {
      problemas.push({
        type: 'self_link',
        sourceProject: link.from,
        link_key: link.link_key,
        reason: 'self_link',
      });
      continue;
    }

    if (declaredByKey.has(link.link_key)) {
      continue;
    }

    const resFrom = resolveProject(link.from, null, projetos);
    const canonicalFrom = resFrom.found ? resFrom.project.name : link.from;

    const resTo = resolveProject(link.to, link.to_project_id, projetos);
    let state = dirty ? 'awaiting_commit' : 'in_project';
    let canonicalTo = link.to;
    let targetMissingReason = null;

    if (!resTo.found) {
      state = 'target_missing';
      targetMissingReason = resTo.reason;
      problemas.push({
        type: 'target_missing',
        sourceProject: canonicalFrom,
        link_key: link.link_key,
        from: canonicalFrom,
        to: link.to,
        kind: link.kind,
        reason: resTo.reason,
      });
    } else {
      canonicalTo = resTo.project.name;
    }

    const written = writtenByKey.get(link.link_key);
    const mergedItem = {
      ...link,
      from: canonicalFrom,
      to: canonicalTo,
      state,
      dirty,
      target_missing_reason: targetMissingReason,
      written_by_panel: Boolean(written),
      written_at: written?.written_at || null,
      write_sha256: written?.write_sha256 || null,
    };
    if (written?.evidence) {
      mergedItem.evidence = written.evidence;
    }
    declaredByKey.set(link.link_key, mergedItem);
  }

  const links = [...declaredByKey.values()];

  // Ligações gravadas pelo painel que sumiram do arquivo do projeto (AC-27, FR-015)
  for (const [key, w] of writtenByKey.entries()) {
    if (declaredByKey.has(key)) continue;
    const resFrom = resolveProject(w.from, null, projetos);
    const resTo = resolveProject(w.to, w.to_project_id, projetos);
    const fromName = resFrom.found ? resFrom.project.name : w.from;
    const toName = resTo.found ? resTo.project.name : w.to;
    links.push({
      ...w,
      from: fromName,
      to: toName,
      state: 'missing_in_project',
      dirty: false,
      written_by_panel: true,
      written_at: w.written_at || null,
      write_sha256: w.write_sha256 || null,
    });
    problemas.push({
      type: 'missing_in_project',
      sourceProject: fromName,
      link_key: key,
      from: fromName,
      to: toName,
      kind: w.kind,
      reason: 'removed_from_file',
    });
  }

  // Rascunhos que ainda não estão declarados no projeto (declaração vence rascunho)
  let draftsCount = 0;
  const seenDrafts = new Set();
  for (const d of rascunhos || []) {
    const norm = normalizeLink(d);
    if (!norm.ok) {
      problemas.push({ type: 'malformed_draft', reason: norm.reason, raw: norm.raw });
      continue;
    }
    const link = norm.link;
    if (declaredByKey.has(link.link_key) || seenDrafts.has(link.link_key)) continue;
    seenDrafts.add(link.link_key);

    const resFrom = resolveProject(link.from, null, projetos);
    const resTo = resolveProject(link.to, link.to_project_id, projetos);
    const fromName = resFrom.found ? resFrom.project.name : link.from;
    const toName = resTo.found ? resTo.project.name : link.to;

    draftsCount += 1;
    links.push({
      ...link,
      from: fromName,
      to: toName,
      state: resTo.found ? 'draft' : 'target_missing',
      dirty: false,
      written_by_panel: false,
      target_missing_reason: resTo.found ? null : resTo.reason,
    });
  }

  return { links, problemas, draftsCount };
}

/**
 * Monta o grafo de projetos (AC-17 a AC-20, AC-23, AC-26):
 * aresta = provedora -> consumidora; related é sem direção; projetos isolados são contados fora do mapa.
 */
export function buildProjectGraph(links = [], projetos = []) {
  const projectMap = new Map();
  for (const p of projetos || []) {
    if (p && p.name) projectMap.set(p.name.toLowerCase(), p);
  }

  const connectedNames = new Set();
  const missingTargetsMap = new Map();
  const edges = [];

  for (const l of links || []) {
    if (!l || typeof l !== 'object') continue;
    const fromKey = String(l.from || '').trim().toLowerCase();
    const toKey = String(l.to || '').trim().toLowerCase();
    if (!fromKey || !toKey) continue;

    connectedNames.add(fromKey);
    const toExists = projectMap.has(toKey) && l.state !== 'target_missing';
    let targetNodeId = toExists ? projectMap.get(toKey).name : `missing:${l.to}`;

    if (toExists) {
      connectedNames.add(toKey);
    } else if (!missingTargetsMap.has(targetNodeId)) {
      missingTargetsMap.set(targetNodeId, {
        id: targetNodeId,
        name: l.to,
        missing: true,
      });
    }

    const fromNodeId = projectMap.has(fromKey) ? projectMap.get(fromKey).name : l.from;

    // Direção do mapa: provedora (destino) -> consumidora (origem)
    const isUndirected = l.kind === 'related';
    edges.push({
      link_key: l.link_key || linkKey(l.from, l.kind, l.to),
      from: isUndirected ? fromNodeId : targetNodeId,
      to: isUndirected ? targetNodeId : fromNodeId,
      sourceProject: fromNodeId,
      targetProject: l.to,
      kind: l.kind,
      strength: l.strength || null,
      state: l.state || 'in_project',
      note: l.note || '',
      bidirectional: isUndirected,
    });
  }

  const nodes = [];
  for (const p of projetos || []) {
    if (!p || !p.name) continue;
    if (connectedNames.has(p.name.toLowerCase())) {
      nodes.push({
        id: p.name,
        name: p.name,
        project_id: p.project_id ?? p.production_project_id ?? null,
        missing: false,
      });
    }
  }
  // Inclui nós de origem caso não estejam na lista de projetos recebida
  const nodeIdsSet = new Set(nodes.map((n) => n.id.toLowerCase()));
  for (const e of edges) {
    for (const id of [e.from, e.to]) {
      if (id.startsWith('missing:')) continue;
      if (!nodeIdsSet.has(id.toLowerCase())) {
        nodeIdsSet.add(id.toLowerCase());
        nodes.push({ id, name: id, project_id: null, missing: false });
      }
    }
  }

  const missingTargets = [...missingTargetsMap.values()];
  for (const mt of missingTargets) {
    nodes.push(mt);
  }

  // Ciclos apenas nas arestas direcionadas (depends_on, derived_from, part_of)
  const directedEdges = edges.filter((e) => !e.bidirectional);
  const cycles = findCycles(nodes.map((n) => n.id), directedEdges);

  // "Mais usado": provedor com mais consumidores distintos
  const consumersByProvider = new Map();
  for (const e of directedEdges) {
    if (e.from.startsWith('missing:')) continue;
    if (!consumersByProvider.has(e.from)) consumersByProvider.set(e.from, new Set());
    consumersByProvider.get(e.from).add(e.to);
  }

  let mostUsed = null;
  for (const [provider, consumers] of consumersByProvider.entries()) {
    if (!mostUsed || consumers.size > mostUsed.count) {
      mostUsed = { project: provider, count: consumers.size };
    }
  }

  const isolatedCount = (projetos || []).filter(
    (p) => p && p.name && !connectedNames.has(p.name.toLowerCase()),
  ).length;

  return {
    nodes,
    edges,
    missingTargets,
    cycles,
    mostUsed,
    isolatedCount,
  };
}
