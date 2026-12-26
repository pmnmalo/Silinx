// Silinx - the MachXO2's and MachXO3's boards (#6184), and the Lattice Nexus's below (#9212).
//
// STEP's STEP-MXO2 V1.1 (its LCMXO2-1200HC-4MG132C), its pins from its schematic (fpga_board.pdf, 2016/5/31) and its wiki's
// tables (wiki.stepfpga.com, STEP-MXO2 第一代): a board in a DIP-40's size for a breadboard. Its own resources: the 25 MHz
// oscillator X1 on C1, the LEDs LD1 and LD2, the RGB LEDs LED1 and LED2 and the buttons K1 and K2 (all active low); every
// bank at 3.3 V. The examples' LEDs (LD1 and LD2 first, #8481), switches (4 of the 8: the header has 29 GPIOs and the I2C's two), buttons, display and
// UART on its header's GPIOs, vga's VGA on the display's (step-mxo2-vga); its configuration SPI port's pins left out. Its
// micro USB powers it alone: the STEP-FT232H module on its JTAG header P3 programs it (#6200: openFPGALoader -b step-mxo2_v1.1 on the
// local server, the browser over WebUSB through the module's FT232H).
//
// Lattice's MachXO3LF Starter Kit (its LCMXO3LF-6900C in caBGA256, or the
// LCMXO3L-6900C of the MachXO3L Starter Kit, the same board), its pins from Lattice's user guide EB95 (v1.2: its schematic,
// Rev A, its tables of the LEDs, the DIP switch and the headers J3, J4, J6 and J8). The board's own resources: the FT2232H's
// 12 MHz on C8 (an input only: an output there stops the USB), 8 red LEDs D9..D2 and the push button SW1 (active low), the
// 4-way DIP switch SW2 (closed reads 0); every bank at 3.3 V. Its headers are landings: the examples' LEDs (its own when
// they are free, #8481), switches,
// buttons and UART on J6, their seven-segment display on J8 (a breadboard, as the iCEBreaker's Pmods, #2517), vga's VGA on
// the same pins of J8 (machxo3-sk-vga); none verified on a board. Its .bit from ecppack, loaded into the FPGA's SRAM through
// the on-board FT2232H (#6200: openFPGALoader -b machXO3SK on the local server, the browser over WebUSB).

// the examples' display on a header of `pins` (its segments, its point, its four anodes) and vga's VGA on the same pins (3/3/2
// bits of colour through resistors, the two syncs), as `put` (gpio, header, pmod) says of each `at` where it is
const res = (put, name, group, what, at, pins, extra) => ({ ...put(what, at), name, pins, group, ...(extra ? { extra } : {}) });
const segments = (put, pins, at) => [['seg', '7-segment cathodes CA..CG', 0, 7], ['dp', '7-segment decimal point', 7, 8], ['an', '7-segment anodes AN0..AN3', 8, 12]]
  .map(([name, what, a, b], i) => res(put, name, '7-segment', `${what} (active low)`, at[i], pins.slice(a, b), { activeLow: true }));
const vga = (put, pins, at) => [['red', 'red R0..R2', 0, 3], ['green', 'green G0..G2', 3, 6], ['blue', 'blue B0..B1', 6, 8], ['hsync', 'HSYNC', 8, 9], ['vsync', 'VSYNC', 9, 10]]
  .map(([name, what, a, b], i) => res(put, `vga_${name}`, 'VGA', `VGA ${what}`, at[i], pins.slice(a, b)));

