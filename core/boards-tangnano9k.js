// Silinx - the Gowin's board (#2303): Sipeed's Tang Nano 9K (GW1NR-LV9QN88PC6/I5), its pins from Apicula's tangnano9k.cst
// (YosysHQ/apicula examples) and LiteX's platform of the board (litex-hub/litex-boards sipeed_tang_nano_9k.py: its headers J6
// and J7). The board's own resources: the 27 MHz clock, 6 LEDs and 2 buttons (active low, its bank 3 at 1.8 V), the BL702's
// UART. nextpnr-himbaechel-gowin places no port without a pin, so every port of the examples has one: their LEDs (the
// first six its own, #9792), switches, buttons and seven-segment display on its headers (a breadboard, as the iCEBreaker's Pmods, #2517), vga's VGA
// on the same pins (tangnano9k-vga, its display on J7's other pins and J6's 37, #10933); none verified on a board. Its .fs from gowin_pack (Silinx's port, #2303); not programmed from
// Silinx yet (#2298).

import { headerPull } from './boards-family.js';

const CST_SOURCE = 'Apicula\'s tangnano9k.cst (YosysHQ/apicula) and the headers J6 / J7 of LiteX\'s sipeed_tang_nano_9k.py';
const CST_URL = 'https://github.com/YosysHQ/apicula/blob/master/examples/tangnano9k.cst';
const device = { family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' };

const OWN = [
  { name: 'clk', label: '27 MHz oscillator', pins: ['52'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
  { name: 'led_n', label: 'LEDs LED1..LED6 (active low)', pins: ['10', '11', '13', '14', '15', '16'], dir: 'out', iostandard: 'LVCMOS18', group: 'LEDs', extra: { activeLow: true } },
  { name: 'btn_n', label: 'Buttons S1, S2 (active low)', pins: ['3', '4'], dir: 'in', iostandard: 'LVCMOS18', group: 'Buttons', extra: { activeLow: true } },
  { name: 'rx', label: 'UART RX (from the BL702)', pins: ['18'], dir: 'in', iostandard: 'LVCMOS33', group: 'UART' },
  { name: 'tx', label: 'UART TX (to the BL702)', pins: ['17'], dir: 'out', iostandard: 'LVCMOS33', group: 'UART' },
];
/** A pin's I/O standard, its bank's voltage (Sipeed's pinout diagram, its wiki's Tang-Nano-9K): bank 3 at 1.8 V, its
 *  buttons, its LEDs and J7's 79 to 86 (#9709); the others at 3.3 V. */
export const tang9kStandard = pin => (['3', '4', '10', '11', '13', '14', '15', '16', '79', '80', '81', '82', '83', '84', '85', '86'].includes(pin) ? 'LVCMOS18' : 'LVCMOS33');
// a resource on the header `where`: its first pin's standard, the others' where they differ (as the Tang Nano 4K's)
const header = (what, where, pins, dir = 'out') => {
  const iostandard = tang9kStandard(pins[0]), other = Object.fromEntries(pins.filter(p => tang9kStandard(p) !== iostandard).map(p => [p, tang9kStandard(p)]));
  return { dir, iostandard, ...(Object.keys(other).length ? { pinIostandards: other } : {}), verified: false, pins, label: `${what} on the header ${where} (a breadboard)` };
};
// the examples' inputs and LEDs on J6 (its pins 36..39 are the SD card's: left out, but the + VGA board's 37)
const BREADBOARD = [
  // (its own LED1..LED6 LD0..LD5 for a top with LED_LOW, #9792, as the Tang Nano 20K's: at 1.8 V, bank 3's, as the display's
  // pins on J7 are since #9709)
  { ...header('LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD5 LED1..LED6, all active low)', 'J6', ['25', '26', '27', '28', '29', '30', '33', '34']), name: 'led', first: 'led_n', place: 'J6', group: 'LEDs', extra: { activeHigh: true } },
  { ...header('Switches SW0..SW7', 'J6', ['40', '35', '41', '42', '51', '53', '54', '55'], 'in'), name: 'sw', group: 'Switches' },
  // (its own S1 and S2 BTN0 and BTN1, #8479: a top with BTN_LOW, btn the board's buttons first, in the header's first
  // pins' place, then the header's, all at their level; a top without it the header's, active high)
  { ...header('Push buttons BTN0..BTN3 (active high; with BTN_LOW: BTN0, BTN1 S1, S2, all active low)', 'J6', ['56', '57', '68', '69'], 'in'), name: 'btn', first: 'btn_n', group: 'Buttons', extra: { activeHigh: true } },
].map(headerPull);
const BOARD = {
  vendor: 'Sipeed', device,
  flash: { type: 'spi', part: 'P25Q32U', sizeMbit: 32, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b tangnano9k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw1nr-9c', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangnano9k', onboard: true, verified: false, usb: 'BL702', webusb: 'ft2232', note: 'The on-board BL702 (JTAG): the .fs loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: CST_SOURCE, sourceUrl: CST_URL,
};

export const TANGNANO9K_BOARDS = [
  {
    id: 'tangnano9k', name: 'Sipeed Tang Nano 9K', ...BOARD,
    resources: [
      ...OWN, ...BREADBOARD,
      { ...header('7-segment cathodes CA..CG (active low)', 'J7', ['63', '86', '85', '84', '83', '82', '81']), name: 'seg', group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment decimal point (active low)', 'J7', ['80']), name: 'dp', group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment anodes AN0..AN3 (active low)', 'J7', ['79', '77', '76', '75']), name: 'an', group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Nano 9K with a VGA connector on J7 (3/3/2 bits of colour through resistors): the display's pins
    id: 'tangnano9k-vga', name: 'Sipeed Tang Nano 9K + VGA', ...BOARD,
    resources: [
      ...OWN, ...BREADBOARD,
      { ...header('VGA red R0..R2', 'J7', ['63', '86', '85']), name: 'vga_red', group: 'VGA' },
      { ...header('VGA green G0..G2', 'J7', ['84', '83', '82']), name: 'vga_green', group: 'VGA' },
      { ...header('VGA blue B0..B1', 'J7', ['81', '80']), name: 'vga_blue', group: 'VGA' },
      { ...header('VGA HSYNC', 'J7', ['79']), name: 'vga_hsync', group: 'VGA' },
      { ...header('VGA VSYNC', 'J7', ['77']), name: 'vga_vsync', group: 'VGA' },
      // (the display on J7's other pins and one of J6's, #10933; Sipeed's pinout diagram: banks 1 and 2, at 3.3 V; 70..75 the
      // HDMI's data lines too, 76, 48 and 49 the SPI LCD's, 31, 32 and 70..75 the RGB LCD's, 37 the memory card's TF_MOSI, an
      // input of the card: no pin is free of them all, so the HDMI, the two LCD connectors and the card's slot stay empty)
      { ...header('7-segment cathodes CA..CG (active low; the HDMI and the LCD connectors left empty)', 'J7', ['76', '75', '74', '73', '72', '71', '70']), name: 'seg', group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment decimal point (active low; the memory card\'s slot left empty)', 'J6', ['37']), name: 'dp', group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment anodes AN0..AN3 (active low; the LCD connectors left empty)', 'J7', ['48', '49', '31', '32']), name: 'an', group: '7-segment', extra: { activeLow: true } },
    ],
  },
];

// (#6641) Sipeed's Tang Nano 20K (GW2AR-LV18QN88C8/I7, every bank at 3.3 V): its pins from Sipeed's own constraint files
// (sipeed/TangNano-20K-example: led, uart, hdmi, ws2812) and its pinout diagram (its wiki's tang_nano_20k_pinlabel.png: the
// headers J5 and J6; LiteX's sipeed_tang_nano_20k.py has 75 and 76, 25 and 26 the other way round, its pin names do not:
// IOT34A is 75, IOB6A 25). The board's own resources: the 27 MHz clock, LED0..LED5 (active low), S1 and S2 (active high, pulled
// down), the BL616's UART, the WS2812. Its headers hold 34 of the FPGA's pins, 6 of them LED0..LED5's lines: the examples'
// LEDs are LED0..LED5, then two on J5 (a top with LED_LOW, #8481, #8770), their display on J6, its anodes on J5's pins 5 to 8 (42,
// 41, 56, 54: the LCD connector's R3 and R4 and the amplifier's BCLK and DIN by the schematic, not the memory card's 80 nor the
// debugger's 76), their switches on J5 (SW7 on J6), BTN0 and BTN1 S1 and S2, BTN2 and BTN3 on J6. The eight LEDs of a top without
// LED_LOW are all on J5, so LD2..LD5 on the anodes' pins (`shares`): with a display too, its anodes go where they were until
// #8770, on LED2..LED5's lines (`before`; those LEDs light with their digits), as in the projects made then. The board's
// HDMI is no VGA: vga-fpga is on its + VGA board (#10936). Its LEDs checked on a real board (#8770); the rest not, nor programming it from Silinx.
/** Its headers, pin 1 (at the USB-C's end) first: J5 along the edge of S2, J6 along the edge of S1 and the LEDs. */
export const TANG20K_J5 = ['5V', 'GND', '76', '80', '42', '41', '56', '54', '51', '48', '55', '49', '86', '79', 'GND', '3V3', '72', '71', '53', '52'];
export const TANG20K_J6 = ['73', '74', '75', '85', '77', '15', '16', '27', '28', '25', '26', '29', '30', '31', '17', '20', '19', '18', '3V3', 'GND'];
const J5 = n => TANG20K_J5[n - 1], J6 = n => TANG20K_J6[n - 1];
const header20k = (what, pins, dir = 'out') => ({ dir, iostandard: 'LVCMOS33', verified: false, label: `${what} on ${pins} (a breadboard)` });
const BOARD20K = {
  vendor: 'Sipeed', device: { family: 'gowin', part: 'gw2ar-18c', package: 'qn88', speed: '-8' },
  flash: { type: 'spi', part: '64 Mbit SPI flash', sizeMbit: 64, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b tangnano20k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw2ar-18c', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangnano20k', onboard: true, verified: false, usb: 'BL616', webusb: 'ft2232', note: 'The on-board BL616 (JTAG): openFPGALoader -b tangnano20k <top>.fs loads the .fs into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: 'Sipeed\'s TangNano-20K-example constraint files and the board\'s pinout diagram (its headers J5 and J6)',
  sourceUrl: 'https://github.com/sipeed/TangNano-20K-example',
};
const OWN20K = [
  { name: 'clk', label: '27 MHz oscillator', pins: ['4'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
  // (LED0..LED5 on these pins, in this order, active low: seen on a real board, #8770)
  { name: 'led_n', label: 'LEDs LED0..LED5 (active low)', pins: ['15', '16', '17', '18', '19', '20'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true }, verified: true },
  { name: 'rx', label: 'UART RX (from the BL616)', pins: ['70'], dir: 'in', iostandard: 'LVCMOS33', group: 'UART' },
  { name: 'tx', label: 'UART TX (to the BL616)', pins: ['69'], dir: 'out', iostandard: 'LVCMOS33', group: 'UART' },
  { name: 'rgb_led', label: 'WS2812 RGB LED (its serial data in)', pins: ['79'], dir: 'out', iostandard: 'LVCMOS33', group: 'RGB LED', extra: { ws2812: true } },
];
const INPUTS20K = [
  { ...header20k('Switches SW0..SW7', 'J5 and J6', 'in'), name: 'sw', pins: [...[11, 12, 13, 17, 18, 19, 20].map(J5), J6(11)], group: 'Switches' },
  // S1 and S2 the first two (Sipeed's hdmi.cst: PULL_MODE=DOWN), the others on J6
  { name: 'btn', label: 'Push buttons BTN0, BTN1 (S1, S2), BTN2, BTN3 on J6 (a breadboard) (active high)', pins: ['88', '87', J6(12), J6(13)], dir: 'in', iostandard: 'LVCMOS33', verified: false, group: 'Buttons', extra: { activeHigh: true } },
];
export const TANGNANO20K_BOARDS = [
  {
    id: 'tangnano20k', name: 'Sipeed Tang Nano 20K', ...BOARD20K,
    resources: [
      ...OWN20K,
      // (its own LED0..LED5 LD0..LD5, #8481, #8770: a top with LED_LOW, led the board's LEDs first, in the header's
      // first pins' place, then the header's, all at their level; a top without it the header's, active high)
      { ...header20k('LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD5 LED0..LED5, all active low; LD2..LD5 on the pins of the 7-segment anodes)', 'J5'), name: 'led', place: 'J5', first: 'led_n', shares: 'an', pins: [3, 4, 5, 6, 7, 8, 9, 10].map(J5), group: 'LEDs', extra: { activeHigh: true } },
      ...INPUTS20K,
      { ...header20k('7-segment cathodes CA..CG (active low)', 'J6'), name: 'seg', pins: [1, 2, 3, 4, 5, 8, 9].map(J6), group: '7-segment', extra: { activeLow: true } },
      { ...header20k('7-segment decimal point (active low)', 'J6'), name: 'dp', pins: [J6(10)], group: '7-segment', extra: { activeLow: true } },
      { ...header20k('7-segment anodes AN0..AN3 (active low)', 'J5'), name: 'an', pins: [5, 6, 7, 8].map(J5), before: [18, 17, 16, 15].map(J6), group: '7-segment', extra: { activeLow: true } },
    ].map(headerPull),
  },
  {
    // (#10936) the Tang Nano 20K with a VGA connector on the display's pins, J6's 1..5 and 8..10, and on J5's 5 and 6, which the header's LEDs
    // LD2 and LD3 had: its LEDs are the board's own six, then LD6 and LD7 on J5, all active low, none of them on a pin of the
    // connector; no display. What else is on its pins, by Sipeed's rgb_lcd example (Tang_nano_20K_LCD.cst) and LiteX's board: 77,
    // 27, 28, 42 and 41 the LCD connector's, 85 the memory card's, 25 the HDMI's CEC: the three stay empty with it
    id: 'tangnano20k-vga', name: 'Sipeed Tang Nano 20K + VGA', ...BOARD20K,
    resources: [
      ...OWN20K,
      { ...header20k('LEDs LD6..LD7 (active low, after the board\'s own LED0..LED5)', 'J5'), name: 'led', place: 'J5', first: 'led_n', at: 6, labels: ['led<6>', 'led<7>'], pins: [9, 10].map(J5), group: 'LEDs', extra: { activeLow: true } },
      ...INPUTS20K,
      { ...header20k('VGA red R0..R2', 'J6'), name: 'vga_red', pins: [1, 2, 3].map(J6), group: 'VGA' },
      { ...header20k('VGA green G0..G2 (the memory card\'s slot and the LCD connector left empty)', 'J6'), name: 'vga_green', pins: [4, 5, 8].map(J6), group: 'VGA' },
      { ...header20k('VGA blue B0..B1 (the LCD connector and the HDMI left empty)', 'J6'), name: 'vga_blue', pins: [9, 10].map(J6), group: 'VGA' },
      { ...header20k('VGA HSYNC (the LCD connector left empty)', 'J5'), name: 'vga_hsync', pins: [J5(5)], group: 'VGA' },
      { ...header20k('VGA VSYNC (the LCD connector left empty)', 'J5'), name: 'vga_vsync', pins: [J5(6)], group: 'VGA' },
    ].map(headerPull),
  },
];

// (#6642) Sipeed's Tang Primer 20K: its SoM (a GW2A-LV18PG256C8/I7 on a DDR3 SODIMM's card, with its DDR3 and SPI flash) on
// its Dock. Its pins from Sipeed's constraint files (sipeed/TangPrimer-20K-example: Litex/…/sipeed_tang_primer_20k.cst, the
// clock, the UART, the Dock's LEDs and keys), LiteX's board (litex-hub/litex-boards: sipeed_tang_primer_20k.py and
// extensions/sipeed.py, the SoM's SODIMM pins and the keys' 1.5 V banks) and the Dock's 4 Pmods and DIP switch as
// basics-graphics-music's board file has them (boards/tang_primer_20k_dock_hdmi_tm1638). The Dock's own resources: the 27 MHz
// clock, LED0..LED5, the keys S0 (rst_n, the reset of Sipeed's examples) and S1..S4 and 4 of the DIP switch's 5 (active low; S1..S4
// and the switches in the DDR3's banks, at 1.5 V), the BL702's UART. The examples' LEDs, switches, buttons and display on the Pmods (a breadboard, as the Tang
// Nano 9K's headers): the LEDs on Pmod 0 (its LED0..LED5 first, #8481), the switches on Pmod 1, the buttons and the display on Pmods 2 and 3; vga's VGA on
// Pmods 2 and 3 (tangprimer20k-vga); none verified on a board. Its .fs from gowin_pack (Silinx's port, the GW2A-18C, #6642).
// The Tang Primer 25K below (its GW5A-25A, #6864).
const PRIMER20K_SOURCE = 'Sipeed\'s sipeed_tang_primer_20k.cst (sipeed/TangPrimer-20K-example), LiteX\'s sipeed_tang_primer_20k.py and its Dock\'s Pmods';
const PRIMER20K_URL = 'https://github.com/sipeed/TangPrimer-20K-example/blob/main/Litex/sipeed_tang_primer_20k/src/sipeed_tang_primer_20k.cst';
// the Dock's Pmods 0..3, each its 8 signal pins: pins 1..4 (one row), then 7..10 (the other), from the end away from its 3V3
export const PRIMER20K_PMODS = [
  ['P6', 'T7', 'P8', 'T9', 'T6', 'R8', 'T8', 'P9'],
  ['P11', 'R11', 'M15', 'J16', 'T11', 'T12', 'M14', 'J14'],
  ['D14', 'B14', 'B13', 'B12', 'E15', 'A15', 'A14', 'C12'],
  ['A11', 'N6', 'N9', 'L9', 'B11', 'D11', 'N7', 'N8'],
];
/** Where the Dock's Pmods are on the 0.1 inch grid (#6902): the left column of each, its 3V3's, Pmod 3 at the left
 *  end, Pmod 0 at the right one, 7.5 columns from one to the next on the board (Sipeed's board map, #10727); the Board
 *  Emulator's drawing and the Circuit editor's part alike. */
export const PRIMER20K_PMOD_COLS = [23, 15, 8, 0];
const [PM0, PM1, PM2, PM3] = PRIMER20K_PMODS;
const PRIMER20K_OWN = [
  { name: 'clk', label: '27 MHz oscillator', pins: ['H11'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
  { name: 'led_n', label: 'LEDs LED0..LED5 (active low)', pins: ['L16', 'L14', 'N16', 'N14', 'A13', 'C13'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true } },
  { name: 'rst_n', label: 'Key S0, the reset of Sipeed\'s examples (active low)', pins: ['T10'], dir: 'in', iostandard: 'LVCMOS33', group: 'Buttons', extra: { activeLow: true } },
  { name: 'btn_n', label: 'Keys S1..S4 (active low)', pins: ['T3', 'T2', 'D7', 'C7'], dir: 'in', iostandard: 'LVCMOS15', group: 'Buttons', extra: { activeLow: true } },
  { name: 'dip_n', label: 'DIP switch SW2..SW5 (active low: ON reads 0)', pins: ['E9', 'E8', 'T4', 'T5'], dir: 'in', iostandard: 'LVCMOS15', pull: 'up', group: 'Switches', verified: false, extra: { activeLow: true } },
  { name: 'rx', label: 'UART RX (from the BL702)', pins: ['T13'], dir: 'in', iostandard: 'LVCMOS33', group: 'UART' },
  { name: 'tx', label: 'UART TX (to the BL702)', pins: ['M11'], dir: 'out', iostandard: 'LVCMOS33', group: 'UART' },
];
const pmod = (what, where, dir = 'out') => ({ dir, iostandard: 'LVCMOS33', verified: false, label: `${what} on ${where} (a breadboard)` });
const PRIMER20K_BREADBOARD = [
  // (its own LED0..LED5 LD0..LD5, #8481: a top with LED_LOW, led the board's LEDs first, in Pmod 0's first pins' place,
  // then Pmod 0's, all at their level; a top without it the Pmods', active high)
  { ...pmod('LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD5 LED0..LED5, all active low)', 'Pmod 0'), name: 'led', place: 'Pmod 0', first: 'led_n', pins: PM0, group: 'LEDs', extra: { activeHigh: true } },
  // (its own keys S1..S4 BTN0..BTN3 and DIP switch SW0..SW3, #8479: a top with BTN_LOW and SW_LOW, btn and sw the
  // board's first, in the Pmods' first pins' place, then the Pmods', all at their level; a top without it the Pmods',
  // active high)
  { ...pmod('Switches SW0..SW7 (with SW_LOW: SW0..SW3 the DIP switch, all active low)', 'Pmod 1', 'in'), name: 'sw', first: 'dip_n', pins: PM1, group: 'Switches' },
  { ...pmod('Push buttons BTN0..BTN3 (active high; with BTN_LOW: the keys S1..S4, all active low)', 'Pmod 2 (pins 1..4)', 'in'), name: 'btn', first: 'btn_n', pins: PM2.slice(0, 4), group: 'Buttons', extra: { activeHigh: true } },
].map(headerPull);
const PRIMER20K_BOARD = {
  vendor: 'Sipeed', device: { family: 'gowin', part: 'gw2a-18c', package: 'pg256', speed: '-8' },
  flash: { type: 'spi', sizeMbit: null, xcf: false, verified: false, note: 'The SoM\'s SPI flash; not written from Silinx yet: openFPGALoader -b tangprimer20k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw2a-18c', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangprimer20k', onboard: true, verified: false, usb: 'BL702', webusb: 'ft2232', note: 'The Dock\'s BL702 (JTAG): the .fs loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: PRIMER20K_SOURCE, sourceUrl: PRIMER20K_URL,
};

export const TANGPRIMER20K_BOARDS = [
  {
    id: 'tangprimer20k', name: 'Sipeed Tang Primer 20K', ...PRIMER20K_BOARD,
    resources: [
      ...PRIMER20K_OWN, ...PRIMER20K_BREADBOARD,
      { ...pmod('7-segment cathodes CA..CG (active low)', 'Pmods 2 (pins 7..10) and 3 (pins 1..3)'), name: 'seg', pins: [...PM2.slice(4), ...PM3.slice(0, 3)], group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment decimal point (active low)', 'Pmod 3 (pin 4)'), name: 'dp', pins: [PM3[3]], group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment anodes AN0..AN3 (active low)', 'Pmod 3 (pins 7..10)'), name: 'an', pins: PM3.slice(4), group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Primer 20K with a VGA connector on Pmods 2 and 3 (3/3/2 bits of colour through resistors): the display's pins
    id: 'tangprimer20k-vga', name: 'Sipeed Tang Primer 20K + VGA', ...PRIMER20K_BOARD,
    resources: [
      ...PRIMER20K_OWN, ...PRIMER20K_BREADBOARD,
      { ...pmod('VGA red R0..R2', 'Pmod 2 (pins 7..9)'), name: 'vga_red', pins: PM2.slice(4, 7), group: 'VGA' },
      { ...pmod('VGA green G0..G2', 'Pmods 2 (pin 10) and 3 (pins 1, 2)'), name: 'vga_green', pins: [PM2[7], PM3[0], PM3[1]], group: 'VGA' },
      { ...pmod('VGA blue B0..B1', 'Pmod 3 (pins 3, 4)'), name: 'vga_blue', pins: PM3.slice(2, 4), group: 'VGA' },
      { ...pmod('VGA HSYNC', 'Pmod 3 (pin 7)'), name: 'vga_hsync', pins: [PM3[4]], group: 'VGA' },
      { ...pmod('VGA VSYNC', 'Pmod 3 (pin 8)'), name: 'vga_vsync', pins: [PM3[5]], group: 'VGA' },
    ],
  },
];

// (#6642) Sipeed's Tang Primer 25K: its SoM (a GW5A-LV25MG121NC1/I0, with its SPI flash) on its Dock. Its pins from LiteX's board
// (litex-hub/litex-boards: sipeed_tang_primer_25k.py, the SoM's connectors J1 and J2, and extensions/sipeed.py's
// TangPrimer25KDock: the UART, the LEDs, the keys, the Pmods J4, J5, J6 and the 40-pin header J3) and Sipeed's constraint files
// (sipeed/TangPrimer-25K-example: the 50 MHz clock E2, the key H11 a reset, active high and pulled down); every bank at 3.3 V
// (Sipeed's BANK_VCCIO=3.3). The Dock's own resources: the 50 MHz clock, its two LEDs on the FPGA's READY and DONE pins (its pack
// writes them as GPIO, as LiteX's ready_as_gpio and done_as_gpio, open-flow-steps.js) and its two keys, the BL616's UART. The
// examples' LEDs, switches, buttons and display on the Dock's headers (a breadboard, as the Tang Primer 20K's Pmods): the LEDs on
// J4 (LD0 and LD1 the Dock's own, #9792), the switches on J5, the buttons on J6's pins 1..4, the display on J6's pins 7..10 and J3's 1..8 (none of them a configuration
// pin: J3's 13, 14 are the I2C's); vga's VGA on J6 and J3 (tangprimer25k-vga, its display on J3's 7..10 and 15..22, #10933); none verified on a board. Its .fs from gowin_pack (Silinx's port, the GW5A-25A, #6864).
const PRIMER25K_SOURCE = 'LiteX\'s sipeed_tang_primer_25k.py and its TangPrimer25KDock (litex-boards), Sipeed\'s TangPrimer-25K-example constraint files';
const PRIMER25K_URL = 'https://github.com/litex-hub/litex-boards/blob/master/litex_boards/platforms/sipeed_tang_primer_25k.py';
// the Dock's Pmods J4, J5, J6, each its 8 signal pins (pins 1..4, then 7..10), and its header J3's pins 1..10
export const PRIMER25K_PMODS = [
  ['G11', 'D11', 'B11', 'C11', 'G10', 'D10', 'B10', 'C10'],
  ['A11', 'E11', 'K11', 'L5', 'A10', 'E10', 'L11', 'K5'],
  ['F5', 'G7', 'H8', 'H5', 'G5', 'G8', 'H7', 'J5'],
];
// (J3's 40 pins, pin 1 first; its 11 and 12 none of the FPGA's in LiteX's file: '', drawn, not pins)
export const PRIMER25K_J3 = ['K2', 'K1', 'L1', 'L2', 'K4', 'J4', 'G1', 'G2', 'L3', 'L4', '', '', 'C2', 'B2', 'F1', 'F2', 'A1', 'E1', 'D1', 'E3',
  'J2', 'J1', 'H4', 'G4', 'H2', 'H1', 'J7', 'K7', 'L8', 'L7', 'K10', 'L10', 'K9', 'L9', 'K8', 'J8', 'F6', 'F7', 'J10', 'J11'];
/** Where the Dock's Pmods J4, J5, J6 are on the 0.1 inch grid (#6902), J3's pin 1 at 0, 0 (its odd pins its bottom row, its
 *  even ones the row over it): each one's pin 1 column, and the row of pins 1–6 (7–12 the row under it). */
export const PRIMER25K_PMOD_AT = { cols: [-2, 7, 16], row: 9 };
const [J4P, J5P, J6P] = PRIMER25K_PMODS, J3P = PRIMER25K_J3.slice(0, 10), j3 = nums => nums.map(n => PRIMER25K_J3[n - 1]);
const PRIMER25K_OWN = [
  { name: 'clk', label: '50 MHz oscillator', pins: ['E2'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '20 ns' } },
  { name: 'led_dock', label: 'LEDs READY and DONE (active high)', pins: ['E8', 'D7'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', verified: false, extra: { activeHigh: true } },
  { name: 'btn_dock', label: 'Keys S1, S2 (active high)', pins: ['H11', 'H10'], dir: 'in', iostandard: 'LVCMOS33', pull: 'down', group: 'Buttons', verified: false, extra: { activeHigh: true } },
  { name: 'rx', label: 'UART RX (from the BL616)', pins: ['B3'], dir: 'in', iostandard: 'LVCMOS33', group: 'UART' },
  { name: 'tx', label: 'UART TX (to the BL616)', pins: ['C3'], dir: 'out', iostandard: 'LVCMOS33', group: 'UART' },
];
const PRIMER25K_BREADBOARD = [
  // (the Dock's READY and DONE LD0 and LD1, #9792: active high as J4's are, so first for any top)
  { ...pmod('LEDs LD0..LD7 (active high; LD0, LD1 the Dock\'s READY and DONE)', 'J4'), name: 'led', place: 'J4', first: 'led_dock', pins: J4P, group: 'LEDs', extra: { activeHigh: true } },
  { ...pmod('Switches SW0..SW7', 'J5', 'in'), name: 'sw', pins: J5P, group: 'Switches' },
  // (not after its own keys S1 and S2, #8479: S1's H11 a global clock's pin, GCLKT, where nextpnr routes a button through
  // its clock network and warns when it cannot)
  { ...pmod('Push buttons BTN0..BTN3 (active high)', 'J6 (pins 1..4)', 'in'), name: 'btn', pins: J6P.slice(0, 4), group: 'Buttons', extra: { activeHigh: true } },
].map(headerPull);
const PRIMER25K_BOARD = {
  vendor: 'Sipeed', device: { family: 'gowin', part: 'gw5a-25a', package: 'mg121', speed: '-1' },
  flash: { type: 'spi', sizeMbit: null, xcf: false, verified: false, note: 'The SoM\'s SPI flash; not written from Silinx yet: openFPGALoader -b tangprimer25k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw5a-25a', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangprimer25k', onboard: true, verified: false, usb: 'BL616', webusb: 'ft2232', note: 'The Dock\'s BL616 (JTAG): openFPGALoader -b tangprimer25k <top>.fs loads the .fs into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: PRIMER25K_SOURCE, sourceUrl: PRIMER25K_URL,
};

export const TANGPRIMER25K_BOARDS = [
  {
    id: 'tangprimer25k', name: 'Sipeed Tang Primer 25K', ...PRIMER25K_BOARD,
    resources: [
      ...PRIMER25K_OWN, ...PRIMER25K_BREADBOARD,
      { ...pmod('7-segment cathodes CA..CG (active low)', 'J6 (pins 7..10) and J3 (pins 1..3)'), name: 'seg', pins: [...J6P.slice(4), ...J3P.slice(0, 3)], group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment decimal point (active low)', 'J3 (pin 4)'), name: 'dp', pins: [J3P[3]], group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment anodes AN0..AN3 (active low)', 'J3 (pins 5..8)'), name: 'an', pins: J3P.slice(4, 8), group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Primer 25K with a VGA connector on J6 and J3 (3/3/2 bits of colour through resistors): the display's pins
    id: 'tangprimer25k-vga', name: 'Sipeed Tang Primer 25K + VGA', ...PRIMER25K_BOARD,
    resources: [
      ...PRIMER25K_OWN, ...PRIMER25K_BREADBOARD,
      { ...pmod('VGA red R0..R2', 'J6 (pins 7..9)'), name: 'vga_red', pins: J6P.slice(4, 7), group: 'VGA' },
      { ...pmod('VGA green G0..G2', 'J6 (pin 10) and J3 (pins 1, 2)'), name: 'vga_green', pins: [J6P[7], J3P[0], J3P[1]], group: 'VGA' },
      { ...pmod('VGA blue B0..B1', 'J3 (pins 3, 4)'), name: 'vga_blue', pins: J3P.slice(2, 4), group: 'VGA' },
      { ...pmod('VGA HSYNC', 'J3 (pin 5)'), name: 'vga_hsync', pins: [J3P[4]], group: 'VGA' },
      { ...pmod('VGA VSYNC', 'J3 (pin 6)'), name: 'vga_vsync', pins: [J3P[5]], group: 'VGA' },
      // (the display on J3's next pins, #10933, not 13 and 14, the I2C's; 3.3 V by Sipeed's pmod_led.cst, their places on the
      // header by LiteX's file; an SDRAM module on J3 has the same pins: with the display, none)
      { ...pmod('7-segment cathodes CA..CG (active low; no SDRAM module)', 'J3 (pins 7..10, 15..17)'), name: 'seg', pins: j3([7, 8, 9, 10, 15, 16, 17]), group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment decimal point (active low)', 'J3 (pin 18)'), name: 'dp', pins: j3([18]), group: '7-segment', extra: { activeLow: true } },
      { ...pmod('7-segment anodes AN0..AN3 (active low)', 'J3 (pins 19..22)'), name: 'an', pins: j3([19, 20, 21, 22]), group: '7-segment', extra: { activeLow: true } },
    ],
  },
];

// (#6961) Sipeed's Tang Nano 4K (GW1NSR-LV4CQN48PC6/I5: a GW1NS-4 with its PSRAM and Cortex-M3, not used here). Its pins from
// Sipeed's constraint files (sipeed/TangNano-4K-example: key_blink.cst, hdmi.cst: the 27 MHz clock 45, the LED 10, the keys
// 14 and 15 pulled up, at 1.8 V, the HDMI's pairs), its pinout diagram (its wiki's Tang_nano_4K_0813.jpg: the two headers' 22
// pins each, the banks' voltages: banks 0 and 1 at 3.3 V, bank 2 at 2.5 V, bank 3 at 1.8 V) and LiteX's board
// (litex-hub/litex-boards sipeed_tang_nano_4k.py: its headers P6 and P7). The board's own resources: the 27 MHz clock, the keys
// KEY1 and KEY2 (active low), the LED (active high: its anode on the pin, its cathode to GND by 330 ohm, the schematic in its
// wiki's Blink LED page, #10299). No UART: the BL702 is its JTAG alone. Its headers' pins that are no configuration pin (the MSPI's
// flash, the JTAG's, JTAGSEL_N, DONE) are 26, the LED's 10 one of them, and the examples need 26 of them with the keys their BTN0
// and BTN1 (active low: BTN2 and BTN3 on P6 to GND, pulled up): their display on P7, its DP on P6_1, their LEDs (the board's own
// first, #10299, #9792: P6_1, a header's LD0's, is the DP's then), switches (to P6's 1V8), BTN2 and BTN3 on P6; each pin at its bank's voltage (a breadboard, as the Tang
// Nano 9K's headers). Four switches only: not isqrt nor micro80 (8 switches), nor uart (no UART); vga's VGA on P7's pins 1..10
// (tangnano4k-vga, with an adapter's UART on P7_14 and P7_15, #10932). None verified on a board. Its .fs from gowin_pack (Silinx's port, Apicula's GW1NS-4).
/** Its headers, pin 1 (at the HDMI's end) first, as LiteX's sipeed_tang_nano_4k.py: P6 along the edge of KEY2, P7 along KEY1's;
 *  their power pins by their names. */
export const TANG4K_P6 = ['30', '29', '28', '27', '23', '22', '21', '20', '19', '18', '17', '13', '16', '9', '8', '33', '2', '1V8', 'GND', 'GND', '5V', '15'];
export const TANG4K_P7 = ['31', '32', '34', '35', '10', '39', '40', '41', '42', '43', '47', '48', '1', '46', '44', '2V5', '3V3', '6', '3', '4', '7', '14'];
/** A pin's I/O standard, its bank's voltage (the pinout diagram's: bank 3 IOB… at 1.8 V, bank 2 IOR… at 2.5 V, banks 0 and 1
 *  IOT… at 3.3 V). */
export const tang4kStandard = pin => (['13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23'].includes(pin) ? 'LVCMOS18'
  : ['27', '28', '29', '30', '31', '32', '33', '34', '35'].includes(pin) ? 'LVCMOS25' : 'LVCMOS33');
const P6 = n => TANG4K_P6[n - 1], P7 = n => TANG4K_P7[n - 1];
// a resource on the headers: its first pin's standard, the others' where they differ
const header4k = (what, where, pins, dir = 'out') => {
  const other = Object.fromEntries(pins.filter(p => tang4kStandard(p) !== tang4kStandard(pins[0])).map(p => [p, tang4kStandard(p)]));
  return { dir, iostandard: tang4kStandard(pins[0]), ...(Object.keys(other).length ? { pinIostandards: other } : {}), verified: false, pins, label: `${what} on ${where} (a breadboard)` };
};
const NANO4K_OWN = [
  { name: 'clk', label: '27 MHz oscillator', pins: ['45'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
];
// its LED, on P7_5, which the + VGA's green is on too (`shares`, #10299)
const nano4kLed = (more = {}) => ({ name: 'led_board', label: 'LED (active high)', pins: [P7(5)], dir: 'out', iostandard: 'LVCMOS33', verified: false, group: 'LEDs', ...more, extra: { activeHigh: true } });
const NANO4K_BREADBOARD = [
  { ...header4k('LEDs LD0..LD7 (active high; LD0 the board\'s LED, P6_1 then the 7-segment decimal point\'s)', 'P6', [1, 2, 3, 4, 5, 6, 7, 8].map(P6)), name: 'led', place: 'P6', first: 'led_board', shares: 'dp', group: 'LEDs', extra: { activeHigh: true } },
  { ...header4k('Switches SW0..SW3 (to 1V8)', 'P6', [9, 10, 11, 12].map(P6), 'in'), name: 'sw', group: 'Switches' },
  // KEY1 and KEY2 the first two (Sipeed's key_blink.cst: PULL_MODE=UP, at 1.8 V), BTN2 and BTN3 on P6
  { ...header4k('Push buttons BTN0, BTN1 (KEY1, KEY2), BTN2, BTN3 (active low)', 'P6 (to GND)', ['14', '15', P6(13), P6(16)], 'in'), name: 'btn', pull: 'up', group: 'Buttons', extra: { activeLow: true } },
].map(headerPull);
// SW4..SW7 on LD4..LD7's pins, there while the design leaves them free (#10932, core/spare-parts.js): isqrt's
const SW47_LEDS = 'Switches 4 to 7, only if the design does not use the LEDs on these pins';
const spareOf = (r, cond) => { const p = headerPull(r); return { ...p, label: `${p.label}, only if the design does not use ${cond}` }; };
const NANO4K_SW47 = spareOf({ ...header4k('Switches SW4..SW7 (to 1V8)', 'P6', [5, 6, 7, 8].map(P6), 'in'), name: 'sw', at: 4, group: 'Switches', of: ['led'], when: SW47_LEDS }, 'LD4..LD7 on these pins');
const NANO4K_BOARD = {
  vendor: 'Sipeed', device: { family: 'gowin', part: 'gw1nsr-4c', package: 'qn48', speed: '-6' },
  flash: { type: 'spi', sizeMbit: 32, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b tangnano4k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw1nsr-4c', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangnano4k', onboard: true, verified: false, usb: 'BL702', note: 'The on-board BL702 (JTAG): openFPGALoader -b tangnano4k <top>.fs loads the .fs into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: 'Sipeed\'s TangNano-4K-example constraint files, the board\'s pinout diagram and LiteX\'s sipeed_tang_nano_4k.py (its headers P6 and P7)',
  sourceUrl: 'https://github.com/sipeed/TangNano-4K-example',
};

export const TANGNANO4K_BOARDS = [
  {
    id: 'tangnano4k', name: 'Sipeed Tang Nano 4K', ...NANO4K_BOARD, spare: [NANO4K_SW47],
    resources: [
      ...NANO4K_OWN, nano4kLed(), ...NANO4K_BREADBOARD,
      { ...header4k('7-segment cathodes CA..CG (active low)', 'P7', [15, 14, 10, 9, 8, 7, 6].map(P7)), name: 'seg', group: '7-segment', extra: { activeLow: true } },
      // (on the pin the board's LED frees, #9792; where it was, the LED's line, `before`)
      { ...header4k('7-segment decimal point (active low)', 'P6', [P6(1)]), name: 'dp', before: [P7(5)], group: '7-segment', extra: { activeLow: true } },
      { ...header4k('7-segment anodes AN0..AN3 (active low)', 'P7', [4, 3, 2, 1].map(P7)), name: 'an', group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Nano 4K with a VGA connector on P7's pins 1..10 (3/3/2 bits of colour through resistors): the display's pins
    id: 'tangnano4k-vga', name: 'Sipeed Tang Nano 4K + VGA', ...NANO4K_BOARD,
    resources: [
      ...NANO4K_OWN, nano4kLed({ shares: 'vga_green' }), ...NANO4K_BREADBOARD,
      { ...header4k('VGA red R0..R2', 'P7', [1, 2, 3].map(P7)), name: 'vga_red', group: 'VGA' },
      { ...header4k('VGA green G0..G2', 'P7', [4, 5, 6].map(P7)), name: 'vga_green', group: 'VGA' },
      { ...header4k('VGA blue B0..B1', 'P7', [7, 8].map(P7)), name: 'vga_blue', group: 'VGA' },
      { ...header4k('VGA HSYNC', 'P7', [P7(9)]), name: 'vga_hsync', group: 'VGA' },
      { ...header4k('VGA VSYNC', 'P7', [P7(10)]), name: 'vga_vsync', group: 'VGA' },
      // (#10932: P7_14 and P7_15, at 3.3 V, which the display had on the board without VGA)
      headerPull({ ...header4k('UART RX (from a USB-UART adapter)', 'P7', [P7(14)], 'in'), name: 'rx', group: 'UART' }),
      { ...header4k('UART TX (to a USB-UART adapter)', 'P7', [P7(15)]), name: 'tx', group: 'UART' },
    ],
  },
];

// (#6984) Sipeed's Tang Nano 1K (GW1NZ-LV1QN48C6/I5, both banks at 3.3 V). Its pins from Sipeed's schematic (Tang_Nano_6100-SCH:
// its headers P4 and P5, 1 x 20 each, pin 1 at the LCD connector's end), its pinout diagram (its wiki's 1k-pin.png) and constraint
// files (sipeed/TangNano-1K-examples led_prj.cst, Apicula's tangnano1k.cst: the 27 MHz clock 47, the RGB LED's R, G, B on 9, 11,
// 10, active low, the keys KEY_A 13 and KEY_B 44, pulled up). The board's own resources: the 27 MHz clock, the keys and
// the RGB LED (active low). No UART: the BL702 is its JTAG, three of its GPIO on P5 (BL_IO23, 26, 27: drawn, not the FPGA's). Its headers hold 23 of the
// FPGA's pins that are no clock, key or LED (READY and DONE among them: its pack writes them as GPIO, as the Tang Primer 25K's),
// and the examples need 26, so their LD0..LD2 are the RGB LED (a top with LED_LOW, #9792) and their display's anodes AN0..AN2 on
// the pins that frees, P5_1..P5_3; AN3, the segments, DP, BTN2 and BTN3 on P4, the other LEDs and four switches on P5, BTN0 and BTN1 the keys (active
// low: BTN2 and BTN3 on P4 to GND, pulled up; BTN3 on P4_13, P4_2 a clock's pin that nextpnr routes an input from by its dedicated
// wires, CG there). Not isqrt nor micro80 (8 switches), nor stopwatch (1261 LUTs), nor uart (no UART); vga's VGA on P4's pins
// (tangnano1k-vga, no LEDs: BTN2, BTN3, eight switches and an adapter's UART on P5, #10932). None verified on a board. Its .fs from gowin_pack (Silinx's port, Apicula's
// GW1NZ-1).
/** Its headers, pin 1 (at the LCD connector's end) first, as its schematic numbers them: P4 along the edge of KEY_A, P5 along
 *  KEY_B's; their power pins by their names, the BL702's by theirs. */
export const TANG1K_P4 = ['28', '27', '15', '16', '17', '18', '22', '23', '24', '10', '9', '11', '46', '45', '47', 'GND', 'GND', '5V', '5V', '13'];
export const TANG1K_P5 = ['31', '30', '29', '19', '20', '34', '35', '42', '39', '38', '41', '40', 'BL_IO23', 'BL_IO26', 'BL_IO27', '3V3', '3V3', 'GND', 'GND', '44'];
const P4 = n => TANG1K_P4[n - 1], P5 = n => TANG1K_P5[n - 1];
const header1k = (what, where, dir = 'out') => ({ dir, iostandard: 'LVCMOS33', verified: false, label: `${what} on ${where} (a breadboard)` });
const NANO1K_OWN = [
  { name: 'clk', label: '27 MHz oscillator', pins: ['47'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
];
// its RGB LED (common anode: its wiki's Blink led page's schematic and Sipeed's led.v, #10299)
const NANO1K_RGB = { name: 'rgb_n', label: 'RGB LED: red, green, blue (active low)', pins: ['9', '11', '10'], dir: 'out', iostandard: 'LVCMOS33', verified: false, group: 'LEDs', extra: { activeLow: true } };
const nano1kSw = (what, pins) => headerPull({ ...header1k(`Switches ${what}`, 'P5', 'in'), name: 'sw', pins: pins.map(P5), group: 'Switches' });
// KEY_A and KEY_B the first two (Sipeed's led_prj.cst: PULL_MODE=UP), BTN2 and BTN3 on a header
const btn1k = (where, pins) => ({ ...header1k('Push buttons BTN0, BTN1 (KEY_A, KEY_B), BTN2, BTN3 (active low)', `${where} (to GND)`, 'in'), name: 'btn', pins: ['13', '44', ...pins], pull: 'up', group: 'Buttons', extra: { activeLow: true } });
// parts on other parts' pins, there while the design leaves them free (#10932, core/spare-parts.js): SW4..SW7 on LD4..LD7's (isqrt),
// an adapter's UART on SW2's and SW3's (uart)
const SERIAL_SW = 'Serial port, only if the design does not use the switches on these pins';
const NANO1K_SPARE = [
  spareOf({ ...header1k('Switches SW4..SW7', 'P5', 'in'), name: 'sw', at: 4, pins: [5, 6, 7, 8].map(P5), group: 'Switches', of: ['led'], when: SW47_LEDS }, 'LD4..LD7 on these pins'),
  spareOf({ ...header1k('UART RX (from a USB-UART adapter)', 'P5', 'in'), name: 'rx', pins: [P5(11)], group: 'UART', of: ['sw'], when: SERIAL_SW }, 'SW2 on this pin'),
  spareOf({ ...header1k('UART TX (to a USB-UART adapter)', 'P5'), name: 'tx', pins: [P5(12)], group: 'UART', of: ['sw'], when: SERIAL_SW }, 'SW3 on this pin'),
];
const NANO1K_BOARD = {
  vendor: 'Sipeed', device: { family: 'gowin', part: 'gw1nz-1', package: 'qn48', speed: '-6' },
  flash: { type: 'internal', sizeMbit: null, xcf: false, verified: false, note: 'Its FPGA\'s own flash; not written from Silinx yet: openFPGALoader -b tangnano1k -f <top>.fs writes the .fs into it.' },
  jtagChain: [{ name: 'gw1nz-1', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'tangnano1k', onboard: true, verified: false, usb: 'BL702', note: 'The on-board BL702 (JTAG): openFPGALoader -b tangnano1k <top>.fs loads the .fs into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: 'Sipeed\'s Tang Nano 1K schematic (its headers P4 and P5), its pinout diagram and constraint files (TangNano-1K-examples, Apicula\'s tangnano1k.cst)',
  sourceUrl: 'https://github.com/sipeed/TangNano-1K-examples',
};

export const TANGNANO1K_BOARDS = [
  {
    id: 'tangnano1k', name: 'Sipeed Tang Nano 1K', ...NANO1K_BOARD, spare: NANO1K_SPARE,
    resources: [
      ...NANO1K_OWN, NANO1K_RGB,
      // (its RGB LED LD0..LD2, #9792: a top with LED_LOW, the display's AN0..AN2 then on the header's first pins, LD0..LD2's; a
      // top without it the header's whole, active high, AN0..AN2 on the RGB LED's lines, where they were, `before`)
      { ...header1k('LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD2 the RGB LED, all active low; LD0..LD2 on the pins of the 7-segment anodes AN0..AN2)', 'P5'), name: 'led', place: 'P5', first: 'rgb_n', shares: 'an', pins: [1, 2, 3, 4, 5, 6, 7, 8].map(P5), group: 'LEDs', extra: { activeHigh: true } },
      nano1kSw('SW0..SW3', [9, 10, 11, 12]), btn1k('P4', [P4(1), P4(13)]),
      { ...header1k('7-segment cathodes CA..CG (active low)', 'P4'), name: 'seg', pins: [4, 5, 6, 7, 8, 9, 2].map(P4), group: '7-segment', extra: { activeLow: true } },
      { ...header1k('7-segment decimal point (active low)', 'P4'), name: 'dp', pins: [P4(14)], group: '7-segment', extra: { activeLow: true } },
      { ...header1k('7-segment anodes AN0..AN3 (active low)', 'P5 and P4'), name: 'an', pins: [P5(1), P5(2), P5(3), P4(3)], before: ['9', '11', '10', P4(3)], group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Nano 1K with a VGA connector on P4 (3/3/2 bits of colour through resistors): the display's and BTN2's, BTN3's pins;
    // BTN2 and BTN3 on P5's first two, the LEDs' (no LEDs), SW4..SW7 and a UART on the other six (#10932)
    id: 'tangnano1k-vga', name: 'Sipeed Tang Nano 1K + VGA', ...NANO1K_BOARD,
    resources: [
      ...NANO1K_OWN, NANO1K_RGB, nano1kSw('SW0..SW7', [9, 10, 11, 12, 3, 4, 5, 6]), btn1k('P5', [P5(1), P5(2)]),
      { ...header1k('VGA red R0..R2', 'P4'), name: 'vga_red', pins: [1, 2, 3].map(P4), group: 'VGA' },
      { ...header1k('VGA green G0..G2', 'P4'), name: 'vga_green', pins: [4, 5, 6].map(P4), group: 'VGA' },
      { ...header1k('VGA blue B0..B1', 'P4'), name: 'vga_blue', pins: [7, 8].map(P4), group: 'VGA' },
      { ...header1k('VGA HSYNC', 'P4'), name: 'vga_hsync', pins: [P4(9)], group: 'VGA' },
      { ...header1k('VGA VSYNC', 'P4'), name: 'vga_vsync', pins: [P4(13)], group: 'VGA' },
      headerPull({ ...header1k('UART RX (from a USB-UART adapter)', 'P5', 'in'), name: 'rx', pins: [P5(7)], group: 'UART' }),
      { ...header1k('UART TX (to a USB-UART adapter)', 'P5'), name: 'tx', pins: [P5(8)], group: 'UART' },
    ],
  },
];
