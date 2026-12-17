// SPEC-0020 T7: Assistente de 3 passos, pré-visualização, gravação no projeto, desfazer e detalhes.
import { escapeHtml } from './markdown.js';
import { showToast } from './toast.js';
import {
  WIZARD_HELP,
  KIND_DESCRIPTIONS,
  STRENGTH_DESCRIPTIONS,
  STATE_LABELS,
  formatWriterError,
} from './links-help.js';

function normText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function fuzzyMatch(query, candidate) {
  const q = normText(query).trim();
  const c = normText(candidate);
  if (!q) return true;
  if (c.includes(q)) return true;
  // Subsequência para tolerar pequenos erros de digitação (AC-2)
  let qi = 0;
  for (let i = 0; i < c.length && qi < q.length; i++) {
    if (c[i] === q[qi]) qi++;
  }
  if (qi === q.length) return true;
  // Distância de 1 erro em janelas do mesmo tamanho
  if (q.length >= 3 && Math.abs(c.length - q.length) <= 2) {
    let diff = 0;
    const len = Math.min(c.length, q.length);
    for (let i = 0; i < len; i++) if (c[i] !== q[i]) diff++;
    if (diff + Math.abs(c.length - q.length) <= 1) return true;
  }
  return false;
}

const SUGGESTION_LEVEL_LABELS = {
  confirmed_in_code: 'Confirmada no código',
  cited_in_doc: 'Citada em documento',
  git_remote: 'Mesmo repositório',
  name_only: 'Só o nome',
};

