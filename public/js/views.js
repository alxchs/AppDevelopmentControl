// Paginas por hash (#/p/... da SPEC-0013, #/inbox da SPEC-0015, #/links da SPEC-0020) sobre o painel inicial (#ux-home).
// Cada pagina esconde o painel ao entrar; ao sair, o painel so volta se o novo endereco nao for outra pagina.
const PAGE_HASH_RE = /^#\/(p|inbox|links)(\/|$)/;
let homeScroll = 0;
let baseTitle = null;

export const isPageHash = (hash = location.hash) => PAGE_HASH_RE.test(hash || '');

export function enterPage(el) {
  const home = document.getElementById('ux-home');
  if (baseTitle === null) baseTitle = document.title;
  document.querySelectorAll('.ux-view-page').forEach((p) => { if (p !== el) p.hidden = true; });
  if (home && !home.hidden) {
    homeScroll = window.scrollY;
    home.hidden = true;
  }
  el.hidden = false;
}

export function setPageTitle(text) {
  if (baseTitle === null) baseTitle = document.title;
  document.title = text ? `${text} — ${baseTitle}` : baseTitle;
}

// Devolve true se o painel inicial voltou a aparecer.
export function leavePage(el) {
  el.hidden = true;
  if (isPageHash()) return false;
  const home = document.getElementById('ux-home');
  if (home && home.hidden) {
    home.hidden = false;
    setPageTitle(null);
    window.scrollTo(0, homeScroll);
  }
  return true;
}
