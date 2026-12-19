// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8931): an FPGA board's own I/O (its LEDs, switches, buttons, displays, ports) are pins of the bench, drawn always,
// Show inside off: blinky-fpga's bench on the Basys2 and on the iCEBreaker, each I/O a pin with its gold lead from the
// spot on the board, an oscilloscope placed and its CH1 wired with the Wire tool to the board's LED0, the wire's end on
// the pin's net; Check: no error, no warning. In Portuguese too: the same pins. #8971: trying gates-fpga's bench, an
// oscilloscope on the board's SW1 reads the switch as it is clicked on the board.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// a grid point's place on the screen
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);
// a part's pin, where the model puts it
const pinAt = (page, id, name) => page.eval(async (i, n) => {
  const { partPins } = await import('/core/circuit-parts.js');
  const q = partPins(window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i)).find((p) => p.name === n);
  return [q.x, q.y];
}, id, name);
// the board's I/O drawn: its leads, and the circles of its pins
const drawn = (page) => page.eval((ed) => {
  const leads = [...document.querySelectorAll(`${ed} [data-id=F1] .circ-io-lead`)];
  return { leads: leads.length, led0: leads.find((g) => g.dataset.io === 'LED0')?.querySelector('title').textContent, inside: !!document.querySelector(`${ed} .circ-board-chip`) };
}, ED);

async function openBench(page, name, board) {
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === board).device;
  await makeProject(env, { name, template: 'blinky-fpga', board, device });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!window.Silinx.active?.circuitEditor && !!document.querySelector(`${ed} .circ-io-lead`), [ED], { what: 'the bench and its board\'s I/O', timeout: 30000 });
}

// (blinky-fpga's LED0: the Basys2's M5, the iCEBreaker's 27; their counts of I/O pins)
const BOARDS = [['basys2', 46, 'LED0 (M5)'], ['icebreaker', 14, 'LED0 (27)']];

uiTest('#8931 an FPGA board\'s I/O always pins of the bench: an oscilloscope wired to its LED0 with the Wire tool, Check clean, on two families', E, async (page) => {
  for (const [board, leads, led0] of BOARDS) {
    await openBench(page, `IO-${board}`, board);
    assert.deepEqual(await drawn(page), { leads, led0, inside: false }, board);
    // an oscilloscope beside the board, its CH1 wired to LED0
    const f1 = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1'));
    await page.eval((x, y) => {
      const ed = window.Silinx.active.circuitEditor; const m = ed.getModel();
      ed.applyModel({ ...m, parts: [...m.parts, { id: 'OSC1', type: 'oscilloscope', x, y, tdiv: 1e-3 }] }, { mine: true });
    }, f1.x + 4, f1.y + 50);
    await page.eval(() => window.Silinx.active.circuitEditor.fit());
    const from = await pinAt(page, 'OSC1', 'CH1');
    const to = await pinAt(page, 'F1', 'LED0');
    const n = (await page.eval(() => window.Silinx.active.circuitEditor.getModel().wires.length));
    await page.click(`${ED} .circ-tool`, { text: 'Wire' });
    await page.click(await at(page, ...from));
    await page.click(await at(page, ...to));
    await page.waitFor((k) => window.Silinx.active.circuitEditor.getModel().wires.length === k, [n + 1], { what: 'the wire', timeout: 15000 });
    await page.key('Escape');
    const w = await page.eval(() => window.Silinx.active.circuitEditor.getModel().wires.at(-1).points);
    assert.deepEqual([w[0], w.at(-1)], [from, to], board);
    // one net: the scope's CH1 and the board's LED0
    const net = await page.eval(async () => {
      const { circuitNets } = await import('/core/circuit-net.js');
      const { nets } = circuitNets(window.Silinx.active.circuitEditor.getModel());
      return nets.find((x) => x.pins.some((q) => q.part === 'OSC1' && q.name === 'CH1'))?.pins.map((q) => `${q.part}.${q.name}`).sort();
    });
    assert.deepEqual(net, ['F1.LED0', 'OSC1.CH1'], board);
    const from0 = (await lines(page)).length;
    await page.click(`${ED} .circ-check`);
    await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [from0], { what: 'Check', timeout: 30000 });
    assert.deepEqual((await lines(page)).slice(from0).filter((l) => /^(ERROR|WARNING)/.test(l)), [], board);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#8931 the board\'s I/O pins in Portuguese: the same pins', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'IO-pt', 'basys2');
  assert.deepEqual(await drawn(page), { leads: 46, led0: 'LED0 (M5)', inside: false });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|WARNING|ERRO|AVISO)/.test(l)), []);
}, { timeout: 120000 });

uiTest('#8971 the board\'s own switch drives its pin: trying gates-fpga\'s bench, an oscilloscope on SW1 reads 0 V, the switch clicked on the board, 3.3 V', E, async (page) => {
  await makeProject(env, { name: 'IO-sw', template: 'gates-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('IO-sw');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!window.Silinx.active?.circuitEditor && !!document.querySelector(`${ed} .circ-io-lead`), [ED], { what: 'the bench and its board\'s I/O', timeout: 30000 });
  // an oscilloscope below the board, its CH1 wired to SW1
  const [x, y] = await pinAt(page, 'F1', 'SW1');
  const f1 = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1'));
  await page.eval((px, py, sx, sy) => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: [...m.parts, { id: 'OSC1', type: 'oscilloscope', x: px, y: py, tdiv: 1e-3 }], wires: [...m.wires, { id: 'w9', points: [[px, py], [sx, sy]] }] }, { mine: true });
  }, x, f1.y + 40, x, y);
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  const measured = (re) => page.waitFor((ed, src) => new RegExp(src).test(document.querySelector(`${ed} [data-id=OSC1] .circ-scope-meas.circ-scope-ch1`)?.textContent ?? ''), [ED, re.source], { what: String(re), timeout: 120000 });
  await measured(/Vpp 0 V Vavg 0 V$/);
  await page.eval((ed) => document.querySelector(`${ed} [data-kind="part"][data-id="F1"] [data-input="bd-sw"][data-lever="1"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ED);
  await measured(/Vpp 0 V Vavg 3\.3 V$/);
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
