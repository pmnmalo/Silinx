// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8931): an FPGA board's own I/O (its LEDs, switches, buttons, displays, ports) are pins of the bench, drawn always,
// Show inside off: blinky-fpga's bench on the Basys2 and on the iCEBreaker, each I/O a pin exactly on its part's own pin
// (#9079: no lead, no second pin), an oscilloscope placed and its CH1 wired with the Wire tool to the board's LED0, the wire's end on
// the pin's net; Check: no error, no warning. In Portuguese too: the same pins. #8971: trying gates-fpga's bench, an
// oscilloscope on the board's SW1 reads the switch as it is clicked on the board. #9079: every board the bench draws, Show
// inside on, each of its I/O pins on its part's gold point, none covered, none on another; an old project's wire on a pin's
// grid point before #9079 opened on the pin, its route drawn to it.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
// the board's I/O drawn: the circles of its pins, each where the model puts its pin (#9079: on its part's own pin), no lead
const drawn = (page) => page.eval(async (ed) => {
  const { partPins } = await import('/core/circuit-parts.js');
  const f1 = window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1'), io = partPins(f1).filter((q) => q.onboard);
  const pins = [...document.querySelectorAll(`${ed} [data-id=F1] .circ-io-pin`)];
  const off = io.filter((q) => !pins.some((c) => Math.abs(c.cx.baseVal.value - q.x * 20) < 0.01 && Math.abs(c.cy.baseVal.value - q.y * 20) < 0.01)).map((q) => q.name);
  return { pins: pins.length, off, leads: document.querySelectorAll(`${ed} .circ-io-lead`).length, led0: pins.some((c) => /^F1 pin \d+ \(LED0\)/.test(c.textContent)), inside: !!document.querySelector(`${ed} .circ-board-chip`) };
}, ED);

async function openBench(page, name, board) {
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === board).device;
  await makeProject(env, { name, template: 'blinky-fpga', board, device });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!window.Silinx.active?.circuitEditor && !!document.querySelector(`${ed} .circ-io-pin`), [ED], { what: 'the bench and its board\'s I/O', timeout: 30000 });
}

// (their counts of I/O pins)
const BOARDS = [['basys2', 46], ['icebreaker', 14]];

uiTest('#8931 an FPGA board\'s I/O always pins of the bench: an oscilloscope wired to its LED0 with the Wire tool, Check clean, on two families', E, async (page) => {
  for (const [board, pins] of BOARDS) {
    await openBench(page, `IO-${board}`, board);
    assert.deepEqual(await drawn(page), { pins, off: [], leads: 0, led0: true, inside: false }, board);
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
  assert.deepEqual(await drawn(page), { pins: 46, off: [], leads: 0, led0: true, inside: false });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|WARNING|ERRO|AVISO)/.test(l)), []);
}, { timeout: 120000 });

