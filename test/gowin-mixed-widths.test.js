// The GW5A's block RAMs written in 32 or 36 bits and read in fewer (#10630, packages/silinx-fpga/src/gowin-mixed-widths.js), which
// nextpnr's packer refuses: divided into two in the netlist given to it, placed and routed on the Tang Primer 25K, and the routed design
// held to the source in simulation. No real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinMixedWidths } from '../packages/silinx-fpga/src/gowin-mixed-widths.js';
import { route, same, count } from './gowin-ram-lib.mjs';

const K25 = { device: 'gw5a-25a', pkg: 'mg121', speed: '-1' }, PINS = { clk: 'E2', en: 'F5', we: 'G7', s: 'J5', q: 'G11' };
const INPUTS = { en: 'x[8] | x[9]', we: 'x[3]', s: 'x[2]' };
// a memory of 512 words of `w` bits, 16 of them used, with first contents, read in `b` bits (at the word's part the address's low bits
// give), its output registered again (`reg`); the word read is turned a bit at a time, so that a bit out of its place is seen
const memory = (w, b, reg) => { const n = w / b, l = Math.log2(n), size = 512 * n; return `module t(input clk, en, we, s, output reg q = 0);
  reg [40:0] r = 41'h15A3C715A3C; reg [5:0] n = 0; reg [${b - 1}:0] m [0:${size - 1}], o = 0, p = 0; integer i;
  initial for (i = 0; i < ${size}; i = i + 1) m[i] = (i * 40'h9E3779B1) >> 7;
  always @(posedge clk) begin r <= {r[39:0], r[40] ^ r[37] ^ s}; n <= n == ${b - 1} ? 0 : n + 1; q <= ${reg ? 'p' : 'o'}[n] ^ r[0]; end
  always @(posedge clk) begin if (we) for (i = 0; i < ${n}; i = i + 1) m[{r[4:1], i[${l - 1}:0]}] <= r[4 + i*${b} +: ${b}]; if (en) o <= m[r[${12 + 4 + l - 1}:12]]; if (en) p <= o; end
endmodule
`; };

for (const [w, b, reg] of [[32, 1], [32, 2], [32, 4], [32, 16], [36, 9], [36, 18], [32, 4, true], [36, 9, true]]) {
  test(`#10630 a memory written in ${w} bits and read in ${b}${reg ? ', its output registered' : ''}, on the Tang Primer 25K: two RAMs, no warning, the source's behaviour`, async () => {
    const text = memory(w, b, reg), { r, log, files, own, given } = await route(text, PINS, K25);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.equal(count(own, /^SDP(B|X9B)$/), 1);
    assert.equal(count(given, /^SDP(B|X9B)$/), 2);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.equal(count(files['open/routed.json'], /^SDP$/), 2);
    assert.deepEqual(await same(text, files['open/routed.json'], INPUTS, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

test('#10630 the package pinned still refuses them (when it does not, gowin-mixed-widths.js goes)', async () => {
  const { r, own, again } = await route(memory(32, 4), PINS, K25), lines = [];
  assert.ok(r.ok, r.error);
  await again(own, l => lines.push(l)).catch(() => {});
  assert.ok(lines.some(l => /different bit widths has not yet been implemented/.test(l)), lines.slice(-3).join('\n'));
});

const bin = n => n.toString(2).padStart(32, '0'), nets = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const ram = (type, a, b, more = {}) => JSON.stringify({ modules: { t: { ports: { q: { direction: 'output', bits: nets(200, 32) } }, cells: { ram: { type, parameters: { BIT_WIDTH_0: bin(a), BIT_WIDTH_1: bin(b), READ_MODE: '1' }, port_directions: { DO: 'output' },
  connections: { CLKB: [2], CEB: [3], OCE: [4], ADA: nets(10, 14), ADB: nets(30, 14), BLKSELB: ['0', '0', '0'], DI: nets(100, 32), DO: nets(200, 32), ...more } } } } } });
test('#10630 the netlist: the halves of the word written, the address\'s bit 4 kept twice with the output register; the other RAMs and chips as they are', () => {
  const c = JSON.parse(gowinMixedWidths(ram('SDPB', 32, 2), 'GW5A-25A')).modules.t.cells, [a, b] = [c.ram, c.ram_AUX].map(x => x.connections);
  assert.deepEqual([c.ram, c.ram_AUX].map(x => [x.parameters.BIT_WIDTH_0, x.parameters.BIT_WIDTH_1]), [[bin(16), bin(2)], [bin(16), bin(2)]]);
  assert.deepEqual([a.ADA.slice(0, 6), b.ADA.slice(0, 6)], [[10, 11, '0', '0', '0', 15], [12, 13, '0', '0', '1', 15]]);
  assert.deepEqual([a.ADB.slice(3, 6), b.ADB.slice(3, 6)], [[33, '0', 35], [33, '1', 35]]);
  assert.deepEqual([a.DI, b.DI], [nets(100, 16), nets(116, 16)]);
  const [one, two] = [c.ram_half_CEB.connections, c.ram_half_OCE.connections];
  assert.deepEqual([one.D, one.CE, two.D, two.CE], [[34], [3], one.Q, [4]]);
  assert.deepEqual(c.ram_half_lut$1.connections, { I0: [a.DO[1]], I1: [b.DO[1]], I2: two.Q, F: [201] });
  assert.equal(Object.keys(c).filter(n => /lut/.test(n)).length, 2);
  for (const [t, w, r, family] of [['SDPB', 32, 32, 'GW5A-25A'], ['SDPB', 16, 2, 'GW5A-25A'], ['SDPB', 8, 32, 'GW5A-25A'], ['DPB', 32, 2, 'GW5A-25A'], ['SDPB', 32, 2, 'GW1N-9C']]) assert.equal(gowinMixedWidths(ram(t, w, r), family), ram(t, w, r), `${t} ${w} ${r} ${family}`);
});

test('#10630 a read port selected by signals: an error that names the memory and says what to do', async () => {
  const text = `module t(input clk, en, we, s, output reg q = 0); reg [40:0] r = 5; always @(posedge clk) r <= {r[39:0], r[40] ^ s}; wire [31:0] d; always @(posedge clk) q <= ^d[3:0];
  SDPB #(.BIT_WIDTH_0(32), .BIT_WIDTH_1(4), .READ_MODE(1'b0), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CEA(we), .CLKB(clk), .CEB(en), .OCE(1'b1), .BLKSELA(3'b0), .BLKSELB({2'b0, r[30]}),
    .ADA({r[8:0], 5'b01111}), .ADB({r[20:9], 2'b0}), .DI(r[31:0]), .DO(d));
endmodule
`;
  const { r, log } = await route(text, PINS, K25);
  assert.equal(r.ok, false);
  assert.deepEqual(log.slice(log.findIndex(l => /^ERROR/.test(l))), ["ERROR:Silinx - the memory 'ram' is written in 32 bits and read in 4 with signals on its BLKSELB: this device's block RAMs do not do it",
    'Read it in 32 bits and choose the part of the word in the logic, or give its BLKSELB constants.', '=== SILINX FAILED par (exit 1) ===']);
});
