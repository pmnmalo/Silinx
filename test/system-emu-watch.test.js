// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's design looked into in the System Emulator's worker (#8051 phase 3d, core/bench-host.js `watch`, `scope`
// and `xadc`, core/bench-emu-watch.js), as the Board Emulator does: a counter on a Basys2, its Watch's signals' values
// after each run on both engines (the compiled one's nets, the event-driven one's signals, the same); its oscilloscope's
// channel the waveform of what changed since the last state (its value then first), the same on both engines (the
// compiled one's probes, #5383: each value after a clock's rising edge); an XADC's VAUX6 set on a Basys 3 (test/xadc-design.mjs: its code's top bits on the LEDs), refused on the
// compiled engine; a node with no FPGA board refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemInputs } from '../core/bench-run.js';
import { hostSystemRun } from '../core/bench-host.js';
import { primitiveSources } from '../core/unisim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { XADC_TOP } from './xadc-design.mjs';

const COUNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity count is port (mclk : in std_logic; led : out std_logic_vector(7 downto 0)); end;
architecture rtl of count is
  signal cnt : unsigned(11 downto 0) := (others => '0');
begin
  process (mclk) begin if rising_edge(mclk) then cnt <= cnt + 1; end if; end process;
  led <= std_logic_vector(cnt(11 downto 4));
end;`;
const COUNT_PINS = { mclk: 'B8', ...Object.fromEntries(['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1'].map((p, k) => [`led<${k}>`, p])) };
const XADC_PINS = { clk: 'W5', ...Object.fromEntries(['U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14'].map((p, k) => [`led<${k}>`, p])) };

// a lone board's System run by the host (as web/js/bench-open.js prepareHere: its engine Try it's), its FPGA `fpga`
async function host({ sources, top, board, pins, engine }) {
  const design = designOf(sources, top);
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'w', nodes: [{ id: 'fpga', kind: 'fpga', module: top, board, pins, interfaces: [] }], links: [] });
  const ins = await systemInputs(sys, { ports: { [top]: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) },
    netlist: () => netlistOf(design, { run: yosysNode }), firmware: () => '', engines: { fpga: engine }, rtl: () => ({ sources: [...primitiveSources(sources), ...sources], top }) });
  assert.equal(ins.error, undefined);
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  port1.postMessage({ type: 'init', system: ins.system, inputs: ins, emulate: true });
  const ready = await next();
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  let id = 0, now = 0;
  return { design, next, send: (m) => port1.postMessage(m), ask: (m) => { port1.postMessage({ ...m, id: ++id }); return next(); },
    run: (ps) => { port1.postMessage({ type: 'run', id: ++id, until: (now += ps) }); return next(); }, close: () => port1.close() };
}
// a signal as the page names it (web/js/bench-emu-look.js): its path, its net (its path less the top's), its width
const stub = (d, name) => { const s = d.signals.find((x) => x.name === name); return { path: s.path, net: s.path.slice(d.top.path.length + 1), w: s.t.w }; };
const PERIOD = 20000;   // (the Basys2's 50 MHz)

for (const engine of ['compiled', 'event']) {
  test(`#8051 phase 3d: a Basys2's counter, its Watch's values after each run on the ${engine} engine; its scope's waveform since the last state`, async () => {
    const h = await host({ sources: [{ path: 'count.vhd', lang: 'vhdl', role: 'design', text: COUNT }], top: 'count', board: 'basys2', pins: COUNT_PINS, engine });
    const cnt = stub(h.design, 'cnt'), nope = { path: 'count.nope', net: 'nope', w: 1 };
    h.send({ type: 'watch', node: 'fpga', sigs: [cnt, nope] });
    h.send({ type: 'scope', node: 'fpga', sigs: [cnt] });
    const first = await h.run(100 * PERIOD);
    const [v, missing] = first.looks.fpga.values;
    assert.equal(missing, null, 'no such signal: null');
    assert.equal(v.w, 12);
    const c1 = Number(v.v);
    assert.ok(c1 >= 99 && c1 <= 101, `about 100 cycles counted: ${c1}`);
    const second = await h.run(50 * PERIOD);
    assert.equal(Number(second.looks.fpga.values[0].v) - c1, 50, 'fifty more');
    const w = second.looks.fpga.waves[0];
    // (the counter's value when the last state was sent, then each of its 50 changes since, at its clock's edges)
    assert.equal(w.t[0], 100 * PERIOD);
    assert.equal(Number(w.v[0].v), c1);
    assert.equal(w.t.length, 51);
    assert.deepEqual(w.v.slice(1).map((x) => Number(x.v)), Array.from({ length: 50 }, (_, k) => c1 + k + 1));
    assert.ok(w.t.slice(1).every((t, k) => t > 100 * PERIOD && (k === 0 || t > w.t[k])), engine);
    if (engine === 'compiled') assert.deepEqual(w.t.slice(1), Array.from({ length: 50 }, (_, k) => (101 + k) * PERIOD));
    const refused = await h.ask({ type: 'xadc', node: 'fpga', what: 'vaux6', value: 0.5 });
    assert.equal(refused.error, "fpga: no XADC ''");
    h.close();
  });
}

// (#9252: on either engine, the compiled one's model of the XADC: core/compiled-prims-xadc.js)
for (const engine of ['event', 'compiled'])
test(`#8051 phase 3d, #9252: a Basys 3 design's XADC (${engine}): VAUX6 set to 1 V, its code on the LEDs; its range and a board that is not refused`, async () => {
  const h = await host({ sources: [{ path: 'adcled.vhd', lang: 'vhdl', role: 'design', text: XADC_TOP }], top: 'adcled', board: 'basys3', pins: XADC_PINS, engine });
  const leds = async () => (await h.run(400 * 10000)).boards.fpga.leds.map((x) => (x > 0.5 ? 1 : 0)).reduce((n, b, k) => n | (b << k), 0);
  await leds();
  assert.equal(await leds(), 0, '0 V at first');
  assert.equal((await h.ask({ type: 'xadc', node: 'fpga', inst: 'adcled.adc', what: 'vaux6', value: 1 })).error, null);
  await leds();
  assert.equal(await leds(), 0xff, 'full scale');
  assert.equal((await h.ask({ type: 'xadc', node: 'fpga', inst: 'adcled.adc', what: 'vaux6', value: 0.25 })).error, null);
  await leds();
  assert.equal(await leds(), 0x40, 'a quarter: code 1024');
  assert.equal((await h.ask({ type: 'xadc', node: 'fpga', inst: 'adcled.adc', what: 'vaux6', value: 0.5 })).error, null);
  await leds();
  assert.equal(await leds(), 0x80, 'half: code 2048');
  assert.equal((await h.ask({ type: 'xadc', node: 'fpga', inst: 'adcled.nope', what: 'vaux6', value: 1 })).error, "fpga: no XADC 'adcled.nope'");
  assert.equal((await h.ask({ type: 'xadc', node: 'fpga', inst: 'adcled.adc', what: 'vaux6', value: 2 })).error, 'vaux6: from 0 to 1 V');
  assert.equal((await h.ask({ type: 'xadc', node: 'nope', inst: 'adcled.adc', what: 'vaux6', value: 1 })).error, "no FPGA board 'nope'");
  h.close();
});
