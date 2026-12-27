// Silinx - the iCE40's boards (#9580: out of core/boards.js): 1BitSquared's iCEBreaker, Lattice's iCEstick and tinyVision.ai's
// UPduino, their pins from their PCFs, and the examples' parts on their connectors.

import { headerPull } from './boards-family.js';

const ICEBREAKER_PCF = 'icebreaker.pcf of IceStorm\'s iCEBreaker example (YosysHQ/icestorm)';
// the iCEBreaker's own resources, its Pmods' apart: the board's (icebreaker) and with a PmodVGA (icebreaker-vga), #2517
// (led in the order of that PCF's LED1..LED5, which are not the board's: its PCB's LED2, LED3, LED5, LED4, LED1, #10723)
const ICEBREAKER_BOARD = [
  { name: 'clk', label: '12 MHz oscillator (CLK)', pins: ['35'], dir: 'in', iostandard: 'SB_LVCMOS', group: 'Clock', extra: { period: '83.333 ns' } },
  { name: 'led', label: 'Pmod LEDs LED2, LED3, LED5, LED4, LED1 (the snap-off part)', pins: ['27', '25', '21', '23', '26'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'LEDs', extra: { activeHigh: true } },
  { name: 'btn', label: 'Pmod buttons BTN1..BTN3 (the snap-off part)', pins: ['20', '19', '18'], dir: 'in', iostandard: 'SB_LVCMOS', group: 'Buttons' },
  { name: 'ledr_n', label: 'Red LED LEDR_N (active low)', pins: ['11'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'LEDs', extra: { activeLow: true } },
  { name: 'ledg_n', label: 'Green LED LEDG_N (active low)', pins: ['37'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'LEDs', extra: { activeLow: true } },
  { name: 'btn_n', label: 'User button BTN_N (active low)', pins: ['10'], dir: 'in', iostandard: 'SB_LVCMOS', group: 'Buttons', extra: { activeLow: true } },
  { name: 'rx', label: 'UART RX (from the FTDI)', pins: ['6'], dir: 'in', iostandard: 'SB_LVCMOS', group: 'UART' },
  { name: 'tx', label: 'UART TX (to the FTDI)', pins: ['9'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'UART' },
];

// LD5..LD7 on SW1..SW3's pins, there while the design leaves them free (#10934, core/spare-parts.js: uart's). 1BitSquared's schematic, V1.0e:
// bank 0, 3.3 V by its bridge J19, 33 ohm in series, nothing else on them. No BTN3 on P1B4: active high as its BTN1..BTN3, and an iCE40 has no pull-down
const ICEBREAKER_SPARE = [{ name: 'led', at: 5, pins: ['38', '34', '31'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'LEDs', extra: { activeHigh: true }, verified: false, of: ['sw'],
  when: 'LEDs 5 to 7, only if the design does not use the switches on these pins',
  label: 'LEDs LED6..LED8 on Pmod 1B (P1B2..4; a breadboard, no PmodSWT there with them), only if the design does not use SW1..SW3 on these pins' }];

export const ICEBREAKER_BOARDS = [
  {
    // (#2468) the iCE40's first board; the PCF names the pins by the package's balls/pins (SG48: 1..48). The RGB LED (39..41)
    // is on the SB_RGBA_DRV's own pins and the SPI flash (12..17) configures the FPGA: neither is a resource here.
    id: 'icebreaker',
    name: '1BitSquared iCEBreaker',
    vendor: '1BitSquared',
    device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' },
    flash: { type: 'spi', part: 'W25Q128JV', sizeMbit: 128, xcf: false, verified: false, note: 'Written over the on-board FTDI FT2232H (iceprog, openFPGALoader) with the .bin file.' },
    programmer: {
      preferred: 'openFPGALoader',
      tools: {
        openFPGALoader: { board: 'ice40_generic', usb: 'FT2232H', webusb: 'spi', onboard: true, verified: false, note: 'The on-board FT2232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).' },
      },
    },
    source: ICEBREAKER_PCF,
    sourceUrl: 'https://github.com/YosysHQ/icestorm/blob/master/examples/icebreaker/icebreaker.pcf',
    // (#2517) no switches, no seven-segment display: the examples' are on its Pmods 1A (P1A1..4, P1A7..10: 4 2 47 45 3 48
    // 46 44) and 1B (P1B1..4, P1B7..10: 43 38 34 31 42 36 32 28), as the Atlys's on its VHDCI connector (#732)
    spare: ICEBREAKER_SPARE,
    resources: [
      ...ICEBREAKER_BOARD,
      { name: 'seg', label: '7-segment cathodes CA..CG on Pmod 1A (P1A1..4, P1A7..9; a 4-digit display on a breadboard; active low)', pins: ['4', '2', '47', '45', '3', '48', '46'], dir: 'out', iostandard: 'SB_LVCMOS', group: '7-segment', extra: { activeLow: true }, verified: false },
      { name: 'dp', label: '7-segment decimal point on Pmod 1A (P1A10; active low)', pins: ['44'], dir: 'out', iostandard: 'SB_LVCMOS', group: '7-segment', extra: { activeLow: true }, verified: false },
      { name: 'sw', label: 'Switches SW0..SW3 on Pmod 1B (P1B1..4; a Digilent PmodSWT)', pins: ['43', '38', '34', '31'], dir: 'in', iostandard: 'SB_LVCMOS', group: 'Switches', verified: false },
      { name: 'an', label: '7-segment anodes AN0..AN3 on Pmod 1B (P1B7..10; active low)', pins: ['42', '36', '32', '28'], dir: 'out', iostandard: 'SB_LVCMOS', group: '7-segment', extra: { activeLow: true }, verified: false },
    ],
  },
  {
    // (#2517) the iCEBreaker with a Digilent PmodVGA in its Pmods 1A (R0..R3, B0..B3) and 1B (G0..G3, HS, VS): the pins of
    // the display and the switches, so a board of its own. The examples' 3/3/2 bits of colour on the PmodVGA's most
    // significant ones (R1..R3, G1..G3, B2..B3)
    id: 'icebreaker-vga',
    name: '1BitSquared iCEBreaker + PmodVGA',
    vendor: '1BitSquared',
    device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' },
    flash: { type: 'spi', part: 'W25Q128JV', sizeMbit: 128, xcf: false, verified: false, note: 'Written over the on-board FTDI FT2232H (iceprog, openFPGALoader) with the .bin file.' },
    programmer: {
      preferred: 'openFPGALoader',
      tools: {
        openFPGALoader: { board: 'ice40_generic', usb: 'FT2232H', webusb: 'spi', onboard: true, verified: false, note: 'The on-board FT2232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).' },
      },
    },
    source: ICEBREAKER_PCF,
    sourceUrl: 'https://github.com/YosysHQ/icestorm/blob/master/examples/icebreaker/icebreaker.pcf',
    resources: [
      ...ICEBREAKER_BOARD,
      { name: 'vga_red', label: 'VGA red R1..R3 on the PmodVGA (Pmod 1A P1A2..4)', pins: ['2', '47', '45'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'VGA', verified: false },
      { name: 'vga_green', label: 'VGA green G1..G3 on the PmodVGA (Pmod 1B P1B2..4)', pins: ['38', '34', '31'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'VGA', verified: false },
      { name: 'vga_blue', label: 'VGA blue B2..B3 on the PmodVGA (Pmod 1A P1A9..10)', pins: ['46', '44'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'VGA', verified: false },
      { name: 'vga_hsync', label: 'VGA HSYNC on the PmodVGA (Pmod 1B P1B7)', pins: ['42'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'VGA', verified: false },
      { name: 'vga_vsync', label: 'VGA VSYNC on the PmodVGA (Pmod 1B P1B8)', pins: ['36'], dir: 'out', iostandard: 'SB_LVCMOS', group: 'VGA', verified: false },
    ],
  },
];

// (#6637) the iCE40's second board: Lattice's iCEstick (ICE40HX1K-STICK-EVN), an iCE40-HX1K in TQ144 on a USB stick. Its pins from IceStorm's icestick.pcf (YosysHQ/icestorm
// examples: the clock, the LEDs, the UART) and Amaranth's board file (amaranth-lang/amaranth-boards icestick.py: the IrDA
// transceiver, the Pmod J2, the headers J1 and J3). The board's own resources: the 12 MHz clock, LED1..LED5 (D1..D4 red, D5
// green in their middle), the FT2232H's second channel as a UART, the IrDA transceiver. It has no switch, no button, no
// display: the examples' are on a breadboard on its connectors, as the iCEBreaker's Pmods (#2517): the display on the Pmod J2,
// the switches on J1, the anodes and the buttons on J3; vga's colours on J2 and its syncs on J3 (icestick-vga); none verified
// on a board. Its FT2232H writes the .bin into the SPI flash, which the FPGA loads (iceprog's -S, the CRAM, needs the board
// changed: not offered).
const ICESTICK_PCF = 'icestick.pcf of IceStorm\'s iCEstick example (YosysHQ/icestorm) and Amaranth\'s icestick.py (its IrDA, Pmod and headers)';
const ICESTICK_PCF_URL = 'https://github.com/YosysHQ/icestorm/blob/master/examples/icestick/icestick.pcf';
const ICESTICK_DEVICE = { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' };
const SB = 'SB_LVCMOS';

// the connectors' FPGA pins, in their pins' order: the Pmod J2 (1..4, 7..10), J1's and J3's pins 3..10 (1 and 2: 3.3 V, GND)
export const ICESTICK_PMOD = ['78', '79', '80', '81', '87', '88', '90', '91'];
export const ICESTICK_J1 = ['112', '113', '114', '115', '116', '117', '118', '119'];
export const ICESTICK_J3 = ['62', '61', '60', '56', '48', '47', '45', '44'];

const ICESTICK_OWN = [
  { name: 'clk', label: '12 MHz oscillator (CLK)', pins: ['21'], dir: 'in', iostandard: SB, group: 'Clock', extra: { period: '83.333 ns' } },
  { name: 'led', label: 'LEDs LED1..LED5 (D1..D4 red, D5 green)', pins: ['99', '98', '97', '96', '95'], dir: 'out', iostandard: SB, group: 'LEDs', extra: { activeHigh: true } },
  { name: 'rx', label: 'UART RX (from the FT2232H\'s channel B)', pins: ['9'], dir: 'in', iostandard: SB, group: 'UART' },
  { name: 'tx', label: 'UART TX (to the FT2232H\'s channel B)', pins: ['8'], dir: 'out', iostandard: SB, group: 'UART' },
  { name: 'irda_tx', label: 'IrDA transceiver TXD', pins: ['105'], dir: 'out', iostandard: SB, group: 'IrDA' },
  { name: 'irda_rx', label: 'IrDA transceiver RXD', pins: ['106'], dir: 'in', iostandard: SB, group: 'IrDA' },
  { name: 'irda_sd', label: 'IrDA transceiver shutdown SD (active high)', pins: ['107'], dir: 'out', iostandard: SB, group: 'IrDA' },
];
const onBreadboard = (what, where, dir = 'out') => ({ dir, iostandard: SB, verified: false, label: `${what} on ${where} (a breadboard)` });
// the switches on J1, the buttons on J3's pins 7..10
const ICESTICK_INPUTS = [
  // (active low, wired to GND, with the FPGA's pull-up: an iCE40's input has a weak pull-up or none, Lattice's FPGA-DS-02029
  // and FPGA-DS-02008, so nothing else reads off with nothing wired, #9752)
  headerPull({ ...onBreadboard('Switches SW0..SW7 (active low)', 'J1 (pins 3..10)', 'in'), name: 'sw', pins: ICESTICK_J1, group: 'Switches', extra: { activeLow: true } }),
  headerPull({ ...onBreadboard('Push buttons BTN0..BTN3 (active low)', 'J3 (pins 7..10)', 'in'), name: 'btn', pins: ICESTICK_J3.slice(4), group: 'Buttons', extra: { activeLow: true } }),
];
const ICESTICK_BOARD = {
  vendor: 'Lattice', device: ICESTICK_DEVICE,
  flash: { type: 'spi', part: 'N25Q032A', sizeMbit: 32, xcf: false, verified: false, note: 'Written over the on-board FTDI FT2232H (iceprog, openFPGALoader) with the .bin file.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'ice40_generic', usb: 'FT2232H', webusb: 'spi', onboard: true, verified: false, note: 'The on-board FT2232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).' },
    },
  },
  source: ICESTICK_PCF, sourceUrl: ICESTICK_PCF_URL,
};

export const ICESTICK_BOARDS = [
  {
    id: 'icestick', name: 'Lattice iCEstick', ...ICESTICK_BOARD,
    resources: [
      ...ICESTICK_OWN, ...ICESTICK_INPUTS,
      { ...onBreadboard('7-segment cathodes CA..CG (active low)', 'the Pmod J2 (pins 1..4, 7..9)'), name: 'seg', pins: ICESTICK_PMOD.slice(0, 7), group: '7-segment', extra: { activeLow: true } },
      { ...onBreadboard('7-segment decimal point (active low)', 'the Pmod J2 (pin 10)'), name: 'dp', pins: ICESTICK_PMOD.slice(7), group: '7-segment', extra: { activeLow: true } },
      { ...onBreadboard('7-segment anodes AN0..AN3 (active low)', 'J3 (pins 3..6)'), name: 'an', pins: ICESTICK_J3.slice(0, 4), group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the iCEstick with a VGA connector: its 3/3/2 bits of colour through resistors on the Pmod J2, HSYNC and VSYNC on J3
    id: 'icestick-vga', name: 'Lattice iCEstick + VGA', ...ICESTICK_BOARD,
    resources: [
      ...ICESTICK_OWN, ...ICESTICK_INPUTS,
      { ...onBreadboard('VGA red R0..R2', 'the Pmod J2 (pins 1..3)'), name: 'vga_red', pins: ICESTICK_PMOD.slice(0, 3), group: 'VGA' },
      { ...onBreadboard('VGA green G0..G2', 'the Pmod J2 (pins 4, 7, 8)'), name: 'vga_green', pins: ICESTICK_PMOD.slice(3, 6), group: 'VGA' },
      { ...onBreadboard('VGA blue B0..B1', 'the Pmod J2 (pins 9, 10)'), name: 'vga_blue', pins: ICESTICK_PMOD.slice(6), group: 'VGA' },
      { ...onBreadboard('VGA HSYNC', 'J3 (pin 3)'), name: 'vga_hsync', pins: [ICESTICK_J3[0]], group: 'VGA' },
      { ...onBreadboard('VGA VSYNC', 'J3 (pin 4)'), name: 'vga_vsync', pins: [ICESTICK_J3[1]], group: 'VGA' },
    ],
  },
];
// (#6638) tinyVision.ai's UPduino v3.0 / v3.1: an iCE40UP5K-SG48 (the iCEBreaker's device) on a DIP-48 module
// 0.7 inch wide, made for a breadboard. Its pins from its repository (tinyvision-ai-inc/UPduino-v3.0, MIT): the PCF
// RTL/common/upduino.pcf and the board's PCB (Board/v3.0/UPduino_v3.0.kicad_pcb: the headers J2 and J3, their pads'
// nets). Its own resources: the RGB LED (D3, its cathodes on the SB_RGBA_DRV's pins RGB0..RGB2, active low), the 12 MHz
// oscillator (on pin 20 when the OSC jumper R16 is shorted), the FT232H's UART (its one channel's ADBUS0 / ADBUS1, the
// flash's SCK and MOSI too: a design that uses it leaves the flash deselected). The examples' LEDs, switches and
// buttons on its headers (a breadboard, as the Tang Nano 9K's, #2303), 20 of its 31 free pins; none verified on a board.
// The examples' 4-digit display on the eleven left (#10933), its decimal point on the header's LD0's
// (UPDUINO_SPARE); vga-fpga on its + VGA board (#10936), a VGA connector on ten of the display's pins. Its .bin written into its SPI flash over the FT232H (iceprog's
// protocol, as the iCEBreaker's FT2232H's: core/ftdi-ice40.js; the server's openFPGALoader -b ice40_generic -c ft232).

const UPDUINO_PCF = 'UPduino v3.0 upduino.pcf and its PCB\'s headers J2 / J3 (tinyvision-ai-inc/UPduino-v3.0)';
const UPDUINO_PCF_URL = 'https://github.com/tinyvision-ai-inc/UPduino-v3.0/blob/master/RTL/common/upduino.pcf';

/** Its headers, pin 1 at the USB end (J2 along the top edge, J3 along the bottom one, 0.7 inch apart), each pin's FPGA
 *  pin or what it is (its PCB's nets): RGB2..RGB0 (R, G, B) the LED's, 12M the oscillator's output, SS..SO the flash's.
 *  J3's pin 7 GND and its pin 8 the 12M (#10722): the maker's documentation, its errata (docs/source/features/specs.rst)
 *  and its KiCad files v3.0 and v3.01; the first boards' silkscreen, and the repository's photo, have the two names
 *  exchanged. */
export const UPDUINO_J2 = ['GND', 'VIO', 'RST', 'DONE', '41', '39', '40', '5V', '3V3', 'GND', '23', '25', '26', '27', '32', '35', '31', '37', '34', '43', '36', '42', '38', '28'];
export const UPDUINO_J3 = ['SS', 'SCK', 'SI', 'SO', '20', '10', 'GND', '12M', '12', '21', '13', '19', '18', '11', '9', '6', '44', '4', '3', '48', '45', '47', '46', '2'];

const upIo = (name, label, pins, dir, more = {}) => ({ name, label, pins, dir, iostandard: 'SB_LVCMOS', ...more });
const upHeader = (name, label, pins, dir, group, extra) => upIo(name, `${label} on a breadboard`, pins, dir, { group, verified: false, ...(extra ? { extra } : {}) });

const UPDUINO_RESOURCES = [
  upIo('clk', '12 MHz oscillator (pin 20, the OSC jumper R16 shorted)', ['20'], 'in', { group: 'Clock', extra: { period: '83.333 ns' }, verified: false }),
  upIo('rgb_n', 'RGB LED D3: red, green, blue (RGB2, RGB0, RGB1; active low)', ['41', '39', '40'], 'out', { group: 'LEDs', extra: { activeLow: true }, verified: false }),
  upIo('rx', 'UART RX (from the FT232H, the flash\'s SCK)', ['15'], 'in', { group: 'UART', verified: false }),
  upIo('tx', 'UART TX (to the FT232H, the flash\'s MOSI)', ['14'], 'out', { group: 'UART', verified: false }),
  // (J2's pins 11..18 and J3's 17..24: one row of the breadboard each, the buttons on J3's 13..16)
  // (its RGB LED LD0..LD2, #9792: a top with LED_LOW, all at its level; one without it the header's, active high)
  { ...upHeader('led', 'LEDs LD0..LD7 (active high; with LED_LOW: LD0..LD2 the RGB LED, all active low) on J2', ['23', '25', '26', '27', '32', '35', '31', '37'], 'out', 'LEDs', { activeHigh: true }), place: 'J2', first: 'rgb_n' },
  // (active low, wired to GND, pulled up, as the iCEstick's, #9752)
  { ...upHeader('sw', 'Switches SW0..SW7 (active low) on J3', ['44', '4', '3', '48', '45', '47', '46', '2'], 'in', 'Switches', { activeLow: true }), pull: 'up' },
  { ...upHeader('btn', 'Push buttons BTN0..BTN3 (active low) on J3', ['18', '11', '9', '6'], 'in', 'Buttons', { activeLow: true }), pull: 'up' },
  // (#10933: the digits' display, on the eleven pins left: J2's 19..24 and J3's 6 and 9..12)
  upHeader('seg', '7-segment cathodes CA..CG (active low) on J2 and J3', ['34', '43', '36', '42', '38', '28', '10'], 'out', '7-segment', { activeLow: true }),
  upHeader('an', '7-segment anodes AN0..AN3 (active low) on J3', ['12', '21', '13', '19'], 'out', '7-segment', { activeLow: true }),
];

// the display's decimal point on the header's LD0's pin, there while the design leaves it free (#10932, core/spare-parts.js): a top with
// LED_LOW, whose LD0..LD2 are the RGB LED (#9792), as every example's
const UPDUINO_SPARE = [{ ...upHeader('dp', '7-segment decimal point (active low) on J2', ['23'], 'out', '7-segment', { activeLow: true }), of: ['led'],
  when: 'Decimal point, only if the design does not use the LED on this pin' }];
UPDUINO_SPARE[0].label += ', only if the design does not use the header\'s LD0 on this pin';

const UPDUINO_BOARD = {
  vendor: 'tinyVision.ai',
  device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' },
  deviceNotes: 'The UPduino v3.0 and v3.1 (the same pins). Its 12 MHz oscillator reaches the FPGA (pin 20) only when the OSC jumper (R16) is shorted.',
  flash: { type: 'spi', part: 'W25Q32JV', sizeMbit: 32, xcf: false, verified: false, note: 'Written over the on-board FTDI FT232H (iceprog, openFPGALoader) with the .bin file.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'ice40_generic', cable: 'ft232', usb: 'FT232H', webusb: 'spi', onboard: true, verified: false, note: 'The on-board FT232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).' },
    },
  },
  source: UPDUINO_PCF,
  sourceUrl: UPDUINO_PCF_URL,
};
// (#10936) with a VGA connector where the display was: its ten pins on J2's 19..24 and J3's 9..12 (J3's 6 left free); the
// LEDs, switches, buttons and serial port as they were, no display (not enough pins left)
const upVga = (name, label, pins, where) => upHeader(name, `VGA ${label} on ${where}`, pins, 'out', 'VGA');

export const UPDUINO_BOARDS = [
  { id: 'upduino', name: 'tinyVision.ai UPduino v3', ...UPDUINO_BOARD, resources: UPDUINO_RESOURCES, spare: UPDUINO_SPARE },
  {
    id: 'upduino-vga', name: 'tinyVision.ai UPduino v3 + VGA', ...UPDUINO_BOARD,
    resources: [
      ...UPDUINO_RESOURCES.filter((r) => r.group !== '7-segment'),
      upVga('vga_red', 'red R0..R2', ['34', '43', '36'], 'J2'),
      upVga('vga_green', 'green G0..G2', ['42', '38', '28'], 'J2'),
      upVga('vga_blue', 'blue B0..B1', ['12', '21'], 'J3'),
      upVga('vga_hsync', 'HSYNC', ['13'], 'J3'),
      upVga('vga_vsync', 'VSYNC', ['19'], 'J3'),
    ],
  },
];
