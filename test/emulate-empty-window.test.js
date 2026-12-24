// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a board shows after a window with no clock cycle in it (#10301: every LED dark): an empty window (the page's frame
// after a dropped backlog), one shorter than a clock's period (the clock slowed to 1 Hz or 10 Hz: most frames). On a Basys2
// through the bench's host (core/bench-host.js), on both engines: a LED always lit, a counter on the others, a display
// of four digits scanned one a cycle. A LED at its level now; a digit shown stays shown. And by core/emulate.js alone: a LED
// lit at 0, a digit of its own (HEX0), a display's digits, an unknown bit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemInputs } from '../core/bench-run.js';
import { hostSystemRun } from '../core/bench-host.js';
import { boardOutputs, boardOutputsFromCounts, outputWatch } from '../core/emulate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const SHOW = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity show is port (mclk : in std_logic; led : out std_logic_vector(7 downto 0);
  seg : out std_logic_vector(6 downto 0); an : out std_logic_vector(3 downto 0)); end;
architecture rtl of show is
  signal cnt : unsigned(6 downto 0) := (others => '0');
begin
  process (mclk) begin if rising_edge(mclk) then cnt <= cnt + 1; end if; end process;
  led <= '1' & std_logic_vector(cnt);
  with cnt(1 downto 0) select an <= "1110" when "00", "1101" when "01", "1011" when "10", "0111" when others;
  with cnt(1 downto 0) select seg <= "1111001" when "00", "0100100" when "01", "0110000" when "10", "0011001" when others;
end;`;
const bus = (name, pins) => Object.fromEntries(pins.map((p, k) => [`${name}<${k}>`, p]));
const PINS = { mclk: 'B8', ...bus('led', ['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1']),
  ...bus('seg', ['L14', 'H12', 'N14', 'N11', 'P12', 'L13', 'M12']), ...bus('an', ['F12', 'J12', 'M13', 'K14']) };
const PERIOD = 20000;   // (the Basys2's 50 MHz, ps)
const SOURCES = [{ path: 'show.vhd', lang: 'vhdl', role: 'design', text: SHOW }];
// 1, 2, 3, 4, their segments a to g
const DIGITS = ['0110000', '1101101', '1111001', '0110011'];
const shown = (b) => Array.from({ length: 4 }, (_, k) => (b.digits[k] ? b.digits[k].seg.join('') : null));
const count = (b) => b.leds.slice(0, 7).reduce((n, v, k) => n | (v > 0.5 ? 1 << k : 0), 0);

async function host(engine) {
  const design = designOf(SOURCES, 'show');
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'w', nodes: [{ id: 'fpga', kind: 'fpga', module: 'show', board: 'basys2', pins: PINS, interfaces: [] }], links: [] });
  const ins = await systemInputs(sys, { ports: { show: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) },
    netlist: () => netlistOf(design, { run: yosysNode }), firmware: () => '', engines: { fpga: engine }, rtl: () => ({ sources: SOURCES, top: 'show' }) });
  assert.equal(ins.error, undefined);
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const ask = (m) => new Promise((ok) => { port1.onmessage = (e) => ok(e.data); port1.postMessage(m); });
  const ready = await ask({ type: 'init', system: ins.system, inputs: ins, emulate: true });
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  return { close: () => port1.close(), run: async (until) => {
    const s = await ask({ type: 'run', id: 1, until });
    assert.equal(s.type, 'state', JSON.stringify(s));
    assert.deepEqual([s.report.warnings ?? [], s.report.errors ?? []], [[], []], 'no warnings');
    return s.boards.fpga;
  } };
}

for (const engine of ['compiled', 'event']) {
  test(`#10301 the ${engine} engine: the LEDs and the digits in an empty window, and in one shorter than a clock period`, async () => {
    const h = await host(engine);
    try {
      assert.equal((await h.run(0)).leds[7], 1, 'at the start');
      const at = 100 * PERIOD + PERIOD / 4;
      const before = await h.run(at);
      assert.deepEqual(shown(before), DIGITS, 'the four digits, scanned');
      const empty = await h.run(at);
      assert.equal(empty.leds[7], 1, 'an empty window');
      assert.ok(empty.leds.every((v) => v === 0 || v === 1), 'each LED at its level');
      assert.deepEqual(shown(empty), DIGITS, 'the digits as they were');
      const short = await h.run(at + 1000);
      assert.deepEqual([short.leds, shown(short)], [empty.leds, DIGITS], 'a window with no edge');
      const n = count(short);
      assert.ok(n >= 99 && n <= 101, `the counter now: ${n}`);
    } finally { h.close(); }
  });

  for (const hz of [1, 10]) test(`#10301 the ${engine} engine, its clock slowed to ${hz} Hz, 60 frames a second: the LED lit in every frame, the counter and the digits steady between two edges`, async () => {
    const h = await host(engine);
    try {
      const frame = PERIOD * hz / 60, frames = Math.ceil(5.5 * 60 / hz);
      const counts = [];
      let one = null;
      for (let k = 1; k <= frames; k++) {
        const t = Math.round(k * frame), b = await h.run(t);
        assert.equal(b.leds[7], 1, `frame ${k}`);
        one = shown(b);
        // (in the frame an edge falls in, a LED that changes is between its two levels: counted from the next one)
        const edges = Math.floor(t / PERIOD), fell = edges > Math.floor(Math.round((k - 1) * frame) / PERIOD), n = count(b);
        if (engine === 'compiled') {
          if (!fell) assert.equal(n, edges, `frame ${k}: the edges so far`);
          // (the digit of the count shown, those the scan showed before it kept)
          assert.deepEqual(one, DIGITS.map((d, i) => (i <= edges ? d : null)), `frame ${k}`);
          if (fell) continue;
        }
        if (counts.at(-1) !== n) counts.push(n);
      }
      assert.deepEqual(counts, counts.map((_, i) => i), 'one count after another');
      assert.ok(counts.length >= 5, `${counts.length} counts`);
      assert.deepEqual(one, DIGITS, 'the four digits after a scan');
    } finally { h.close(); }
  });
}