uiTest('#8971 the board\'s own switch drives its pin: trying gates-fpga\'s bench, an oscilloscope on SW1 reads 0 V, the switch clicked on the board, 3.3 V', E, async (page) => {
  await makeProject(env, { name: 'IO-sw', template: 'gates-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('IO-sw');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!window.Silinx.active?.circuitEditor && !!document.querySelector(`${ed} .circ-io-pin`), [ED], { what: 'the bench and its board\'s I/O', timeout: 30000 });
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

uiTest('#9079 every board the bench draws, Show inside on: each of its I/O pins on its part\'s gold point, none covered, none on another, no lead', E, async (page) => {
  await page.setViewport(1440, 900);
  const types = await page.eval(async () => {
    const cb = await import('/core/circuit-boards.js');
    await cb.loadBoardIo();
    return cb.BOARD_PARTS.filter((d) => d.pins.some((q) => q.onboard)).map((d) => d.type);
  });
  assert.ok(types.length >= 52, `${types.length} boards`);
  const bad = [];
  for (const type of types) {
    const r = await page.eval(async (t) => {
      const { drawCircuit } = await import('/js/circuit-draw.js');
      let host = document.getElementById('io-check');
      if (!host) { host = document.createElement('div'); host.id = 'io-check'; host.className = 'circuit-editor'; host.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff'; document.body.append(host); }
      const draw = () => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); svg.append(drawCircuit({ name: 'b', parts: [{ id: 'F1', type: t, x: 0, y: 0 }], wires: [] }, { inside: true })); host.replaceChildren(svg); return svg; };
      draw();
      // (its drawing's module loaded: drawn again)
      await new Promise((ok) => setTimeout(ok, 600));
      const svg = draw(), g = svg.firstChild, b = g.getBBox(), k = Math.min(innerWidth / b.width, innerHeight / b.height) * 0.98;
      g.setAttribute('transform', `translate(${-b.x * k},${-b.y * k}) scale(${k})`);
      const mid = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width / 2]; };
      const pins = [...svg.querySelectorAll('.circ-io-pin')], at = pins.map(mid), gold = [...svg.querySelectorAll('.circ-chip-point')].map(mid);
      const name = (e) => /\((\w+)\)/.exec(e.textContent)?.[1];
      const out = { pins: pins.length, off: [], covered: [], overlap: [], leads: svg.querySelectorAll('.circ-io-lead').length };
      pins.forEach((e, i) => {
        const [x, y, r] = at[i], top = document.elementFromPoint(x, y);
        // (its gold point's: BOARD_IO's half a pixel of the board's drawing and a hundredth of a step, half a pixel at most)
        if (!gold.some(([a, c]) => Math.hypot(a - x, c - y) < 0.5 * k)) out.off.push(name(e));
        if (top !== e && !e.contains(top)) out.covered.push(name(e));
        if (at.some(([a, c, s], j) => j !== i && Math.hypot(a - x, c - y) < r + s - 0.5)) out.overlap.push(name(e));
      });
      return out;
    }, type);
    if (!r.pins || r.off.length || r.covered.length || r.overlap.length || r.leads) bad.push([type, r]);
  }
  await page.eval(() => document.getElementById('io-check')?.remove());
  assert.deepEqual(bad, []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#9079 regression: an old project\'s wire on a board\'s I/O pin\'s grid point before #9079 opens on the pin, its route drawn to it, Check clean', E, async (page) => {
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === 'basys2').device;
  await makeProject(env, { name: 'IO-old', template: 'blinky-fpga', board: 'basys2', device });
  // (the bench as #8931 saved it: an oscilloscope's CH1 wired to LED0's grid point then, (19, 19) from the board's pin 1)
  const dir = path.join(env.server.workspace, 'IO-old'), file = fs.readdirSync(dir, { recursive: true }).find((f) => /(^|\/)bench\.circ\.json$/.test(f));
  const bench = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')), f1 = bench.parts.find((p) => p.id === 'F1');
  assert.ok(!f1.rot, 'the board unturned');
  bench.parts.push({ id: 'OSC1', type: 'oscilloscope', x: f1.x + 19, y: f1.y + 60, tdiv: 1e-3 });
  bench.wires.push({ id: 'w9', points: [[f1.x + 19, f1.y + 60], [f1.x + 19, f1.y + 19]], color: 'blue' });
  fs.writeFileSync(path.join(dir, file), JSON.stringify(bench, null, 2));
  await page.setViewport(1440, 900);
  await page.openProject('IO-old');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!window.Silinx.active?.circuitEditor && !!document.querySelector(`${ed} .circ-io-pin`), [ED], { what: 'the bench', timeout: 30000 });
  const led0 = await pinAt(page, 'F1', 'LED0');
  assert.notDeepEqual(led0, [f1.x + 19, f1.y + 19]);
  const w = await page.eval(() => window.Silinx.active.circuitEditor.getModel().wires.find((x) => x.id === 'w9').points);
  assert.deepEqual(w, [[f1.x + 19, f1.y + 60], led0]);
  // (its route drawn to the pin: its path ends there)
  const d = await page.eval((ed) => document.querySelector(`${ed} [data-kind=wire][data-id=w9] .circ-wire`)?.getAttribute('d'), ED);
  const end = (d ?? '').match(/-?[\d.]+/g).slice(-2).map(Number);
  assert.ok(Math.hypot(end[0] - led0[0] * 20, end[1] - led0[1] * 20) < 0.01, d);
  const net = await page.eval(async () => {
    const { circuitNets } = await import('/core/circuit-net.js');
    return circuitNets(window.Silinx.active.circuitEditor.getModel()).nets.find((x) => x.wires.includes('w9')).pins.map((q) => `${q.part}.${q.name}`).sort();
  });
  assert.deepEqual(net, ['F1.LED0', 'OSC1.CH1']);
  const from0 = (await lines(page)).length;
  await page.click(`${ED} .circ-check`);
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [from0], { what: 'Check', timeout: 30000 });
  assert.deepEqual((await lines(page)).slice(from0).filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
