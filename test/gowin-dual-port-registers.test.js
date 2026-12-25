// The Gowin's dual-port block RAMs with both ports' output registers on, in words under 16 bits (#9864,
// packages/silinx-fpga/src/gowin-dual-port.js): port B's register made of flip-flops in the netlist given to nextpnr, whose packer
// gives both ports' the same names and stops. The design places and routes with no warning, and the routed design (Silinx's models of
// its cells) gives, clock by clock, what the source does, with writes, enables and resets of both ports at random, in both
// reset modes; the other RAMs' netlists are not touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinDualPortRegisters } from '../packages/silinx-fpga/src/gowin-dual-port.js';
import { route, same, count } from './gowin-ram-lib.mjs';

const PINS = { clk: 52, wa: 25, wb: 26, cea: 27, ceb: 28, ocea: 29, oceb: 30, ra: 33, rb: 34, s: 40, qa: 35, qb: 41 };
const often = (a, b) => `x[${a}] | x[${b}]`;
const INPUTS = { wa: 'x[4]', wb: 'x[3]', s: 'x[2]', cea: often(17, 18), ceb: often(15, 16), ra: '&x[14:12] & x[1]', rb: '&x[7:5] & x[0]', ocea: often(10, 11), oceb: often(8, 9) };
// both ports on the same words, their data and addresses of shift registers fed by s; the two words read out as their parities and a bit
const design = ({ type = 'DPB', width = 8, reset = 'SYNC', a = 1, b = 1 }) => {
  const w = type === 'DPB' ? 16 : 18;
  return `module t(input clk, wa, wb, cea, ceb, ocea, oceb, ra, rb, s, output qa, qb);
  reg [23:0] r = 24'h5A3C71;
  always @(posedge clk) r <= {r[22:0], r[23] ^ r[16] ^ s};
  wire [${w - 1}:0] doa, dob;
  ${type} #(.BIT_WIDTH_0(${width}), .BIT_WIDTH_1(${width}), .READ_MODE0(1'b${a}), .READ_MODE1(1'b${b}), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00),
    .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("${reset}")) ram (.CLKA(clk), .CLKB(clk), .CEA(cea), .CEB(ceb), .OCEA(ocea), .OCEB(oceb),
    .RESETA(ra), .RESETB(rb), .WREA(wa), .WREB(wb), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA({8'b0, r[2:0], 3'b000}), .ADB({8'b0, 1'b0, r[9:8], 3'b000}),
    .DIA({${w - width}'b0, r[${10 + width - 1}:10]}), .DIB({${w - width}'b0, r[${3 + width - 1}:3]}), .DOA(doa), .DOB(dob));
  assign qa = ^doa[${width - 1}:0], qb = ^dob[${width - 1}:0];
endmodule
`;
};

for (const c of [{ width: 8 }, { width: 8, reset: 'ASYNC' }, { type: 'DPX9B', width: 9 }, { width: 1 }]) {
  test(`#9864 both output registers on, ${c.type || 'DPB'} of ${c.width} bit(s), ${c.reset || 'SYNC'} reset: routed, no warning, the source's behaviour`, async () => {
    const text = design(c), { r, log, files, given } = await route(text, PINS);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.equal(count(given, c.reset === 'ASYNC' ? /^DFFCE$/ : /^DFFRE$/), c.width, 'port B\'s flip-flops');
    assert.deepEqual(await same(text, files['open/routed.json'], INPUTS, ['qa', 'qb'], 'qb'), ['bad 0', 'qb alive']);
  });
}

test('#9864 the package pinned still has the fault: Yosys\'s own netlist stops nextpnr (it routes: nextpnr has 6458893, and gowin-dual-port.js goes)', async () => {
  const { r, files, own, again } = await route(design({}), PINS);
  assert.ok(r.ok, r.error);
  assert.ok(own, Object.keys(files).join(', '));
  const lines = [];
  await assert.rejects(again(own, l => lines.push(l)));
  assert.ok(lines.some(l => /^ERROR: .*missing on cell 'ram_cache_dff\$/.test(l)), lines.slice(-5).join('\n'));
});

const bin = n => n.toString(2).padStart(32, '0');
const ram = (over = {}, conns = {}, type = 'DPB') => JSON.stringify({ modules: { t: { ports: { q: { direction: 'output', bits: [20, 30] } }, cells: { ram: { type,
  parameters: { BIT_WIDTH_0: bin(8), BIT_WIDTH_1: bin(8), READ_MODE0: '1', READ_MODE1: '1', RESET_MODE: 'SYNC', ...over }, attributes: { src: 't.v:3' }, port_directions: { DOA: 'output', DOB: 'output' },
  connections: { CLKA: [2], CLKB: [3], CEA: ['1'], CEB: [4], OCEA: ['1'], OCEB: [5], RESETA: ['0'], RESETB: [6], DOA: [20, 21], DOB: [30, 31], ...conns } } } } } });

test('#9864 the netlist: a flip-flop for each data bit read, enabled by OCEB, reset by RESETB, at the RAM\'s source; OCEB as CEB; the rest as it was', () => {
  const m = JSON.parse(gowinDualPortRegisters(ram(), 'GW1N-9C')).modules.t, c = m.cells.ram;
  assert.deepEqual(Object.keys(m.cells), ['ram', 'ram_DOB_dff$0']);
  assert.deepEqual(m.cells['ram_DOB_dff$0'], { hide_name: 0, type: 'DFFRE', parameters: {}, attributes: { src: 't.v:3' },
    port_directions: { CLK: 'input', D: 'input', CE: 'input', RESET: 'input', Q: 'output' }, connections: { CLK: [3], D: [32], CE: [5], RESET: [6], Q: [30] } });
  assert.deepEqual([c.parameters.READ_MODE0, c.parameters.READ_MODE1, c.connections.OCEB, c.connections.DOB, c.connections.DOA], ['1', '0', [4], [32, 31], [20, 21]]);
  const a = JSON.parse(gowinDualPortRegisters(ram({ RESET_MODE: 'ASYNC' }, { RESETB: undefined }), 'GW2A-18C')).modules.t.cells['ram_DOB_dff$0'];
  assert.deepEqual([a.type, a.connections.CLEAR], ['DFFCE', ['0']]);
});

test('#9864 the other netlists are given as they are: one register alone, 16 bits, no parameters, an enable at 0, another RAM, a family nextpnr leaves the registers in', () => {
  for (const [what, text, family = 'GW1N-9C'] of [['A alone', ram({ READ_MODE1: '0' })], ['B alone', ram({ READ_MODE0: '0' })], ['16 bits on B', ram({ BIT_WIDTH_1: bin(16) })],
    ['16 bits on A', ram({ BIT_WIDTH_0: bin(16) })], ['the default width', ram({ BIT_WIDTH_1: undefined })], ['the default modes', ram({ READ_MODE0: undefined, READ_MODE1: undefined })],
    ['OCEB 0', ram({}, { OCEB: ['0'] })], ['CEA open', ram({}, { CEA: undefined })], ['an SDPB', ram({}, {}, 'SDPB')], ['the GW5A', ram(), 'GW5A-25A'], ['the GW1NZ-1', ram(), 'GW1NZ-1'], ['the GW1NS-4', ram(), 'GW1NS-4']]) {
    assert.equal(gowinDualPortRegisters(text, family), text, what);
  }
});
