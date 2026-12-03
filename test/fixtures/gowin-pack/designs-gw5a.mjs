// The GW5A-25A's primitives' test designs (#7041) on the Tang Primer 25K (its 50 MHz clock on E2, its LEDs READY and DONE, a
// Pmod pin): { cst, text, cells: the primitive's cells in the routed design, clocks: the flow's clocks and the frequencies asked
// (MHz) }. Their routed designs' and Apicula 0.32's .fs's SHA-256 are in apicula-0.32-gw5a-25a.json (primitives);
// test/gowin-pll-osc-gw5a.test.js builds them and compares Silinx's .fs.
const CST = 'IO_LOC "clk" E2;\nIO_LOC "led[0]" E8;\nIO_LOC "led[1]" D7;\nIO_LOC "led[2]" G11;\n';
const LEDS2 = 'IO_LOC "led[0]" E8;\nIO_LOC "led[1]" D7;\n';
const counter = (clk, bits, out) => `  reg [${bits - 1}:0] c_${clk} = 0;\n  always @(posedge ${clk}) begin c_${clk} <= c_${clk} + 1; ${out}; end\n`;
// (every ODIVn_SEL given: gowin_pack's defaults' 8s are not binary, it fails on a PLLA without them)
const ODIVS = o => [0, 1, 2, 3, 4, 5, 6].map(i => `.ODIV${i}_SEL(${o[i] ?? 8})`).join(', ');
const P = ".RESET(1'b0), .PLLPWD(1'b0), .CLKFB(1'b0)";
const ROM = `  reg [7:0] rom [0:511];\n  integer i; initial for (i = 0; i < 512; i = i + 1) rom[i] = i * 7 + 3;\n  reg [7:0] q; reg [8:0] a = 0;\n  always @(posedge o) begin a <= a + 1; q <= rom[a]; end\n`;

/** The PLLA and the OSCA. */
export const GW5A_CLOCKS = {
  // 50 MHz to 100 MHz (VCO 800 MHz), every output on (gowin_pack's default), CLKOUT0 used
  plla: { cst: CST.replace(/IO_LOC "led\[2\]".*\n/, ''), cells: { PLLA: 1 }, clocks: [['o', 100]],
    text: `module plla(input clk, output reg [1:0] led);\n  wire o, lock;\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(1), .FBDIV_SEL(1), .MDIV_SEL(16), ${ODIVS([8])}) u (.CLKIN(clk), .CLKOUT0(o), .LOCK(lock), ${P});\n${counter('o', 25, 'led <= {lock, c_o[24]}')}endmodule\n` },
  // three outputs, the VCO at 1500 MHz (the charge pump's other gain), CLKOUT1's phase, CLKOUT3..6 off
  plla2: { cst: CST, cells: { PLLA: 1 }, clocks: [['o', 100], ['p', 75], ['q', 25]],
    text: `module plla2(input clk, output reg [2:0] led);\n  wire o, p, q, lock;\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(1), .FBDIV_SEL(1), .MDIV_SEL(30), ${ODIVS([15, 20, 60])}, .CLKOUT1_PE_COARSE(2), .CLKOUT3_EN("FALSE"), .CLKOUT4_EN("FALSE"), .CLKOUT5_EN("FALSE"), .CLKOUT6_EN("FALSE")) u (.CLKIN(clk), .CLKOUT0(o), .CLKOUT1(p), .CLKOUT2(q), .LOCK(lock), ${P});\n${counter('o', 25, 'led[0] <= c_o[24]')}${counter('p', 25, 'led[1] <= c_p[24] & lock')}${counter('q', 23, 'led[2] <= c_q[22]')}endmodule\n` },
  // a 10 MHz reference (IDIV 5), the VCO at 900 MHz, CLKOUT0's duty; an initialized ROM on its clock (the slot's CRC going on
  // into the block SRAMs' lines)
  plla3: { cst: CST, cells: { PLLA: 1, SP: 1 }, clocks: [['o', 100]],
    text: `module plla3(input clk, output reg [2:0] led);\n  wire o, lock;\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(5), .FBDIV_SEL(1), .MDIV_SEL(90), ${ODIVS([9])}, .CLKOUT0_DT_DIR(0), .CLKOUT0_DT_STEP(2)) u (.CLKIN(clk), .CLKOUT0(o), .LOCK(lock), ${P});\n${ROM}${counter('o', 25, 'led <= {q[0] ^ q[7], lock, c_o[24]}')}endmodule\n` },
  // two PLLs: two slots, in the order gowin_pack places them
  plla4: { cst: CST, cells: { PLLA: 2 }, clocks: [['o', 100], ['p', 75]],
    text: `module plla4(input clk, output reg [2:0] led);\n  wire o, p, l1, l2;\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(1), .FBDIV_SEL(1), .MDIV_SEL(16), ${ODIVS([8])}) u (.CLKIN(clk), .CLKOUT0(o), .LOCK(l1), ${P});\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(1), .FBDIV_SEL(2), .MDIV_SEL(9), ${ODIVS([12])}) v (.CLKIN(clk), .CLKOUT0(p), .LOCK(l2), ${P});\n${counter('o', 25, 'led[0] <= c_o[24]')}${counter('p', 25, 'led[1] <= c_p[24]')}  always @(posedge clk) led[2] <= l1 & l2;\nendmodule\n` },
  // the oscillator by 10, by 3 (its code 0 on the GW5A-25A) and by 128: its fuses in both of its cells
  osca: { cst: LEDS2, cells: { OSCA: 1 }, clocks: [['clk', 21]],
    text: `module osca(output reg [1:0] led);\n  wire clk;\n  OSCA #(.FREQ_DIV(10)) u (.OSCOUT(clk), .OSCEN(1'b1));\n${counter('clk', 24, 'led <= c_clk[23:22]')}endmodule\n` },
  osca3: { cst: LEDS2, cells: { OSCA: 1 }, clocks: [['clk', 70]],
    text: `module osca3(output reg [1:0] led);\n  wire clk;\n  OSCA #(.FREQ_DIV(3)) u (.OSCOUT(clk), .OSCEN(1'b1));\n${counter('clk', 24, 'led <= c_clk[23:22]')}endmodule\n` },
  osca128: { cst: LEDS2, cells: { OSCA: 1 }, clocks: [['clk', 1.64]],
    text: `module osca128(output reg [1:0] led);\n  wire clk;\n  OSCA #(.FREQ_DIV(128)) u (.OSCOUT(clk), .OSCEN(1'b1));\n${counter('clk', 20, 'led <= c_clk[19:18]')}endmodule\n` },
};

