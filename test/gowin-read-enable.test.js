// The Gowin's block RAMs read with an enable, in words under 16 bits (#10551, packages/silinx-fpga/src/gowin-read-enable.js): OCE joined
// to CE in the netlist given to nextpnr, as its corrected packer (b4faf93) does, for the chips whose RAMs do not keep their word
// otherwise. The routed design is held to the source in simulation; what the chip does with OCE at 1 the models do not show (theirs, as
// Gowin's guide, ignore OCE with no register): that is held by the routed RAM's connections. No real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinReadEnables } from '../packages/silinx-fpga/src/gowin-read-enable.js';
import { route, same, cells, count, N9 } from './gowin-ram-lib.mjs';

const PINS = { clk: 52, en: 25, we: 26, oe: 27, rst: 28, s: 40, sel: 29, q: 41 };
const N20 = { device: 'gw2ar-18c', pkg: 'qn88', speed: '-8' }, PINS20 = { clk: 4, en: 25, we: 26, oe: 27, rst: 28, s: 29, sel: 30, q: 31 };
// the RAM's data and address of a shift register fed by s; the word read out as its parity
const design = body => `module t(input clk, en, we, oe, rst, s, sel, output q);
  reg [23:0] r = 24'h5A3C71;
  always @(posedge clk) r <= {r[22:0], r[23] ^ r[16] ^ s};
  wire [31:0] d;
  assign q = ^d[7:0];
  ${body}
endmodule
`;
const init = `.INIT_RAM_00(256'h9D3C_51E7_0B68_F2A4_7719_C5D0_3E8A_146F_B2C9_6405_EF1D_83B7_2A5E_D098_4CF1_7B36)`;
const INFERRED = design(`(* ram_style = "block" *) reg [7:0] m [0:2047]; reg [7:0] o = 0; integer i; initial for (i = 0; i < 2048; i = i + 1) m[i] = 0;
  always @(posedge clk) if (en) begin if (we) m[{8'b0, r[2:0]}] <= r[17:10]; else o <= m[{8'b0, r[2:0]}]; end
  assign d = {24'b0, o};`);
const sp = ({ blk = "3'b000", mode = 0, reset = 'SYNC' } = {}) => design(`SP #(.BIT_WIDTH(8), .READ_MODE(1'b${mode}), .WRITE_MODE(2'b00), .BLK_SEL(3'b010), .RESET_MODE("${reset}"), ${init}) ram (.CLK(clk), .CE(en), .OCE(1'b1),
    .RESET(rst), .WRE(we), .BLKSEL(${blk}), .AD({8'b0, r[2:0], 3'b000}), .DI({24'b0, r[17:10]}), .DO(d));`);
const sdp = (mode = 0, reset = 'SYNC') => design(`SDPB #(.BIT_WIDTH_0(8), .BIT_WIDTH_1(8), .READ_MODE(1'b${mode}), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("${reset}")) ram (.CLKA(clk), .CEA(we), .RESETA(1'b0), .CLKB(clk),
    .CEB(en), .OCE(${mode ? 'oe' : "1'b1"}), .RESETB(rst), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA({8'b0, r[2:0], 3'b000}), .ADB({8'b0, r[10:8], 3'b000}), .DI({24'b0, r[17:10]}), .DO(d));`);
const rom = (mode, reset = 'SYNC') => design(`pROM #(.BIT_WIDTH(8), .READ_MODE(1'b${mode}), .RESET_MODE("${reset}"), ${init}) ram (.CLK(clk), .CE(en), .OCE(${mode ? 'oe' : "1'b1"}), .RESET(rst), .AD({6'b0, r[4:0], 3'b000}), .DO(d));`);
const often = (a, b) => `x[${a}] | x[${b}]`, seldom = '&x[14:12]';
const INPUTS = { en: 'x[8]', we: 'x[3]', oe: often(10, 11), rst: seldom, s: 'x[2]', sel: often(17, 18) };

// (the routed SDP and ROM have no model: the netlist given is simulated in their place)
const enables = json => { const c = cells(json).find(x => /^(SP|SDP|ROM)$/.test(x.type)), b = p => c.connections[p]?.[0]; return { type: c.type, ce: b(c.type === 'SP' ? 'CE' : 'CEB'), oce: b(c.type === 'SP' ? 'OCE' : 'OCEB'), c }; };

for (const [what, text, more = {}] of [
  ['an inferred RAM', INFERRED], ['an inferred RAM on the Tang Nano 20K', INFERRED, { dev: N20, pins: PINS20 }], ['an SP, asynchronous reset', sp({ blk: "3'b010", reset: 'ASYNC' })],
  ['an SP selected by a net', sp({ blk: "{1'b0, sel, 1'b0}" }), { lut: true, inputs: { ...INPUTS, rst: '1\'b0' } }], ['an SDPB', sdp()], ['an SDPB with its register', sdp(1), { ffs: /^DFFRE$/ }], ['an SDPB with its register, asynchronous reset', sdp(1, 'ASYNC'), { ffs: /^DFFCE$/ }], ['a pROM', rom(0)],
  ['a pROM with its register', rom(1), { ffs: /^DFFRE$/ }], ['a pROM with its register, asynchronous reset', rom(1, 'ASYNC'), { ffs: /^DFFCE$/ }]]) {
  test(`#10551 ${what}, 8 bits, read with an enable: OCE as CE in the routed design, no warning, the source's behaviour`, async () => {
    const { r, log, files, own, given } = await route(text, more.pins || PINS, more.dev || N9);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const e = enables(files['open/routed.json']);
    assert.equal(typeof e.ce, 'number');
    assert.equal(e.oce, e.ce, 'OCE is CE\'s net');
    assert.equal(parseInt(e.c.parameters.READ_MODE, 2), 0);
    assert.equal(count(given, /^LUT4$/) - count(own, /^LUT4$/), more.lut ? 1 : 0, 'the decoder');
    if (more.ffs) assert.equal(count(given, more.ffs) - count(own, more.ffs), 8, 'the register\'s flip-flops');
    assert.deepEqual(await same(text, e.type === 'SP' ? files['open/routed.json'] : given, more.inputs || INPUTS, ['q'], 'q'), ['bad 0', 'q alive']);
  });
}

