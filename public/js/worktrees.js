// SPEC-0024: aba "Pastas de trabalho" (AC-4..AC-13), resumo na lista (AC-14) e termos de busca (AC-15).
// As funcoes de montagem sao puras para serem testadas no Node.
import { escapeHtml } from './markdown.js';
import { registerProjectTab, pageHref } from './project-page.js';

const SOURCE = { branch: 'pelo nome da branch', files: 'pelos arquivos alterados', commits: 'pelos commits', context: 'pelo contexto da pasta' };
const STATE = {
  in_validation: 'em validação', awaiting_alexandre: 'esperando você', in_progress: 'em andamento', reopened: 'reaberta',
  not_started: 'na fila', pending: 'na fila', blocked: 'impedida', suspended: 'suspensa', completed: 'entregue', done: 'entregue',
  cancelled: 'cancelada', invalid: 'inválida'
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const brDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

export const creatorOf = (branch) => String(branch || '').match(/^(omni|claude|agy|codex|alex|ale)[-/]/)?.[1] || '';

export const parallelsOf = (project) => (project.worktrees || []).filter((w) => w.type === 'worktree');

// Principal primeiro; depois paralelas, sumidas e sobrando.
export function folderRows(project) {
  const order = { worktree: 1, missing: 2, gone: 2, leftover: 3 };
  const main = {
    kind: 'main', name: String(project.path || '').split(/[\\/]/).filter(Boolean).pop() || project.name, path: project.path,
    branch: project.main_branch || '', specs: project.has_git ? project.main_specs ?? null : [],
    lastDate: project.last_commit_date, lastMessage: project.last_commit_message, dirty: project.uncommitted_count || 0
  };
  const others = (project.worktrees || []).map((w) => ({
    kind: w.type, name: w.name, path: w.path, branch: w.type === 'leftover' ? '' : w.branch,
    specs: w.type === 'worktree' ? w.specs ?? null : [],
    lastDate: w.last_commit_date, lastMessage: w.last_commit_message, dirty: w.uncommitted_count || 0,
    ahead: w.ahead, integration: w.integration, idleDays: w.days_since_activity
  })).sort((a, b) => (order[a.kind] || 9) - (order[b.kind] || 9) || a.name.localeCompare(b.name));
  return [main, ...others];
}

export function situationOf(row) {
  if (row.kind === 'leftover') return ['pasta sobrando (o git não a reconhece)'];
  if (row.kind === 'missing' || row.kind === 'gone') return ['pasta não existe mais'];
  const out = [row.dirty ? plural(row.dirty, 'alteração não gravada', 'alterações não gravadas') : 'sem alterações pendentes'];
  if (row.kind === 'main') return out;
  if (row.ahead === null || row.ahead === undefined) return [...out, 'comparação com a principal em andamento'];
  out.push(row.ahead ? plural(row.ahead, 'commit fora da principal', 'commits fora da principal') : 'nenhum commit fora da principal');
  if (row.integration === 'integrated') out.push('conteúdo já na principal');
  if (row.idleDays > 0) out.push(`parada há ${plural(row.idleDays, 'dia', 'dias')}`);
  return out;
}

export function worktreeSummary(project) {
  const parallels = parallelsOf(project);
  const dates = [project.last_commit_date, ...parallels.map((w) => w.last_commit_date)].filter(Boolean)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    count: parallels.length,
    dirty: parallels.filter((w) => w.uncommitted_count > 0).length,
    lastActivity: dates[dates.length - 1] || null
  };
}

export function summaryText(project) {
  const s = worktreeSummary(project);
  if (!s.count) return '';
  return [
    plural(s.count, 'pasta paralela', 'pastas paralelas'),
    s.dirty ? `${s.dirty} com alterações não gravadas` : '',
    s.lastActivity ? `última atividade ${brDate(s.lastActivity)}` : ''
  ].filter(Boolean).join(' · ');
}

// Nome de pasta, branch e spec de cada pasta: e por eles que a busca acha o projeto principal.
export function folderTerms(project) {
  return (project.worktrees || [])
    .flatMap((w) => [w.name, w.type === 'worktree' ? w.branch : '', ...(w.specs || []).flatMap((s) => [s.id, s.folder])])
    .filter(Boolean).join(' ').toLowerCase();
}

function specHtml(projectName, spec, list) {
  const all = [...(list?.specs || []), ...(list?.branch_only || [])];
  const target = all.find((s) => (s.id === spec.id && s.title === spec.title) || (spec.folder && s.id === spec.folder));
  const label = `<code>${escapeHtml(spec.id)}</code> ${escapeHtml(spec.title)}`;
  return `<div class="ux-wt-spec">${target ? `<a href="${pageHref(projectName, target.id)}">${label}</a>` : label}
    <span class="ux-muted ux-small">${escapeHtml([STATE[spec.state] || spec.state, SOURCE[spec.source]].filter(Boolean).join(' · '))}</span></div>`;
}

export function foldersHtml(project, list) {
  const rows = folderRows(project);
  return `<div class="ux-wt" role="table" aria-label="Pastas de trabalho">${rows.map((r) => {
    const gone = r.kind === 'leftover' || r.kind === 'missing' || r.kind === 'gone';
    const creator = creatorOf(r.branch);
    const specs = r.specs === null
      ? '<span class="ux-muted">verificando…</span>'
      : (r.specs.length ? r.specs.map((s) => specHtml(project.name, s, list)).join('') : '<span class="ux-muted">sem spec identificada</span>');
    const commit = r.lastDate
      ? `${brDate(r.lastDate)} · ${escapeHtml(r.lastMessage || '')}`
      : `<span class="ux-muted">${gone ? '—' : 'verificando…'}</span>`;
    return `<section class="ux-wt-row ${escapeHtml(r.kind)}" role="row" data-folder="${escapeHtml(r.name)}">
      <div class="ux-wt-head">
        <strong>${escapeHtml(r.name)}</strong>
        <span class="ux-pp-chip">${r.kind === 'main' ? 'principal' : (r.kind === 'worktree' ? 'paralela' : 'aviso')}</span>
        ${r.branch ? `<code class="ux-wt-branch">${escapeHtml(r.branch)}</code>` : ''}
        ${creator ? `<span class="ux-muted ux-small">criada por ${escapeHtml(creator)}</span>` : ''}
      </div>
      <p class="ux-muted ux-small"><code>${escapeHtml(r.path)}</code></p>
      ${gone ? '' : `<div class="ux-wt-specs">${specs}</div><p class="ux-wt-commit">${commit}</p>`}
      <p class="ux-wt-state">${situationOf(r).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</p>
    </section>`;
  }).join('')}</div>`;
}

export function initWorktrees() {
  registerProjectTab({
    id: 'folders',
    label: 'Pastas de trabalho',
    order: 5,
    render: (el, { project, specs }) => { el.innerHTML = foldersHtml(project, specs); }
  });
}