const STEP_SOURCE = 'STEP-MXO2 V1.1\'s schematic (fpga_board.pdf, 2016/5/31) and its wiki\'s pin tables';
const STEP_URL = 'https://wiki.stepfpga.com/step-mxo2%E7%AC%AC%E4%B8%80%E4%BB%A3';
const STEP_DEVICE = { family: 'machxo2', part: 'lcmxo2-1200hc', package: 'mg132', speed: '-4' };
const STEP_OWN = [
  { name: 'clk', label: '25 MHz oscillator X1', pins: ['C1'], dir: 'in', iostandard: 'LVCMOS33', group: 'Clock', extra: { period: '40 ns' } },
  { name: 'led_n', label: 'LEDs LD1, LD2 (active low)', pins: ['A3', 'A7'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true } },
  { name: 'rgb1_n', label: 'RGB LED LED1: red, green, blue (active low)', pins: ['P8', 'P9', 'P7'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true } },
  { name: 'rgb2_n', label: 'RGB LED LED2: red, green, blue (active low)', pins: ['J12', 'H12', 'K12'], dir: 'out', iostandard: 'LVCMOS33', group: 'LEDs', extra: { activeLow: true } },
  { name: 'btn_n', label: 'Buttons K1, K2 (active low)', pins: ['A2', 'B7'], dir: 'in', iostandard: 'LVCMOS33', group: 'Buttons', extra: { activeLow: true } },
];
const gpio = (what, nums, dir = 'out') => ({ dir, iostandard: 'LVCMOS33', verified: false, label: `${what} on the header's ${nums} (a breadboard)` });
// the header's GPIO1..29 and SDA, SCL: the examples' LEDs on 1..8, switches 9..12, buttons 13..16, the display 17..28, the UART 29 and SDA
const STEP_BREADBOARD = [
  // (its own LD1 and LD2 LD0 and LD1, #8481: a top with LED_LOW, led the board's LEDs first, in GPIO1..2's place, then
  // the header's, all at their level; a top without it the header's, active high)
  { ...gpio('LEDs LD0..LD7 (active high; with LED_LOW: LD0, LD1 the board\'s LD1, LD2, all active low)', 'GPIO1..8'), name: 'led', place: 'GPIO1..8', first: 'led_n', pins: ['N3', 'P2', 'N2', 'M1', 'K1', 'J1', 'H1', 'F1'], group: 'LEDs', extra: { activeHigh: true } },
  { ...gpio('Switches SW0..SW3', 'GPIO9..12', 'in'), name: 'sw', pins: ['E1', 'D1', 'C2', 'B1'], group: 'Switches' },
  // (its own K1 and K2 BTN0 and BTN1, #8479: a top with BTN_LOW, btn the board's buttons first, in GPIO13..14's place,
  // then the header's, all at their level; a top without it the header's, active high)
  { ...gpio('Push buttons BTN0..BTN3 (active high; with BTN_LOW: BTN0, BTN1 K1, K2, all active low)', 'GPIO13..16', 'in'), name: 'btn', first: 'btn_n', pins: ['B2', 'A10', 'A11', 'A12'], group: 'Buttons', extra: { activeHigh: true } },
  { ...gpio('UART RX (from a USB-UART adapter)', 'GPIO29', 'in'), name: 'rx', pins: ['P12'], group: 'UART' },
  { ...gpio('UART TX (to a USB-UART adapter)', 'SDA'), name: 'tx', pins: ['B8'], group: 'UART' },
];
// SW4..SW7 on the pins of the header's LD0, LD1, BTN0 and BTN1, there while the design leaves them free (#10932, core/spare-parts.js): a
// top with LED_LOW and BTN_LOW, on the board's own LD1, LD2, K1 and K2
const STEP_SPARE = [{ name: 'sw', at: 4, pins: ['N3', 'P2', 'B2', 'A10'], group: 'Switches', of: ['led', 'btn'],
  when: 'Switches 4 to 7, only if the design does not use the LEDs and buttons on these pins', ...gpio('Switches SW4..SW7', 'GPIO1, 2, 13, 14', 'in') }];
