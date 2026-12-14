// Usability (#5148, part 5): a design's whole flow as a student runs it, on the gates example (examples/gates-fpga) with the
// Silinx toolchain (no ISE): Process ▸ Implement Top Module (synthesis to the bitstream), its processes all done and the
// console's warnings exactly (none: the examples build clean); then the schematic edited (an inverter dragged, a net renamed: its HDL changed, saved by itself):
// the processes' results out of date, and Implement Top Module again; Try it on the design (the Board Emulator's until
// #8051 phase 6): each of the
// switches' 16 numbers set, the LEDs read against the prime detector it is (2, 3, 5, 7, 11, 13). In both interfaces
// (SILINX_UI_INTERFACE=ise) and in Portuguese (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { SchSession, RUN } from './lib/session.js';
import { emuActions } from './lib/emu-actions.js';

const FILE = 'test/usability/flow.test.js';
let env;
before(async () => { env = await setupUi(); await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' }); });
after(async () => { await env?.server?.api('PUT', '/api/toolchain', { mode: 'local' }).catch(() => {}); await env?.teardown?.(); });
const E = () => env;
const STEPS = ['synth', 'translate', 'map', 'par', 'impl', 'bitgen'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A menu's item by its English labels, in the page's language. */
async function menu(page, m, item) {
  const [a, b] = await page.eval(async (x, y) => { const { t } = await import('/js/i18n.js'); return [t(x), t(y)]; }, m, item);
  await page.menu(a, b);
}
/** Process ▸ Implement Top Module, to its end: the console's lines it added, and the processes' states. */
async function implement(page) {
  const n0 = await page.eval(() => document.getElementById('console-log').innerText.length);
  await menu(page, 'Process', 'Implement Top Module');
  await page.waitFor((st) => st.every((k) => ['ok', 'warn', 'error'].includes(window.SilinxApp.S.status[k])) && !document.querySelector('.proc-running, .running'), [STEPS], { what: 'the implementation run', timeout: 240000 });
  await sleep(500);
  const text = await page.eval((n) => document.getElementById('console-log').innerText.slice(n), n0);
  return { text, status: await page.eval((st) => st.map((k) => window.SilinxApp.S.status[k]), STEPS) };
}
const warningsOf = (text) => text.split('\n').filter((l) => /^(WARNING|AVISO|ERROR|ERRO)\b/.test(l.trim())).map((l) => l.trim());

uiTest('usability: flow: the gates example implemented, its schematic edited, implemented again; no warnings', E, async (page) => {
  await makeProject(env, { name: 'UsabFlow', template: 'gates-fpga' });
  await page.openProject('UsabFlow');
  if (RUN.lang !== 'en') await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, RUN.lang);
  const first = await implement(page);
  assert.deepEqual(first.status, STEPS.map(() => 'ok'), first.text.slice(-2000));
  assert.deepEqual(warningsOf(first.text), [], 'no warnings');
  // the schematic edited: an inverter dragged (its wires follow), the drawing checked as a step; its HDL made again
  const s = new SchSession(page, env, { file: FILE, title: 'flow: edit' });
  await s.open('basys2/src/gates.sch.json');
  await s.step('moveSymbol', { name: 'inv_b', dx: 20 }, () => s.a.moveSymbol('inv_b', 20, 0));
  // (the HDL the same after a move, nor its instances' names in it: the results still current; the net c_n renamed
  // with the Net Name tool on its name changes it, saved by itself)
  await s.step('netName', { at: '(390, 340)', name: 'cn' }, () => s.a.netName(390, 340, 'cn'), {
    expect: (d) => assert.deepEqual(d.labels.filter((l) => /^c_?n$/.test(l.net)).map((l) => l.net), ['cn']),
  });
  // the results out of date: the processes no longer all done
  await page.waitFor((st) => st.some((k) => window.SilinxApp.S.status[k] !== 'ok'), [STEPS], { what: 'the processes out of date', timeout: 15000 });
  const again = await implement(page);
  assert.deepEqual(again.status, STEPS.map(() => 'ok'), again.text.slice(-2000));
  assert.deepEqual(warningsOf(again.text), [], 'no warnings');
});

uiTest('usability: flow: Try it on the gates example: every number of the switches, the LEDs the prime detector\'s', E, async (page) => {
  await makeProject(env, { name: 'UsabEmu', template: 'gates-fpga' });
  await page.openProject('UsabEmu');
  if (RUN.lang !== 'en') await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, RUN.lang);
  // (Try it on the bench's drawing, #8503: the board's switches clicked where it draws them, its LEDs read off it)
  const a = emuActions(page);
  await a.open();
  // (the board's switches as on the Basys2: SW7 … SW0 from the left)
  const order = await page.eval((d) => [...document.querySelectorAll(`${d} [data-input="bd-sw"]`)].sort((x, y) => x.getBoundingClientRect().left - y.getBoundingClientRect().left).map((e) => e.dataset.part), a.art());
  assert.deepEqual(order, ['sw7', 'sw6', 'sw5', 'sw4', 'sw3', 'sw2', 'sw1', 'sw0']);
  const sw = async () => { const on = await a.held(); return [0, 1, 2, 3].map((b) => on.includes(`sw${b}`)); };
  const lit = async () => { const l = await a.leds(); return [l[7] === '1', l[6] === '1']; };   // (LD0, LD1: LD7..LD0's last two)
  const PRIMES = new Set([2, 3, 5, 7, 11, 13]);
  for (let n = 0; n < 16; n++) {
    // the switches flipped where they differ from n's bits (SW0 its least significant), with a click each
    const now = await sw();
    for (let b = 0; b < 4; b++) if (now[b] !== !!((n >> b) & 1)) await a.switch(b);
    assert.deepEqual(await sw(), [0, 1, 2, 3].map((b) => !!((n >> b) & 1)), `the switches at ${n}`);
    // both LEDs (its two ways of making F: sum of products and NANDs) lit for a prime, dark otherwise
    const want = PRIMES.has(n);
    for (let k = 0; k < 100 && (await lit()).some((x) => x !== want); k++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(await lit(), [want, want], `n = ${n}`);
  }
  assert.deepEqual(warningsOf(await page.eval(() => document.getElementById('console-log').innerText)), [], 'no warnings');
});
