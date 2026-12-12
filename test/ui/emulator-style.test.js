// The boards' look and the compiled engine's Yosys, out of the Board Emulator (#8051 phase 6b): web/js/emulator-style.js
// (injectStyle, makeDigit) and web/js/emulator-yosys.js (emulatorYosys), still exported by web/js/emulator.js as before
// (its importers unchanged); the style adopted once, a digit's segments lit by their brightness.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#8051 phase 6b the boards\' style, digit and Yosys in their own modules, web/js/emulator.js exporting them as before', E, async (page) => {
  const r = await page.eval(async () => {
    const [old, style, yos, layouts, client] = await Promise.all([import('/js/emulator.js'), import('/js/emulator-style.js'), import('/js/emulator-yosys.js'),
      import('/js/emulator-layouts.js'), import('/js/yosys-client.js')]);
    // (the style: its sheets adopted, once)
    const n0 = document.adoptedStyleSheets.length;
    style.injectStyle();
    const n1 = document.adoptedStyleSheets.length;
    old.injectStyle();
    const n2 = document.adoptedStyleSheets.length;
    const css = [...document.adoptedStyleSheets].map((s) => s.text || '').join('');
    // (a digit: 7 segments and its point, each lit by its brightness)
    const d = style.makeDigit();
    const op = () => [...d.el.querySelectorAll('path, circle')].map((e) => Number(e.getAttribute('opacity')));
    const dark = op();
    d.set({ seg: [1, 0, 0.5, 0, 0, 0, 1], dp: 1 });
    const lit = op();
    d.set(null);
    return {
      names: Object.keys(old).sort(),
      same: [old.injectStyle === style.injectStyle, old.makeDigit === style.makeDigit, old.emulatorYosys === yos.emulatorYosys, old.BOARD_LAYOUTS === layouts.BOARD_LAYOUTS],
      sheets: [n1 - n0, n2 - n1], css: ['.emu-pcb', '.emu-serial-out'].map((c) => css.includes(c)),
      digit: [d.el.tagName, dark, lit.map((x) => Math.round(x * 100) / 100), op()],
      yosys: (await yos.emulatorYosys(false)) === client.yosysBrowser,
    };
  });
  // (every name it exported before the move, #405's rule: its emulatorWorkers gone with its last user, PR 8176)
  assert.deepEqual(r.names, ['BOARD_LAYOUTS', 'HIDDEN_KEY', 'SPEEDS', 'emulatorYosys', 'injectStyle', 'makeDigit', 'mountEmulator']);
  assert.deepEqual(r.same, [true, true, true, true]);
  assert.deepEqual(r.sheets, [2, 0]);   // (the parts' and the layouts', once)
  assert.deepEqual(r.css, [true, true]);
  const D = 0.08;
  assert.deepEqual(r.digit, ['svg', Array(8).fill(D), [1, D, 0.54, D, D, D, 1, 1], Array(8).fill(D)]);
  assert.equal(r.yosys, true);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