STEP_SPARE[0].label += ', only if the design does not use the header\'s LD0, LD1, BTN0 and BTN1 on these pins';
const STEP_BOARD = {
  vendor: 'STEP', device: STEP_DEVICE, spare: STEP_SPARE,
  flash: { type: 'internal', sizeMbit: null, xcf: false, verified: false, note: 'The FPGA\'s own flash; not written from Silinx: openFPGALoader -b step-mxo2_v1.1 -f <top>.bit writes it.' },
  jtagChain: [{ name: 'lcmxo2-1200hc', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'step-mxo2_v1.1', onboard: false, verified: false, usb: 'STEP-FT232H', webusb: 'ft232', note: 'The STEP-FT232H module on the JTAG header P3 (the board\'s micro USB powers it alone): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: STEP_SOURCE, sourceUrl: STEP_URL,
};

const SOURCE = 'Lattice EB95 (MachXO3 Starter Kit User Guide, v1.2): its schematic (Rev A) and tables of the LEDs, the DIP switch and the headers';
const SOURCE_URL = 'https://www.latticesemi.com/products/developmentboardsandkits/machxo3lfstarterkit';
const IO = 'LVCMOS33';
const device = part => ({ family: 'machxo3', part, package: 'bg256', speed: '-5' });

const OWN = [
  { name: 'clk', label: '12 MHz clock (the FT2232H\'s, 12MHZ: an input only)', pins: ['C8'], dir: 'in', iostandard: IO, group: 'Clock', extra: { period: '83.333 ns' } },
  { name: 'led_n', label: 'LEDs D9..D2 (LED0..LED7, active low)', pins: ['H11', 'J13', 'J11', 'L12', 'K11', 'L13', 'N15', 'P16'], dir: 'out', iostandard: IO, group: 'LEDs', extra: { activeLow: true } },
  { name: 'sw_n', label: 'DIP switch SW2, positions 1..4 (closed reads 0)', pins: ['N2', 'P1', 'M3', 'N1'], dir: 'in', iostandard: IO, group: 'Switches', extra: { activeLow: true } },
  { name: 'btn_n', label: 'Push button SW1 (active low)', pins: ['B3'], dir: 'in', iostandard: IO, group: 'Buttons', extra: { activeLow: true } },
];
const header = (what, where, dir = 'out') => ({ dir, iostandard: IO, verified: false, label: `${what} on ${where} (a breadboard)` });
// the examples' LEDs, inputs and UART (an adapter's) on J6 (bank 2), pins 3..10, 13..20, 23..26, 27..28
const BREADBOARD = [
  // (its own LEDs D9..D2 LD0..LD7, #8481: a top with LED_LOW, led the board's LEDs when they are free, else the
  // header's, all at their level; a top without it the header's, active high)
  { ...header('LEDs LD0..LD7 (active high; with LED_LOW: D9..D2, all active low)', 'J6 pins 3..10'), name: 'led', place: 'J6', first: 'led_n', pins: ['T12', 'T14', 'R11', 'R13', 'T11', 'M11', 'P11', 'N10'], group: 'LEDs', extra: { activeHigh: true } },
  // (its own DIP switch SW2 SW0..SW3 and push button SW1 BTN0, #8479: a top with SW_LOW and BTN_LOW, sw and btn the
  // board's first, in the header's first pins' place, then the header's, all at their level; a top without it the
  // header's, active high)
  { ...header('Switches SW0..SW7 (with SW_LOW: SW0..SW3 the DIP switch, all active low)', 'J6 pins 13..20', 'in'), name: 'sw', first: 'sw_n', pins: ['T10', 'P10', 'R9', 'R10', 'T9', 'N9', 'P9', 'M8'], group: 'Switches' },
  { ...header('Push buttons BTN0..BTN3 (active high; with BTN_LOW: BTN0 SW1, all active low)', 'J6 pins 23..26', 'in'), name: 'btn', first: 'btn_n', pins: ['T8', 'L8', 'P8', 'M6'], group: 'Buttons', extra: { activeHigh: true } },
  { ...header('UART RX (from a USB-UART adapter)', 'J6 pin 27', 'in'), name: 'rx', pins: ['R7'], group: 'UART' },
  { ...header('UART TX (to a USB-UART adapter)', 'J6 pin 28'), name: 'tx', pins: ['R8'], group: 'UART' },
];
const VARIANTS = [
  { id: 'lf', label: 'MachXO3LF Starter Kit (LCMXO3LF-6900C)', device: device('lcmxo3lf-6900c'), default: true },
  { id: 'l', label: 'MachXO3L Starter Kit (LCMXO3L-6900C)', device: device('lcmxo3l-6900c') },
];
const BOARD = {
  vendor: 'Lattice', device: device('lcmxo3lf-6900c'), variants: VARIANTS,
  deviceNotes: 'The MachXO3LF kit\'s LCMXO3LF-6900C (flash), or the MachXO3L kit\'s LCMXO3L-6900C (NVCM): the part printed on the FPGA. Speed grade 5.',
  flash: { type: 'spi', part: 'S25FL208K', sizeMbit: 8, xcf: false, verified: false, note: 'Not written from Silinx: openFPGALoader -b machXO3SK -f <top>.bit writes the FPGA\'s own flash.' },
  jtagChain: [{ name: 'lcmxo3lf-6900c', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'machXO3SK', onboard: true, verified: false, usb: 'FT2232H', webusb: 'ft2232', note: 'The on-board FT2232H (JTAG): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: SOURCE, sourceUrl: SOURCE_URL,
};

const STEP_SHOW = ['B14', 'C14', 'E14', 'F14', 'G14', 'J14', 'K14', 'L14', 'M13', 'M14', 'N13', 'N14'];
const SHOW = ['H6', 'N3', 'M2', 'M1', 'L2', 'L1', 'L3', 'L5', 'K4', 'J1', 'K1', 'J2'];

export const MACHXO_BOARDS = [
  {
    id: 'step-mxo2', name: 'STEP-MXO2 V1.1', ...STEP_BOARD,
    resources: [
      ...STEP_OWN, ...STEP_BREADBOARD,
      ...segments(gpio, STEP_SHOW, ['GPIO17..23', 'GPIO24', 'GPIO25..28']),
    ],
  },
  {
    // the board with a VGA connector on the display's GPIOs (3/3/2 bits of colour through resistors)
    id: 'step-mxo2-vga', name: 'STEP-MXO2 V1.1 + VGA', ...STEP_BOARD,
    resources: [
      ...STEP_OWN, ...STEP_BREADBOARD,
      ...vga(gpio, STEP_SHOW, ['GPIO17..19', 'GPIO20..22', 'GPIO23..24', 'GPIO25', 'GPIO26']),
    ],
  },
  {
    id: 'machxo3-sk', name: 'Lattice MachXO3LF Starter Kit', ...BOARD,
    resources: [
      ...OWN, ...BREADBOARD,
      ...segments(header, SHOW, ['J8 pins 3..9', 'J8 pin 10', 'J8 pins 13..16']),
    ],
  },
  {
    // the kit with a VGA connector on J8 (3/3/2 bits of colour through resistors): the display's pins
    id: 'machxo3-sk-vga', name: 'Lattice MachXO3LF Starter Kit + VGA', ...BOARD,
    resources: [
      ...OWN, ...BREADBOARD,
      ...vga(header, SHOW, ['J8 pins 3..5', 'J8 pins 6..8', 'J8 pins 9..10', 'J8 pin 13', 'J8 pin 14']),
    ],
  },
];

// The Lattice Nexus's boards (#9212).
//
// Lattice's CrossLink-NX Evaluation Board (LIFCL-40-EVN: its LIFCL-40-9BG400C), its pins from Lattice's user guide
// FPGA-EB-02028 (1.7: its schematic, Rev B-1, its tables of the clocks, the LEDs, the DIP switch, the push buttons and the
// headers), litex-boards' and Project Oxide's blinky_evn's the same. The board's own resources: the 12 MHz clock on L13, 14
// LEDs D3..D16 (LED0..LED13: 8 green in bank 1, 4 green and 2 yellow in bank 2, all active low), the 8-way DIP switch SW1
// (bank 2, pulled up: closed reads 0) and the push buttons PB0, PB1 and GSRN (active low; PROG reconfigures the FPGA, not a
// user input); banks 0, 1, 2, 6 and 7 at 3.3 V (0 and 6 by their jumpers' default), 3, 4 and 5 at 1.8 V (the FMC's). It has
// no display, and its FT2232H's second channel reaches the FPGA only through two resistors not fitted (R15, R17): its
// headers are landings, the examples' LEDs, switches and buttons on the Raspberry Pi header JP5 (its own when they are free,
// #8481), their display on the Pmods PMOD0 and PMOD1 and their UART on PMOD2 (an adapter's), a breadboard's, as the
// iCEBreaker's Pmods (#2517); vga's VGA on the same pins of PMOD0 and PMOD1 (crosslink-nx-evn-vga: its
// display on PMOD2's and JP5's pins nothing else has, #10933); none verified on a board. Its .bit
// from prjoxide, loaded into the SRAM by openFPGALoader -b crosslinknx_evn or the browser over WebUSB, through the FT2232H's JTAG.
//
// Lattice's Certus-NX Versa Evaluation Board (LFD2NX-VERSA-EVN: its LFD2NX-40-8BG256C), its pins from Lattice's user guide
// FPGA-EB-02032 (1.2: its schematic, Rev B, its tables of the clocks, LEDs, display, switches, buttons and Pmods), litex-boards'
// the same. The board's own resources: the 25 MHz oscillator X2 on F16 (on with JP9 open, its default; vga's pixel clock), 8
// green LEDs D18..D25 (LED_0..LED_7) and the 7-segment digit D36 (both active low), the 4-way DIP switch SW10 (pulled up:
// closed reads 0), the push buttons PUSHBUTTON1..3 and CAM_RST (active low; PROGRAM reconfigures the FPGA, not a user input)
// and the FT2232H's second channel as a UART; banks 1 and 2 at 3.3 V, 0 and 7 at 1.8 V, 3 and 4 at 1.5 V (their jumpers'
// default): each pin its bank's standard. Its three Pmods have 24 pins and it has no other header: the examples' switches
// SW0..SW3 are SW10's and SW4..SW7 PMOD1's lower row, all active low (as the Mimas V2's), their LEDs on PMOD2 (its own when they
// are free, #8481), their four-digit display on PMOD0 and PMOD1, a breadboard's; vga's VGA on the same pins
// (certus-nx-versa-vga); none verified on a board. Its .bit loaded as the CrossLink-NX's (openFPGALoader -b certusnx_versa_evn).

const NX_SOURCE = 'Lattice FPGA-EB-02028 (CrossLink-NX Evaluation Board User Guide, 1.7): its schematic (Rev B-1) and its tables of the clocks, LEDs, switches, buttons and headers';
const NX_SOURCE_URL = 'https://www.latticesemi.com/Products/DevelopmentBoardsAndKits/CrossLink-NXEvaluationBoard';
const NX_IO = 'LVCMOS33';
const NX_DEVICE = { family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' };

const NX_OWN = [
  { name: 'clk', label: '12 MHz clock (the FT2232H\'s, 12MHz)', pins: ['L13'], dir: 'in', iostandard: NX_IO, group: 'Clock', extra: { period: '83.333 ns' } },
  { name: 'led_n', label: 'LEDs D3..D16 (LED0..LED13; LED12, LED13 yellow; active low)', pins: ['E17', 'F13', 'G13', 'F14', 'L16', 'L15', 'L20', 'L19', 'R17', 'R18', 'U20', 'T20', 'W20', 'V20'],
    dir: 'out', iostandard: NX_IO, group: 'LEDs', extra: { activeLow: true } },
  { name: 'sw_n', label: 'DIP switch SW1, positions 1..8 (SWITCH0..SWITCH7; closed reads 0)', pins: ['N14', 'M14', 'M16', 'M15', 'N15', 'N16', 'M17', 'M18'], dir: 'in', iostandard: NX_IO, group: 'Switches', extra: { activeLow: true } },
  { name: 'btn_n', label: 'Push buttons PB0, PB1, GSRN (active low)', pins: ['G14', 'G15', 'G19'], dir: 'in', iostandard: NX_IO, group: 'Buttons', extra: { activeLow: true } },
];
// the Pmods' pins 1..4, 7..10 (FPGA-EB-02028's table 8.6): PMOD0 and PMOD1 bank 7, PMOD2 bank 7 but its pins 9, 10 (bank 0)
const PMOD0 = ['D10', 'D9', 'D7', 'D8', 'D6', 'D5', 'D4', 'D3'], PMOD1 = ['E10', 'E9', 'E7', 'E8', 'E4', 'E3', 'E2', 'F1'], PMOD2 = ['J2', 'J1', 'K2', 'K1', 'K3', 'K4', 'D17', 'E18'];
const pmod = (what, where, dir = 'out') => ({ dir, iostandard: NX_IO, verified: false, label: `${what} on ${where} (a breadboard)` });
// the Raspberry Pi header JP5's GPIOs (bank 6, table 8.3), by the header's pin: the examples' LEDs on 3..13, switches on 15..24,
// buttons on 29..33 (its ID EEPROM's 27, 28 left free)
const RPI = { 3: 'L6', 5: 'L5', 7: 'M3', 8: 'M2', 10: 'L1', 11: 'L2', 12: 'R2', 13: 'R1', 15: 'P2', 16: 'P1', 18: 'K7', 19: 'N4', 21: 'K6', 22: 'K5', 23: 'N7', 24: 'P6',
  26: 'N5', 29: 'K8', 31: 'L7', 32: 'L8', 33: 'M5', 35: 'M6', 36: 'N6', 37: 'P5', 38: 'R3', 40: 'R4' };
const rpi = nums => nums.map(n => RPI[n]);
const NX_BREADBOARD = [
  // (its own LEDs, DIP switch and buttons, #8481, #8479: a top with LED_LOW, SW_LOW and BTN_LOW, led, sw and btn the board's
  // first, then the header's, all at their level; a top without them the header's, active high)
  { ...pmod('LEDs LD0..LD7 (active high; with LED_LOW: D3..D10, all active low)', 'the Raspberry Pi header JP5\'s pins 3..13'), name: 'led', place: 'JP5', first: 'led_n', pins: rpi([3, 5, 7, 8, 10, 11, 12, 13]), group: 'LEDs', extra: { activeHigh: true } },
  { ...pmod('Switches SW0..SW7 (with SW_LOW: the DIP switch SW1, all active low)', 'the Raspberry Pi header JP5\'s pins 15..24', 'in'), name: 'sw', first: 'sw_n', pins: rpi([15, 16, 18, 19, 21, 22, 23, 24]), group: 'Switches' },
  { ...pmod('Push buttons BTN0..BTN3 (active high; with BTN_LOW: BTN0..BTN2 PB0, PB1, GSRN, all active low)', 'the Raspberry Pi header JP5\'s pins 29..33', 'in'), name: 'btn', first: 'btn_n', pins: rpi([29, 31, 32, 33]), group: 'Buttons', extra: { activeHigh: true } },
];
const NX_UART = [
  { ...pmod('UART RX (from a USB-NX_UART adapter)', 'PMOD2 pin 1', 'in'), name: 'rx', pins: [PMOD2[0]], group: 'UART' },
  { ...pmod('UART TX (to a USB-NX_UART adapter)', 'PMOD2 pin 2'), name: 'tx', pins: [PMOD2[1]], group: 'UART' },
];
// a Lattice Nexus board: its FPGA, its 128 Mbit SPI flash, openFPGALoader's name of it, its document
const nexusBoard = (device, deviceNotes, flash, board, source, sourceUrl) => ({
  vendor: 'Lattice', device, deviceNotes,
  flash: { type: 'spi', part: flash, sizeMbit: 128, xcf: false, verified: false, note: `Not written from Silinx: openFPGALoader -b ${board} -f <top>.bit writes it.` },
  jtagChain: [{ name: device.part, role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board, onboard: true, verified: false, usb: 'FT2232H', webusb: 'ft2232', note: 'The on-board FT2232H (JTAG): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source, sourceUrl,
});
const NX_BOARD = nexusBoard(NX_DEVICE, 'The LIFCL-40-9BG400C; the first boards\' engineering samples (LIFCL-40-9BG400CES, ES2) the same part to nextpnr-nexus.',
  'MX25L12833F', 'crosslinknx_evn', NX_SOURCE, NX_SOURCE_URL);
// the display's pins on PMOD0 and PMOD1, and the VGA's (certus-nx-versa-vga's and crosslink-nx-evn-vga's)
const NX_SEGMENTS = ['PMOD0 pins 1..4, 7..9', 'PMOD0 pin 10', 'PMOD1 pins 1..4'], NX_VGA = ['PMOD0 pins 1..3', 'PMOD0 pins 4, 7, 8', 'PMOD0 pins 9, 10', 'PMOD1 pin 1', 'PMOD1 pin 2'];

// the display of the CrossLink-NX's + VGA (#10933): PMOD2's pins after its UART's (bank 7, fixed at 3.3 V; 9 and 10 bank 0) and
// JP5's last GPIOs (bank 6), banks 0 and 6 at 3.3 V by their jumpers' default (FPGA-EB-02028's table 3.1), nothing else of the
// board on any of them by its tables and its schematic; JP5's 27 and 28, its ID EEPROM's, still free
const NX_VGA_DISPLAY = segments(pmod, [...PMOD2.slice(2), ...rpi([26, 35, 36, 37, 38, 40])], ['PMOD2 pins 3, 4, 7..10 and JP5\'s pin 26', 'JP5\'s pin 35', 'JP5\'s pins 36, 37, 38, 40']);

const CV_SOURCE = 'Lattice FPGA-EB-02032 (Certus-NX Versa Evaluation Board User Guide, 1.2): its schematic (Rev B) and its tables of the clocks, LEDs, display, switches, buttons and Pmods';
const CV_SOURCE_URL = 'https://www.latticesemi.com/products/developmentboardsandkits/certus_nx_versa_eval';
// its Pmods' pins 1..4, 7..10 (the schematic's sheets of banks 2 and 6)
const CV_PMOD0 = ['J11', 'J12', 'K11', 'K12', 'C8', 'C7', 'B7', 'A7'], CV_PMOD1 = ['A6', 'B6', 'B5', 'A5', 'A4', 'B4', 'C4', 'C5'], CV_PMOD2 = ['H1', 'H2', 'N1', 'K5', 'N2', 'L3', 'M3', 'L5'];
const CV_18 = 'LVCMOS18', CV_15 = 'LVCMOS15H';
const CV_OWN = [
  { name: 'clk', label: '25 MHz oscillator X2 (SYSTEM_25M_CLK; JP9 open)', pins: ['F16'], dir: 'in', iostandard: NX_IO, group: 'Clock', extra: { period: '40 ns' } },
  { name: 'led_n', label: 'LEDs D18..D25 (LED_0..LED_7; active low)', pins: ['B3', 'A2', 'H16', 'B2', 'H15', 'H14', 'H12', 'J15'], dir: 'out', iostandard: NX_IO, group: 'LEDs', extra: { activeLow: true } },
  { name: 'hex0', label: '7-segment digit D36, segments A..G and DP (active low)', pins: ['G16', 'G14', 'G12', 'G11', 'E12', 'E10', 'E9', 'F9'], dir: 'out', iostandard: NX_IO, group: '7-segment', extra: { activeLow: true, digit0: 4 } },
  { name: 'btn', label: 'Push buttons PUSHBUTTON1..3, CAM_RST (active low)', pins: ['G4', 'G2', 'J16', 'G3'], dir: 'in', iostandard: CV_18, pinIostandards: { J16: NX_IO }, pull: 'up', group: 'Buttons', extra: { activeLow: true } },
  { name: 'rx', label: 'UART RX (from the FT2232H, TXD_UART; JP25)', pins: ['F10'], dir: 'in', iostandard: NX_IO, group: 'UART' },
  { name: 'tx', label: 'UART TX (to the FT2232H, RXD_UART; JP26)', pins: ['E13'], dir: 'out', iostandard: NX_IO, group: 'UART' },
];
const CV_BREADBOARD = [
  // (its own LEDs, #8481: a top with LED_LOW, led D18..D25; a top without it the breadboard's, active high)
  { ...pmod('LEDs LD0..LD7 (active high; with LED_LOW: D18..D25, active low)', 'PMOD2'), name: 'led', place: 'PMOD2', first: 'led_n', pins: CV_PMOD2, group: 'LEDs', extra: { activeHigh: true } },
  { ...pmod('Switches SW0..SW3 (the DIP switch SW10) and SW4..SW7, all active low,', 'PMOD1 pins 7..10', 'in'), name: 'sw', pins: ['L10', 'E16', 'L11', 'R3', ...CV_PMOD1.slice(4)],
    pinIostandards: { L10: CV_15, E16: CV_18, L11: CV_15, R3: CV_15 }, pull: 'up', group: 'Switches', extra: { activeLow: true } },
];
const CV_BOARD = nexusBoard({ family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' }, 'The LFD2NX-40-8BG256C; the LFD2NX-VERSA-B-EVN is the same board without its Ethernet PHYs.',
  'SPI flash U26', 'certusnx_versa_evn', CV_SOURCE, CV_SOURCE_URL);
// a board and its + VGA: the examples' display on its PMOD0 and PMOD1, or a VGA's wiring in its place
const pair = (id, name, board, own, P0, P1, vgaDisplay = []) => [
  { id, name, ...board, resources: [...own, ...segments(pmod, [...P0, ...P1], NX_SEGMENTS)] },
  { id: `${id}-vga`, name: `${name} + VGA`, ...board, resources: [...own, ...vga(pmod, [...P0, ...P1], NX_VGA), ...vgaDisplay] },
];

export const NEXUS_BOARDS = [
  ...pair('crosslink-nx-evn', 'Lattice CrossLink-NX Evaluation Board', NX_BOARD, [...NX_OWN, ...NX_BREADBOARD, ...NX_UART], PMOD0, PMOD1, NX_VGA_DISPLAY),
  ...pair('certus-nx-versa', 'Lattice Certus-NX Versa Evaluation Board', CV_BOARD, [...CV_OWN, ...CV_BREADBOARD], CV_PMOD0, CV_PMOD1),
];
