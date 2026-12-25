// The write data of the Gowin's block RAMs written and read in different widths (#10597, packages/silinx-fpga/src/gowin-write-data.js):
// for each pair of widths, the pin each bit of the word written is on in the routed design, read back by its net's name, against the
// chip's own order (bytes of 9 pins, a port of 16 or 32 bits passing over the ninth), and the routed design held to the source in
// simulation. No real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinWriteData } from '../packages/silinx-fpga/src/gowin-write-data.js';
import { route, same } from './gowin-ram-lib.mjs';

const N9 = { dev: { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, pins: { clk: 52, en: 25, we: 26, s: 28, q: 41 } };
const K25 = { dev: { device: 'gw5a-25a', pkg: 'mg121', speed: '-1' }, pins: { clk: 'E2', en: 'F5', we: 'G7', s: 'J5', q: 'G11' } };
const INPUTS = { en: 'x[8] | x[9]', we: 'x[3]', s: 'x[2]' };
// the word written in a register of its own, w, and the word read turned by the clocks counted, a bit at a time
const design = body => `module t(input clk, en, we, s, output reg q = 0);
  reg [40:0] r = 41'h15A3C715A3C; reg [4:0] n = 0; (* keep *) reg [31:0] w = 0; reg [31:0] d;
  always @(posedge clk) begin r <= {r[39:0], r[40] ^ r[37] ^ s}; w <= r[40:9]; n <= n + 1; q <= d[n]; end
  ${body}
endmodule
`;
const LOW = { 1: 0, 2: 1, 4: 2, 8: 3, 16: 4, 32: 5 };
// an address of the RAM's first 64 bytes: the bits below the word's at its byte enables where it writes, else 0
const ad = (width, from, writes) => { const low = LOW[width], n = 9 - low; return `{5'b0, r[${from + n - 1}:${from}]${low ? `, ${low}'b${writes && low > 3 ? (low === 5 ? '01111' : '0011') : '0'.repeat(low)}` : ''}}`; };
const instance = (a, b) => design(`wire [31:0] o; always @* d = {${32 / b}{o[${b - 1}:0]}} ^ {32{r[0]}};
  SDPB #(.BIT_WIDTH_0(${a}), .BIT_WIDTH_1(${b}), .READ_MODE(1'b0), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CEA(we), .RESETA(1'b0), .CLKB(clk), .CEB(en), .OCE(1'b1),
    .RESETB(1'b0), .BLKSELA(3'b0), .BLKSELB(3'b0), .ADA(${ad(a, 1, true)}), .ADB(${ad(b, 12, false)}), .DI(${a === 32 ? 'w' : `{${32 - a}'b0, w[${a - 1}:0]}`}), .DO(o));`);
// a memory written in 32 bits and read in b, as Yosys infers it
const inferred = b => design(`reg [${b - 1}:0] m [0:${16384 / b - 1}], o = 0; integer i; initial for (i = 0; i < ${16384 / b}; i = i + 1) m[i] = 0;
  always @(posedge clk) begin if (we) for (i = 0; i < ${32 / b}; i = i + 1) m[{r[3:1], i[${Math.log2(32 / b) - 1}:0]}] <= w[i*${b} +: ${b}]; if (en) o <= m[r[${12 + 2 + Math.log2(32 / b)}:12]]; end
  always @* d = {${32 / b}{o}} ^ {32{r[0]}};`);

// the bit of the word written on each DI pin of the routed RAM, pin -> bit, by the net's name in Yosys's own netlist
const read = json => Object.values(JSON.parse(typeof json === 'string' ? json : new TextDecoder().decode(json)).modules).find(m => Object.values(m.cells || {}).some(c => /^SDP/.test(c.type)));
function written(routed, own, width) {
  const names = m => { const by = new Map(); for (const [k, { bits }] of Object.entries(m.netnames)) bits.forEach((b, i) => by.set(b, [...(by.get(b) || []), bits.length > 1 ? `${k}[${i}]` : k])); return b => by.get(b) || []; };
  const ram = m => { const all = Object.values(m.cells).filter(c => /^SDP/.test(c.type)); assert.equal(all.length, 1); return all[0].connections; };
  const o = read(own), r = read(routed), nameO = names(o), nameR = names(r), bit = new Map(ram(o).DI.slice(0, width).flatMap((b, i) => nameO(b).map(n => [n, i])));
  return Object.fromEntries(Object.entries(ram(r)).flatMap(([p, b]) => { const n = /^DI\d+$/.test(p) && nameR(b[0]).find(x => bit.has(x)); return n ? [[Number(p.slice(2)), bit.get(n)]] : []; }));
}
const chip = width => Object.fromEntries(Array.from({ length: width }, (_, i) => [i + (width > 8 ? i >> 3 : 0), i]));

const cases = [];
for (const a of [8, 16, 32]) for (const b of [1, 2, 4, 8, 16, 32]) cases.push([`an SDPB written in ${a} bits and read in ${b}`, instance(a, b), a, N9]);
for (const b of [1, 2, 4]) cases.push([`an inferred memory written in 32 bits and read in ${b}`, inferred(b), 32, N9]);
// (the GW5A's SDPB has other reset pins, left open here; nextpnr refuses one of 32 bits read in another width there, with an error)
cases.push(['an SDPB written in 16 bits and read in 8, on the Tang Primer 25K', instance(16, 8).replace(/\.RESET[AB]\(1'b0\), /g, ''), 16, K25]);
for (const [what, text, width, B] of cases) {
  test(`#10597 ${what}: every bit written on its pin in the routed design, no warning, the source's behaviour`, async () => {
    const { r, log, files, own } = await route(text, B.pins, B.dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.deepEqual(written(files['open/routed.json'], own, width), chip(width));
    assert.deepEqual(await same(text, files['open/routed.json'], INPUTS, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

test('#10597 the package pinned still has the fault: from Yosys\'s own netlist bit 8 is on pin 8 (on pin 9: nextpnr is corrected, and gowin-write-data.js goes)', async () => {
  const { r, own, again } = await route(inferred(4), N9.pins, N9.dev);
  assert.ok(r.ok, r.error);
  const pins = written((await again(own))['routed.json'], own, 32);
  assert.deepEqual([pins[8], pins[9]], [8, 9]);
});

const bin = n => n.toString(2).padStart(32, '0');
const ram = (type, a, b) => JSON.stringify({ modules: { t: { cells: { ram: { type, parameters: { ...(a && { BIT_WIDTH_0: bin(a) }), ...(b && { BIT_WIDTH_1: bin(b) }) }, connections: { DI: Array.from({ length: 32 }, (_, i) => 100 + i), DO: [2] } } } } } });
test('#10597 the netlist: the ninth bit of each byte open, nothing else; the other widths, kinds and netlists given as they are', () => {
  const want = JSON.parse(ram('SDPB', 32, 4));
  want.modules.t.cells.ram.connections.DI = [0, 8, 16, 24].flatMap(k => [...(k ? ['x'] : []), ...Array.from({ length: 8 }, (_, i) => 100 + k + i)]);
  assert.deepEqual(JSON.parse(gowinWriteData(ram('SDPB', 32, 4))), want);
  assert.notEqual(gowinWriteData(ram('SDPB', undefined, 8)), ram('SDPB', undefined, 8));   // (32 bits its default)
  for (const [t, a, b] of [['SDPB', 8, 8], ['SDPB', 8, 32], ['SDPB', 32, 16], ['SDPB', 16, 32], ['SDPB'], ['SDPX9B', 36, 9], ['DPB', 16, 8], ['LUT4', 32, 8]]) assert.equal(gowinWriteData(ram(t, a, b)), ram(t, a, b), `${t} ${a} ${b}`);
});