test('#10301 a window with nothing counted: a LED lit at 0, HEX0, a display\'s digits, an unknown bit; the same by both ways to measure', () => {
  const bit = (kind, idx, v, { name = kind, activeLow = false, x = 0n } = {}) => ({ kind, dir: 'out', idx, pos: 0, res: { name, extra: { activeLow } }, sig: { val: { v: BigInt(v), x } } });
  const bits = [bit('led', 0, 1), bit('led', 1, 0), bit('led', 2, 0, { activeLow: true }), bit('led', 3, 1, { activeLow: true }), bit('led', 4, 0, { x: 1n }),
    ...[0, 0, 1, 1, 1, 1, 1, 0].map((v, k) => bit('hex', k, v, { name: 'hex0', activeLow: true }))];
  const wiring = { bits }, now = (b) => (b.sig.val.x ? null : Number(b.sig.val.v));
  const want = { leds: [1, 0, 1, 0, 0], digits: [{ seg: [1, 1, 0, 0, 0, 0, 0], dp: 1 }] };
  const a = boardOutputs(wiring, 500, 500), b = boardOutputsFromCounts(wiring, outputWatch(wiring), [], 20000, 500, 800, null, 0, now);
  for (const o of [a, b]) assert.deepEqual({ leds: o.leds, digits: o.digits }, want);

  // (a display: the digit whose anode is on by its segments now, the others as they were, none lit twice since)
  const disp = { bits: [bit('an', 0, 1), bit('an', 1, 0), ...[1, 1, 0, 0, 0, 0, 0].map((v, k) => bit('seg', k, v))] };
  const was = { seg: [0, 0, 0, 0, 0, 0, 1], dp: 0 }, lit = [{ last: 500, gap: 10, snap: [1, 1], on: true }, { last: 500, gap: 10, snap: [1, 1], on: true }];
  const prev = { digits: [was, was], lit, episodes: [1, 1] };
  for (const o of [boardOutputs(disp, 500, 500, prev), boardOutputsFromCounts(disp, outputWatch(disp), [], 20000, 500, 800, prev, 0, now)]) {
    assert.deepEqual(o.digits, [{ seg: [1, 1, 0, 0, 0, 0, 0], dp: 0 }, was]);
  }
});
