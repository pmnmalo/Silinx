// The Gowin's block RAMs' unused address bits at 1 (#10551, packages/silinx-fpga/src/gowin-unused-address.js), as nextpnr's corrected
// packer (188bf1c) ties them, for the RAMs of real chips that give wrong data with them at 0. The models ignore those bits, as Gowin's
// guide says: the simulation holds that the design did not change (a divided RAM's two halves too), the routed RAMs' connections that
// the bits are at 1. No real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinUnusedAddresses } from '../packages/silinx-fpga/src/gowin-unused-address.js';
import { route, same, cells } from './gowin-ram-lib.mjs';

const pins = (...n) => Object.fromEntries(['clk', 'en', 'we', 'sel', 's', 'q'].map((p, i) => [p, n[i]]));
const BOARDS = {
  'Tang Nano 9K': { dev: { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, pins: pins(52, 25, 26, 27, 28, 41) },
  'Tang Primer 20K': { dev: { device: 'gw2a-18c', pkg: 'pg256', speed: '-8' }, pins: pins('H11', 'T3', 'T2', 'E9', 'E8', 'C13') },
  'Tang Nano 4K': { dev: { device: 'gw1nsr-4c', pkg: 'qn48', speed: '-6' }, pins: pins(45, 19, 18, 17, 13, 10) },
  'Tang Primer 25K': { dev: { device: 'gw5a-25a', pkg: 'mg121', speed: '-1' }, pins: pins('E2', 'F5', 'G7', 'H7', 'J5', 'G11') },
};
// data and addresses of a shift register fed by s; the words read out as their parity
const design = body => `module t(input clk, en, we, sel, s, output q);
  reg [40:0] r = 41'h15A3C715A3C;
  always @(posedge clk) r <= {r[39:0], r[40] ^ r[37] ^ s};
  wire [35:0] d, e;
  assign q = ^d ^ ^e;
  ${body}
endmodule
`;
// (of 36 bits, a write is always of a byte of each half: a write of no byte in a half, which the model takes as a read of it, is the packer's
// division's matter, not these bits')
const single = w => design(`SPX9 #(.BIT_WIDTH(${w}), .READ_MODE(1'b0), .WRITE_MODE(2'b00), .BLK_SEL(3'b001), .RESET_MODE("SYNC")) ram (.CLK(clk), .CE(en), .OCE(1'b1), .RESET(1'b0), .WRE(we),
    .BLKSEL({2'b00, ${w === 18 ? "1'b1" : 'sel'}}), .AD({6'b0, r[2:0], ${w === 18 ? "3'b000, r[6:5]" : "1'b0, r[8], !r[8], r[6], !r[6]"}}), .DI(r[40:5]), .DO(d)); assign e = 0;`);
const dual = design(`DPX9B #(.BIT_WIDTH_0(18), .BIT_WIDTH_1(18), .READ_MODE0(1'b0), .READ_MODE1(1'b0), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000),
    .RESET_MODE("SYNC")) ram (.CLKA(clk), .CLKB(clk), .CEA(en), .CEB(sel), .OCEA(1'b1), .OCEB(1'b1), .RESETA(1'b0), .RESETB(1'b0), .WREA(we), .WREB(1'b0), .BLKSELA(3'b000), .BLKSELB(3'b000),
    .ADA({7'b0, r[2:0], 2'b00, r[6:5]}), .ADB({7'b0, r[10:8], 4'b0000}), .DIA(r[30:13]), .DIB(18'b0), .DOA(d[17:0]), .DOB(e[17:0])); assign d[35:18] = 0, e[35:18] = 0;`);
// a memory of 36 bits written by bytes and read at another address, as Yosys takes it: an SDPB, one RAM or, on the GW5A, two
const WIDE = design(`(* ram_style = "block" *) reg [35:0] m [0:511]; reg [35:0] o = 0; integer i; initial for (i = 0; i < 512; i = i + 1) m[i] = i * 40'h123456789;
  always @(posedge clk) begin if (we) begin if (r[0]) m[r[4:2]][8:0] <= r[13:5]; if (r[1]) m[r[4:2]][35:27] <= r[40:32]; end if (en) o <= m[r[12:10]]; end
  assign d = o, e = 0;`);
const often = (a, b) => `x[${a}] | x[${b}]`;
const INPUTS = { en: often(8, 9), we: 'x[3]', sel: often(17, 18), s: 'x[2]' };

// what drives the bits `ad`2, 3 and 4 of the routed RAMs: 0, 1 or a net
const tied = json => {
  const all = cells(json), by = new Map(all.flatMap(c => (/VCC|GND/.test(c.type) ? Object.values(c.connections).map(b => [b[0], /VCC/.test(c.type) ? 1 : 0]) : [])));
  const at = b => (b === undefined ? undefined : by.get(b) ?? (typeof b === 'string' ? Number(b) : 'net'));
  return all.filter(c => /^(SP|SDP|DP)$/.test(c.type)).map(c => ({ type: c.type, ...Object.fromEntries(['AD', 'ADA', 'ADB'].filter(a => c.connections[`${a}2`]).map(a => [a, [2, 3, 4].map(i => at(c.connections[a + i]?.[0]))])) }));
};

for (const [what, board, text, want] of [
  ['a dual port of 18 bits', 'Tang Primer 20K', dual, [{ type: 'DP', ADA: [1, 1, 'net'], ADB: [1, 1, 'net'] }]],
  ['a dual port of 18 bits', 'Tang Primer 25K', dual, [{ type: 'DP', ADA: [1, 1, 'net'], ADB: [1, 1, 'net'] }]],
  ['a single port of 18 bits', 'Tang Nano 9K', single(18), [{ type: 'SP', AD: [1, 1, 0] }]],
  ['a single port of 36 bits, divided, selected by a net', 'Tang Nano 4K', single(36), [{ type: 'SP', AD: [1, 1, 0] }, { type: 'SP', AD: [1, 1, 1] }]],
  ['a memory of 36 bits read and written apart', 'Tang Nano 9K', WIDE, [{ type: 'SDP', ADA: [0, 'net', 1], ADB: [0, 0, 0] }]],
  ['a memory of 36 bits read and written apart, divided', 'Tang Primer 25K', WIDE, [{ type: 'SDP', ADA: [1, 1, 0], ADB: [0, 0, 0] }, { type: 'SDP', ADA: [1, 1, 1], ADB: [0, 0, 1] }]]]) {
  // (the routed SDP and the GW5A's PINCFG have no model: the netlist given is simulated in their place)
  test(`#10551 ${what}, on the ${board}: its unused address bits at 1 in the routed design, no warning, the source's behaviour`, async () => {
    const B = BOARDS[board], { r, log, files, given } = await route(text, B.pins, B.dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.deepEqual(tied(files['open/routed.json']).sort((a, b) => (a.AD || a.ADA)[2] - (b.AD || b.ADA)[2]), want);
    assert.deepEqual(await same(text, want[0].type === 'SDP' || /25K/.test(board) ? given : files['open/routed.json'], INPUTS, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

test('#10551 the package pinned still has the fault: from Yosys\'s own netlist the bits stay at 0 (at 1: nextpnr has 188bf1c, and gowin-unused-address.js goes)', async () => {
  const B = BOARDS['Tang Primer 20K'], { r, own, again } = await route(dual, B.pins, B.dev);
  assert.ok(r.ok, r.error);
  assert.deepEqual(tied((await again(own))['routed.json']), [{ type: 'DP', ADA: [0, 0, 'net'], ADB: [0, 0, 'net'] }]);
});

const bin = n => n.toString(2).padStart(32, '0'), AD = ['0', '0', '0', '0', '0', 10, 11, 12, 13, 14, 15, 16, 17, 18];
const ram = (type, params = {}, conns = {}) => JSON.stringify({ modules: { t: { ports: {}, cells: { ram: { type, parameters: { ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v && bin(v)])) },
  attributes: {}, port_directions: {}, connections: { AD: AD, ADA: AD, ADB: AD, ...conns } } } } } });
const bits = (text, family = 'GW2A-18C') => { const k = JSON.parse(gowinUnusedAddresses(text, family)).modules.t.cells.ram.connections; return ['AD', 'ADA', 'ADB'].map(a => k[a].slice(0, 5).join('')).join(' '); };

test('#10551 the netlist: the bits each width leaves unused, by kind and port, those at 0 alone', () => {
  assert.equal(bits(ram('SP', { BIT_WIDTH: 16 })), '00110 00000 00000');
  assert.equal(bits(ram('SPX9', { BIT_WIDTH: 18 }), 'GW1NZ-1'), '00110 00000 00000');
  assert.equal(bits(ram('DPB', { BIT_WIDTH_0: 16, BIT_WIDTH_1: 8 })), '00000 00110 00000');
  assert.equal(bits(ram('DPX9B')), '00000 00110 00110');   // (18 bits its default)
  assert.equal(bits(ram('SDPX9B', { BIT_WIDTH_0: 18, BIT_WIDTH_1: 18 })), '00000 00110 00000');
  assert.equal(bits(ram('SDPB')), '00000 00001 00000');   // (32 bits its default)
  assert.equal(bits(ram('DPB', {}, { ADA: ['0', '0', 5, '0', '0', ...AD.slice(5)] })), '00000 00510 00110');
});

test('#10551 the other netlists are given as they are: narrow words, a single port of 32 bits not divided, bits not at 0, a ROM, no RAM', () => {
  for (const [what, text] of [['8 bits', ram('SP', { BIT_WIDTH: 8 })], ['32 bits', ram('SP', { BIT_WIDTH: 32 })], ['36 bits by default', ram('SPX9')], ['a DPB of 9 bits', ram('DPX9B', { BIT_WIDTH_0: 9, BIT_WIDTH_1: 9 })],
    ['bits driven or open', ram('SP', { BIT_WIDTH: 16 }, { AD: ['0', '0', 4, 'x', '0'] })], ['a ROM', ram('pROM', { BIT_WIDTH: 16 })], ['no RAM', ram('LUT4')]]) assert.equal(gowinUnusedAddresses(text, 'GW2A-18C'), text, what);
});
