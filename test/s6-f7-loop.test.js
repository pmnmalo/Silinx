// The Spartan-6's F7 multiplexers and nextpnr's timing (#11906, packages/silinx-fpga/src/fpga/s6/f7-loops.js): nextpnr's packer
// times an F7 from its whole slice, so logic from its output back to the slice's other half stopped Place & Route with
// "combinational loops"; such a design has Silinx's Map. Two multiplexers in a slice, one feeding the other by a LUT or by the select,
// built for the Nexys3 and the EDGE Spartan 6 and simulated as the netlist; one that feeds nothing there keeps nextpnr's packing.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { packS6 } from '../packages/silinx-fpga/src/fpga/s6/pack.js';
import { f7LoopS6 } from '../packages/silinx-fpga/src/fpga/s6/f7-loops.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

// an F7 multiplexer of two LUTs of s[base + 5 : base], the first's I0 given
const f7 = (name, i0, base, select) => `  wire ${name}, ${name}0, ${name}1;
  LUT6 #(.INIT(64'h6996966996696996)) l${name}0(.O(${name}0), .I0(${i0}), .I1(s[${base + 1}]), .I2(s[${base + 2}]), .I3(s[${base + 3}]), .I4(s[${base + 4}]), .I5(s[${base + 5}]));
  LUT6 #(.INIT(64'h8000000000000001)) l${name}1(.O(${name}1), .I0(s[${base}]), .I1(s[${base + 1}]), .I2(s[${base + 2}]), .I3(s[${base + 3}]), .I4(s[${base + 4}]), .I5(s[${base + 5}]));
  MUXF7 m${name}(.O(${name}), .I0(${name}0), .I1(${name}1), .S(${select}));`;
const top = (i0, select) => `module top(input clk, input d, output reg q);
  reg [31:0] s = 32'h5a5a1234; always @(posedge clk) s <= {s[30:0], d};
${f7('a', 's[0]', 0, 's[6]')}
${f7('b', i0, 7, select)}
  always @(posedge clk) q <= a ^ b;
endmodule
`;
const DESIGNS = { 'one feeding a LUT of the other': [top('a', 's[13]'), true], 'one the select of the other': [top('s[7]', 'a'), true], 'neither feeding the other': [top('s[7]', 's[13]'), false] };
let engine = null;
async function flow(part, clk, text, steps) {
  const store = {}, lines = [], [, device, pkg, speed] = /^(xc6slx\d+)([a-z]+\d+)(-\d)$/.exec(part);
  const r = await runOpenFlow({ top: 'top', part, device, pkg, speed, family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr', steps }, {
    log: l => lines.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text }], simSources: () => [], ucf: `NET "clk" LOC = "${clk}" | IOSTANDARD = LVCMOS33;\n`, ucfName: 'top.ucf',
    device: () => loadDeviceCache(part), bitDb: () => loadBitDbS6(part), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  return { ...r, store, lines, nl: readYosysJson(store['open/top.json'], { top: 'top' }) };
}

for (const [board, part, clk] of [['Nexys3', 'xc6slx16csg324-3', 'V10'], ['EDGE Spartan 6', 'xc6slx9tqg144-2', 'P84']]) for (const [name, [text, loop]] of Object.entries(DESIGNS)) {
  test(`#11906 two F7 multiplexers of a slice, ${name}, on the ${board}: routed, simulated as the netlist, no warning`, { timeout: 300000 }, async () => {
    const { ok, store, lines, nl } = await flow(part, clk, text, ['synth', 'translate', 'map', 'par', 'trce', 'bitgen']);
    assert.equal(ok, true, lines.join('\n'));   // (before: "Timing analysis failed due to combinational loops.")
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.equal(lines.filter(l => (loop ? /^Placed \d+ sites by nextpnr/ : /^Packed and placed \d+ sites by nextpnr/).test(l)).length, 1, lines.join('\n'));
    const d = compareS6(nl, parseXdl(store['open/routed.xdl']), { cycles: 100, starts: 10 });
    assert.equal(d && `${d.what} at cycle ${d.cycle} of start ${d.start}`, null);
  });
}

test('#11906 f7LoopS6: the way back by a bypass input too, and through two slices; none past a flip-flop, nor where no F7 leaves its slice', async () => {
  const { nl } = await flow('xc6slx16csg324-3', 'V10', DESIGNS['neither feeding the other'][0], ['synth', 'translate', 'map']), p = packS6(nl);
  const net = n => nl.cells.find(c => c.type === 'MUXF7' && c.name.endsWith(n)).pins.O, [s] = p.slices.filter(x => typeof x.f7.B === 'number');
  assert.equal(f7LoopS6(nl, p), false);
  const with_ = (pos, slices = p.slices) => f7LoopS6(nl, { ...p, slices: slices.map(x => (x === s ? { ...x, pos: Object.fromEntries(Object.entries(x.pos).map(([k, v]) => [k, { ...v, ...pos[k] }])) } : x)) });
  // a flip-flop's data on DX that is an F7's output of the slice, or a LUT's of it
  const a = net('ma'), b = net('mb'), xor = nl.cells.find(c => /^LUT/.test(c.type) && Object.values(c.pins).includes(a) && Object.values(c.pins).includes(b));
  assert.equal(with_({ D: { x: a } }), true);
  assert.equal(with_({ D: { x: xor.pins.O } }), true);
  // the flip-flop's output is no way back, and an F7 that does not leave by the multiplexed output has no such arc
  assert.equal(with_({ D: { x: nl.cells.find(c => c.pins.D === xor.pins.O).pins.Q } }), false);
  assert.equal(with_({ A: { mux: null }, C: { mux: null }, D: { x: xor.pins.O } }), false);
  // two slices, each multiplexer to the other's slice: a to the slice of b, and b to that of a
  const one = (f, x) => ({ ...s, f7: { A: f, B: null }, pos: { ...s.pos, C: { ...s.pos.C, o6: null, x }, D: { ...s.pos.D, o6: null, x: null } } });
  assert.equal(f7LoopS6(nl, { ...p, slices: [one(s.f7.A, nl.cells[s.f7.B].pins.O), one(s.f7.B, nl.cells[s.f7.A].pins.O)] }), true);
  assert.equal(f7LoopS6(nl, { ...p, slices: [one(s.f7.A, null), one(s.f7.B, nl.cells[s.f7.A].pins.O)] }), false);
});
