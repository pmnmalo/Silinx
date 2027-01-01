// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Pano Logic G2 (#12105, part of #12100): a thin client with a Spartan-6, the XC6SLX150 in its revisions A and B, the
// XC6SLX100 in its revision C. The G1 (Spartan-3E) is in core/boards.js.
//
// Where its pins come from (facts alone: no file of these projects is copied):
// - cyrozap's reverse engineering, Pano.ucf of github.com/cyrozap/Pano-Logic-Zero-Client-G2-FPGA-Demo (Apache-2.0), the same
//   pins in github.com/tomverbeure/panologic-g2 (Apache-2.0): every pin below but the SPI flash's;
// - LiteX's pano_logic_g2 platform, github.com/litex-hub/litex-boards (BSD-2-Clause): the SPI flash's, UG385's configuration
//   pins CSO_B, CCLK, MOSI and MISO of the package; it has the clock's, LEDs', button's, Ethernet's and DDR2's pins too, the same;
// - the clock: panologic-g2's README. A 25 MHz oscillator drives the Ethernet PHY, whose 125CLK output is the FPGA's Y13: 25 MHz
//   while the PHY is in reset (eth_rst_n low, or left alone: bitgen pulls an unused pin down), 125 MHz once it is out of it;
// - the revisions and their flashes: panologic-g2's wiki.
// Every pin is bonded on both parts, each bank at one voltage (Xilinx's package files): 0 and 2 at 3.3 V, 1 and 3 (the DDR2) at 1.8 V.
//
// What only a real board can confirm: the speed grade of revision C's FPGA (the wiki says -3, LiteX builds for -2; -2 here: a
// design that meets its timing at -2 meets it at -3), revision A's pins (its PCB is another; the pins are revision B's and C's).

const LX150 = { family: 'spartan6', part: 'xc6slx150', package: 'fgg484', speed: '-2' };
const LX100 = { family: 'spartan6', part: 'xc6slx100', package: 'fgg484', speed: '-2' };

// a part's pins, the lowest bit's first; at 3.3 V but the DDR2's
const io = (group) => (name, label, dir, pins, more = {}) => ({ name, label, pins: pins.split(' '), dir, iostandard: 'LVCMOS33', group, ...more });
const dvi = io('DVI'), hdmi = io('Micro-HDMI'), eth = io('Ethernet'), usb = io('USB'), audio = io('Audio'), flash = io('SPI flash'), board = io('Board');
// a DDR2 memory's (`x` its letter; a memory controller's own constraints give its pins SSTL18_II)
const ddr2 = (x, pins) => [['dq', 'data DQ0..DQ15', 'inout'], ['a', 'address A0..A12', 'out'], ['ba', 'bank address BA0..BA2', 'out'],
  ['ras_n', 'RAS (active low)', 'out'], ['cas_n', 'CAS (active low)', 'out'], ['we_n', 'write enable (active low)', 'out'], ['cke', 'clock enable', 'out'],
  ['odt', 'on-die termination', 'out'], ['dm', 'data masks LDM, UDM', 'out'], ['dqs_p', 'data strobes LDQS, UDQS', 'inout'], ['dqs_n', 'data strobes LDQS#, UDQS#', 'inout'],
  ['ck_p', 'clock CK', 'out'], ['ck_n', 'clock CK#', 'out']]
  .map(([n, what, dir]) => io(`DDR2 ${x.toUpperCase()}`)(`ddr2${x}_${n}`, `DDR2 ${x.toUpperCase()} ${what}`, dir, pins[n], { iostandard: 'LVCMOS18' }));

