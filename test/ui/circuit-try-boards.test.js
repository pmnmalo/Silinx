// UI (#7785, phase 3 of its plan: the bench's Try it on its own drawing; before, #7550, its boards were skipped and the
// console sent the user to Emulate Bench): Try it on a bench that holds boards (a multi-device project's, uart-fpga-pico: a
// Pico and a Basys2 joined by a cable) runs the whole bench on the bench's drawing, as Emulate Bench runs it: the Pico
// sends its line to the FPGA, whose LEDs show its last byte (\n, 0x0A: LD1 and LD3) on the Basys2 drawn on the bench; its
// BTN0 pressed on the drawing (the FPGA sends its own message back); the run's time in the status line; stopped, its
// LEDs dark. Its console lines named Try it: bench. A circuit with no board runs alone (gates-circuit), nothing said of a
// bench. Portuguese; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const lit = (page, id) => page.eval((ed, x) => [...document.querySelectorAll(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-led.circ-bd-on`)].length, ED, id);
const said = (page, re) => page.eval((s) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => new RegExp(s).test(t)).length, re.source);

async function openBench(page, name, components = false) {
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  // (a multi-device project's bench opens first as its components, #6590, once its module loads, each time its project
  // opens (#7632: drawn so): Try it is the parts' view's)
  if (components) {
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its components', timeout: 30000 });
    await page.click(`${ED} .circ-comp-btn`);
  }
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled && !document.querySelector(`${ed} .circ-comp-btn.active`); }, [ED], { what: 'Try it enabled', timeout: 30000 });
}
const tryIt = async (page) => { await page.click(`${ED} .circ-sim-btn`); await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar:not([hidden])`), [ED], { what: 'Try it on' }); };

uiTest('#7785 Try it on a bench with boards runs the whole bench on its drawing: the FPGA\'s LEDs lit by the Pico\'s bytes, its BTN0 pressed there; stopped, dark; a circuit with no board alone; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryBoards', template: 'uart-fpga-pico' });
  await openBench(page, 'TryBoards', true);
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'fpga').id);
  await tryIt(page);
  // (compiled, its worker started: its ready line, then the Pico's line on the FPGA's LEDs: 0x0A, two lit)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => /Try it: bench: pico, fpga(, \S+)* ready, \d board\(s\)\.$/.test(x.textContent)), [], { what: 'the bench ready', timeout: 120000 });
  await page.waitFor((ed, x) => document.querySelectorAll(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-led.circ-bd-on`).length === 2, [ED, fpga], { what: 'LD1 and LD3 lit', timeout: 60000 });
  assert.match(await page.eval((ed) => document.querySelector(`${ed} .circ-time`)?.textContent ?? '', ED), /^t = \d+ ns$/);
  assert.equal(await said(page, /run in Emulate Bench/), 0);
  // (its BTN0 on the drawing: a press, held while the mouse is down)
  await page.eval((ed, x) => { const b = document.querySelector(`${ed} [data-kind="part"][data-id="${x}"] [data-input="bd-btn"][data-lever="0"]`); const r = b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 })); }, ED, fpga);
  await page.waitFor((ed, x) => !!document.querySelector(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-pressed`), [ED, fpga], { what: 'BTN0 pressed' });
  await page.eval((ed) => document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), ED);
  await page.waitFor((ed, x) => !document.querySelector(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-pressed`), [ED, fpga], { what: 'BTN0 let go' });
  // stopped: its LEDs dark, no input on the boards
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual([await lit(page, fpga), await page.eval((ed) => document.querySelectorAll(`${ed} [data-input^="bd-"]`).length, ED)], [0, 0]);
  // a circuit with no board: its own Try it, nothing said of a bench
  await makeProject(env, { name: 'TryGates', template: 'gates-circuit' });
  await openBench(page, 'TryGates');
  const before = await said(page, /Try it: bench/);
  await tryIt(page);
  await page.click(`${ED} .circ-sim-btn`);
  assert.equal(await said(page, /Try it: bench/), before);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#7785 the bench\'s Try it in Portuguese: its lines Experimentar: bancada', E, async (page) => {
  await makeProject(env, { name: 'TryBoardsPt', template: 'uart-fpga-pico' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'TryBoardsPt', true);
  await tryIt(page);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => /Experimentar: bancada: pico, fpga(, \S+)* pronto\(s\), \d placa\(s\)\.$/.test(x.textContent)), [], { what: 'pronto', timeout: 120000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
