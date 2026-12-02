// Silinx - the Gowin's board (#2303): Sipeed's Tang Nano 9K (GW1NR-LV9QN88PC6/I5), its pins from Apicula's tangnano9k.cst
// (YosysHQ/apicula examples) and LiteX's platform of the board (litex-hub/litex-boards sipeed_tang_nano_9k.py: its headers J6
// and J7). The board's own resources: the 27 MHz clock, 6 LEDs and 2 buttons (active low, its bank 3 at 1.8 V), the BL702's
// UART. nextpnr-himbaechel-gowin places no port without a pin, so every port of the examples has one: their LEDs,
// switches, buttons and seven-segment display on its headers (a breadboard, as the iCEBreaker's Pmods, #2517), vga's VGA
// on the same pins (tangnano9k-vga); none verified on a board. Its .fs from gowin_pack (Silinx's port, #2303); not programmed from
// Silinx yet (#2298).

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
const header = (what, pins, dir = 'out') => ({ dir, iostandard: 'LVCMOS33', verified: false, label: `${what} on the header ${pins} (a breadboard)` });
// the examples' inputs and LEDs on J6 (its pins 36..39 are the SD card's: left out)
const BREADBOARD = [
  { ...header('LEDs LD0..LD7 (active high)', 'J6', 'out'), name: 'led', pins: ['25', '26', '27', '28', '29', '30', '33', '34'], group: 'LEDs', extra: { activeHigh: true } },
  { ...header('Switches SW0..SW7', 'J6', 'in'), name: 'sw', pins: ['40', '35', '41', '42', '51', '53', '54', '55'], group: 'Switches' },
  { ...header('Push buttons BTN0..BTN3 (active high)', 'J6', 'in'), name: 'btn', pins: ['56', '57', '68', '69'], group: 'Buttons', extra: { activeHigh: true } },
];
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
      { ...header('7-segment cathodes CA..CG (active low)', 'J7'), name: 'seg', pins: ['63', '86', '85', '84', '83', '82', '81'], group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment decimal point (active low)', 'J7'), name: 'dp', pins: ['80'], group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment anodes AN0..AN3 (active low)', 'J7'), name: 'an', pins: ['79', '77', '76', '75'], group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the Tang Nano 9K with a VGA connector on J7 (3/3/2 bits of colour through resistors): the display's pins
    id: 'tangnano9k-vga', name: 'Sipeed Tang Nano 9K + VGA', ...BOARD,
    resources: [
      ...OWN, ...BREADBOARD,
      { ...header('VGA red R0..R2', 'J7'), name: 'vga_red', pins: ['63', '86', '85'], group: 'VGA' },
      { ...header('VGA green G0..G2', 'J7'), name: 'vga_green', pins: ['84', '83', '82'], group: 'VGA' },
      { ...header('VGA blue B0..B1', 'J7'), name: 'vga_blue', pins: ['81', '80'], group: 'VGA' },
      { ...header('VGA HSYNC', 'J7'), name: 'vga_hsync', pins: ['79'], group: 'VGA' },
      { ...header('VGA VSYNC', 'J7'), name: 'vga_vsync', pins: ['77'], group: 'VGA' },
    ],
  },
];

// (#6641) Sipeed's Tang Nano 20K (GW2AR-LV18QN88C8/I7, every bank at 3.3 V): its pins from Sipeed's own constraint files
// (sipeed/TangNano-20K-example: led, uart, hdmi, ws2812) and its pinout diagram (its wiki's tang_nano_20k_pinlabel.png: the
// headers J5 and J6; LiteX's sipeed_tang_nano_20k.py has 75 and 76, 25 and 26 the other way round, its pin names do not:
// IOT34A is 75, IOB6A 25). The board's own resources: the 27 MHz clock, LED0..LED5 (active low), S1 and S2 (active high, pulled
// down), the BL616's UART, the WS2812. Its headers hold 34 of the FPGA's pins, 6 of them LED0..LED5's lines, and the examples
// need 32: their display on J6, its anodes (active low, as the LEDs) on LED2..LED5's lines (those LEDs light with their digits),
// their LEDs and switches on J5 (SW7 on J6), BTN0 and BTN1 S1 and S2, BTN2 and BTN3 on J6. No VGA: the
// board's HDMI is not one (vga-fpga is not built on it). None verified on a board; programming it from Silinx not verified.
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
    tools: { openFPGALoader: { board: 'tangnano20k', onboard: true, verified: false, usb: 'BL616', note: 'The on-board BL616 (JTAG): openFPGALoader -b tangnano20k <top>.fs loads the .fs into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: 'Sipeed\'s TangNano-20K-example constraint files and the board\'s pinout diagram (its headers J5 and J6)',
  sourceUrl: 'https://github.com/sipeed/TangNano-20K-example',
};
export const TANGNANO20K_BOARDS = [
  {
    id: 'tangnano20k', name: 'Sipeed Tang Nano 20K', ...BOARD20K,
    resources: [
      { name: 'clk', label: '27 MHz oscillator', pins: ['4'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '37.037 ns' } },
      { name: 'led_n', label: 'LEDs LED0, LED1 (active low)', pins: ['15', '16'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true } },
      { name: 'rx', label: 'UART RX (from the BL616)', pins: ['70'], dir: 'in', iostandard: 'LVCMOS33', group: 'UART' },
      { name: 'tx', label: 'UART TX (to the BL616)', pins: ['69'], dir: 'out', iostandard: 'LVCMOS33', group: 'UART' },
      { name: 'rgb_led', label: 'WS2812 RGB LED (its serial data in)', pins: ['79'], dir: 'out', iostandard: 'LVCMOS33', group: 'RGB LED' },
      { ...header20k('LEDs LD0..LD7 (active high)', 'J5'), name: 'led', pins: [3, 4, 5, 6, 7, 8, 9, 10].map(J5), group: 'LEDs', extra: { activeHigh: true } },
      { ...header20k('Switches SW0..SW7', 'J5 and J6', 'in'), name: 'sw', pins: [...[11, 12, 13, 17, 18, 19, 20].map(J5), J6(11)], group: 'Switches' },
      // S1 and S2 the first two (Sipeed's hdmi.cst: PULL_MODE=DOWN), the others on J6
      { name: 'btn', label: 'Push buttons BTN0, BTN1 (S1, S2), BTN2, BTN3 on J6 (a breadboard) (active high)', pins: ['88', '87', J6(12), J6(13)], dir: 'in', iostandard: 'LVCMOS33', verified: false, group: 'Buttons', extra: { activeHigh: true } },
      { ...header20k('7-segment cathodes CA..CG (active low)', 'J6'), name: 'seg', pins: [1, 2, 3, 4, 5, 8, 9].map(J6), group: '7-segment', extra: { activeLow: true } },
      { ...header20k('7-segment decimal point (active low)', 'J6'), name: 'dp', pins: [J6(10)], group: '7-segment', extra: { activeLow: true } },
      { ...header20k('7-segment anodes AN0..AN3 (active low; LED3, LED4, LED5, LED2 light with them)', 'J6'), name: 'an', pins: [18, 17, 16, 15].map(J6), group: '7-segment', extra: { activeLow: true } },
    ],
  },
];