const G2 = {
  id: 'panologic-g2',
  name: 'Pano Logic G2',
  vendor: 'Pano Logic',
  device: LX150,
  variants: [
    { id: '150', label: 'Revisions A and B (XC6SLX150)', device: LX150, default: true },
    { id: '100', label: 'Revision C (XC6SLX100)', device: LX100 },
  ],
  deviceNotes: 'The revision is on the label with the MAC address: A and B have the XC6SLX150, C the XC6SLX100. Revision C\'s speed grade is -3 by the panologic-g2 wiki, -2 by LiteX: -2 here, whose timing holds on both (check your chip marking). The clock is 25 MHz while the Ethernet PHY is in reset (eth_rst_n low or not used), 125 MHz once it is out of it. Revision A has another PCB: its pins are not confirmed. DVI and micro-HDMI are behind Chrontel CH7301C transmitters, set up over dvi_i2c.',
  speedVerified: false,
  jtagChain: [{ name: 'xc6slx150/xc6slx100', role: 'fpga' }],
  flash: { type: 'spi', part: 'M25P128 (revision B), M25P64 (revision C)', xcf: false, verified: false,
    note: '128 Mbit (revision B) or 64 Mbit (revision C) SPI flash, with Pano Logic\'s own firmware in it; written through the FPGA with an external JTAG cable.' },
  programmer: {
    preferred: 'xc3sprog',
    tools: {
      xc3sprog: { cable: 'jtaghs2', position: 0, onboard: false, verified: false, note: 'An external cable on the small 6-pin JTAG connector (the G1\'s pin order; GND the pin farthest from the FPGA).' },
      impact: { cable: 'auto', position: 1, onboard: false, note: 'An external cable on the 6-pin JTAG connector.' },
    },
  },
  source: 'cyrozap\'s Pano.ucf and tomverbeure/panologic-g2 (Apache-2.0); LiteX\'s pano_logic_g2 platform (BSD-2-Clause)',
  sourceUrl: 'https://github.com/tomverbeure/panologic-g2',
  resources: [
    board('clk', 'Clock: 25 MHz with the Ethernet PHY in reset (eth_rst_n low or not used), 125 MHz out of it', 'in', 'Y13', { group: 'Clock', extra: { period: '40 ns' } }),
    board('led', 'LEDs: green, blue, red (one light, in the Pano button)', 'out', 'F13 H13 E12', { group: 'LEDs', extra: { activeHigh: true } }),
    board('btn', 'Pano button (active low)', 'in', 'H12', { pull: 'up', group: 'Buttons', extra: { activeLow: true } }),
    dvi('dvi_d', 'DVI data D0..D11 (to its CH7301C)', 'out', 'D17 A14 A15 A16 A17 A18 D14 B14 B16 B18 E16 D15'),
    dvi('dvi_clk_p', 'DVI pixel clock XCLK', 'out', 'E14'),
    dvi('dvi_clk_n', 'DVI pixel clock XCLK#', 'out', 'F15'),
    dvi('dvi_hsync', 'DVI HSYNC', 'out', 'F12'),
    dvi('dvi_vsync', 'DVI VSYNC', 'out', 'C16'),
    dvi('dvi_de', 'DVI data enable', 'out', 'F14'),
    dvi('dvi_rst_n', 'DVI transmitter\'s reset (active low)', 'out', 'C15'),
    dvi('dvi_hpd_n', 'DVI hot-plug interrupt (active low)', 'in', 'D13'),
    dvi('dvi_scl', 'DVI DDC SCL', 'inout', 'C14'),
    dvi('dvi_sda', 'DVI DDC SDA', 'inout', 'C17'),
    dvi('dvi_i2c_scl', 'Both transmitters\' I2C SPC', 'inout', 'E8'),
    dvi('dvi_i2c_sda', 'Both transmitters\' I2C SPD', 'inout', 'D9'),
    hdmi('hdmi_d', 'Micro-HDMI data D0..D11 (to its CH7301C)', 'out', 'T18 U16 V17 V19 V18 W17 Y17 Y15 Y18 Y19 AB21 T17'),
    hdmi('hdmi_clk_p', 'Micro-HDMI pixel clock XCLK', 'out', 'T15'),
    hdmi('hdmi_hsync', 'Micro-HDMI HSYNC', 'out', 'AB15'),
    hdmi('hdmi_vsync', 'Micro-HDMI VSYNC', 'out', 'T16'),
    hdmi('hdmi_de', 'Micro-HDMI data enable', 'out', 'AB16'),
    hdmi('hdmi_rst_n', 'Micro-HDMI transmitter\'s reset (active low)', 'out', 'W18'),
    hdmi('hdmi_hpd_n', 'Micro-HDMI hot-plug interrupt (active low)', 'in', 'AB18'),
    hdmi('hdmi_scl', 'Micro-HDMI DDC SCL', 'inout', 'AA21'),
    hdmi('hdmi_sda', 'Micro-HDMI DDC SDA', 'inout', 'AB19'),
    eth('eth_rst_n', 'Ethernet PHY reset (active low; high makes the clock 125 MHz)', 'out', 'R11'),
    eth('eth_txd', 'Ethernet TXD0..TXD7', 'out', 'AB2 AB3 AB4 AB7 AB9 AB10 T7 Y10'),
    eth('eth_tx_en', 'Ethernet TX_EN', 'out', 'AA8'),
    eth('eth_tx_er', 'Ethernet TX_ER (not connected, by the source)', 'out', 'AB8'),
    eth('eth_tx_clk', 'Ethernet TX_CLK (from the PHY)', 'in', 'Y11'),
    eth('eth_gtx_clk', 'Ethernet GTX_CLK (to the PHY)', 'out', 'AA12'),
    eth('eth_rxd', 'Ethernet RXD0..RXD7', 'in', 'Y3 Y4 R9 R7 V9 R8 U9 Y9'),
    eth('eth_rx_dv', 'Ethernet RX_DV', 'in', 'Y7'),
    eth('eth_rx_er', 'Ethernet RX_ER', 'in', 'Y8'),
    eth('eth_rx_clk', 'Ethernet RX_CLK', 'in', 'AB11'),
    eth('eth_col', 'Ethernet COL', 'in', 'V7'),
    eth('eth_crs', 'Ethernet CRS', 'in', 'W4'),
    eth('eth_mdc', 'Ethernet MDC', 'out', 'AB6'),
    eth('eth_mdio', 'Ethernet MDIO', 'inout', 'AA2'),
    eth('eth_link_n', 'Ethernet link (active low)', 'in', 'AA4'),
    usb('ulpi_d', 'USB PHY ULPI data D0..D7 (USB3300)', 'inout', 'A7 B8 A8 D6 C6 B6 A6 A4'),
    usb('ulpi_dir', 'USB PHY ULPI DIR', 'in', 'C7'),
    usb('ulpi_nxt', 'USB PHY ULPI NXT', 'in', 'C5'),
    usb('ulpi_stp', 'USB PHY ULPI STP', 'out', 'A5'),
    usb('ulpi_clk', 'USB PHY ULPI 60 MHz clock', 'in', 'C12'),
    usb('ulpi_reset', 'USB PHY reset', 'out', 'C9'),
    usb('usb_clk', 'USB clock (from the FPGA)', 'out', 'W12'),
    usb('usb_rst_n', 'USB hub reset (active low)', 'out', 'W11'),
    audio('audio_bclk', 'Audio codec BCLK (WM8750)', 'inout', 'AB13'),
    audio('audio_adclrc', 'Audio codec ADCLRC', 'inout', 'W9'),
    audio('audio_adcdat', 'Audio codec ADCDAT (codec -> FPGA)', 'in', 'R13'),
    audio('audio_daclrc', 'Audio codec DACLRC', 'inout', 'U6'),
    audio('audio_dacdat', 'Audio codec DACDAT (FPGA -> codec)', 'out', 'Y14'),
    audio('audio_mclk', 'Audio codec MCLK', 'out', 'W14'),
    audio('audio_scl', 'Audio codec control SCLK', 'inout', 'U17'),
    audio('audio_sda', 'Audio codec control SDIN', 'inout', 'AB17'),
    flash('flash_cs_n', 'SPI flash CS (active low; CSO_B)', 'out', 'T5'),
    flash('flash_clk', 'SPI flash clock (CCLK)', 'out', 'Y21'),
    flash('flash_mosi', 'SPI flash MOSI', 'out', 'AB20'),
    flash('flash_miso', 'SPI flash MISO', 'in', 'AA20'),
    board('sys_rst_n', 'System reset SYSRST_N (active low)', 'in', 'AB14'),
    board('reset_out_n', 'RESET_OUT_N (active low)', 'out', 'AA6'),
    board('sleep_req', 'Power management SLEEP_REQ', 'inout', 'C13', { verified: false }),
    board('power_sleep', 'Power management POWER_SLEEP', 'inout', 'C10', { verified: false }),
    ...ddr2('a', { dq: 'N20 N22 M21 M22 J20 J22 K21 K22 P21 P22 R20 R22 U20 U22 V21 V22', a: 'F21 F22 E22 G20 F20 K20 K19 E20 C20 C22 G19 F19 D22', ba: 'J17 K17 H18',
      ras_n: 'H21', cas_n: 'H22', we_n: 'H19', cke: 'D21', odt: 'G22', dm: 'L19 M20', dqs_p: 'L20 T21', dqs_n: 'L22 T22', ck_p: 'H20', ck_n: 'J19' }),
    ...ddr2('b', { dq: 'N3 N1 M2 M1 J3 J1 K2 K1 P2 P1 R3 R1 U3 U1 V2 V1', a: 'H2 H1 H5 K6 F3 K3 J4 H6 E3 E1 G4 C1 D1', ba: 'G3 G1 F1',
      ras_n: 'K5', cas_n: 'K4', we_n: 'F2', cke: 'D2', odt: 'J6', dm: 'L4 M3', dqs_p: 'L3 T2', dqs_n: 'L1 T1', ck_p: 'H4', ck_n: 'H3' }),
  ],
};

