// UI (#6657, web/js/circuit-cable-wiring.js): a selected cable's Properties show its wiring pin by pin, as the System
// editor's Wiring view did (#5216), from the same analysis (core/bench-check.js analyzeSystem's wires, the cable's only).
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
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => window.Silinx.active?.circuitEditor && document.querySelector(ed), [ED], { what: 'the bench' });
  const id = await page.eval(() => window.Silinx.active.circuitEditor.getModel().cables?.[0]?.id);
  assert.equal(id, 'serial');
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: i }), id);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-selection .circ-cable-wire`).length === 2, [ED], { what: 'its wiring' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-cable-wiring .circ-lib-title`).textContent, ED), 'Wiring');
  assert.deepEqual(await head(page), ['Signal', 'uno', '', 'fpga']);
  // (through a level shifter, the example's, #5498: no wire marked; unticked, each its warning; the mark in the bench's model)
  const ticked = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-shifter-in`).checked, window.Silinx.active.circuitEditor.getModel().cables[0].shifter ?? null], ED);
  assert.deepEqual(await ticked(), [true, true]);
  assert.deepEqual(await rows(page), [
    ['TX', 'D1', '5 V', '→', 'rx · J3', '3.3 V', false],
    ['TX', 'D0', '5 V', '←', 'tx · A3', '3.3 V', false]]);
  await page.click(`${ED} .circ-selection .circ-shifter-in`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-selection tr.circ-cable-wire.hot`).length === 2, [ED], { what: 'its wires marked' });
  assert.deepEqual(await ticked(), [false, null]);
  assert.deepEqual(await rows(page), [
    ['TX', 'D1', '5 V', '⚠ →', 'rx · J3', '3.3 V', true],
    ['TX', 'D0', '5 V', '⚠ ←', 'tx · A3', '3.3 V', true]]);
  // the hot wire's tip its warning; an FPGA pin's tip what the board says it is
  assert.deepEqual(await page.eval((ed) => {
    const r = document.querySelector(`${ed} .circ-selection tr.circ-cable-wire.hot`);
    return [r.title, r.querySelectorAll('td.pin')[1].title];
  }, ED), ['serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider',
    'UART RX on a PmodUSBUART in JA (its TXD, JA3) · LVCMOS33']);
  assert.match(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-selection tr.circ-cable-wire.hot`)[1].title, ED), /the input may not read it high \(at least 2\.9 V, it needs 3 V\); use a level shifter$/);
  // (a pin that takes 5 V: its condition in its tip on the drawing, in both languages; one that does not, its tip as before)
  const tips = (lang) => page.eval(async (l) => {
    const { setLanguage } = await import('/js/i18n.js'); await setLanguage(l);
    const { drawCircuit } = await import('/js/circuit-draw.js');
    const g = drawCircuit({ parts: [{ id: 'P1', type: 'bluepill', x: 0, y: 0 }], wires: [] }, {});
    const said = [...g.querySelectorAll('.circ-pin > title')].map((x) => x.textContent);
    return ['PB6', 'PA0'].map((n) => said.find((x) => x.includes(`(${n})`)).replace(/^.*\(/, '('));
  }, lang);
  assert.deepEqual(await tips('en'), ['(PB6) · takes 5 V only while its board is powered, with its internal pull-up and pull-down off', '(PA0)']);
  try {
    assert.deepEqual(await tips('pt'), ['(PB6) · só aceita 5 V com a sua placa alimentada, com o pull-up e o pull-down internos desligados', '(PA0)']);
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-cable-wiring .circ-lib-title`)?.textContent === 'Fios', [ED], { what: 'Portuguese' });
    assert.deepEqual(await head(page), ['Sinal', 'uno', '', 'fpga']);
    // (the data as it is: pins, levels, the warning)
    assert.deepEqual((await rows(page)).map((r) => r.slice(1, 6)), [['D1', '5 V', '⚠ →', 'rx · J3', '3.3 V'], ['D0', '5 V', '⚠ ←', 'tx · A3', '3.3 V']]);
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-shifter-in`).closest('.asm-field').querySelector('span').textContent, ED), 'Conversor de nível');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
