// Silinx - the iCE40's second board (#6637): Lattice's iCEstick (ICE40HX1K-STICK-EVN), an iCE40-HX1K in TQ144 on a USB
// stick. Its pins from IceStorm's icestick.pcf (YosysHQ/icestorm examples: the clock, the LEDs, the UART) and Amaranth's
// board file (amaranth-lang/amaranth-boards icestick.py: the IrDA transceiver, the Pmod J2, the headers J1 and J3). The
// board's own resources: the 12 MHz clock, LED1..LED5 (D1..D4 red, D5 green in their middle), the FT2232H's second
// channel as a UART, the IrDA transceiver. It has no switch, no button, no display: the examples' are on a breadboard on
// its connectors, as the iCEBreaker's Pmods (#2517): the display on the Pmod J2, the switches on J1, the anodes and the
// buttons on J3; vga's colours on J2 and its syncs on J3 (icestick-vga); none verified on a board. Its FT2232H writes the
// .bin into the SPI flash, which the FPGA loads (iceprog's -S, the CRAM, needs the board changed: not offered).

const PCF_SOURCE = 'icestick.pcf of IceStorm\'s iCEstick example (YosysHQ/icestorm) and Amaranth\'s icestick.py (its IrDA, Pmod and headers)';
const PCF_URL = 'https://github.com/YosysHQ/icestorm/blob/master/examples/icestick/icestick.pcf';
const device = { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' };
const io = 'SB_LVCMOS';

// the connectors' FPGA pins, in their pins' order: the Pmod J2 (1..4, 7..10), J1's and J3's pins 3..10 (1 and 2: 3.3 V, GND)
export const ICESTICK_PMOD = ['78', '79', '80', '81', '87', '88', '90', '91'];
export const ICESTICK_J1 = ['112', '113', '114', '115', '116', '117', '118', '119'];
export const ICESTICK_J3 = ['62', '61', '60', '56', '48', '47', '45', '44'];

const OWN = [
  { name: 'clk', label: '12 MHz oscillator (CLK)', pins: ['21'], dir: 'in', iostandard: io, group: 'Clock', extra: { period: '83.333 ns' } },
  { name: 'led', label: 'LEDs LED1..LED5 (D1..D4 red, D5 green)', pins: ['99', '98', '97', '96', '95'], dir: 'out', iostandard: io, group: 'LEDs', extra: { activeHigh: true } },
  { name: 'rx', label: 'UART RX (from the FT2232H\'s channel B)', pins: ['9'], dir: 'in', iostandard: io, group: 'UART' },
  { name: 'tx', label: 'UART TX (to the FT2232H\'s channel B)', pins: ['8'], dir: 'out', iostandard: io, group: 'UART' },
  { name: 'irda_tx', label: 'IrDA transceiver TXD', pins: ['105'], dir: 'out', iostandard: io, group: 'IrDA' },
  { name: 'irda_rx', label: 'IrDA transceiver RXD', pins: ['106'], dir: 'in', iostandard: io, group: 'IrDA' },
  { name: 'irda_sd', label: 'IrDA transceiver shutdown SD (active high)', pins: ['107'], dir: 'out', iostandard: io, group: 'IrDA' },
];
const on = (what, where, dir = 'out') => ({ dir, iostandard: io, verified: false, label: `${what} on ${where} (a breadboard)` });
// the switches on J1, the buttons on J3's pins 7..10
const INPUTS = [
  { ...on('Switches SW0..SW7', 'J1 (pins 3..10)', 'in'), name: 'sw', pins: ICESTICK_J1, group: 'Switches' },
  { ...on('Push buttons BTN0..BTN3 (active high)', 'J3 (pins 7..10)', 'in'), name: 'btn', pins: ICESTICK_J3.slice(4), group: 'Buttons', extra: { activeHigh: true } },
];
const BOARD = {
  vendor: 'Lattice', device,
  flash: { type: 'spi', part: 'N25Q032A', sizeMbit: 32, xcf: false, verified: false, note: 'Written over the on-board FTDI FT2232H (iceprog, openFPGALoader) with the .bin file.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'ice40_generic', usb: 'FT2232H', webusb: 'spi', onboard: true, verified: false, note: 'The on-board FT2232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).' },
    },
  },
  source: PCF_SOURCE, sourceUrl: PCF_URL,
};

export const ICESTICK_BOARDS = [
  {
    id: 'icestick', name: 'Lattice iCEstick', ...BOARD,
    resources: [
      ...OWN, ...INPUTS,
      { ...on('7-segment cathodes CA..CG (active low)', 'the Pmod J2 (pins 1..4, 7..9)'), name: 'seg', pins: ICESTICK_PMOD.slice(0, 7), group: '7-segment', extra: { activeLow: true } },
      { ...on('7-segment decimal point (active low)', 'the Pmod J2 (pin 10)'), name: 'dp', pins: ICESTICK_PMOD.slice(7), group: '7-segment', extra: { activeLow: true } },
      { ...on('7-segment anodes AN0..AN3 (active low)', 'J3 (pins 3..6)'), name: 'an', pins: ICESTICK_J3.slice(0, 4), group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the iCEstick with a VGA connector: its 3/3/2 bits of colour through resistors on the Pmod J2, HSYNC and VSYNC on J3
    id: 'icestick-vga', name: 'Lattice iCEstick + VGA', ...BOARD,
    resources: [
      ...OWN, ...INPUTS,
      { ...on('VGA red R0..R2', 'the Pmod J2 (pins 1..3)'), name: 'vga_red', pins: ICESTICK_PMOD.slice(0, 3), group: 'VGA' },
      { ...on('VGA green G0..G2', 'the Pmod J2 (pins 4, 7, 8)'), name: 'vga_green', pins: ICESTICK_PMOD.slice(3, 6), group: 'VGA' },
      { ...on('VGA blue B0..B1', 'the Pmod J2 (pins 9, 10)'), name: 'vga_blue', pins: ICESTICK_PMOD.slice(6), group: 'VGA' },
      { ...on('VGA HSYNC', 'J3 (pin 3)'), name: 'vga_hsync', pins: [ICESTICK_J3[0]], group: 'VGA' },
      { ...on('VGA VSYNC', 'J3 (pin 4)'), name: 'vga_vsync', pins: [ICESTICK_J3[1]], group: 'VGA' },
    ],
  },
];