// The parts added for gates-fpga and vga-fpga (#12161), none of them on the real board: the DVI daughter board, where its DVI, its
// button and its LEDs are, taken off, and the parts wired to its place on the main board's board-to-board connector. The
// connector's pins: twj42's table, in panologic-g2's README (pin 1 to 32, an outside and an inside row). Only those it is sure of
// (not the DVI's reset, `C15?`), and not the DVI's DDC lines (C14, C17) nor D9, which the micro-HDMI's transmitter shares. One is left over, D13 (pin 25 inside).
const added = (name, label, dir, pins, more = {}) => ({ name, label: `${label} (added, on the board-to-board connector)`, pins: pins.split(' '), dir, iostandard: 'LVCMOS33', ...more });
const PARTS = [
  added('led', 'LEDs LD0, LD1: pins 12 and 13 outside', 'out', 'F13 H13', { group: 'LEDs', extra: { activeHigh: true } }),
  added('btn', 'Push buttons BTN0..BTN3, to GND (0 when pressed): pins 11 outside, 8 outside, 8 inside, 9 outside', 'in', 'H12 B16 B18 E16', { pull: 'up', group: 'Buttons', extra: { activeLow: true } }),
  added('sw', 'Slide switches SW0..SW3, between GND and 3.3 V: pins 9, 11, 12 and 23 inside', 'in', 'D15 E14 F15 F14', { group: 'Switches' }),
  added('vga_red', 'VGA red R0..R2: pins 3 outside, 3 inside, 4 outside', 'out', 'D17 A14 A15', { group: 'VGA' }),
  added('vga_green', 'VGA green G0..G2: pins 4 inside, 5 outside, 5 inside', 'out', 'A16 A17 A18', { group: 'VGA' }),
  added('vga_blue', 'VGA blue B0..B1: pins 7 outside, 7 inside', 'out', 'D14 B14', { group: 'VGA' }),
  added('vga_hsync', 'VGA HSYNC: pin 20 inside', 'out', 'F12', { group: 'VGA' }),
  added('vga_vsync', 'VGA VSYNC: pin 21 inside', 'out', 'C16', { group: 'VGA' }),
];
const OFF = ['LEDs', 'Buttons', 'DVI'];   // (the daughter board's groups)

export const PANOLOGIC_G2_BOARDS = [
  G2,
  {
    ...G2, id: 'panologic-g2-parts', name: 'Pano Logic G2 + parts',
    deviceNotes: `With parts you add, none of them on the real board: two LEDs, four buttons, four switches and a VGA connector, wired to the board-to-board connector in place of the DVI daughter board, which is taken off with its own LEDs and button. Not tried on a board. ${G2.deviceNotes}`,
    resources: [
      G2.resources.find((r) => r.name === 'clk'),
      ...PARTS,
      ...G2.resources.filter((r) => r.name !== 'clk' && !OFF.includes(r.group)),
      io('Micro-HDMI')('dvi_i2c_scl', 'The micro-HDMI transmitter\'s I2C SPC', 'inout', 'E8'),
      io('Micro-HDMI')('dvi_i2c_sda', 'The micro-HDMI transmitter\'s I2C SPD', 'inout', 'D9'),
    ],
  },
];