// the I/O logic (#7041): the Pmod J4's pins, the fast clock a PLLA's 200 MHz (VCO 800 MHz), the parallel clock its CLKDIV's
const IOC = (pins) => `IO_LOC "clk" E2;\n${pins.map(([n, p]) => `IO_LOC "${n}" ${p};\n`).join('')}`;
const J4 = ['G11', 'D11', 'B11', 'C11', 'G10', 'D10', 'B10', 'C10'];
const LEDN = n => Array.from({ length: n }, (_, i) => [`led[${i}]`, J4[i + 1]]);
const PLL200 = `  wire fclk, pclk, lock;\n  PLLA #(.FCLKIN("50"), .IDIV_SEL(1), .FBDIV_SEL(1), .MDIV_SEL(16), ${ODIVS([4])}, .CLKOUT1_EN("FALSE"), .CLKOUT2_EN("FALSE"), .CLKOUT3_EN("FALSE"), .CLKOUT4_EN("FALSE"), .CLKOUT5_EN("FALSE"), .CLKOUT6_EN("FALSE")) pll (.CLKIN(clk), .CLKOUT0(fclk), .LOCK(lock), ${P});\n`;
const DIV = m => `  CLKDIV #(.DIV_MODE("${m}")) div (.HCLKIN(fclk), .RESETN(lock), .CALIB(1'b0), .CLKOUT(pclk));\n`;
const COUNT = w => `  reg [${w - 1}:0] c = 0;\n  always @(posedge pclk) c <= c + 1;\n`;
const DS = n => Array.from({ length: n }, (_, i) => `.D${i}(c[${i}])`).join(', ');
const QS = n => Array.from({ length: n }, (_, i) => `.Q${i}(q[${i}])`).join(', ');
const IN = ".RESET(1'b0), .CALIB(1'b0)";
const ser = (name, n, m, ports, extra = '') => ({ cst: IOC([['q', J4[0]], ...LEDN(1)]), cells: { [name.toUpperCase()]: 1, CLKDIV: 1, PLLA: 1 },
  text: `module ${name}(input clk, output q, output reg [0:0] led);\n${PLL200}${DIV(m)}${COUNT(n)}  always @(posedge pclk) led <= c[${n - 1}];\n  ${name.toUpperCase()} u (${[DS(n), ports].filter(Boolean).join(', ')}, .PCLK(pclk), .FCLK(fclk), .RESET(1'b0), ${extra}.Q${name === 'oser4' || name === 'oser8' ? '0' : ''}(q)${name === 'oser4' || name === 'oser8' ? ', .Q1()' : ''});\nendmodule\n` });
