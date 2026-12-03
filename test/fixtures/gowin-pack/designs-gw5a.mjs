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
