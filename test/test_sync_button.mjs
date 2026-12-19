// BUG-0001: o botao Sincronizar precisa mostrar que a varredura esta em andamento.
import assert from 'node:assert/strict';
import { startSyncFeedback, syncErrorMessage } from '../public/js/sync-button.js';

function fakeElement(text = '', className = '') {
  const attrs = {};
  return {
    textContent: text,
    className,
    innerHTML: text,
    disabled: false,
    setAttribute: (k, v) => { attrs[k] = v; },
    removeAttribute: (k) => { delete attrs[k]; },
    getAttribute: (k) => attrs[k] ?? null
  };
}

let clock = 0;
let tick = null;
let cleared = 0;
const timers = {
  now: () => clock,
  setInterval: (fn) => { tick = fn; return 7; },
  clearInterval: (id) => { assert.equal(id, 7); cleared++; tick = null; }
};

const button = fakeElement('Sincronizar');
const pill = fakeElement('Atualizado às 23:02:24 (45.0s)');
const sync = startSyncFeedback({ button, pill, ...timers });

assert.equal(button.disabled, true, 'botao fica desabilitado');
assert.equal(button.getAttribute('aria-busy'), 'true');
assert.match(button.innerHTML, /ux-spinner/, 'mostra o indicador girando');
assert.match(button.innerHTML, /Sincronizando/);
assert.equal(pill.textContent, 'Sincronizando há 0 s');
assert.equal(pill.className, 'ux-meta-warn');

clock = 12_400;
tick();
assert.equal(pill.textContent, 'Sincronizando há 12 s', 'o tempo decorrido avanca');

sync.stop();
assert.equal(button.disabled, false);
assert.equal(button.getAttribute('aria-busy'), null);
assert.equal(button.innerHTML, 'Sincronizar', 'rotulo original volta');
assert.equal(pill.textContent, 'Atualizado às 23:02:24 (45.0s)', 'em falha o texto anterior volta');
assert.equal(pill.className, '');

pill.textContent = 'novo estado';
sync.stop();
assert.equal(cleared, 1, 'parar duas vezes nao repete');
assert.equal(pill.textContent, 'novo estado');

assert.equal(
  syncErrorMessage(new TypeError('Failed to fetch')),
  'O painel não respondeu: o servidor parece estar parado.'
);
assert.equal(syncErrorMessage(new Error('HTTP 500')), 'Erro na sincronização: HTTP 500');

console.log('OK test_sync_button (BUG-0001)');