// (a deserialiser takes its pin's pair too: its LEDs on the Pmod J5)
const J5 = ['A11', 'E11', 'K11', 'L5'];
const des = (name, n, m) => ({ cst: IOC([['d', J4[0]], ...J5.map((p, i) => [`led[${i}]`, p])]), cells: { [name.toUpperCase()]: 1, CLKDIV: 1, PLLA: 1 },
  text: `module ${name}(input clk, input d, output reg [3:0] led);\n${PLL200}${DIV(m)}  wire [${n - 1}:0] q;\n  ${name.toUpperCase()} u (.D(d), .PCLK(pclk), .FCLK(fclk), ${IN}, ${QS(n)});\n  always @(posedge pclk) led <= ${Array.from({ length: Math.ceil(n / 4) }, (_, k) => `q[${Math.min(n - 1, k * 4 + 3)}:${k * 4}]`).join(' ^ ')};\nendmodule\n` });

/** The I/O logic: DDR in and out, the serialisers and deserialisers by 4, 8, 10 and 7 (their CLKDIV by 2, 4, 5 and 3.5). Not
 *  here: CLKDIV2 (only a CLKDIV's input, no fuses of its own on the GW5A) and IODELAY (Yosys fails on it for the GW5A). */
export const GW5A_IOLOGIC = {
  oddr: { cst: IOC([['q', J4[0]], ...LEDN(1)]), cells: { ODDR: 1 },
    text: `module oddr(input clk, output q, output reg [0:0] led);\n  reg [1:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[1]; end\n  ODDR u (.D0(c[0]), .D1(c[1]), .TX(1'b0), .CLK(clk), .Q0(q), .Q1());\nendmodule\n` },
  oddrc: { cst: IOC([['q', J4[0]], ...LEDN(1)]), cells: { ODDRC: 1 },
    text: `module oddrc(input clk, output q, output reg [0:0] led);\n  reg [2:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[2]; end\n  ODDRC u (.D0(c[0]), .D1(c[1]), .TX(1'b0), .CLK(clk), .CLEAR(c[2]), .Q0(q), .Q1());\nendmodule\n` },
  iddr: { cst: IOC([['d', J4[0]], ...LEDN(2)]), cells: { IDDR: 1 },
    text: `module iddr(input clk, input d, output reg [1:0] led);\n  wire q0, q1;\n  IDDR u (.D(d), .CLK(clk), .Q0(q0), .Q1(q1));\n  always @(posedge clk) led <= {q0, q1};\nendmodule\n` },
  iddrc: { cst: IOC([['d', J4[0]], ...LEDN(2)]), cells: { IDDRC: 1 },
    text: `module iddrc(input clk, input d, output reg [1:0] led);\n  wire q0, q1; reg r = 0;\n  IDDRC u (.D(d), .CLK(clk), .CLEAR(r), .Q0(q0), .Q1(q1));\n  always @(posedge clk) begin r <= ~r; led <= {q0, q1}; end\nendmodule\n` },
  oser4: ser('oser4', 4, '2', ".TX0(1'b0), .TX1(1'b0)"),
  oser8: ser('oser8', 8, '4', ".TX0(1'b0), .TX1(1'b0), .TX2(1'b0), .TX3(1'b0)"),
  oser10: ser('oser10', 10, '5', ''),
  ovideo: ser('ovideo', 7, '3.5', ''),
  ides4: des('ides4', 4, '2'),
  ides8: des('ides8', 8, '4'),
  ides10: des('ides10', 10, '5'),
  ivideo: des('ivideo', 7, '3.5'),
};

/** The DCS (#7041): nextpnr-himbaechel-gowin 0.11.825 crashes routing a design with one on the GW5A, so these are the 25K counter's
 *  routed design (count-gw5a-25a.routed.json.gz) with DCS cells added by dcsNetlist, each '<col>:<num>:<DCS_MODE>' at
 *  X<col>Y18/DCS<num>: the four of the eight gowin_pack packs (its spine's table in every tile with the cell's own, DCS<num + 6>). */
export const GW5A_DCS = {
  dcsA: ['48:0:RISING'], dcsB: ['47:1:FALLING'], dcsC: ['43:0:CLK2'], dcsD: ['44:1:GND'], dcs4: ['48:0:CLK0', '47:1:VCC', '43:0:CLK3', '44:1:CLK1'],
};
/** The four gowin_pack refuses: their spine's table is not in every tile with the cell's own (its KeyError). */
export const GW5A_DCS_REFUSED = { '48:1': ['DCS6', 82], '47:0': ['DCS7', 80], '43:1': ['DCS6', 82], '44:0': ['DCS7', 80] };
/** A routed design (parsed) with the DCSs of specs added, as above. */
export function dcsNetlist(json, specs) {
  for (const s of specs) {
    const [c, n, m] = s.split(':');
    json.modules.top.cells[`dcs_${c}_${n}`] = { type: 'DCS', parameters: {}, attributes: { NEXTPNR_BEL: `X${c}Y18/DCS${n}`, DCS_MODE: m }, port_directions: {}, connections: {} };
  }
  return json;
}

