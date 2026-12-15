// The boards' look and the compiled engine's Yosys, out of the Board Emulator (#8051 phase 6b), which is gone:
// web/js/emulator-style.js (injectStyle, makeDigit) and web/js/emulator-yosys.js (emulatorYosys); the style adopted once,
// a digit's segments lit by their brightness. The Board Emulator's module, web/js/emulator.js, no longer served; nor its
// layouts' registry and breadboard kits (#8540), their rules out of the sheet.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#8051 phase 6b the boards\' style, digit and Yosys in their own modules, the Board Emulator\'s gone', E, async (page) => {
  const r = await page.eval(async () => {
    const [style, yos, client] = await Promise.all([import('/js/emulator-style.js'), import('/js/emulator-yosys.js'), import('/js/yosys-client.js')]);
    const gone = await Promise.all(['emulator', 'emulator-toolbar', 'emulator-side', 'emulator-serial', 'emulator-worker', 'emulator-layouts', 'emulator-pmods'].map((m) => fetch(`/js/${m}.js`).then((r) => r.status)));
    // (the style: its sheets adopted, once)
    const n0 = document.adoptedStyleSheets.length;
    style.injectStyle();
    const n1 = document.adoptedStyleSheets.length;
    style.injectStyle();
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
      names: [Object.keys(style).sort(), Object.keys(yos)], gone,
      sheets: [n1 - n0, n2 - n1], css: ['.emu-pcb-art', '.emu-serial-out', '.emu-watch', '.emu-bar', '.emu-sw', '.b2-sw', '.bs2-sw', '.emu-power'].map((c) => css.includes(`${c} `)),
      digit: [d.el.tagName, dark, lit.map((x) => Math.round(x * 100) / 100), op()],
      yosys: (await yos.emulatorYosys(false)) === client.yosysBrowser,
    };
  });
  assert.deepEqual(r.names, [['injectStyle', 'makeDigit'], ['emulatorYosys']]);
  assert.deepEqual(r.gone, [404, 404, 404, 404, 404, 404, 404]);
  assert.deepEqual(r.sheets, [1, 0]);   // (the Try it panel's boxes' and a drawing's art's, once: the layouts' gone, #8540)
  assert.deepEqual(r.css, [true, true, true, false, false, false, false, false]);
  const D = 0.08;
  assert.deepEqual(r.digit, ['svg', Array(8).fill(D), [1, D, 0.54, D, D, D, 1, 1], Array(8).fill(D)]);
  assert.equal(r.yosys, true);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