test('#10551 the package pinned still has the fault: from Yosys\'s own netlist OCE stays at 1 and an SDPB\'s register in the RAM (else nextpnr has b4faf93, and gowin-read-enable.js goes)', async () => {
  for (const text of [INFERRED, rom(0), sdp(1)]) {
    const { r, own, again } = await route(text, PINS);
    assert.ok(r.ok, r.error);
    const out = await again(own), e = enables(out['routed.json']);
    assert.notEqual(e.oce, e.ce);
    assert.equal(parseInt(e.c.parameters.READ_MODE, 2), text === INFERRED || text === rom(0) ? 0 : 1);
  }
});

const bin = n => n.toString(2).padStart(32, '0');
const ram = (type = 'SP', params = {}, conns = {}) => JSON.stringify({ modules: { t: { ports: { q: { direction: 'output', bits: [20] } }, cells: { ram: { type,
  parameters: { BIT_WIDTH: bin(8), BIT_WIDTH_1: bin(8), READ_MODE: '0', RESET_MODE: 'SYNC', BLK_SEL: '101', ...params }, attributes: { src: 't.v:3' }, port_directions: { DO: 'output' },
  connections: { CLK: [2], CLKB: [2], CE: [4], CEB: [4], OCE: ['1'], RESET: [6], RESETB: [6], BLKSEL: ['1', '0', '1'], DO: [20, 21], ...conns } } } } } });
// the same with synth_gowin's constants, cells: net 30 at 0, 31 at 1
const constants = conns => { const j = JSON.parse(ram('SP', {}, conns)), c = j.modules.t.cells; c.gnd = { type: 'GND', port_directions: { G: 'output' }, connections: { G: [30] } }; c.vcc = { type: 'VCC', port_directions: { V: 'output' }, connections: { V: [31] } }; return JSON.stringify(j); };
const changed = (...a) => JSON.parse(gowinReadEnables(ram(...a), 'GW2A-18C')).modules.t;

test('#10551 the netlist: OCE as CE, nothing else; an SP selected by nets decoded first as nextpnr does; a ROM\'s or a read port\'s register of flip-flops', () => {
  for (const type of ['SP', 'SPX9', 'pROM', 'pROMX9', 'SDPB', 'SDPX9B']) {
    const want = JSON.parse(ram(type)).modules.t;
    want.cells.ram.connections.OCE = [4];
    assert.deepEqual(changed(type), want, type);
  }
  const m = changed('SP', {}, { BLKSEL: [7, 8, 9] }), k = m.cells.ram.connections, l = m.cells.ram_blksel_lut;
  assert.deepEqual([k.CE, k.OCE, k.BLKSEL], [[22], [22], ['1', '0', '1']]);
  assert.deepEqual([l.type, l.parameters.INIT, l.connections], ['LUT4', '0010000000000000', { I0: [7], I1: [8], I2: [9], I3: [4], F: [22] }]);
  const two = changed('SP', {}, { BLKSEL: ['1', 8, 9], OCE: [4] });
  assert.deepEqual([two.cells.ram_blksel_lut.parameters.INIT, two.cells.ram_blksel_lut.connections.I2, two.cells.ram.connections.OCE], ['0000010000000000', ['0'], [22]]);
  const r = changed('pROM', { READ_MODE: '1' }, { OCE: [5] });
  assert.deepEqual(r.cells.ram_DO_dff$0.connections, { CLK: [2], D: [22], CE: [5], RESET: [6], Q: [20] });
  assert.deepEqual(changed('SDPB', { READ_MODE: '1' }, { OCE: [5], CLKB: [3], RESETB: [7] }).cells.ram_DO_dff$0.connections, { CLK: [3], D: [22], CE: [5], RESET: [7], Q: [20] });
  assert.deepEqual([Object.keys(r.cells), r.cells.ram.connections.OCE, r.cells.ram.parameters.READ_MODE], [['ram', 'ram_DO_dff$0'], [4], '0']);
});

test('#10551 the other netlists are given as they are: always enabled, 16 bits and more, a register the packer takes out, an enable at 0, a dual port, the other families', () => {
  for (const [what, text, family = 'GW1N-9C'] of [['CE 1', ram('SP', {}, { CE: ['1'] })], ['OCE as CE', ram('SP', {}, { OCE: [4] })], ['16 bits', ram('SP', { BIT_WIDTH: bin(16) })],
    ['the default width', ram('SP', { BIT_WIDTH: undefined })], ['an SDPB read in 32 bits', ram('SDPB', { BIT_WIDTH_1: bin(32) })], ['an SP with its register', ram('SP', { READ_MODE: '1' })],
    ['OCE 0', ram('SP', {}, { OCE: ['0'] })], ['CE open', ram('SP', {}, { CE: undefined })], ['a DPB', ram('DPB')],
    ['an SP selected by constant nets', constants({ CE: [31], OCE: ['1'], BLKSEL: [30, 31, 30] })], ['CE a net at 0', constants({ CE: [30], BLKSEL: [7, 8, 9] })],
    ['the GW5A', ram(), 'GW5A-25A'], ['the GW1NZ-1', ram(), 'GW1NZ-1'], ['the GW1NS-4', ram(), 'GW1NS-4']]) assert.equal(gowinReadEnables(text, family), text, what);
});
