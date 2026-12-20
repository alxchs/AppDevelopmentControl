// SPEC-0023: projetos sinteticos para medir e testar os filtros (nada aqui le projeto real).
const HEALTH = ['blocked', 'active', 'incubating', 'stable', 'paused', 'stale'];
const STACKS = ['C# / .NET', 'PowerShell / Scripts', 'Python', 'Node.js', 'Delphi (VCL/FMX)', 'C# / WinUI 3', 'Electron / Node.js', 'Indefinida'];
const PIPELINE = ['planning', 'active', 'validation', 'idle', 'stable'];
const PRODUCTION = ['absent', 'valid', 'valid_with_alerts', 'rejected'];

export function syntheticProject(i) {
  const hasGit = i % 5 !== 0;
  const total = i % 7 === 0 ? 0 : 3 + (i % 9);
  const done = i % 4 === 0 ? total : Math.floor(total / 2);
  return {
    name: `Projeto ${String(i).padStart(3, '0')}`,
    path: `X:\\sinteticos\\projeto-${i}`,
    purpose: `Aplicação de exemplo número ${i}: gestão de relatórios e sincronização`,
    purpose_source: 'AGENT_CONTEXT.md',
    has_git: hasGit,
    changes_7d: i % 6,
    changes_30d: i % 23,
    changes_total: 10 + (i % 90),
    days_since_last_change: [1, 5, 15, 45, 120][i % 5],
    last_commit_date: '2026-10-01T12:00:00.000Z',
    total_specs: total,
    done_specs: done,
    pending_specs: total - done,
    alexandre_pending_count: i % 8 === 0 ? 2 : 0,
    health_status: HEALTH[i % HEALTH.length],
    sdd_score: (i * 13) % 101,
    last_tag: hasGit && i % 3 === 0 ? `tag_1.0.${i}_base_salvo` : null,
    last_agent: hasGit ? 'Alexandre' : null,
    stack: STACKS[i % STACKS.length],
    current_phase: i % 6 === 0 ? `Fase ${i}: implementação em andamento` : null,
    next_action: i % 3 === 0 ? 'Revisar a especificação e medir' : null,
    worktree_clean: hasGit ? i % 2 === 0 : true,
    uncommitted_count: hasGit && i % 2 ? 3 : 0,
    doc_health: { has_agents: i % 2 === 0, has_agent_context: i % 3 === 0, has_status: i % 4 === 0, has_decisions: i % 5 === 0 },
    pipeline_stage: PIPELINE[i % PIPELINE.length]
  };
}

export const syntheticProjects = (n = 200) => Array.from({ length: n }, (_, i) => syntheticProject(i + 1));

// O mesmo objeto que /api/projects devolve, para as medicoes puras.
export const asPayload = (p, i) => ({
  ...p, has_git: p.has_git ? 1 : 0, worktree_clean: p.worktree_clean ? 1 : 0,
  worktrees: i % 9 === 0 ? [{ type: 'worktree', name: `ramo-${i}`, branch: `claude/ramo-${i}`, path: `${p.path}-ramo` }] : [],
  production: { status: PRODUCTION[i % PRODUCTION.length] }
});

export function seedDb(db, n = 200) {
  syntheticProjects(n).forEach((p, i) => {
    db.upsertProject(p);
    const wts = asPayload(p, i).worktrees;
    if (wts.length) db.saveWorktrees(p.name, wts);
  });
}
