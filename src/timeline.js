// SPEC-0017: dias de commit (fuso de Sao Paulo) e datas das specs a partir dos eventos de producao (sem inventar data).
export const WEEKS = 26;
const DAY_MS = 86400000;
const spDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

// "AAAA-MM-DD" do instante no fuso de Sao Paulo.
export function dayOf(msOrIso) {
  const d = typeof msOrIso === 'number' ? new Date(msOrIso) : new Date(msOrIso);
  return Number.isNaN(d.getTime()) ? null : spDay.format(d);
}

// Saida de `git log --all --format=%H%x1f%at` -> { "AAAA-MM-DD": n }, um commit por hash (FR-003),
// ignorando data no futuro ou antes da janela de 26 semanas (borda).
export function countCommitDays(gitOut, nowMs) {
  const today = dayOf(nowMs);
  const first = dayOf(nowMs - (WEEKS * 7 + 7) * DAY_MS);
  const seen = new Set();
  const days = {};
  for (const line of String(gitOut || '').split('\n')) {
    const [hash, at] = line.trim().split('\x1f');
    if (!hash || !at || seen.has(hash)) continue;
    seen.add(hash);
    const day = dayOf(Number(at) * 1000);
    if (!day || day > today || day < first) continue;
    days[day] = (days[day] || 0) + 1;
  }
  return days;
}

const ACTIVE_STATES = new Set(['in_progress', 'in_validation', 'completed', 'blocked', 'reopened']);
const START_TYPES = new Set(['spec.started', 'spec.approved']);

// Inicio, fim e "em validacao desde" de cada spec. events: [{ entity_id, event_type, ts, raw }] em ordem de tempo.
export function specDates(specs, events, nowMs) {
  const byId = new Map();
  for (const e of events) {
    if (!byId.has(e.entity_id)) byId.set(e.entity_id, []);
    byId.get(e.entity_id).push(e);
  }
  const dated = [];
  const undated = [];
  for (const s of specs) {
    const evs = (byId.get(s.id) || []).filter((e) => e.ts).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    const afterState = (e) => (e.raw && e.raw.after && e.raw.after.state) || null;
    const startEv = evs.find((e) => START_TYPES.has(e.event_type) || (ACTIVE_STATES.has(afterState(e)) && e.event_type !== 'spec.created'));
    const doneEv = [...evs].reverse().find((e) => e.event_type === 'spec.completed' || afterState(e) === 'completed');
    const done = s.state === 'completed';
    const valEv = s.state === 'in_validation' ? [...evs].reverse().find((e) => afterState(e) === 'in_validation') : null;
    const item = { id: s.id, title: s.title || s.id, state: s.state, points: s.points ?? null };
    if (!startEv) { undated.push(item); continue; }
    const start = dayOf(startEv.ts);
    const end = done ? (doneEv ? dayOf(doneEv.ts) : null) : null;
    const endMs = done ? (doneEv ? Date.parse(doneEv.ts) : null) : nowMs;
    if (done && !doneEv) { undated.push({ ...item, start }); continue; }
    const validationDays = valEv ? Math.floor((nowMs - Date.parse(valEv.ts)) / DAY_MS) : null;
    dated.push({ ...item, start, end, days: Math.max(0, Math.round((endMs - Date.parse(startEv.ts)) / DAY_MS)), validation_since: valEv ? dayOf(valEv.ts) : null, validation_days: validationDays });
  }
  dated.sort((a, b) => (b.start || '').localeCompare(a.start || '') || a.id.localeCompare(b.id));
  return { dated, undated };
}
