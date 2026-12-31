// The Gowin's LUTs of one to three inputs given to nextpnr as LUT4s (#12073, packages/silinx-fpga/src/gowin-lut-timing.js): the paths through
// them are timed, on each family; the added inputs take no routing and no other LUT; those of a carry chain, a wide multiplexer and a LUT RAM
// stay with it; the routed design is held to its source in simulation. The periods are nextpnr's: no real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinTimedLuts } from '../packages/silinx-fpga/src/gowin-lut-timing.js';
import { route, same, count } from './gowin-ram-lib.mjs';

const on = (device, pkg, speed, clk, sin, q) => ({ dev: { device, pkg, speed }, pins: { clk, sin, q } });
const BOARDS = { 'Tang Nano 9K': on('gw1nr-9c', 'qn88', '-6', 52, 25, 41), 'Tang Nano 20K': on('gw2ar-18c', 'qn88', '-8', 4, 25, 31),
  'Tang Primer 20K': on('gw2a-18c', 'pg256', '-8', 'H11', 'T3', 'C13'), 'Tang Primer 25K': on('gw5a-25a', 'mg121', '-1', 'E2', 'F5', 'G11'),
  'Tang Nano 4K': on('gw1nsr-4c', 'qn48', '-6', 45, 19, 10), 'Tang Nano 1K': on('gw1nz-1', 'qn48', '-6', 47, 13, 10) };
const SMALL = /^LUT[1-3]$/, LUTS = /^LUT[1-4]$/;
// (a routed design's LUTs but those nextpnr adds after the placement for a flip-flop with none before it, as many as the places ask for)
const luts = json => Object.values(JSON.parse(text(json)).modules).flatMap(m => Object.entries(m.cells || {})).filter(([name, c]) => LUTS.test(c.type) && !/_passthrough_lut\$$/.test(name)).map(([, c]) => c);
const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
const clocks = report => Object.values(JSON.parse(text(report)).fmax || {}).map(f => f.achieved);

// a register whose every path goes through a LUT of three inputs or fewer (the issue's design, its registers starting at 1 and 0)
const SHIFT_ADD = `module t(input clk, sin, output reg q = 0);
  reg [31:0] a = 32'h1, b = 0;
  always @(posedge clk) begin a <= {a[30:0], a[31] ^ a[21] ^ sin}; b <= sin ? a + b : {b[30:0], 1'b0}; q <= b[31]; end
endmodule
`;

