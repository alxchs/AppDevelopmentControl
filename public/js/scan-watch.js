// SPEC-0025 (AC-3, AC-6 a AC-9): diz na tela que ha varredura, de quando sao os dados, e os atualiza ao terminar.
export const POLL_SCANNING_MS = 2000;
export const POLL_IDLE_MS = 15000;

const two = n => String(n).padStart(2, '0');

// "dados de 19/12 10:30"; no mesmo dia, o rodape usa so a hora.
export function dataTime(iso) {
  const d = new Date(iso || NaN);
  return Number.isNaN(d.getTime()) ? '' : `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function updatedText(status, now) {
  const d = new Date(status.lastScanAt);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const when = d.toDateString() === new Date(now).toDateString()
    ? `às ${time}:${two(d.getSeconds())}`
    : `em ${two(d.getDate())}/${two(d.getMonth() + 1)} às ${time}`;
  const duration = status.lastScanDurationMs ? ` (${(status.lastScanDurationMs / 1000).toFixed(1)}s)` : '';
  return `Atualizado ${when}${duration}`;
}

// O que mostrar para uma situacao: texto do cabecalho, tom ('', 'warn' ou 'error'), avisos e "primeira vez".
export function describeScan(status, { elapsedMs = 0, projectCount = 0, now = Date.now() } = {}) {
  const at = dataTime(status.lastScanAt);
  const data = at ? `dados de ${at}` : '';
  const failed = status.failedProjects || [];
  const alerts = [];
  if (status.lastScanError) {
    alerts.push(`A sincronização falhou: ${status.lastScanError}.${at ? ` Os dados de ${at} continuam.` : ''}`);
  }
  for (const f of failed) alerts.push(`${f.name}: ${f.reason}. Mantidos os dados anteriores.`);
  if (status.foldersWarning) alerts.push(status.foldersWarning); // SPEC-0022 (AC-1b, AC-6)
  const firstSync = !status.lastScanAt && !status.lastScanError && projectCount === 0;

  let text;
  let tone = '';
  if (status.isScanning) {
    const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
    const what = firstSync ? 'Primeira sincronização em andamento' : 'Sincronizando';
    text = [`${what} há ${seconds} s`, data].filter(Boolean).join(' · ');
    tone = 'warn';
  } else if (status.lastScanError) {
    text = ['Falha na sincronização', data].filter(Boolean).join(' · ');
    tone = 'error';
  } else if (firstSync) {
    text = 'Primeira sincronização em andamento';
    tone = 'warn';
  } else if (status.lastScanAt) {
    text = updatedText(status, now);
    if (failed.length) {
      text += ` · ${failed.length} ${failed.length === 1 ? 'projeto' : 'projetos'} com falha`;
      tone = 'error';
    }
  } else {
    text = 'Cache local';
  }
  return { text, tone, alerts, firstSync };
}

const UNREACHABLE = { text: 'Painel sem resposta', tone: 'error', alerts: [], firstSync: false };

// reload recarrega os dados da tela e devolve a situacao por loaded(); notify avisa o fim de quem pediu.
export function createScanWatch({
  getStatus,
  reload,
  render,
  notify = () => {},
  projectCount = () => 0,
  now = () => Date.now(),
  setTimeout = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout = id => globalThis.clearTimeout(id)
}) {
  let status = null;
  let receivedAt = 0;
  let shownAt; // hora dos dados que estao na tela
  let known = false;
  let waiting = false;
  let pollTimer = null;
  let tickTimer = null;

  function tick() {
    clearTimeout(tickTimer);
    const elapsedMs = status.isScanning ? (status.scanElapsedMs || 0) + now() - receivedAt : 0;
    render(describeScan(status, { elapsedMs, projectCount: projectCount(), now: now() }));
    if (status.isScanning) tickTimer = setTimeout(tick, 1000);
  }

  function accept(next) {
    status = next;
    receivedAt = now();
    tick();
  }

  function schedule() {
    clearTimeout(pollTimer);
    const busy = status?.isScanning || (!status?.lastScanAt && !status?.lastScanError);
    pollTimer = setTimeout(poll, busy ? POLL_SCANNING_MS : POLL_IDLE_MS);
  }

  async function poll() {
    let next = null;
    try { next = await getStatus(); } catch { /* sem resposta */ }
    if (next) {
      const changed = known && next.lastScanAt !== shownAt;
      accept(next);
      if (changed) await reload();
      if (waiting && !next.isScanning) {
        waiting = false;
        notify(next);
      }
    } else {
      clearTimeout(tickTimer);
      render(UNREACHABLE);
    }
    schedule();
  }

  return {
    poll,
    loaded(next) {
      if (!next) return;
      known = true;
      shownAt = next.lastScanAt;
      accept(next);
      schedule();
    },
    // O usuario acabou de pedir a varredura: a tela nao espera a proxima consulta.
    expectScan() {
      accept({ ...(status || {}), isScanning: true, scanElapsedMs: 0, lastScanError: null });
      schedule();
    },
    waitForEnd() { waiting = true; },
    stop() {
      clearTimeout(pollTimer);
      clearTimeout(tickTimer);
    }
  };
}
