// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's inputs in time and its power switch in the System Emulator's worker (#8051 phase 3c, core/system-host.js
// `sequence` and `power`, core/system-emu-fpga-io.js): on the Spartan-3E Starter Kit, a design counting its rotary
// encoder's ROT_A rising edges (LD3..LD0) and its RS-232 RX's falling edges (LD7..LD4). A turn clockwise and one
// counter-clockwise: two edges of ROT_A; the line "A" and a CR as UART frames: as many RX falling edges as the frames
// have (counted here from their bits); a second sequence queued after the first; the power switch off: the board dark;
// on: the design started again, both counters 0. Refusals: a pin that is no input of the board, a node with no FPGA board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { systemPlan } from '../core/system-build.js';
import { normalizeSystem } from '../core/system-doc.js';
import { hostSystemRun } from '../core/system-host.js';
import { textBytes, uartFrames } from '../core/uart.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const VHDL = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity io is port (clk, rot_a, rot_b, rx : in std_logic; led : out std_logic_vector(7 downto 0)); end;
architecture rtl of io is
  signal a0, r0 : std_logic := '1';
  signal na, nr : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      a0 <= rot_a; r0 <= rx;
      if a0 = '0' and rot_a = '1' then na <= na + 1; end if;
      if r0 = '1' and rx = '0' then nr <= nr + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(nr & na);
end;`;
const PINS = { clk: 'C9', rot_a: 'K18', rot_b: 'G18', rx: 'R7', 'led<0>': 'F12', 'led<1>': 'E12', 'led<2>': 'E11', 'led<3>': 'F11', 'led<4>': 'C11', 'led<5>': 'D11', 'led<6>': 'E9', 'led<7>': 'F9' };
const PERIOD = 20000;
// the quadrature of a detent (the Board Emulator's, web/js/emulator-board.js turnKnob): clockwise A leads
const turn = (dir, a, b) => (dir > 0 ? [[0, 1], [0, 0], [1, 0], [1, 1]] : [[1, 0], [0, 0], [0, 1], [1, 1]])
  .flatMap(([va, vb], k) => [{ dt: (k + 1) * 1000 * PERIOD, pin: a, level: va }, { dt: (k + 1) * 1000 * PERIOD, pin: b, level: vb }]);
// the LEDs' counters (each LED fully on or off at the end of a window)
const counts = (leds) => { const v = leds.reduce((n, x, k) => n | (x > 0.5 ? 1 << k : 0), 0); return [v & 15, v >> 4]; };

async function host() {
  const design = designOf([{ path: 'io.vhd', lang: 'vhdl', role: 'design', text: VHDL }], 'io');
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'io', nodes: [{ id: 'fpga', kind: 'fpga', module: 'io', board: 's3e-starter', pins: PINS, interfaces: [] }], links: [] });
  const ports = { io: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) };
  const ins = { plan: systemPlan(sys, { ports }), netlists: { fpga: await netlistOf(design, { run: yosysNode }) }, firmware: {} };
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  port1.postMessage({ type: 'init', system: sys, inputs: ins, emulate: true });
  const ready = await next();
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  let id = 0, now = 0;
  const run = async (ps) => { port1.postMessage({ type: 'run', id: ++id, until: (now += ps) }); return next(); };
  // (the counters as they are now: a short window's LEDs, steady in it)
  const settled = async () => counts((await run(10 * PERIOD)).boards.fpga.leds);
  return { port: port1, ready, next, run, settled, send: (m) => port1.postMessage(m) };
}

test('#8051 phase 3c the host: a rotary encoder\'s turns and a line on RX in the run\'s time, queued; the power switch', async () => {
  const h = await host();
  try {
    const pin = (res) => h.ready.boards[0].inputs.find((x) => x.res === res);
    assert.deepEqual(['rot_a', 'rot_b', 'rs232_dce_rxd'].map((r) => pin(r)?.kind), ['rot', 'rot', 'rx']);
    const a = pin('rot_a').pin, b = pin('rot_b').pin, rx = pin('rs232_dce_rxd').pin;
    assert.deepEqual(await h.settled(), [0, 0], 'at rest: ROT_A and RX at 1');
    let s;
    // (two turns, the second queued after the first: two rising edges of ROT_A)
    h.send({ type: 'sequence', node: 'fpga', steps: turn(1, a, b) });
    h.send({ type: 'sequence', node: 'fpga', steps: turn(-1, a, b) });
    await h.run(4000 * PERIOD);
    assert.deepEqual(await h.settled(), [1, 0], 'the first turn only, so far');
    await h.run(4100 * PERIOD);
    assert.deepEqual(await h.settled(), [2, 0], 'the second after it');
    // (the line "A" and a CR at 115200 baud: as many falling edges as its frames have)
    const frames = uartFrames(textBytes('A\n'), 1e12 / 115200);
    let falls = 0, lv = 1;
    for (const f of frames) { if (lv === 1 && !f.level) falls++; lv = f.level ? 1 : 0; }
    h.send({ type: 'sequence', node: 'fpga', steps: frames.map((f) => ({ dt: f.dt, pin: rx, level: f.level ? 1 : 0 })) });
    await h.run(Math.ceil(frames.at(-1).dt / PERIOD) * PERIOD + 100 * PERIOD);
    assert.deepEqual(await h.settled(), [2, falls], `${falls} falling edges`);
    // (the power switch off: dark; on: started again, both counters 0)
    h.send({ type: 'power', id: 'p1', node: 'fpga', on: false });
    assert.deepEqual(await h.next(), { type: 'power', id: 'p1', node: 'fpga', on: false, restarted: false });
    s = await h.run(100 * PERIOD);
    assert.deepEqual([s.boards.fpga.off, s.boards.fpga.leds], [true, []]);
    h.send({ type: 'power', id: 'p2', node: 'fpga', on: true });
    assert.deepEqual(await h.next(), { type: 'power', id: 'p2', node: 'fpga', on: true, restarted: true });
    s = await h.run(100 * PERIOD);
    assert.equal(s.boards.fpga.off, undefined);
    assert.deepEqual(await h.settled(), [0, 0]);
    // (a turn after it counted from 0)
    h.send({ type: 'sequence', node: 'fpga', steps: turn(1, a, b) });
    await h.run(4100 * PERIOD);
    assert.deepEqual(await h.settled(), [1, 0]);
    // (refusals)
    h.send({ type: 'sequence', node: 'fpga', steps: [{ dt: 0, pin: 'led[0]', level: 1 }] });
    assert.deepEqual(await h.next(), { type: 'error', id: undefined, message: "'led[0]' is not an input of fpga's board" });
    h.send({ type: 'power', id: 'p3', node: 'nope', on: true });
    assert.deepEqual(await h.next(), { type: 'error', id: 'p3', message: "no FPGA board 'nope'" });
  } finally { h.port.close(); }
});