for (const [board, B] of Object.entries(BOARDS)) {
  test(`#12073 a sum chosen by a LUT3, on the ${board}: its clock timed, no LUT added, no input of theirs routed, no warning, the source's behaviour`, { timeout: 300000 }, async () => {
    const { r, log, files, own, again } = await route(SHIFT_ADD, B.pins, B.dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.ok(count(own, SMALL) >= 32, 'the design has small LUTs');
    const was = await again(own), now = files['open/routed.json'];
    const [{ achieved }, ...more] = r.report.par.fmax, before = clocks(was['report.json']);
    assert.deepEqual(more, []);
    // (the pinned package still has the fault: from Yosys's own netlist no clock is timed, or only the path from b[31] to q, where no LUT
    // is; when the sum's is, nextpnr is corrected and gowin-lut-timing.js goes)
    assert.ok(before.every(f => f > 2 * achieved), `${before} MHz without the correction, ${achieved} MHz with it`);
    assert.ok(achieved > 27 && achieved < 500, `${achieved} MHz`);
    assert.equal(count(now, SMALL), 0);
    assert.equal(luts(now).length, luts(was['routed.json']).length);
    const inputs = json => luts(json).reduce((n, c) => n + [0, 1, 2, 3].filter(i => c.connections[`I${i}`]?.length).length, 0);
    assert.equal(inputs(now), inputs(was['routed.json']));
    assert.deepEqual(await same(SHIFT_ADD, now, { sin: 'x[3]' }, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

const WITH = {
  'a carry chain of LUTs\' outputs, with a carry in': [`module t(input clk, sin, output reg q = 0);
  reg [15:0] a = 16'h5A3C, b = 16'h1234, s = 0;
  always @(posedge clk) begin a <= {a[14:0], a[15] ^ a[13] ^ sin}; b <= {b[14:0], b[15] ^ a[2]}; s <= (a ^ {16{b[3]}}) + (b & {16{a[1]}}) + sin; q <= ^s; end
endmodule
`, /^ALU$/],
  'a wide multiplexer of LUTs of two inputs': [`module t(input clk, sin, output reg q = 0);
  reg [15:0] a = 16'h5A3C; wire [1:0] f; wire o;
  always @(posedge clk) begin a <= {a[14:0], a[15] ^ a[13] ^ sin}; q <= o; end
  LUT2 #(.INIT(4'b0110)) l0 (.I0(a[1]), .I1(a[4]), .F(f[0]));
  LUT3 #(.INIT(8'b11100010)) l1 (.I0(a[2]), .I1(a[7]), .I2(a[9]), .F(f[1]));
  MUX2_LUT5 m (.I0(f[0]), .I1(f[1]), .S0(a[11]), .O(o));
endmodule
`, /^MUX2_LUT5$/],
  'a LUT RAM': [`module t(input clk, sin, output reg q = 0);
  reg [15:0] a = 16'h5A3C; reg [3:0] m [0:15], d = 0; integer i;
  initial for (i = 0; i < 16; i = i + 1) m[i] = i;
  always @(posedge clk) begin a <= {a[14:0], a[15] ^ a[13] ^ sin}; if (a[5] & sin) m[a[3:0]] <= a[9:6]; d <= m[a[13:10] ^ {4{sin}}]; q <= ^d; end
endmodule
`, /^RAM16S/],
};
for (const [what, [source, cell]] of Object.entries(WITH)) {
  test(`#12073 ${what}, on the Tang Nano 9K: as many of its cells and LUTs as before, no warning, the source's behaviour`, { timeout: 300000 }, async () => {
    const { dev, pins } = BOARDS['Tang Nano 9K'], { r, log, files, own, again } = await route(source, pins, dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const was = (await again(own))['routed.json'], now = files['open/routed.json'];
    assert.ok(count(own, SMALL) > 0 && count(now, cell) > 0, 'the design has both');
    assert.deepEqual([count(now, cell), luts(now).length, count(now, SMALL)], [count(was, cell), luts(was).length, 0]);
    assert.deepEqual(await same(source, now, { sin: 'x[3]' }, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

const netlist = made => JSON.stringify({ modules: { t: { ports: {}, cells: made } } });
const lut = (n, INIT, extra = {}) => ({ hide_name: 0, type: `LUT${n}`, parameters: { INIT }, attributes: { src: 't.v:3' }, port_directions: { F: 'output' },
  connections: { F: [20], ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`I${i}`, [i + 2]])) }, ...extra });

test('#12073 the netlist: a LUT of one to three inputs is the LUT4 of the same function whatever its added inputs are, those at 0; its name, place and other connections kept', () => {
  for (let n = 1; n <= 3; n++) {
    const size = 1 << n;
    for (let v = 0; v < 1 << size; v++) {
      const init = v.toString(2).padStart(size, '0'), c = JSON.parse(gowinTimedLuts(netlist({ u: lut(n, init) }))).modules.t.cells.u;
      assert.equal(c.type, 'LUT4');
      assert.equal(c.parameters.INIT.length, 16);
      for (let a = 0; a < 16; a++) assert.equal(c.parameters.INIT[15 - a], init[size - 1 - (a % size)], `LUT${n} ${init}, inputs ${a}`);
      assert.deepEqual(c.connections, { F: [20], I0: [2], I1: n > 1 ? [3] : ['0'], I2: n > 2 ? [4] : ['0'], I3: ['0'] });
      assert.deepEqual(c.attributes, { src: 't.v:3' });
    }
  }
  // (a string of bits longer than the LUT's contents: their low bits)
  assert.equal(JSON.parse(gowinTimedLuts(netlist({ u: lut(1, '00000000000000000000000000000001') }))).modules.t.cells.u.parameters.INIT, '0101010101010101');
});

test('#12073 the other cells are given as they are; a netlist with no small LUT is the same text', () => {
  const others = { l4: lut(4, '0110100110010110'), alu: { type: 'ALU', parameters: { ALU_MODE: '0' }, connections: { I0: [2], I1: [3], CIN: ['0'], SUM: [9] } },
    ram: { type: 'RAM16SDP4', parameters: { INIT_0: '1' }, connections: { DO: [5] } }, mux: { type: 'MUX2_LUT5', connections: { I0: [2], I1: [3], S0: [4], O: [6] } } };
  assert.equal(gowinTimedLuts(netlist(others)), netlist(others));
  const both = JSON.parse(gowinTimedLuts(netlist({ ...others, u: lut(2, '1000') }))).modules.t.cells;
  assert.equal(both.u.type, 'LUT4');
  assert.deepEqual({ ...both, u: undefined }, { ...others, u: undefined });
  // (contents that are no string of bits: nextpnr's to say)
  for (const bad of ['10x0', undefined, 6]) assert.equal(gowinTimedLuts(netlist({ u: lut(2, bad) })), netlist({ u: lut(2, bad) }));
});