// the DSPs (#7041): two counters' product reduced to the LEDs (Yosys's GW5A maps no `*` to them: the primitives instantiated)
const DCST = 'IO_LOC "clk" E2;\nIO_LOC "led[0]" E8;\nIO_LOC "led[1]" D7;\n';
const CNTS = (w, ...n) => n.map((x, i) => `  reg [${w - 1}:0] ${x} = 0;\n  always @(posedge clk) ${x} <= ${x} + ${i * 2 + 1};\n`).join('');
const NOCTL = ".CLK(2'b0), .CE(2'b0), .RESET(2'b0)";

/** The GW5A's DSPs: MULT12X12 (with its registers, and the macro's two), MULTALU27X18, MULTADDALU12X12, MULT27X36 (two
 *  MULTALU27X18, its main and aux). */
export const GW5A_DSP = {
  mult12: { cst: DCST, cells: { MULT12X12: 1 },
    text: `module mult12(input clk, output reg [1:0] led);\n${CNTS(12, 'a', 'b')}  wire [23:0] p;\n  always @(posedge clk) led <= {^p[23:12], ^p[11:0]};\n  MULT12X12 u (.DOUT(p), .A(a), .B(b), ${NOCTL});\nendmodule\n` },
  mult12r: { cst: DCST, cells: { MULT12X12: 1 },
    text: `module mult12r(input clk, output reg [1:0] led);\n${CNTS(12, 'a', 'b')}  wire [23:0] p;\n  MULT12X12 #(.AREG_CLK("CLK0"), .AREG_CE("CE0"), .AREG_RESET("RESET0"), .BREG_CLK("CLK0"), .BREG_CE("CE0"), .BREG_RESET("RESET0"), .OREG_CLK("CLK0"), .OREG_CE("CE0"), .OREG_RESET("RESET0")) u (.DOUT(p), .A(a), .B(b), .CLK({1'b0, clk}), .CE(2'b01), .RESET(2'b0));\n  always @(posedge clk) led <= {^p[23:12], ^p[11:0]};\nendmodule\n` },
  mult12x2: { cst: DCST, cells: { MULT12X12: 2 },
    text: `module mult12x2(input clk, output reg [1:0] led);\n${CNTS(12, 'a', 'b', 'c', 'd')}  wire [23:0] p, q;\n  MULT12X12 u (.DOUT(p), .A(a), .B(b), ${NOCTL});\n  MULT12X12 v (.DOUT(q), .A(c), .B(d), ${NOCTL});\n  always @(posedge clk) led <= {^p, ^q};\nendmodule\n` },
  multalu27: { cst: DCST, cells: { MULTALU27X18: 1 },
    text: `module multalu27(input clk, output reg [1:0] led);\n${CNTS(27, 'a')}${CNTS(18, 'b')}${CNTS(48, 'c')}  wire [47:0] p, caso; wire [26:0] soa;\n  MULTALU27X18 u (.DOUT(p), .CASO(caso), .SOA(soa), .A(a), .SIA(27'b0), .B(b), .C(c), .D(26'b0), .CASI(48'b0), .ACCSEL(1'b0), .PSEL(1'b0), .ASEL(1'b0), .PADDSUB(1'b0), .CSEL(1'b1), .CASISEL(1'b0), .ADDSUB(2'b0), ${NOCTL});\n  always @(posedge clk) led <= {^p[47:24], ^p[23:0]};\nendmodule\n` },
  multaddalu12: { cst: DCST, cells: { MULTADDALU12X12: 1 },
    text: `module multaddalu12(input clk, output reg [1:0] led);\n${CNTS(12, 'a', 'b', 'c', 'd')}  wire [47:0] p, caso;\n  MULTADDALU12X12 u (.DOUT(p), .CASO(caso), .A0(a), .B0(b), .A1(c), .B1(d), .CASI(48'b0), .ACCSEL(1'b0), .CASISEL(1'b0), .ADDSUB(2'b0), ${NOCTL});\n  always @(posedge clk) led <= {^p[47:24], ^p[23:0]};\nendmodule\n` },
  mult27x36: { cst: DCST, cells: { MULTALU27X18: 2 },
    text: `module mult27x36(input clk, output reg [1:0] led);\n${CNTS(27, 'a')}${CNTS(36, 'b')}  wire [62:0] p;\n  MULT27X36 u (.DOUT(p), .A(a), .B(b), .D(26'b0), ${NOCTL}, .PSEL(1'b0), .PADDSUB(1'b0));\n  always @(posedge clk) led <= {^p[62:31], ^p[30:0]};\nendmodule\n` },
};