export function initLinksWizard() {
  const dialog = document.createElement('div');
  dialog.id = 'ux-links-dialog';
  dialog.className = 'ux-lk-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ux-lk-dlg-title');
  dialog.hidden = true;
  document.body.appendChild(dialog);

  let returnFocus = null;
  let state = null;

  function focusableEls() {
    return [...dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  }

  function closeDialog(reason = 'cancelled') {
    const onClose = state?.onClose;
    dialog.hidden = true;
    dialog.innerHTML = '';
    state = null;
    if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') {
      returnFocus.focus();
    }
    returnFocus = null;
    onClose?.({ reason });
  }

  dialog.addEventListener('keydown', (ev) => {
    if (dialog.hidden) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeDialog();
      return;
    }
    if (ev.key === 'Tab') {
      const els = focusableEls();
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
  });

  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) closeDialog();
  });

  function helpBoxHtml(key) {
    const h = WIZARD_HELP[key];
    if (!h) return '';
    return `<div class="ux-lk-help-box">
      ${h.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}
      <p class="ux-muted">${escapeHtml(h.example)}</p>
    </div>`;
  }

  function proofListHtml(proofs = []) {
    if (!Array.isArray(proofs) || proofs.length === 0) return '';
    return `<ul class="ux-sg-proofs">
      ${proofs.slice(0, 3).map((p) => {
        const loc = `${p.file || ''}${p.line ? `:${p.line}` : ''}`;
        return `<li class="ux-sg-proof">
          <div class="ux-sg-proof-file"><code>${escapeHtml(loc)}</code></div>
          <pre class="ux-sg-proof-snippet">${escapeHtml(p.snippet || '')}</pre>
        </li>`;
      }).join('')}
    </ul>`;
  }

  function suggestionProofBoxHtml(suggestion) {
    if (!suggestion) return '';
    const levelLabel = suggestion.levelLabel || SUGGESTION_LEVEL_LABELS[suggestion.level] || suggestion.level || '';
    const pairLabel = suggestion.from && suggestion.to ? `${suggestion.from} → ${suggestion.to}` : '';
    const meta = [pairLabel, levelLabel].filter(Boolean).join(' · ');
    return `<div class="ux-sg-wiz-proof" data-wiz-suggestion-proof>
      <div class="ux-sg-wiz-proof-head">
        <strong>Prova da sugestão</strong>
        ${meta ? `<span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(meta)}</span>` : ''}
      </div>
      ${proofListHtml(suggestion.proofs) || '<p class="text-xs ux-muted">Sem trecho adicional.</p>'}
    </div>`;
  }

  function queueBadgeHtml(s) {
    return s.queueLabel ? `<span class="ux-sg-badge ux-sg-badge-info" data-wiz-queue>${escapeHtml(s.queueLabel)}</span>` : '';
  }

  function renderCreate() {
    const s = state;
    const step = s.step;
    const allNames = (s.projects || []).map((p) => p.name);

    if (step === 1) {
      const originSelect = s.lockedOrigin
        ? `<p><strong>Projeto de origem:</strong> ${escapeHtml(s.from)}</p>`
        : `<label class="block text-sm font-medium mb-1" for="ux-lk-origin">Projeto de origem</label>
           <select id="ux-lk-origin" class="ux-lk-input mb-2">
             ${allNames.map((n) => `<option value="${escapeHtml(n)}"${n === s.from ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}
           </select>`;

      // Exclui o próprio projeto e projetos já ligados com todos os 4 tipos
      const candidates = allNames.filter((n) => {
        if (n.toLowerCase() === String(s.from || '').toLowerCase()) return false;
        const usedKinds = new Set(
          (s.existingLinks || [])
            .filter((l) => l.from.toLowerCase() === String(s.from || '').toLowerCase() && l.to.toLowerCase() === n.toLowerCase() && l.state !== 'missing_in_project')
            .map((l) => l.kind),
        );
        if (usedKinds.size >= 4) return false;
        return fuzzyMatch(s.query, n);
      });

      dialog.innerHTML = `<div class="ux-lk-dialog-card">
        <div class="ux-lk-dialog-head">
          <div class="ux-sg-wiz-title-wrap">
            <h2 id="ux-lk-dlg-title">Passo 1 de 3 — Escolher o outro projeto</h2>
            ${queueBadgeHtml(s)}
          </div>
          <button type="button" class="ux-btn ux-ghost" data-wiz="close" aria-label="Fechar">Fechar</button>
        </div>
        <div class="ux-lk-dialog-body">
          ${helpBoxHtml('step1')}
          ${suggestionProofBoxHtml(s.suggestion)}
          ${originSelect}
          <label class="block text-sm font-medium" for="ux-lk-filter">Buscar projeto de destino</label>
          <input id="ux-lk-filter" type="text" class="ux-lk-input" placeholder="Digite parte do nome..." value="${escapeHtml(s.query)}">
          <ul class="ux-lk-pick-list" role="listbox" aria-label="Projetos disponíveis">
            ${candidates.length === 0
              ? '<li class="p-3 text-sm ux-muted">Nenhum projeto encontrado com esse filtro.</li>'
              : candidates.map((n) => `<li><button type="button" class="ux-lk-pick-item${s.to === n ? ' selected' : ''}" data-pick="${escapeHtml(n)}"><span>${escapeHtml(n)}</span><span>${s.to === n ? 'Selecionado' : 'Escolher'}</span></button></li>`).join('')}
          </ul>
        </div>
        <div class="ux-lk-dialog-foot">
          <a href="#/links/manual" class="ux-btn ux-ghost" data-wiz="close">Como ligar projetos</a>
          <div class="flex gap-2">
            <button type="button" class="ux-btn ux-ghost" data-wiz="close">Cancelar</button>
            <button type="button" class="ux-btn ux-primary" data-wiz="next1"${s.to ? '' : ' disabled'}>Próximo</button>
          </div>
        </div>
      </div>`;

      const filterEl = dialog.querySelector('#ux-lk-filter');
      const originEl = dialog.querySelector('#ux-lk-origin');
      if (originEl) {
        originEl.onchange = () => {
          s.from = originEl.value;
          if (s.to === s.from) s.to = '';
          renderCreate();
        };
      }
      if (filterEl) {
        filterEl.focus();
        filterEl.setSelectionRange(s.query.length, s.query.length);
        filterEl.oninput = () => {
          s.query = filterEl.value;
          renderCreate();
        };
      }
      dialog.querySelectorAll('[data-pick]').forEach((btn) => {
        btn.onclick = () => {
          s.to = btn.dataset.pick;
          s.step = 2;
          renderCreate();
        };
      });
    } else if (step === 2) {
      const usedKinds = new Set(
        (s.existingLinks || [])
          .filter((l) => l.from.toLowerCase() === s.from.toLowerCase() && l.to.toLowerCase() === s.to.toLowerCase() && l.state !== 'missing_in_project')
          .map((l) => l.kind),
      );
      if (usedKinds.has(s.kind)) {
        const avail = Object.keys(KIND_DESCRIPTIONS).find((k) => !usedKinds.has(k));
        if (avail) s.kind = avail;
      }

      const kindsHtml = Object.entries(KIND_DESCRIPTIONS).map(([k, info]) => {
        const disabled = usedKinds.has(k);
        return `<label class="ux-lk-radio-card${disabled ? ' opacity-50' : ''}">
          <input type="radio" name="ux-lk-kind" value="${k}"${s.kind === k ? ' checked' : ''}${disabled ? ' disabled' : ''}>
          <strong>${escapeHtml(info.label)}</strong>${disabled ? ' <span class="ux-muted">(já cadastrada)</span>' : ''}
          <div class="text-sm ux-muted">${escapeHtml(info.phrase)} ${escapeHtml(info.example)}</div>
        </label>`;
      }).join('');

      const strengthHtml = s.kind === 'depends_on'
        ? `<div class="mt-2">
            ${helpBoxHtml('strength')}
            <label class="ux-lk-radio-card">
              <input type="radio" name="ux-lk-strength" value="hard"${s.strength === 'hard' ? ' checked' : ''}>
              <strong>${escapeHtml(STRENGTH_DESCRIPTIONS.hard.label)}</strong>
            </label>
            <label class="ux-lk-radio-card">
              <input type="radio" name="ux-lk-strength" value="soft"${s.strength === 'soft' ? ' checked' : ''}>
              <strong>${escapeHtml(STRENGTH_DESCRIPTIONS.soft.label)}</strong>
            </label>
          </div>`
        : '';

      dialog.innerHTML = `<div class="ux-lk-dialog-card">
        <div class="ux-lk-dialog-head">
          <div class="ux-sg-wiz-title-wrap">
            <h2 id="ux-lk-dlg-title">Passo 2 de 3 — Escolher o tipo da ligação</h2>
            ${queueBadgeHtml(s)}
          </div>
          <button type="button" class="ux-btn ux-ghost" data-wiz="close" aria-label="Fechar">Fechar</button>
        </div>
        <div class="ux-lk-dialog-body">
          ${helpBoxHtml('step2')}
          ${suggestionProofBoxHtml(s.suggestion)}
          <p class="text-sm"><strong>${escapeHtml(s.from)}</strong> → <strong>${escapeHtml(s.to)}</strong></p>
          <div>${kindsHtml}</div>
          ${strengthHtml}
        </div>
        <div class="ux-lk-dialog-foot">
          <button type="button" class="ux-btn ux-ghost" data-wiz="back1">Voltar</button>
          <div class="flex gap-2">
            <button type="button" class="ux-btn ux-ghost" data-wiz="close">Cancelar</button>
            <button type="button" class="ux-btn ux-primary" data-wiz="next3">Próximo</button>
          </div>
        </div>
      </div>`;

      dialog.querySelectorAll('input[name="ux-lk-kind"]').forEach((r) => {
        r.onchange = () => { s.kind = r.value; renderCreate(); };
      });
      dialog.querySelectorAll('input[name="ux-lk-strength"]').forEach((r) => {
        r.onchange = () => { s.strength = r.value; };
      });
      dialog.querySelector('input[name="ux-lk-kind"]:checked')?.focus();
    } else if (step === 3) {
      const kInfo = KIND_DESCRIPTIONS[s.kind];
      const phrase = `${s.from} ${kInfo.verb} ${s.to}`;
      const previewBlock = s.preview
        ? (s.preview.ok
            ? `<div class="text-xs ux-muted">Arquivo: <code>${escapeHtml(s.preview.file)}</code></div>
               <pre class="ux-lk-preview">${escapeHtml(s.preview.insertText || '')}</pre>`
            : `<div class="ux-lk-banner ux-lk-banner-danger">${escapeHtml(formatWriterError(s.preview.code, s.preview.reason))}</div>`)
        : '';

      const afterWriteBlock = s.written
        ? `<div class="ux-lk-banner ux-lk-banner-warn ux-flag-waiting">
            <span><strong>No projeto · aguardando commit:</strong> gravado em <code>${escapeHtml(s.written.file)}</code>. O painel nunca faz commit; quem trabalha no projeto commita normalmente.</span>
            <button type="button" class="ux-btn ux-ghost" data-wiz="undo">Desfazer</button>
          </div>`
        : '';

      dialog.innerHTML = `<div class="ux-lk-dialog-card">
        <div class="ux-lk-dialog-head">
          <div class="ux-sg-wiz-title-wrap">
            <h2 id="ux-lk-dlg-title">Passo 3 de 3 — Revisar e gravar</h2>
            ${queueBadgeHtml(s)}
          </div>
          <button type="button" class="ux-btn ux-ghost" data-wiz="close" aria-label="Fechar">Fechar</button>
        </div>
        <div class="ux-lk-dialog-body">
          ${helpBoxHtml('step3')}
          ${suggestionProofBoxHtml(s.suggestion)}
          <p class="text-base font-semibold">${escapeHtml(phrase)}</p>
          <p class="text-sm"><strong>Gravar esta ligação no projeto ${escapeHtml(s.from)}?</strong></p>
          <label class="block text-sm font-medium" for="ux-lk-note">Nota opcional</label>
          <input id="ux-lk-note" type="text" class="ux-lk-input" placeholder="Ex.: usa o banco de dados" value="${escapeHtml(s.note)}"${s.written ? ' disabled' : ''}>
          ${previewBlock}
          ${afterWriteBlock}
          ${s.copyHint ? `<p class="text-sm ux-muted">${escapeHtml(s.copyHint)}</p>` : ''}
        </div>
        <div class="ux-lk-dialog-foot">
          <button type="button" class="ux-btn ux-ghost" data-wiz="back2"${s.written ? ' disabled' : ''}>Voltar</button>
          <div class="flex flex-wrap gap-2">
            ${s.written ? `<button type="button" class="ux-btn ux-primary" data-wiz="close">Concluir</button>` : `
              <button type="button" class="ux-btn ux-ghost" data-wiz="draft">Só no painel por enquanto</button>
              <button type="button" class="ux-btn ux-ghost" data-wiz="copy">Copiar trecho</button>
              ${s.preview?.ok
                ? `<button type="button" class="ux-btn ux-primary" data-wiz="confirm-write">Gravar no projeto</button>`
                : `<button type="button" class="ux-btn ux-primary" data-wiz="preview-write"${s.preview && !s.preview.ok ? ' disabled' : ''}>Ver o que vai mudar</button>`
              }
            `}
          </div>
        </div>
      </div>`;

      const noteEl = dialog.querySelector('#ux-lk-note');
      if (noteEl) noteEl.oninput = () => { s.note = noteEl.value; };
      dialog.querySelector('[data-wiz="confirm-write"], [data-wiz="preview-write"], [data-wiz="close"]')?.focus();
    }

    dialog.querySelectorAll('[data-wiz]').forEach((btn) => {
      btn.onclick = () => handleWizardAction(btn.dataset.wiz);
    });
  }

  async function ensureDraftCreated() {
    if (state.draftKey) return state.draftKey;
    const payload = {
      from: state.from,
      to: state.to,
      kind: state.kind,
      strength: state.kind === 'depends_on' ? state.strength : undefined,
      note: state.note,
    };
    if (state.suggestion?.from && state.suggestion?.to) {
      payload.suggestion = {
        from: state.suggestion.from,
        to: state.suggestion.to,
      };
    }
    const res = await fetch('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha ao criar rascunho.');
    state.draftKey = data.link.link_key;
    state.onChanged?.();
    return state.draftKey;
  }

  async function handleWizardAction(act) {
    if (act === 'close') { closeDialog(state?.written ? 'saved' : 'cancelled'); return; }
    if (act === 'next1' && state.to) { state.step = 2; renderCreate(); return; }
    if (act === 'back1') { state.step = 1; renderCreate(); return; }
    if (act === 'next3') { state.step = 3; state.preview = null; renderCreate(); return; }
    if (act === 'back2') { state.step = 2; state.preview = null; renderCreate(); return; }

    try {
      if (act === 'draft') {
        await ensureDraftCreated();
        showToast('Ligação salva como rascunho no painel.', 'info');
        closeDialog('saved');
        return;
      }
      if (act === 'copy') {
        await ensureDraftCreated();
        const snippetObj = {
          project: state.to,
          kind: state.kind,
          ...(state.kind === 'depends_on' ? { strength: state.strength } : {}),
          ...(state.note ? { note: state.note } : {}),
        };
        const snippet = JSON.stringify(snippetObj, null, 2);
        try { await navigator.clipboard.writeText(snippet); } catch {}
        state.copyHint = `Trecho copiado. Cole dentro de "external_dependencies" no arquivo docs/production/production-control.json do projeto ${state.from}.`;
        showToast('Trecho copiado para a área de transferência.', 'info');
        renderCreate();
        return;
      }
      if (act === 'preview-write') {
        const key = await ensureDraftCreated();
        const res = await fetch(`/api/links/${key}/write-preview`, { method: 'POST', body: '{}' });
        state.preview = await res.json();
        renderCreate();
        return;
      }
      if (act === 'confirm-write') {
        const res = await fetch(`/api/links/${state.draftKey}/write`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: state.preview.token }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(formatWriterError(data.code, data.error), 'warning');
          state.preview = null;
          renderCreate();
          return;
        }
        state.written = data;
        state.onChanged?.();
        renderCreate();
        return;
      }
      if (act === 'undo') {
        const res = await fetch(`/api/links/${state.draftKey}/undo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: state.written.undoToken }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(formatWriterError(data.code, data.error), 'warning');
          return;
        }
        showToast('Gravação desfeita; o arquivo voltou ao que era antes.', 'info');
        state.onChanged?.();
        closeDialog();
      }
    } catch (e) {
      showToast(e.message || 'Erro ao executar operação.', 'warning');
    }
  }

  function renderDetail() {
    const { link, removePreview, alsoFound } = state;
    const kInfo = KIND_DESCRIPTIONS[link.kind] || { label: link.kind, verb: link.kind };
    const stInfo = STATE_LABELS[link.state] || { label: link.state, hint: '' };
    const strengthTxt = link.kind === 'depends_on' && link.strength
      ? (STRENGTH_DESCRIPTIONS[link.strength]?.label || link.strength)
      : 'Não se aplica';

    const savedEvidenceHtml = link.evidence?.proofs?.length
      ? `<div class="ux-sg-wiz-proof" data-det-evidence>
          <div class="ux-sg-wiz-proof-head">
            <strong>Prova guardada na ligação</strong>
            ${link.evidence.level ? `<span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(SUGGESTION_LEVEL_LABELS[link.evidence.level] || link.evidence.level)}</span>` : ''}
          </div>
          ${proofListHtml(link.evidence.proofs)}
        </div>`
      : '';

    const alsoFoundHtml = alsoFound
      ? `<div class="ux-sg-wiz-proof" data-det-also-found>
          <div class="ux-sg-wiz-proof-head">
            <strong>${escapeHtml(alsoFound.text || 'Também encontrado em outros arquivos')}</strong>
            ${alsoFound.levelLabel ? `<span class="ux-sg-badge ux-sg-badge-info">${escapeHtml(alsoFound.levelLabel)}</span>` : ''}
          </div>
          ${proofListHtml(alsoFound.proofs)}
        </div>`
      : '';

    const previewHtml = removePreview
      ? (removePreview.ok
          ? `<div class="text-xs ux-muted">Arquivo: <code>${escapeHtml(removePreview.file)}</code></div>
             <p class="text-sm"><strong>Remover também do projeto ${escapeHtml(link.from)}?</strong></p>
             <pre class="ux-lk-preview">${escapeHtml(JSON.stringify(removePreview.removedItem, null, 2))}</pre>`
          : `<div class="ux-lk-banner ux-lk-banner-danger">${escapeHtml(formatWriterError(removePreview.code, removePreview.reason))}</div>`)
      : '';

    dialog.innerHTML = `<div class="ux-lk-dialog-card">
      <div class="ux-lk-dialog-head">
        <h2 id="ux-lk-dlg-title">Detalhes da ligação</h2>
        <button type="button" class="ux-btn ux-ghost" data-det="close" aria-label="Fechar">Fechar</button>
      </div>
      <div class="ux-lk-dialog-body">
        <p class="text-base font-semibold">${escapeHtml(link.from)} ${escapeHtml(kInfo.verb)} ${escapeHtml(link.to)}</p>
        <dl class="text-sm space-y-1">
          <div><strong>Tipo:</strong> ${escapeHtml(kInfo.label)}</div>
          <div><strong>Força:</strong> ${escapeHtml(strengthTxt)}</div>
          <div><strong>Estado:</strong> ${escapeHtml(stInfo.label)} — <span class="ux-muted">${escapeHtml(stInfo.hint)}</span></div>
          <div><strong>Nota:</strong> ${escapeHtml(link.note || 'Sem nota')}</div>
          <div><strong>Criada por:</strong> ${escapeHtml(link.declared_by || 'Não informado')}</div>
          <div><strong>Quando:</strong> ${escapeHtml(link.declared_at || link.written_at || 'Não informado')}</div>
        </dl>
        ${savedEvidenceHtml}
        ${alsoFoundHtml}
        ${previewHtml}
      </div>
      <div class="ux-lk-dialog-foot">
        <button type="button" class="ux-btn ux-ghost" data-det="close">Fechar</button>
        <div class="flex gap-2">
          ${link.state === 'draft' || link.state === 'missing_in_project'
            ? `<button type="button" class="ux-btn ux-ghost" data-det="delete-draft">Apagar rascunho</button>
               <button type="button" class="ux-btn ux-primary" data-det="write-draft">Gravar no projeto</button>`
            : (removePreview?.ok
                ? `<button type="button" class="ux-btn ux-primary" data-det="confirm-remove">Remover do projeto</button>`
                : `<button type="button" class="ux-btn ux-ghost" data-det="remove-preview">Remover ligação</button>`
              )
          }
        </div>
      </div>
    </div>`;

    dialog.querySelector('[data-det="close"]')?.focus();
    dialog.querySelectorAll('[data-det]').forEach((btn) => {
      btn.onclick = async () => {
        const act = btn.dataset.det;
        if (act === 'close') { closeDialog(); return; }
        if (act === 'delete-draft') {
          const r = await fetch(`/api/links/${link.link_key}`, { method: 'DELETE' });
          if (r.ok) {
            showToast('Rascunho apagado.', 'info');
            state.onChanged?.();
            closeDialog();
          }
          return;
        }
        if (act === 'write-draft') {
          const onCh = state.onChanged;
          state = {
            mode: 'create',
            step: 3,
            from: link.from,
            to: link.to,
            kind: link.kind,
            strength: link.strength || 'soft',
            note: link.note || '',
            draftKey: link.link_key,
            projects: [],
            existingLinks: [],
            onChanged: onCh,
          };
          renderCreate();
          handleWizardAction('preview-write');
          return;
        }
        if (act === 'remove-preview') {
          const r = await fetch(`/api/links/${link.link_key}/remove-preview`, { method: 'POST', body: '{}' });
          state.removePreview = await r.json();
          renderDetail();
          return;
        }
        if (act === 'confirm-remove') {
          const r = await fetch(`/api/links/${link.link_key}/remove`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: state.removePreview.token }),
          });
          const data = await r.json();
          if (!r.ok) {
            showToast(formatWriterError(data.code, data.error), 'warning');
            return;
          }
          showToast('Ligação removida do projeto.', 'info');
          state.onChanged?.();
          closeDialog();
        }
      };
    });
  }

  return {
    openCreate({ sourceProject, projects, existingLinks, canWrite, onChanged, prefill, queueLabel, onClose }) {
      returnFocus = document.activeElement;
      const list = Array.isArray(projects) ? projects : [];
      const preKind = prefill?.kind;
      const kind = preKind && KIND_DESCRIPTIONS[preKind] ? preKind : 'depends_on';
      const preSug = prefill?.suggestion;
      const suggestion = preSug && preSug.from && preSug.to
        ? {
            from: String(preSug.from),
            to: String(preSug.to),
            level: preSug.level ? String(preSug.level) : null,
            levelLabel: preSug.levelLabel ? String(preSug.levelLabel) : null,
            proofs: Array.isArray(preSug.proofs) ? preSug.proofs.slice(0, 3) : [],
          }
        : null;
      state = {
        mode: 'create',
        step: 1,
        lockedOrigin: Boolean(sourceProject),
        from: sourceProject || prefill?.from || suggestion?.from || (list[0]?.name || ''),
        to: prefill?.to || suggestion?.to || '',
        kind,
        strength: 'soft',
        note: prefill?.note ? String(prefill.note) : '',
        query: '',
        projects: list,
        existingLinks: existingLinks || [],
        canWrite,
        onChanged,
        suggestion,
        queueLabel: queueLabel ? String(queueLabel) : '',
        onClose: typeof onClose === 'function' ? onClose : null,
      };
      dialog.hidden = false;
      renderCreate();
    },
    openDetail({ link, canWrite, onChanged, alsoFound = null }) {
      returnFocus = document.activeElement;
      state = { mode: 'detail', link, canWrite, onChanged, alsoFound, removePreview: null };
      dialog.hidden = false;
      renderDetail();
    },
    close: closeDialog,
  };
}
