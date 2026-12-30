// The designs of test/gowin-vendor-fuses.test.js: what Gowin's tools write and Apicula 0.32 does not (#11454, #11461, #11463). On the Tang
// Nano 9K but for those with a part: the 20K's and the 1K's.
import { DIFF_IO } from './designs.mjs';

const N20 = { device: 'gw2ar-18c', pkg: 'qn88', speed: '-8', chip: 'GW2A-18C' }, N1 = { device: 'gw1nz-1', pkg: 'qn48', speed: '-6', chip: 'GW1NZ-1' };
const pins = o => Object.entries(o).map(([p, n]) => `IO_LOC "${p}" ${n};\n`).join('');
/** An LVDS output of a counter's bit, with more ports and text. */
export const lvds = (type, ports = '', body = '') => `module t(input clk, output p, output n${ports});\n  reg [1:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n${body}  ${type} u (.I(c[1]), .O(p), .OB(n));\nendmodule\n`;
export const T9 = pins({ clk: 52, p: 62, n: 61 }), X = pins({ x: 25, o: 63 }), OUT = ', input x, output o', PASS = '  assign o = x;\n';
const E9 = pins({ clk: 52, p: 80, n: 79 });
// a block RAM's bits all used, fed by a shift register; the byte enables (the address's low bits) constant
const ram = (w, body) => `module t(input clk, en, we, s, output q);\n  reg [35:0] r = 36'h5A3C71;\n  always @(posedge clk) r <= {r[34:0], r[35] ^ r[16] ^ s};\n  wire [${w - 1}:0] d;\n  assign q = ^d;\n  ${body}\nendmodule\n`;
const sdpb = (a, b, x9 = false) => ram(x9 ? 36 : 32, `${x9 ? 'SDPX9B' : 'SDPB'} #(.BIT_WIDTH_0(${a}), .BIT_WIDTH_1(${b}), .READ_MODE(1'b0), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CEA(we), .RESETA(1'b0), .CLKB(clk),
    .CEB(en), .OCE(1'b1), .RESETB(1'b0), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA({5'b0, r[4:0], 4'b1111}), .ADB({5'b0, r[12:8], 4'b0000}), .DI(r[${x9 ? 35 : 31}:0]), .DO(d));`);
const dpb = (a, b) => ram(32, `DPB #(.BIT_WIDTH_0(${a}), .BIT_WIDTH_1(${b}), .READ_MODE0(1'b0), .READ_MODE1(1'b0), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00), .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CEA(en), .OCEA(en), .RESETA(1'b0),
    .WREA(we), .CLKB(clk), .CEB(en), .OCEB(en), .RESETB(1'b0), .WREB(1'b0), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA({5'b0, r[4:0], 4'b0011}), .ADB({5'b0, r[12:8], 4'b0011}), .DIA(r[15:0]), .DIB(r[31:16]), .DOA(d[15:0]), .DOB(d[31:16]));`);
const sp = w => ram(32, `SP #(.BIT_WIDTH(${w}), .READ_MODE(1'b0), .WRITE_MODE(2'b00), .BLK_SEL(3'b000), .RESET_MODE("SYNC")) ram (.CLK(clk), .CE(en), .OCE(1'b1), .RESET(1'b0), .WRE(we), .BLKSEL(3'b000), .AD({5'b0, r[4:0], 4'b0011}), .DI(r[31:0]), .DO(d));`);
const pll = (i, f, o) => `module t(input clk, output reg q);\n  wire fast;\n  rPLL #(.FCLKIN("27"), .IDIV_SEL(${i}), .FBDIV_SEL(${f}), .ODIV_SEL(${o}), .DEVICE("GW1NR-9C")) u (.CLKIN(clk), .CLKFB(1'b0), .RESET(1'b0), .RESET_P(1'b0), .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b0), .CLKOUT(fast));\n  always @(posedge fast) q <= ~q;\nendmodule\n`;
const R9 = pins({ clk: 52, en: 25, we: 26, s: 40, q: 41 }), R20 = pins({ clk: 4, en: 25, we: 26, s: 29, q: 31 }), R1 = pins({ clk: 47, en: 13, we: 44, s: 9, q: 10 });

export const DESIGNS = {
  // #11454: a true pair, an emulated one and a tristate output, each alone in its bank; the emulated pair beside LVCMOS33 outputs (elvds…)
  ...Object.fromEntries(['tlvds', 'tlvdst', 'lvdsddr', 'elvds', 'elvdst', 'elvdsio'].map(k => [k, { ...DIFF_IO[k], top: k }])),
  emulated_alone: { text: lvds('ELVDS_OBUF'), cst: E9 },
  emulated_25e: { text: lvds('ELVDS_OBUF'), cst: `${E9}IO_PORT "p" IO_TYPE=LVDS25E;\n` },
  tristate_33: { text: 'module t(input clk, e, output o);\n  reg c = 0;\n  always @(posedge clk) c <= ~c;\n  assign o = e ? c : 1\'bz;\nendmodule\n', cst: `${pins({ clk: 52, e: 25, o: 63 })}IO_PORT "o" IO_TYPE=LVCMOS33;\n` },
  true_20k: { text: lvds('TLVDS_OBUF'), cst: pins({ clk: 4, p: 33, n: 34 }), part: N20 },
  // #11461
  pll_32: { text: pll(3, 2, 32), cst: `${pins({ clk: 52, q: 10 })}IO_PORT "q" IO_TYPE=LVCMOS33;\n` },
  // #11463: port A's and B's mark, A's alone
  ...Object.fromEntries([[16, 16], [16, 32], [16, 8]].map(([a, b]) => [`sdpb_${a}_${b}`, { text: sdpb(a, b), cst: R9 }])),
  sdpx9b_18_18: { text: sdpb(18, 18, true), cst: R9 }, sdpx9b_18_9: { text: sdpb(18, 9, true), cst: R9 },
  dpb_16_16: { text: dpb(16, 16), cst: R9 }, sdpb_20k: { text: sdpb(16, 16), cst: R20, part: N20 },
  sp_1k: { text: sp(8), cst: R1, part: N1 }, sdpb_1k: { text: sdpb(8, 8), cst: R1, part: N1 },
};
