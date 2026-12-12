// Try it's board's switches' and buttons' tips (web/js/system-emu-view.js: "SW0: sw<0> (P11)", "SW15: not connected",
// their action after them) in Portuguese (#8164, web/js/i18n.js), as the Board Emulator's ("SW0 = sw<0> (pin P11)").
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

test('#8164 Try it\'s tips: a port on the control, none, each action after it, in Portuguese', () => {
  assert.equal(t('SW0: sw<0> (P11) — click to toggle'), 'SW0: sw<0> (P11) — clique para comutar');
  assert.equal(t('SW15: not connected — click to toggle'), 'SW15: não ligado — clique para comutar');
  assert.equal(t('BTN0: btn<0> (G12) — press and hold (Shift+click keeps it pressed)'), 'BTN0: btn<0> (G12) — carregue e mantenha (Shift+clique mantém-no carregado)');
  assert.equal(t('BTN3: not connected — press and hold (Shift+click keeps it pressed)'), 'BTN3: não ligado — carregue e mantenha (Shift+clique mantém-no carregado)');
  assert.equal(t('SW7: not connected'), 'SW7: não ligado');
  // (a resource's name with an underscore: the Tang Primer 25K's dock buttons, the STEP-MXO2's BTN_N)
  assert.equal(t('BTN_DOCK0: btn_dock<0> (H11) — press and hold (Shift+click keeps it pressed)'), 'BTN_DOCK0: btn_dock<0> (H11) — carregue e mantenha (Shift+clique mantém-no carregado)');
  assert.equal(t('BTN_N1: not connected'), 'BTN_N1: não ligado');
  // (the Board Emulator's form, as before)
  assert.equal(t('SW0 = sw<0> (pin P11) — click to toggle'), 'SW0 = sw<0> (pino P11) — clique para comutar');
});
