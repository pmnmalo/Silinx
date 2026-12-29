// UI (#9258, #9259, #9260): Check Bench on the uart-avr example's bench (an Uno and a Basys2, one UART cable). Its warning (the
// Uno's 5 V TX on the FPGA's 3.3 V RX) in the console and in the Warnings tab; the cable deleted and Check Bench run at once,
// before the autosave: the bench as it is shown, each board joining nothing; in the tab the bench editor's own warnings
// kept, what both say listed once; the cable undone: its warning again, the editor's gone. In Portuguese, listed once too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { bareBench } from '../examples-lib.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const BENCH = 'bench.circ.json';
const HOT = 'serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider';
// (the other way, #5498: the example's cable here through no level shifter)
const LOW = 'serial: fpga\'s tx (pin A3), a 3.3 V output, drives uno\'s D0, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter';
const LEVEL = [HOT, LOW].map((x) => `WARNING:Bench - "${BENCH}": ${x}`);
const ALONE = [`WARNING:Circuit - "${BENCH}": uno (Arduino Uno) joins nothing`, `WARNING:Circuit - "${BENCH}": fpga (Digilent Basys2) joins nothing`];
// the Errors and the Warnings tabs' entries
const listed = (page) => page.eval(() => ['errors', 'warnings'].map((k) => [...document.querySelectorAll(`#console-${k} .diag`)].map((r) => [...r.querySelectorAll(':scope > span:not(.hint-toggle)')].map((x) => x.textContent).join('').trim())));
// Check Bench run, `cut` the cable deleted just before it (no time for the autosave): the console's lines it wrote
const check = (page, { cut = false } = {}) => page.eval(async (f, del) => {
  const { checkBench } = await import('/js/bench-open.js');
  const n = document.querySelectorAll('#console-log .ln').length;
  if (del) {
    window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'serial' });
    await window.Silinx.active.circuitEditor.deleteSelection();
    if (window.Silinx.active.circuitEditor.getModel().cables?.length) throw new Error('the cable is still there');
  }
  await checkBench(f);
  return [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()).filter((l) => /^(Started|WARNING|ERROR|Process)/.test(l));
}, BENCH, cut);
const run = (...said) => [`Started : "Check Bench" of ${BENCH}.`, ...said.map((s) => `WARNING: ${s}`), `Process "Check Bench" completed successfully with ${said.length} warning(s)`];

uiTest('#9258 #9259 #9260 Check Bench: its warnings in the Warnings tab; an edit not saved yet checked; the bench editor\'s own kept, listed once', () => env, async (page) => {
  await makeProject(env, { name: 'ChkBench', template: 'uart-avr', files: { [BENCH]: bareBench('uart-avr') } });
  await page.setViewport(1440, 900);
  await page.openProject('ChkBench');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circuit-editor .circ-comp-link[data-id=serial]'), [], { what: 'the bench' });
  assert.deepEqual(await listed(page), [[], []]);
  assert.deepEqual(await check(page), run(HOT, LOW));
  assert.deepEqual(await listed(page), [[], LEVEL]);
  // (run again: listed once)
  assert.deepEqual(await check(page), run(HOT, LOW));
  assert.deepEqual(await listed(page), [[], LEVEL]);
  // the cable deleted, Check Bench at once
  const alone = ['uno', 'fpga'].map((id) => `${id} joins nothing: no link reaches it`);
  assert.deepEqual(await check(page, { cut: true }), run(...alone));
  assert.deepEqual(await listed(page), [[], ALONE]);
  // in Portuguese: the editor's again in the language, each once
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.deepEqual((await check(page)).filter((l) => l.startsWith('WARNING')), ['uno', 'fpga'].map((id) => `WARNING: ${id} não se junta a nada: nenhuma ligação chega a ele`));
    assert.deepEqual((await listed(page))[1].map((l) => l.replace(/^.*: /, '')), ['uno (Arduino Uno) não liga a nada', 'fpga (Digilent Basys2) não liga a nada']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // the cable back: the editor's gone, Check Bench's its warning again
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.deepEqual(await listed(page), [[], []]);
  assert.deepEqual(await check(page), run(HOT, LOW));
  assert.deepEqual(await listed(page), [[], LEVEL]);
  assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 180000 });
