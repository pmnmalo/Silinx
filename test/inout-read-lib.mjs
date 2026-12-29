// The builds of test/inout-read-*.test.js (#11647): an inout port that its design only reads (given 'Z', or nothing) is its pin's input. Yosys took the
// constant Z for its value: what reads the pin was a constant, or had no driver, with no message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { routedModel } from '../core/flow-models-nextpnr.js';
import { Simulator } from '../core/simulator.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { primitiveSources } from '../core/unisim.js';
import { StepError } from '../packages/silinx-fpga/src/index.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { bitstreamOf, familyBuild } from './port-ranges-lib.mjs';

// the filter of a PS/2 clock, as the keyboard's receivers are written: its pin an inout given 'Z', or an input
export const FILTER = (mode, z) => ({ lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk : in std_logic; ps2c : ${mode} std_logic; y : out std_logic); end;
architecture r of top is signal f : std_logic_vector(3 downto 0); begin
${z}  process (clk) begin
    if rising_edge(clk) then
      f <= ps2c & f(3 downto 1);
      if f = "1111" then y <= '1'; elsif f = "0000" then y <= '0'; end if;
    end if;
  end process;
end;
` });
// a register, no logic: a bus in a module below, all of it Z
export const BUS = (mode, z) => ({ lang: 'verilog', text: `module sub(input clk, ${mode} [1:0] p, output reg q);
${z}  always @(posedge clk) q <= p[1];
endmodule
module top(input clk, ${mode} [1:0] d, output y);
  sub u(.clk(clk), .p(d), .q(y));
endmodule
` });
// one bit of a bus read, the other driven when clk is 1
export const HALF = { lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk : in std_logic; d : inout std_logic_vector(1 downto 0); y : out std_logic); end;
architecture r of top is begin
  d(0) <= 'Z';
  d(1) <= '0' when clk = '1' else 'Z';
  y <= d(0);
end;
` };

/** The input pins that a netlist's output y comes from, through its cells: ['d[0]'], 'nothing' for a bit with no driver. */
export function readBy(json, out = 'y') {
  const m = JSON.parse(typeof json === 'string' ? json : new TextDecoder().decode(json)).modules.top, from = new Map(), pins = new Map(), seen = new Set(), found = new Set();
  for (const [n, p] of Object.entries(m.ports)) if (p.direction !== 'output') p.bits.forEach((b, i) => pins.set(b, p.bits.length > 1 ? `${n}[${i}]` : n));
  for (const c of Object.values(m.cells)) for (const [p, bits] of Object.entries(c.connections)) if (c.port_directions[p] === 'output' && c.type !== '$_TBUF_') for (const b of bits) from.set(b, c);
  const walk = b => {
    if (seen.has(b)) return;
    seen.add(b);
    if (typeof b === 'string') return;
    if (pins.has(b)) { found.add(pins.get(b)); return; }
    const c = from.get(b);
    if (!c) { found.add('nothing'); return; }
    for (const [p, bits] of Object.entries(c.connections)) if (c.port_directions[p] !== 'output') bits.forEach(walk);
  };
  m.ports[out].bits.forEach(walk);
  return [...found].sort();
}

/** The test of a family: rangesTest's description of it; half: false, a family with no output with an enable. */
export function readOnlyTest(name, { pins: [c, d0, y, d1], half = true, header = 0, ...family }) {
  const build = familyBuild(family);
  test(`${name}: an inout port given Z is its pin's input, the bitstream that of an in port, no warning`, { timeout: 600000 }, async () => {
    const one = p => [['clk', c], [p, d0], ['y', y]], two = [['clk', c], ['d[0]', d0], ['d[1]', d1], ['y', y]];
    for (const [k, design, z, places] of [['ps2c', FILTER, "  ps2c <= 'Z';\n", one('ps2c')], ['the bus of a module below', BUS, "  assign p = 2'bzz;\n", two]]) {
      const lang = design === BUS, input = await build(design(lang ? 'input' : 'in', ''), places), files = await build(design('inout', z), places);
      assert.deepEqual(readBy(files['open/top.json']), lang ? ['clk', 'd[1]'] : ['clk', 'ps2c'], k);
      assert.ok(bitstreamOf(files, header) === bitstreamOf(input, header), `${k}: not the bitstream of an in port`);
    }
  });
  if (half) test(`${name}: a bit of an inout bus given Z, beside one that is driven, is read from its pin, no warning`, { timeout: 600000 }, async () => {
    const files = await build(HALF, [['clk', c], ['d[0]', d0], ['d[1]', d1], ['y', y]]);
    assert.deepEqual(readBy(files['open/top.json']), ['d[0]']);
    assert.ok(bitstreamOf(files, header).length > 100);
  });
}

/** The routed design of HALF (placed with no constraints) as its simulation model: d(0) read from its pin and never driven, d(1) driven when clk is 1. */
export function routedReadTest(name, { backend, spec, nextpnr }) {
  test(`${name}: the post-place & route model reads the pin of that bit and leaves it off`, { timeout: 600000 }, async () => {
    const fe = flowFrontEnd([{ path: 'top.vhd', ...HALF }], 'top');
    const r = await backend.synth(fe.input(), { run: yosysNode }), text = r.files['top.json'];
    const ctx = { io: { nextpnr, read: () => null, write: n => n }, spec, log: () => {}, report: { files: {} }, top: 'top', ms: () => '', now: () => 0, constraints: () => null,
      netlistText: () => text, readNetlist: () => {}, util: (n, used, total) => ({ name: n, used, total, percent: 0 }), StepError };
    const routed = await backend.mount(ctx).placeRouteNetlist(text, 'top');
    const net = { path: 'top_routed.v', lang: 'verilog', text: await routedModel(routed, { family: spec.family, run: yosysNode, name: 'top' }) };
    const tb = { path: 'tb.v', lang: 'verilog', text: `module tb;
  reg clk = 1; reg [1:0] x = 2'bz0; wire [1:0] d; wire y;
  assign d = x;
  top u (.clk(clk), .d(d), .y(y));
  initial begin
    #50 $display("%b", d); x = 2'bz1; #50 $display("%b %b", d, y); x = 2'bz0; #50 $display("%b %b", d, y);
    clk = 0; x = 2'bzz; #50 $display("%b", d); x = 2'b11; #50 $display("%b %b", d, y);
  end
endmodule
` };
    const lib = compile([...primitiveSources([net, tb]), net, tb]), design = elaborate(lib, 'tb'), s = new Simulator(design);
    assert.deepEqual([...lib.errors, ...design.diags].map(x => x.message), []);
    s.run(1e6);
    assert.deepEqual(s.log.map(e => e.text), ['00', '01 1', '00 0', 'zz', '11 1']);
  });
}
