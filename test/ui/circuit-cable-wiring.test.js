// UI (#6657, web/js/circuit-cable-wiring.js): a selected cable's Properties show its wiring pin by pin, as the System
// editor's Wiring view did (#5216), from the same analysis (core/system-check.js analyzeSystem's wires, the cable's only).
// The uart-avr example's bench: its UART cable `serial` between the Uno and the FPGA board, selected: its two wires, the
// Uno's on the left (its first end's), each with its pins, the FPGA's package pin, the levels and its arrow towards the
// input; the Uno's 5 V D1 into the FPGA's 3.3 V rx (J3) marked hot, its warning its tip, the FPGA pin's tip what its board
// says it is; the other wire not marked. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// the wiring's rows: [signal, left pin, left volts, direction, right pin, right volts, hot]
const rows = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-cable-wiring tr.circ-cable-wire`)].map((r) =>
  [...r.querySelectorAll('td')].map((td) => td.textContent).concat(r.classList.contains('hot'))), ED);
const head = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-cable-wiring th`)].map((th) => th.textContent), ED);

uiTest('#6657 a cable\'s Properties: its wires pin by pin, the 5 V output into a 3.3 V input marked; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CableWiring', template: 'uart-avr' });
  await page.openProject('CableWiring');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor((ed) => window.Silinx.active?.circuitEditor && document.querySelector(ed), [ED], { what: 'the bench' });
  const id = await page.eval(() => window.Silinx.active.circuitEditor.getModel().cables?.[0]?.id);
  assert.equal(id, 'serial');
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: i }), id);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-selection .circ-cable-wire`).length === 2, [ED], { what: 'its wiring' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-cable-wiring .circ-lib-title`).textContent, ED), 'Wiring');
  assert.deepEqual(await head(page), ['Signal', 'uno', '', 'fpga']);
  assert.deepEqual(await rows(page), [
    ['TX', 'D1', '5 V', '⚠ →', 'rx · J3', '3.3 V', true],
    ['TX', 'D0', '5 V', '←', 'tx · A3', '3.3 V', false]]);
  // the hot wire's tip its warning; an FPGA pin's tip what the board says it is
  assert.deepEqual(await page.eval((ed) => {
    const r = document.querySelector(`${ed} .circ-selection tr.circ-cable-wire.hot`);
    return [r.title, r.querySelectorAll('td.pin')[1].title];
  }, ED), ['serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards',
    'UART RX on a PmodUSBUART in JA (its TXD, JA3) · LVCMOS33']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-cable-wiring .circ-lib-title`)?.textContent === 'Fios', [ED], { what: 'Portuguese' });
    assert.deepEqual(await head(page), ['Sinal', 'uno', '', 'fpga']);
    // (the data as it is: pins, levels, the warning)
    assert.deepEqual((await rows(page)).map((r) => r.slice(1, 6)), [['D1', '5 V', '⚠ →', 'rx · J3', '3.3 V'], ['D0', '5 V', '←', 'tx · A3', '3.3 V']]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
