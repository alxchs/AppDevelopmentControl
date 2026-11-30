// SPEC-0014: temas claros e escuros com troca na hora.
// As cores ficam em styles.css ([data-theme="..."]); aqui so a lista, a troca e o seletor.
// O script inline do <head> em index.html repete os ids para aplicar o tema antes da primeira pintura.

export const STORAGE_KEY = 'adc-theme';
export const DEFAULT_THEME = 'ocean';

export const THEMES = [
  { id: 'ocean', name: 'Oceano profundo', group: 'Escuros', swatch: ['#06121e', '#0b1b2c', '#5aa9ff', '#2dd4bf'] },
  { id: 'midnight', name: 'Meia-noite índigo', group: 'Escuros', swatch: ['#0b0f19', '#111727', '#7c83ff', '#34d399'] },
  { id: 'graphite', name: 'Grafite e ciano', group: 'Escuros', swatch: ['#0c0d0e', '#141617', '#22d3ee', '#34d399'] },
  { id: 'fog', name: 'Névoa', group: 'Claros', swatch: ['#f4f6fb', '#ffffff', '#4f56d6', '#0b8a63'] },
  { id: 'ice', name: 'Gelo e menta', group: 'Claros', swatch: ['#f2f7f7', '#ffffff', '#0b7f8f', '#0f7f52'] },
  { id: 'linen', name: 'Linho', group: 'Claros', swatch: ['#f6f4ef', '#fffdf9', '#2f62c9', '#187a55'] },
];

const isValid = (id) => THEMES.some((t) => t.id === id);

export function currentTheme() {
  const id = document.documentElement.getAttribute('data-theme');
  return isValid(id) ? id : DEFAULT_THEME;
}

export function applyTheme(id) {
  const theme = isValid(id) ? id : DEFAULT_THEME;
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(STORAGE_KEY, theme); } catch (e) { /* armazenamento bloqueado: vale so nesta aba */ }
  return theme;
}

export function initThemeMenu() {
  const button = document.getElementById('theme-button');
  const menu = document.getElementById('theme-menu');
  if (!button || !menu) return;

  menu.innerHTML = ['Escuros', 'Claros'].map((group) => `
    <div class="ux-theme-group" role="group" aria-label="${group}">
      <div class="ux-theme-group-title" aria-hidden="true">${group}</div>
      ${THEMES.filter((t) => t.group === group).map((t) => `
        <button type="button" class="ux-theme-item" role="menuitemradio" data-theme-id="${t.id}" aria-checked="false" tabindex="-1">
          <span class="ux-theme-swatch" aria-hidden="true">${t.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
          <span class="ux-theme-name">${t.name}</span>
        </button>`).join('')}
    </div>`).join('');

  const items = () => Array.from(menu.querySelectorAll('.ux-theme-item'));
  const syncChecked = () => {
    const active = currentTheme();
    items().forEach((el) => el.setAttribute('aria-checked', String(el.dataset.themeId === active)));
  };
  const isOpen = () => !menu.hidden;

  const position = () => {
    const r = button.getBoundingClientRect();
    const width = menu.offsetWidth;
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${r.bottom + 6}px`;
  };

  const open = () => {
    syncChecked();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    position();
    const target = menu.querySelector('[aria-checked="true"]') || items()[0];
    target.focus();
  };

  const close = (returnFocus = true) => {
    if (!isOpen()) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  };

  button.addEventListener('click', () => (isOpen() ? close() : open()));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
  });

  menu.addEventListener('click', (e) => {
    const item = e.target.closest('.ux-theme-item');
    if (!item) return;
    applyTheme(item.dataset.themeId);
    syncChecked();
    close();
  });

  menu.addEventListener('keydown', (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    const move = (n) => { e.preventDefault(); list[(n + list.length) % list.length].focus(); };
    switch (e.key) {
      case 'ArrowDown': move(i + 1); break;
      case 'ArrowUp': move(i - 1); break;
      case 'Home': move(0); break;
      case 'End': move(list.length - 1); break;
      case 'Escape':
        // Nao deixa o Esc global fechar a gaveta: aqui ele fecha so o seletor.
        e.preventDefault();
        e.stopPropagation();
        close();
        break;
      case 'Tab': close(false); break;
      default: break;
    }
  });

  document.addEventListener('click', (e) => {
    if (isOpen() && !menu.contains(e.target) && !button.contains(e.target)) close(false);
  });
  window.addEventListener('resize', () => { if (isOpen()) position(); });
  window.addEventListener('scroll', () => { if (isOpen()) position(); }, { passive: true });

  syncChecked();
}
