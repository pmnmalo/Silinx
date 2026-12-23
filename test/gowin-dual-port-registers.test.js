// The Gowin's dual-port block RAMs with both ports' output registers on, in words under 16 bits (#9864,
// packages/silinx-fpga/src/gowin-dual-port.js): port B's register made of flip-flops in the netlist given to nextpnr, whose packer
// gives both ports' the same names and stops. The design places and routes with no warning, and the routed design (Silinx's models of
// its cells) gives, clock by clock, what the source does, with writes, enables and resets of both ports at random, in both
// reset modes; the other RAMs' netlists are not touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { nextpnrGowinNode } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { gowinDualPortRegisters } from '../packages/silinx-fpga/src/gowin-dual-port.js';
import { gowinRoutedCells } from '../core/gowin-routed.js';
import { routedVerilog } from '../core/netlist-verilog.js';
import { primitiveSources } from '../core/unisim.js';
import { simulate } from '../core/compile.js';

const nextpnr = nextpnrGowinNode();
const PINS = { clk: 52, wa: 25, wb: 26, cea: 27, ceb: 28, ocea: 29, oceb: 30, ra: 33, rb: 34, s: 40, qa: 35, qb: 41 };
const CST = Object.entries(PINS).map(([p, n]) => `IO_LOC "${p}" ${n};\n`).join('');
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

async function route(text) {
  const files = {}, log = [];
  let given;
  const io = { ...nextpnr, run: (args, f, onLine) => { given = f['netlist.json']; return nextpnr.run(args, f, onLine); } };
  const r = await runFlow({ top: 't', family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', steps: ['synth', 'translate', 'par'] }, {
    log: l => log.push(l), sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf: CST, ucfName: 't.cst', yosys: yosysNode, nextpnr: { gowin: io },
    write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  return { r, log, files, given };
}
const cells = json => Object.values(JSON.parse(json).modules.t.cells);
const count = (json, re) => cells(json).filter(c => re.test(c.type)).length;

// the source and the routed design side by side, their inputs at random, their outputs compared before each clock edge
async function same(text, routedJson) {
  const net = { path: 'r.v', lang: 'verilog', text: await routedVerilog(gowinRoutedCells(routedJson), yosysNode, 'r') };
  const src = { path: 't.v', lang: 'verilog', text };
  const tb = { path: 'tb.v', lang: 'verilog', text: `module tb;
  reg clk = 0; reg [8:0] i = 9'b110011000; integer n, bad = 0, ones = 0, changes = 0; reg last = 0; reg [31:0] x = 32'h1234ABCD;
  wire a0, b0, a1, b1;
  t u0 (.clk(clk), .wa(i[0]), .wb(i[1]), .cea(i[3]), .ceb(i[4]), .ocea(i[7]), .oceb(i[8]), .ra(i[5]), .rb(i[6]), .s(i[2]), .qa(a0), .qb(b0));
  r u1 (.clk(clk), .wa(i[0]), .wb(i[1]), .cea(i[3]), .ceb(i[4]), .ocea(i[7]), .oceb(i[8]), .ra(i[5]), .rb(i[6]), .s(i[2]), .qa(a1), .qb(b1));
  initial begin
    for (n = 0; n < 600; n = n + 1) begin
      #10 x = {x[30:0], x[31] ^ x[21] ^ x[1] ^ x[0]};
      i = {x[8] | x[9], x[10] | x[11], x[0] & x[5] & x[6] & x[7], x[1] & x[12] & x[13] & x[14], x[15] | x[16], x[17] | x[18], x[2], x[3], x[4]};
      #10 if (a0 !== a1 || b0 !== b1) bad = bad + 1;
      if (b0) ones = ones + 1;
      if (b0 !== last) changes = changes + 1;
      last = b0;
      #10 clk = 1; #10 clk = 0;
    end
    $display("bad %0d", bad);
    if (ones > 30 && changes > 30) $display("port B alive");
  end
endmodule
` };
  const s = simulate([...primitiveSources([net, src]), net, src, tb], 'tb', { until: 1e9 });
  assert.deepEqual([...s.lib.errors, ...s.design.diags].map(d => d.message), []);
  return s.sim.log.map(e => e.text);
}

for (const c of [{ width: 8 }, { width: 8, reset: 'ASYNC' }, { type: 'DPX9B', width: 9 }, { width: 1 }]) {
  test(`#9864 both output registers on, ${c.type || 'DPB'} of ${c.width} bit(s), ${c.reset || 'SYNC'} reset: routed, no warning, the source's behaviour`, async () => {
    const text = design(c), { r, log, files, given } = await route(text);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.equal(count(given, c.reset === 'ASYNC' ? /^DFFCE$/ : /^DFFRE$/), c.width, 'port B\'s flip-flops');
    assert.deepEqual(await same(text, files['open/routed.json']), ['bad 0', 'port B alive']);
  });
}

test('#9864 the package pinned still has the fault: Yosys\'s own netlist stops nextpnr (it routes: nextpnr has 6458893, and gowin-dual-port.js goes)', async () => {
  let own, args;
  const io = { ...nextpnr, run: async (a, f, onLine) => { args = [a, f]; return nextpnr.run(a, f, onLine); } };
  const files = {};
  const r = await runFlow({ top: 't', family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', steps: ['synth', 'translate', 'par'] }, {
    log: () => {}, sources: () => [{ path: 't.v', lang: 'verilog', text: design({}) }], ucf: CST, ucfName: 't.cst', yosys: yosysNode, nextpnr: { gowin: io },
    write: (n, x) => { files[n] = x; if (n === 'open/t.json') own = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  assert.ok(r.ok, r.error);
  assert.ok(own, Object.keys(files).join(', '));
  const lines = [];
  await assert.rejects(nextpnr.run(args[0], { ...args[1], 'netlist.json': own }, l => lines.push(l)));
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
