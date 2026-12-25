// The Gowin's Post-Place & Route model with every block RAM nextpnr makes and the cells that only configure the chip (#10585:
// core/gowin-routed.js): the SDP and the ROM the synthesis's SDPB and pROM again, the data pins of 16 and 32 bits (every ninth left
// out) in their places, the GW5A's PINCFG and the GW1NZ's BANDGAP left out. Each design is routed, its model made by the product's own
// function, compiled with no message, and held to the source over 600 random clocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { nextpnrGowinNode } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { routedModel } from '../core/flow-models-nextpnr.js';
import { gowinRoutedCells } from '../core/gowin-routed.js';
import { primitiveSources } from '../core/unisim.js';
import { simulate } from '../core/compile.js';

const NAMES = ['clk', 'en', 'we', 's', 'q'], pins = (...n) => NAMES.map((p, i) => `IO_LOC "${p}" ${n[i]};\n`).join('');
const BOARDS = {
  'Tang Nano 9K': [{ device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, pins(52, 25, 26, 28, 41)],
  'Tang Primer 25K': [{ device: 'gw5a-25a', pkg: 'mg121', speed: '-1' }, pins('E2', 'F5', 'G7', 'J5', 'G11')],
  'Tang Nano 1K': [{ device: 'gw1nz-1', pkg: 'qn48', speed: '-6' }, pins(47, 13, 44, 9, 10)],
};
// data and addresses of a shift register fed by s; the word read out turned by the clocks counted, a bit at a time, so that a bit out of
// its place is seen
const design = (body) => `module t(input clk, en, we, s, output reg q = 0);
  reg [40:0] r = 41'h15A3C715A3C; reg [5:0] n = 0;
  always @(posedge clk) begin r <= {r[39:0], r[40] ^ r[37] ^ s}; n <= n == 35 ? 0 : n + 1; end
  wire [35:0] d;
  always @(posedge clk) q <= d[n];
  ${body}
endmodule
`;
const inits = (bits) => Array.from({ length: 2 }, (_, k) => `.INIT_RAM_0${k}(${bits}'h${Array.from({ length: bits / 4 }, (_, i) => ((i * 7 + k * 5 + (i >> 2)) & 15).toString(16)).join('')})`).join(', ');
// a memory's low address bits: 0 below its word, its byte enables at 1 where it writes
const ad = (w, a, write) => { const low = { 8: 3, 9: 3, 16: 4, 18: 4, 32: 5, 36: 5 }[w]; return `{${9 - (low - 3) + 2 - 3}'b0, ${a}, ${low}'b${write && low === 4 ? '0011' : write && low === 5 ? '01111' : '0'.repeat(low)}}`; };
const zeros = (w, n = 36) => (w < n ? ` assign d[${n - 1}:${w}] = 0;` : '');
const rom = (w) => { const x = w % 9 === 0; return design(`pROM${x ? 'X9' : ''} #(.BIT_WIDTH(${w}), .READ_MODE(1'b0), .RESET_MODE("SYNC"), ${inits(x ? 288 : 256)}) ram (.CLK(clk), .CE(en), .OCE(1'b1), .RESET(we & s), .AD(${ad(w, 'r[2:0]')}), .DO(d[${w - 1}:0]));${zeros(w)}`); };
const sdp = (w) => { const x = w % 9 === 0; return design(`SDP${x ? 'X9' : ''}B #(.BIT_WIDTH_0(${w}), .BIT_WIDTH_1(${w}), .READ_MODE(1'b0), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC"), ${inits(x ? 288 : 256)}) ram (.CLKA(clk), .CEA(we), .RESETA(1'b0),
    .CLKB(clk), .CEB(en), .OCE(1'b1), .RESETB(we & s), .BLKSELA(3'b0), .BLKSELB(3'b0), .ADA(${ad(w, 'r[2:0]', true)}), .ADB(${ad(w, 'r[10:8]')}), .DI(r[${x ? 39 : 35}:4]), .DO(d[${w - 1}:0]));${zeros(w)}`); };
const sp = (w) => design(`SP #(.BIT_WIDTH(${w}), .READ_MODE(1'b0), .WRITE_MODE(2'b00), .BLK_SEL(3'b000), .RESET_MODE("SYNC"), ${inits(256)}) ram (.CLK(clk), .CE(en), .OCE(1'b1), .RESET(1'b0), .WRE(we), .BLKSEL(3'b0), .AD(${ad(w, 'r[2:0]', true)}),
    .DI(r[35:4]), .DO(d[${w - 1}:0]));${zeros(w)}`);
const dp16 = design(`DPB #(.BIT_WIDTH_0(16), .BIT_WIDTH_1(16), .READ_MODE0(1'b0), .READ_MODE1(1'b0), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC"), ${inits(256)}) ram (.CLKA(clk), .CLKB(clk),
    .CEA(en), .CEB(1'b1), .OCEA(1'b1), .OCEB(1'b1), .RESETA(1'b0), .RESETB(1'b0), .WREA(we), .WREB(1'b0), .BLKSELA(3'b0), .BLKSELB(3'b0), .ADA(${ad(16, 'r[2:0]', true)}), .ADB(${ad(16, 'r[10:8]')}), .DIA(r[20:5]), .DIB(16'b0),
    .DOA(d[15:0]), .DOB(d[31:16]));${zeros(32)}`);
// a memory of 36 bits written and read apart, as Yosys takes it: an SDPB, two on the GW5A
const WIDE = design(`reg [35:0] m [0:511]; reg [35:0] o = 0; integer i; initial for (i = 0; i < 512; i = i + 1) m[i] = i * 40'h123456789;
  always @(posedge clk) begin if (we) m[r[2:0]] <= r[40:5]; if (en) o <= m[r[10:8]]; end
  assign d = o;`);
// one of 36 bits, a port, written by bytes: a single port
const ONE = design(`(* ram_style = "block" *) reg [35:0] m [0:511]; reg [35:0] o = 0; integer i; initial for (i = 0; i < 512; i = i + 1) m[i] = i * 40'h123456789;
  always @(posedge clk) if (en) begin if (we) begin if (r[30]) m[r[2:0]][8:0] <= r[13:5]; if (r[31]) m[r[2:0]][26:18] <= r[22:14]; if (r[32]) m[r[2:0]][35:27] <= r[31:23]; end else o <= m[r[2:0]]; end
  assign d = o;`);
const PLAIN = design('assign d = r[35:0] ^ {36{r[1]}};');

for (const [what, board, text, cells] of [
  ['a pROM of 8 bits', 'Tang Nano 9K', rom(8), { ROM: 1 }], ['a pROM of 16 bits', 'Tang Nano 9K', rom(16), { ROM: 1 }], ['a pROM of 32 bits', 'Tang Nano 9K', rom(32), { ROM: 1 }],
  ['a pROMX9 of 18 bits', 'Tang Nano 9K', rom(18), { ROM: 1 }], ['a pROMX9 of 36 bits', 'Tang Nano 9K', rom(36), { ROM: 1 }],
  ['an SDPB of 8 bits', 'Tang Nano 9K', sdp(8), { SDP: 1 }], ['an SDPB of 16 bits', 'Tang Nano 9K', sdp(16), { SDP: 1 }], ['an SDPB of 32 bits', 'Tang Nano 9K', sdp(32), { SDP: 1 }], ['an SDPX9B of 18 bits', 'Tang Nano 9K', sdp(18), { SDP: 1 }],
  ['an SP of 16 bits', 'Tang Nano 9K', sp(16), { SP: 1 }], ['an SP of 32 bits', 'Tang Nano 9K', sp(32), { SP: 1 }], ['an inferred RAM of 36 bits', 'Tang Nano 9K', ONE, { SP: 1 }], ['a DPB of 16 bits', 'Tang Nano 9K', dp16, { DP: 1 }],
  ['a memory of 36 bits', 'Tang Nano 9K', WIDE, { SDP: 1 }], ['a memory of 36 bits, divided', 'Tang Primer 25K', WIDE, { SDP: 2, PINCFG: 1 }],
  ['no RAM', 'Tang Primer 25K', PLAIN, { PINCFG: 1 }], ['no RAM', 'Tang Nano 1K', PLAIN, { BANDGAP: 1 }]]) {
  test(`#10585 ${what} on the ${board}: the Post-Place & Route model compiles with no message and does what the source does`, async () => {
    const [dev, ucf] = BOARDS[board], files = {}, log = [];
    const r = await runFlow({ top: 't', family: 'gowin', ...dev, steps: ['synth', 'translate', 'par'] }, { log: (l) => log.push(l), sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf, ucfName: 't.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, x) => { files[n] = x; return n; }, read: (n) => files[n] ?? null, save: () => {} });
    assert.ok(r.ok, `${r.error}\n${log.slice(-8).join('\n')}`);
    const routed = files['open/routed.json'], types = Object.values(Object.values(JSON.parse(routed).modules)[0].cells).map((c) => c.type);
    for (const [k, n] of Object.entries(cells)) assert.equal(types.filter((x) => x === k).length, n, `the routed ${k}`);
    const net = { path: 'r.v', lang: 'verilog', text: await routedModel(routed, { family: 'gowin', run: yosysNode, name: 'r' }) }, src = { path: 't.v', lang: 'verilog', text };
    const tb = { path: 'tb.v', lang: 'verilog', text: `module tb;
  reg clk = 0, en = 0, we = 0, s = 0; wire a, b; reg last = 0; reg [31:0] x = 32'h1234ABCD; integer n, bad = 0, changes = 0;
  t u0 (.clk(clk), .en(en), .we(we), .s(s), .q(a));
  r u1 (.clk(clk), .en(en), .we(we), .s(s), .q(b));
  initial begin
    for (n = 0; n < 600; n = n + 1) begin
      #10 x = {x[30:0], x[31] ^ x[21] ^ x[1] ^ x[0]}; en = x[8] | x[9]; we = x[3] & x[12]; s = x[2];
      #10 if (a !== b) bad = bad + 1;
      if (a !== last) changes = changes + 1;
      last = a;
      #10 clk = 1; #10 clk = 0;
    end
    $display("bad %0d", bad);
    if (changes > 40) $display("alive");
  end
endmodule
` };
    const s = simulate([...primitiveSources([net, src]), net, src, tb], 'tb', { until: 1e9 });
    assert.deepEqual([...s.lib.errors, ...s.design.diags].map((d) => d.message), []);
    assert.deepEqual(s.sim.log.map((e) => e.text), ['bad 0', 'alive']);
  });
}

test('#10585 the pins: a ROM under 32 bits read by port B from pin 18 on, its BLK_SEL left out; a wide single port\'s byte enables from port B; every ninth data pin of 16 bits passed over; PINCFG and BANDGAP gone', () => {
  const bin = (n) => n.toString(2).padStart(32, '0'), vec = (p, at) => Object.fromEntries(at.map((k, i) => [`${p}${k}`, [100 + i]])), out = (p, at) => Object.fromEntries(at.map((k) => [`${p}${k}`, 'output']));
  const at16 = [18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31, 32, 33, 34];
  const cells = { rom: { type: 'ROM', parameters: { BIT_WIDTH: bin(16), BLK_SEL: '111' }, port_directions: out('DO', at16), connections: { CLKB: [2], CEB: [3], OCEB: [4], RESETB: [5], CEA: ['0'], ADB4: [6], ...vec('DO', at16) } },
    wide: { type: 'SP', parameters: { BIT_WIDTH: bin(36) }, port_directions: {}, connections: { AD0: [10], AD1: [11], AD2: ['0'], AD3: ['0'], AD4: ['0'], ADB0: [12], ADB1: [13], ADB2: ['0'] } },
    pin: { type: 'PINCFG', parameters: {}, port_directions: {}, connections: {} }, gap: { type: 'BANDGAP', parameters: {}, port_directions: {}, connections: {} } };
  const c = JSON.parse(gowinRoutedCells(JSON.stringify({ modules: { top: { ports: {}, netnames: {}, cells } } }))).modules.top.cells;
  assert.deepEqual(Object.keys(c), ['rom', 'wide']);
  assert.deepEqual(c.wide.connections.AD.slice(0, 5), [10, 11, 12, 13, '0']);
  assert.deepEqual([c.rom.type, c.rom.parameters, c.rom.connections.CLK, c.rom.connections.CE, c.rom.connections.OCE, c.rom.connections.RESET, c.rom.connections.AD[4]], ['pROM', { BIT_WIDTH: bin(16) }, [2], [3], [4], [5], 6]);
  assert.deepEqual(c.rom.connections.DO.slice(0, 16), Array.from({ length: 16 }, (_, i) => 100 + i));
});
