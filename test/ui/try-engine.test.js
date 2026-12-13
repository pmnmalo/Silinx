// UI (#8135: the Board Emulator's #952, #2718, #5292 in Try it): Try it says in the console how each FPGA runs: the
// compiled engine (its netlist at the board's rate) or the event-driven one (its HDL), and with a 7-segment display the
// display's persistence; the engine chosen in its side panel is remembered and wins the next time; on a slow device
// (2 processor cores) the event-driven engine by default, the reason said, in Portuguese too. No warnings.
// (The Board Emulator's own tests, test/ui/emu-engine.test.js and sim-emu's, go with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const clearLog = (page) => page.eval(() => document.getElementById('console-log').replaceChildren());
const forget = (page) => page.eval(async () => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); localStorage.removeItem(prefKey(ENGINE_KEY)); });
const saved = (page) => page.eval(async () => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); return localStorage.getItem(prefKey(ENGINE_KEY)); });
const engine = (page) => page.eval((e) => document.querySelector(`${e} .sysemu-engine`)?.value, EMU);
async function tryIt(page, what) {
  await page.eval(async () => { const d = window.SilinxApp.findDoc('sysemu:bench.circ.json'); if (d) window.SilinxApp.closeDoc(d); });
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-engine`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what, timeout: 120000 });
}
const COMPILED = /^Try it: bench: basys2: the design is compiled \(its netlist, by Yosys\) and runs at up to the board's clock rate; .* Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board\.$/;
const EVENT = /^Try it: bench: basys2: the design is simulated from its HDL \(behavioural RTL\) at a reduced clock rate; .*; each display digit keeps the last pattern/;
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);

uiTest('#8135 Try it says each FPGA\'s engine and the display\'s persistence; the engine chosen remembered; a slow device\'s default the event-driven one, said, in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryEngine', template: 'stopwatch-fpga' });
  await page.openProject('TryEngine');
  await forget(page);
  // the compiled engine by default, said with the display's persistence; no default's note
  await clearLog(page);
  await tryIt(page, 'Try it, compiled');
  assert.equal(await engine(page), 'compiled');
  let l = await lines(page);
  assert.equal(l.filter((x) => COMPILED.test(x)).length, 1, l.join('\n'));
  assert.ok(!l.some((x) => /by default on this device/.test(x)), l.join('\n'));
  // the event-driven engine chosen: remembered, and the next Try it starts on it, said so, no default's note
  await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change')); }, EMU);
  assert.equal(await saved(page), 'event');
  await clearLog(page);
  await tryIt(page, 'Try it, the event-driven engine remembered');
  assert.equal(await engine(page), 'event');
  l = await lines(page);
  assert.equal(l.filter((x) => EVENT.test(x)).length, 1, l.join('\n'));
  assert.ok(!l.some((x) => /by default on this device/.test(x)), l.join('\n'));
  // a slow device (2 processor cores), nothing remembered: the event-driven engine by default, the reason said; in Portuguese
  await forget(page);
  await page.eval(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2, configurable: true }));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await clearLog(page);
  await tryIt(page, 'Try it on a slow device');
  assert.equal(await engine(page), 'event');
  l = await lines(page);
  assert.ok(l.some((x) => /^Experimentar: bancada: basys2: o motor por eventos por omissão neste dispositivo \(2 núcleos de processador\): escolha Motor ▸ Compilado para correr o projeto à velocidade real da placa\.$/.test(x)), l.join('\n'));
  assert.ok(l.some((x) => /^Experimentar: bancada: basys2: o projeto é simulado a partir do seu HDL \(RTL comportamental\)/.test(x)), l.join('\n'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await forget(page);
  noWarnings(page);
}, { timeout: 400000 });
