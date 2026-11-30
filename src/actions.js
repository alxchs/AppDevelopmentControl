// SPEC-0015: pendencias do Alexandre sem falso positivo, com impressao digital e dicas de triagem.
import crypto from 'crypto';

const HEADING_RE = /^\s{0,3}#{1,6}\s/;
const MARKER_RE = /PENDING DECISION|Decisão pendente/i;

// Linha que e so texto-modelo ou "nada pendente": parenteses inteiros, "Nenhuma ainda", separador.
export function isPlaceholderLine(line) {
  const t = String(line).trim().replace(/^[-*+]\s+/, '').replace(/^[*_]+|[*_]+$/g, '').trim();
  if (!t) return true;
  if (/^-{3,}$|^\*{3,}$|^_{3,}$/.test(t)) return true;
  if (/^\(.*\)\.?$/.test(t)) return true;
  if (/^(nenhum[a]?|nada|sem pend[êe]ncias?|n\/a|—|-)\b/i.test(t)) return true;
  return false;
}

// Corpo da secao de um titulo (linhas ate o proximo titulo), sem o texto-modelo.
export function sectionBody(lines, headingIndex) {
  const body = [];
  for (let j = headingIndex + 1; j < lines.length; j++) {
    if (HEADING_RE.test(lines[j])) break;
    body.push(lines[j]);
  }
  return body.filter((l) => !isPlaceholderLine(l)).map((l) => l.trim());
}

// Decide se a linha i de um arquivo de decisoes e uma pendencia real. Devolve null ou { title, body, line }.
export function pendingDecisionAt(lines, i) {
  const line = lines[i];
  if (!MARKER_RE.test(line)) return null;
  // Mencao entre crases (`PENDING DECISION`) e documentacao, nao pendencia.
  const outsideCode = line.replace(/`[^`]*`/g, '');
  if (!MARKER_RE.test(outsideCode)) return null;
  if (HEADING_RE.test(line)) {
    const body = sectionBody(lines, i);
    if (!body.length) return null;
    return { title: line.replace(/[#*_]/g, '').trim(), body: body.join('\n'), line: i + 1 };
  }
  // Linha comum: o proprio texto depois do marcador precisa dizer algo.
  const after = outsideCode.replace(/^.*?(PENDING DECISION|Decisão pendente)\s*[:\-—]?\s*/i, '').replace(/[*_]/g, '').trim();
  const next = lines.slice(i + 1, i + 3).filter((l) => !HEADING_RE.test(l) && !isPlaceholderLine(l)).map((l) => l.trim());
  if (isPlaceholderLine(after) && !next.length) return null;
  return { title: line.replace(/[#*_]/g, '').trim(), body: [line.trim(), ...next].join('\n'), line: i + 1 };
}

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

// Impressao digital: projeto + arquivo + texto. Linha e worktree ficam de fora (mudar de lugar nao vira item novo).
export function actionFingerprint(projectName, a) {
  return crypto.createHash('sha1')
    .update(`${projectName}\u0000${a.file_path || ''}\u0000${norm(a.title)}\u0000${norm(a.body || a.snippet)}`)
    .digest('hex').slice(0, 20);
}

// "O que fazer", "destrava" e dono, quando o texto disser.
export function actionHints(text) {
  const t = String(text || '');
  // So rotulos no inicio da linha (depois de marcador de lista ou negrito) e com ":" ou travessao: "libera a vaga" no meio da frase nao conta.
  const label = (words) => new RegExp(`(?:^|\\n)\\s*(?:[-*+]\\s+)?\\**(?:${words})\\**\\s*(?::|—|\\s-\\s)\\**\\s*(.+)`, 'i');
  const pick = (re) => { const m = t.match(re); const v = m ? m[1].replace(/[*_`]/g, '').trim().slice(0, 240) : ''; return v || null; };
  return {
    todo: pick(label('o que (?:voc[êe]|o alexandre) precisa fazer|preciso que|pergunta|decis[ãa]o necess[áa]ria|a decidir|escolha')),
    unlocks: pick(label('destrava|desbloqueia|libera')),
    owner: pick(/(?:^|\n)\s*(?:[-*+]\s+)?\**(?:dono|respons[áa]vel|owner)\**\s*(?::|—)\**\s*([^\n.;|]+)/i)
  };
}
