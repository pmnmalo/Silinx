// Silinx - the ECP5's boards (#2302): Radiona's ULX3S, its pins from its LPF (emard/ulx3s, doc/constraints/ulx3s_v20.lpf: the
// boards v2.x.x and v3.0.x). Its LFE5U in CABGA381 at speed 6, in four sizes (its variants). The board's own resources;
// the examples' seven-segment display and their VGA on its GPIO header J1 (gp/gn 0..7: a breadboard, as the iCEBreaker's
// Pmods, #2517), and their switches SW4..SW7 (#10932: gp8, gn8, gp9, gn9, the LPF's pins of J1 no other part of the board is on; gp/gn
// 11..13 are the ESP32's too), not verified on a board. No programming from Silinx yet (#2298): its .bit for openFPGALoader -b ulx3s.

const ULX3S_LPF = 'ULX3S ulx3s_v20.lpf (emard/ulx3s, boards v2.x.x and v3.0.x)';
const ULX3S_LPF_URL = 'https://github.com/emard/ulx3s/blob/master/doc/constraints/ulx3s_v20.lpf';
const IO = 'LVCMOS33';
const device = size => ({ family: 'ecp5', part: `lfe5u-${size}`, package: 'cabga381', speed: '-6' });

// the board's own: the clock, 8 LEDs, the 6 buttons F1, F2, UP, DOWN, LEFT, RIGHT (active high, pulled down; PWR active
// low, pulled up), the 4 DIP switches (pulled down; the examples' other four on J1 after them, pulled down too), the FTDI's UART
const ULX3S_OWN = [
  { name: 'clk', label: '25 MHz oscillator (clk_25mhz)', pins: ['G2'], dir: 'in', iostandard: IO, group: 'Clock', extra: { period: '40 ns' } },
  { name: 'led', label: 'LEDs D0..D7', pins: ['B2', 'C2', 'C1', 'D2', 'D1', 'E2', 'E1', 'H3'], dir: 'out', iostandard: IO, group: 'LEDs', extra: { activeHigh: true } },
  { name: 'btn', label: 'Buttons F1, F2, UP, DOWN, LEFT, RIGHT (btn[1..6] of the board\'s LPF)', pins: ['R1', 'T1', 'R18', 'V1', 'U1', 'H16'], dir: 'in', iostandard: IO, pull: 'down', group: 'Buttons',
    extra: { activeHigh: true, order: 'btn[0]=F1 btn[1]=F2 btn[2]=UP btn[3]=DOWN btn[4]=LEFT btn[5]=RIGHT' } },
  { name: 'btn_pwr_n', label: 'Button PWR (btn[0] of the board\'s LPF; active low)', pins: ['D6'], dir: 'in', iostandard: IO, pull: 'up', group: 'Buttons', extra: { activeLow: true } },
  { name: 'sw', label: 'DIP switches SW1..SW4 (sw[0..3]) and switches sw[4..7] on the GPIO header J1 (gp8, gn8, gp9, gn9; a breadboard)', pins: ['E8', 'D8', 'D7', 'E7', 'A4', 'A5', 'A2', 'B1'], dir: 'in', iostandard: IO, verified: false, pull: 'down', group: 'Switches' },
  { name: 'rx', label: 'UART RX (ftdi_txd, from the FTDI)', pins: ['M1'], dir: 'in', iostandard: IO, group: 'UART' },
  { name: 'tx', label: 'UART TX (ftdi_rxd, to the FTDI)', pins: ['L4'], dir: 'out', iostandard: IO, group: 'UART' },
];

const VARIANTS = [
  { id: '12f', label: 'ULX3S 12F (LFE5U-12F)', device: device('12f') },
  { id: '25f', label: 'ULX3S 25F (LFE5U-25F)', device: device('25f') },
  { id: '45f', label: 'ULX3S 45F (LFE5U-45F)', device: device('45f') },
  { id: '85f', label: 'ULX3S 85F (LFE5U-85F)', device: device('85f'), default: true },
];
const BOARD = {
  vendor: 'Radiona', device: device('85f'), variants: VARIANTS,
  deviceNotes: 'The size is printed on the FPGA (LFE5U-12F, 25F, 45F or 85F). Speed grade 6 on every board.',
  flash: { type: 'spi', part: 'IS25LP128', sizeMbit: 128, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b ulx3s -f <top>.bit writes the .bit into it.' },
  jtagChain: [{ name: 'lfe5u', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'ulx3s', onboard: true, verified: false, usb: 'FT231X', webusb: 'ft231x', note: 'The on-board FT231X (JTAG): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' } },
  },
  source: ULX3S_LPF, sourceUrl: ULX3S_LPF_URL,
};
const header = (what, pins) => ({ dir: 'out', iostandard: IO, verified: false, label: `${what} on the GPIO header J1 (${pins}; a breadboard)` });

export const ULX3S_BOARDS = [
  {
    id: 'ulx3s', name: 'Radiona ULX3S', ...BOARD,
    resources: [
      ...ULX3S_OWN,
      { ...header('7-segment cathodes CA..CG (active low)', 'gp0..gp6'), name: 'seg', pins: ['B11', 'A10', 'A9', 'B9', 'A7', 'C8', 'C6'], group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment decimal point (active low)', 'gp7'), name: 'dp', pins: ['A6'], group: '7-segment', extra: { activeLow: true } },
      { ...header('7-segment anodes AN0..AN3 (active low)', 'gn0..gn3'), name: 'an', pins: ['C11', 'A11', 'B10', 'C10'], group: '7-segment', extra: { activeLow: true } },
    ],
  },
  {
    // the ULX3S with a VGA connector on its header (3/3/2 bits of colour through resistors): the display's pins, so a board of its own
    id: 'ulx3s-vga', name: 'Radiona ULX3S + VGA', ...BOARD,
    resources: [
      ...ULX3S_OWN,
      { ...header('VGA red R0..R2', 'gp0..gp2'), name: 'vga_red', pins: ['B11', 'A10', 'A9'], group: 'VGA' },
      { ...header('VGA green G0..G2', 'gp3..gp5'), name: 'vga_green', pins: ['B9', 'A7', 'C8'], group: 'VGA' },
      { ...header('VGA blue B0..B1', 'gp6..gp7'), name: 'vga_blue', pins: ['C6', 'A6'], group: 'VGA' },
      { ...header('VGA HSYNC', 'gn0'), name: 'vga_hsync', pins: ['C11'], group: 'VGA' },
      { ...header('VGA VSYNC', 'gn1'), name: 'vga_vsync', pins: ['A11'], group: 'VGA' },
    ],
  },
];

// (#6639) Good Stuff Department's OrangeCrab r0.2: an ECP5 LFE5U-25F in csfBGA285 at speed 8 on a Feather board (0.9 x 2.0
// inch) with 128 MB of DDR3L, programmed by DFU over its USB (its bootloader writes the .bit into its SPI flash). Its pins
// from its examples' constraints (orangecrab-fpga/orangecrab-examples, verilog/orangecrab_r0.2.pcf) and its PCB
// (orangecrab-fpga/orangecrab-hardware, hardware/orangecrab_r0.2/OrangeCrab.kicad_pcb: the Feather headers' pads and their
// nets, SCL on C9 and SDA on C10). Its own resources: the 48 MHz oscillator, the RGB LED (active low), the button (active
// low, on the DDR3's 1.35 V bank: SSTL135_I), the reset (the header's RST). The examples' 4-digit display, LEDs, switches
// and buttons on its Feather headers (a breadboard), all 20 of its I/O pins (LD0..LD2 the RGB LED, #9792): led<3..7>, btn<2..3> and the UART (it has no
// USB-UART: its USB goes to the FPGA) have no pin, warned; none verified on a board.
const ORANGECRAB_PCF = 'OrangeCrab r0.2 orangecrab_r0.2.pcf (orangecrab-fpga/orangecrab-examples) and its PCB\'s Feather headers';
const ORANGECRAB_PCF_URL = 'https://github.com/orangecrab-fpga/orangecrab-examples/blob/main/verilog/orangecrab_r0.2.pcf';

/** Its Feather headers from the USB end (the left), each pin [its silkscreen's name, its FPGA ball or null]: J1 along the top
 *  edge (12 pins), J2 along the bottom one (16). */
export const ORANGECRAB_J1 = [['VBAT', null], ['EN', null], ['VUSB', null], ['13', 'J2'], ['12', 'H2'], ['11', 'A8'], ['10', 'B8'], ['9', 'C8'],
  ['6', 'B9'], ['5', 'B10'], ['SCL', 'C9'], ['SDA', 'C10']];
export const ORANGECRAB_J2 = [['RST', null], ['3V3', null], ['AREF', null], ['GND', null], ['A0', 'L4'], ['A1', 'N3'], ['A2', 'N4'], ['A3', 'H4'],
  ['A4', 'G4'], ['A5', 'T17'], ['SCK', 'R17'], ['MOSI', 'N16'], ['MISO', 'N15'], ['0', 'N17'], ['1', 'M18'], ['GND', null]];
const feather = names => names.map(n => [...ORANGECRAB_J1, ...ORANGECRAB_J2].find(([s]) => s === n)[1]);
const crabIo = (name, label, pins, dir, more = {}) => ({ name, label, pins, dir, iostandard: IO, verified: false, ...more });
const onFeather = (name, label, names, dir, group, more = {}) =>
  crabIo(name, `${label} on the Feather header (${names.join(', ')}; a breadboard)`, feather(names), dir, { group, ...(dir === 'in' ? { pull: 'down' } : {}), ...more });

const ORANGECRAB_OWN = [
  crabIo('clk', '48 MHz oscillator (clk48)', ['A9'], 'in', { group: 'Clock', extra: { period: '20.833 ns' } }),
  crabIo('rgb_n', 'RGB LED: red, green, blue (rgb_led0; active low)', ['K4', 'M3', 'J3'], 'out', { group: 'LEDs', extra: { activeLow: true } }),
  crabIo('btn_n', 'Button btn0 (usr_btn; active low, on the DDR3\'s 1.35 V bank)', ['J17'], 'in', { iostandard: 'SSTL135_I', group: 'Buttons', extra: { activeLow: true } }),
  crabIo('rst_n', 'Reset (rst_n, the header\'s RST; driven low, the FPGA reloads: the bootloader)', ['V17'], 'out', { group: 'Reset', extra: { activeLow: true } }),
];
const ORANGECRAB_BOARD = {
  vendor: 'Good Stuff Department',
  device: { family: 'ecp5', part: 'lfe5u-25f', package: 'csfbga285', speed: '-8' },
  deviceNotes: 'The OrangeCrab r0.2 (micro-USB) and r0.2.1 (USB-C) with the LFE5U-25F: the same pins. Its DFU bootloader runs while the button is held as the board is plugged in (the LED fades through its colours).',
  flash: { type: 'spi', part: 'W25Q128JV', sizeMbit: 128, xcf: false, verified: false, note: 'Written by the board\'s DFU bootloader (at 0x80000), which the FPGA then loads (and at every power-up).' },
  // (its 0.05 inch JTAG connector J6: an external cable's, not its USB's)
  jtagChain: [{ name: 'lfe5u', role: 'fpga' }],
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { board: 'orangecrab', usb: 'DFU', webusb: 'dfu', onboard: true, verified: false, target: 'flash',
      note: 'Its USB, the DFU bootloader (hold the button while plugging the board in): the .bit written into the SPI flash.' } },
  },
  source: ORANGECRAB_PCF, sourceUrl: ORANGECRAB_PCF_URL,
};

// parts on other parts' pins, there while the design leaves them free (#10934, core/spare-parts.js): uart's serial port on 0 and 1 (RX and TX
// on its pinout), BTN2 and BTN3 on them too, traffic's LD3..LD7, isqrt's SW4..SW7; an output on MISO, SCL or SDA drives a
// FeatherWing's line there: none with it
const shared = (r, of, what, cond) => ({ ...r, of, when: `${what}, only if the design does not use the ${cond} on these pins`, label: `${r.label}, only if the design does not use the ${cond} on these pins` });
const ORANGECRAB_SPARE = [
  shared(onFeather('rx', 'UART RX (from a USB-UART adapter)', ['0'], 'in', 'UART', { pull: 'up' }), ['led'], 'Serial port', 'LEDs'),
  shared(onFeather('tx', 'UART TX (to a USB-UART adapter)', ['1'], 'out', 'UART'), ['led'], 'Serial port', 'LEDs'),
  shared(onFeather('btn', 'Push buttons BTN2, BTN3 (active high)', ['0', '1'], 'in', 'Buttons', { at: 2, extra: { activeHigh: true } }), ['led'], 'Buttons 2 and 3', 'LEDs'),
  shared(onFeather('led', 'LEDs LD3..LD7 (active low, after the RGB LED\'s LD0..LD2; no FeatherWing on MISO and SCL with them)', ['MISO', '0', '1', '5', 'SCL'], 'out', 'LEDs',
    { at: 3, extra: { activeLow: true } }), ['btn', 'led', 'sw'], 'LEDs 3 to 7', 'button, LEDs and switches'),
  shared(onFeather('sw', 'Switches SW4..SW7', ['MISO', '0', '1', 'SDA'], 'in', 'Switches', { at: 4 }), ['btn', 'led'], 'Switches 4 to 7', 'LEDs and buttons'),
];
// with VGA, SW1..SW3 on LD4..LD6's (gates')
const ORANGECRAB_VGA_SPARE = [shared(onFeather('sw', 'Switches SW1..SW3', ['6', '5', 'SCL'], 'in', 'Switches', { at: 1 }), ['led'], 'Switches 1 to 3', 'LEDs')];

export const ORANGECRAB_BOARDS = [
  {
    id: 'orangecrab', name: 'GsD OrangeCrab', ...ORANGECRAB_BOARD, spare: ORANGECRAB_SPARE,
    resources: [
      ...ORANGECRAB_OWN,
      // (its RGB LED LD0..LD2, #9792: a top with LED_LOW; one without it the header's two, active high)
      onFeather('led', 'LEDs LD0..LD1 (active high; with LED_LOW: LD0..LD2 the RGB LED, active low)', ['0', '1'], 'out', 'LEDs', { place: 'J2', first: 'rgb_n', extra: { activeHigh: true } }),
      onFeather('sw', 'Switches SW0..SW3', ['9', '6', '5', 'SCL'], 'in', 'Switches'),
      onFeather('btn', 'Push buttons BTN0..BTN1 (active high)', ['SDA', 'MISO'], 'in', 'Buttons', { extra: { activeHigh: true } }),
      onFeather('seg', '7-segment cathodes CA..CG (active low)', ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'SCK'], 'out', '7-segment', { extra: { activeLow: true } }),
      onFeather('dp', '7-segment decimal point (active low)', ['MOSI'], 'out', '7-segment', { extra: { activeLow: true } }),
      onFeather('an', '7-segment anodes AN0..AN3 (active low)', ['13', '12', '11', '10'], 'out', '7-segment', { extra: { activeLow: true } }),
    ],
  },
  {
    // the OrangeCrab with a VGA connector on its headers (3/3/2 bits of colour through resistors): a board of its own
    id: 'orangecrab-vga', name: 'GsD OrangeCrab + VGA', ...ORANGECRAB_BOARD, spare: ORANGECRAB_VGA_SPARE,
    resources: [
      ...ORANGECRAB_OWN,
      // (#10934: LD3..LD7 after the RGB LED's LD0..LD2, at its level, on the five header pins nothing else of the board has; its
      // schematic: 3.3 V, banks 0, 1 and 8, no resistor on SCL and SDA)
      onFeather('led', 'LEDs LD3..LD7 (active low, after the RGB LED\'s LD0..LD2; no I2C FeatherWing on SCL and SDA with them)', ['1', '6', '5', 'SCL', 'SDA'], 'out', 'LEDs',
        { place: 'the Feather header', first: 'rgb_n', at: 3, labels: [3, 4, 5, 6, 7].map((k) => `led<${k}>`), extra: { activeLow: true } }),
      onFeather('sw', 'Switch SW0', ['9'], 'in', 'Switches'),
      onFeather('btn', 'Push buttons BTN0..BTN3 (active high)', ['13', '12', '11', '10'], 'in', 'Buttons', { extra: { activeHigh: true } }),
      onFeather('vga_red', 'VGA red R0..R2', ['A0', 'A1', 'A2'], 'out', 'VGA'),
      onFeather('vga_green', 'VGA green G0..G2', ['A3', 'A4', 'A5'], 'out', 'VGA'),
      onFeather('vga_blue', 'VGA blue B0..B1', ['SCK', 'MOSI'], 'out', 'VGA'),
      onFeather('vga_hsync', 'VGA HSYNC', ['MISO'], 'out', 'VGA'),
      onFeather('vga_vsync', 'VGA VSYNC', ['0'], 'out', 'VGA'),
    ],
  },
];

// (#6640) the ECP5's second board: Colorlight's i5 (v7.0), an LFE5U-25F in CABGA381 at speed 6 on a DDR2 SO-DIMM module, in
// its usual extension board (Muse Lab's, wuxx/Colorlight-FPGA-Projects). Its pins from LiteX's board file (litex-hub/
// litex-boards, colorlight_i5.py: the module's own resources, as smunaut documented them; the extension board's headers as
// its Pmods, after the board's schematic and pinout) and the extension board's pinout (doc/i5-extboard-pinout.png). Its own
// resources: the 25 MHz oscillator, the module's LED D2 (active low), the extension board's DAPLink's serial port. The
// examples' 8 LEDs on a breadboard on the Pmod P5 (LiteX's pmodi), active high; a top with LED_LOW's the module's D2 first
// (LD0), then the Pmod's, all active low (#8481). Its headers P2..P6 (2 x 15, each two Pmods and four more pins; P1 is the
// Ethernet's) as LiteX's other Pmods, but the pins the module's LED (U16), the button K18 (LiteX's cpu_reset_n) and the
// serial port (J17, H18) share: the examples' display, switches, buttons and VGA on them (group 'Headers', #3709). None
// verified on a board.
// Programmed over the extension board's DAPLink (CMSIS-DAP): openFPGALoader -b colorlight-i5 on the local server, not
// from the browser.

const I5_SOURCE = 'LiteX colorlight_i5.py (litex-hub/litex-boards, the i5 v7.0) and the i5 extension board\'s pinout (wuxx/Colorlight-FPGA-Projects)';
const I5_SOURCE_URL = 'https://github.com/litex-hub/litex-boards/blob/master/litex_boards/platforms/colorlight_i5.py';
const I5_DEVICE = device('25f');
/** The extension board's headers as LiteX's Pmods (each one's pins 1..4, 7..10), its two Pmods on each: [header, LiteX's
 *  name, pins]; null where a pin is left out (shared with the module's LED, the button or the serial port; none on pmodh). */
export const I5_PMODS = [
  ['P2', 'pmodc', ['P17', 'R18', 'C18', null, 'M17', 'R17', 'T18', null]],
  ['P2', 'pmodd', ['J20', 'L18', 'M18', 'N17', 'G20', 'K20', 'L20', 'N18']],
  ['P3', 'pmode', ['C17', 'B18', 'B20', 'F20', 'A18', 'A19', 'B19', 'D20']],
  ['P3', 'pmodf', ['D1', 'C1', 'C2', 'E3', 'E2', 'D2', 'B1', 'A3']],
  ['P4', 'pmodg', ['H4', 'G3', 'F1', 'F2', 'H3', 'F3', 'E4', 'E1']],
  ['P4', 'pmodh', [null, 'E19', 'B3', 'K5', null, 'B2', 'K4', 'A2']],
  ['P5', 'pmodi', ['D18', 'G5', 'F5', 'E5', 'D17', 'D16', 'E6', 'F4']],
  ['P5', 'pmodj', [null, 'H17', 'H16', 'G16', null, 'G18', 'F18', 'E18']],
  ['P6', 'pmodk', ['R3', 'M4', 'L5', 'J16', 'N4', 'L4', 'P16', 'J18']],
  ['P6', 'pmodl', ['R1', 'U1', 'W1', 'M1', 'T1', 'Y2', 'V1', 'N2']],
];
/** The extension board's headers P2..P6 (2 x 15) pad by pad, after its pinout (wuxx/Colorlight-FPGA-Projects,
 *  doc/i5-extboard-pinout.png): [its outer row, its inner row], each from its left end (P4: from its top), each pad its FPGA
 *  ball, a supply, or '' (NC). Pin 1 (its square pad, 3V3) on the outer row: P2's and P3's at their right end, P5's and
 *  P6's at their left end, P4's at its top; LiteX's Pmods on their pads 1..4 (the inner row) and 7..10 (the outer one), the
 *  four pads between a header's two Pmods its own (C3, C4, B4, D3 on P3…). (The circuit's Colorlight i5, #6899.) */
export const I5_HEADER_PADS = {
  P2: [['G20', 'K20', 'L20', 'N18', 'GND', '3V3', 'P18', 'GND', 'U18', 'M17', 'R17', 'T18', 'K18', 'GND', '3V3'],
    ['J20', 'L18', 'M18', 'N17', 'GND', '3V3', 'U17', '5V', 'T17', 'P17', 'R18', 'C18', 'U16', 'GND', '3V3']],
  P3: [['E2', 'D2', 'B1', 'A3', 'GND', '3V3', 'C3', 'GND', 'C4', 'A18', 'A19', 'B19', 'D20', 'GND', '3V3'],
    ['D1', 'C1', 'C2', 'E3', 'GND', '3V3', 'B4', '5V', 'D3', 'C17', 'B18', 'B20', 'F20', 'GND', '3V3']],
  P4: [['3V3', 'GND', 'E1', 'E4', 'F3', 'H3', 'H5', 'GND', 'J5', '3V3', 'GND', 'A2', 'K4', 'B2', ''],
    ['3V3', 'GND', 'F2', 'F1', 'G3', 'H4', 'J4', '5V', 'K3', '3V3', 'GND', 'K5', 'B3', 'E19', '']],
  P5: [['3V3', 'GND', 'F4', 'E6', 'D16', 'D17', 'E17', 'GND', 'F16', '3V3', 'GND', 'E18', 'F18', 'G18', 'H18'],
    ['3V3', 'GND', 'E5', 'F5', 'G5', 'D18', 'E16', '5V', 'F17', '3V3', 'GND', 'G16', 'H16', 'H17', 'J17']],
  P6: [['3V3', 'GND', 'J18', 'P16', 'L4', 'N4', 'T3', 'GND', 'T2', '3V3', 'GND', 'N2', 'V1', 'Y2', 'T1'],
    ['3V3', 'GND', 'J16', 'L5', 'M4', 'R3', 'M3', '5V', 'N3', '3V3', 'GND', 'M1', 'W1', 'U1', 'R1']],
};
const I5_HEADERS = I5_PMODS.filter(([, name]) => name !== 'pmodi').map(([header, name, pins]) => ({
  name, label: `Pmod ${header} (LiteX's ${name}${pins.includes(null) ? `: its pins ${pins.map((p, i) => (p ? i + (i < 4 ? 1 : 3) : null)).filter(Boolean).join(', ')}` : ''})`,
  pins: pins.filter(Boolean), dir: 'inout', iostandard: IO, group: 'Headers',
}));

export const COLORLIGHT_I5_BOARDS = [
  {
    id: 'colorlight-i5', name: 'Colorlight i5', vendor: 'Colorlight', device: I5_DEVICE,
    deviceNotes: 'The i5 v7.0 module (LFE5U-25F-6BG381C) in its extension board. Its SDRAM, Ethernet and GPDI (HDMI) are not resources here.',
    flash: { type: 'spi', part: 'GD25Q16', sizeMbit: 16, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b colorlight-i5 -f <top>.bit writes the .bit into it.' },
    jtagChain: [{ name: 'lfe5u', role: 'fpga' }],
    programmer: {
      preferred: 'openFPGALoader',
      tools: { openFPGALoader: { board: 'colorlight-i5', onboard: true, verified: false, usb: 'DAPLink (CMSIS-DAP)', note: 'The extension board\'s DAPLink (JTAG): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' } },
    },
    source: I5_SOURCE, sourceUrl: I5_SOURCE_URL,
    resources: [
      { name: 'clk', label: '25 MHz oscillator (clk25)', pins: ['P3'], dir: 'in', iostandard: IO, group: 'Clock', extra: { period: '40 ns' } },
      { name: 'led', place: 'Pmod P5', label: 'LEDs LD0..LD7 on the Pmod P5 (LiteX\'s pmodi; a breadboard; active high; with LED_LOW: LD0 the module\'s D2, all active low)', first: 'led_n', pins: I5_PMODS[6][2], dir: 'out', iostandard: IO, group: 'LEDs', verified: false, extra: { activeHigh: true } },
      { name: 'led_n', label: 'The module\'s LED D2 (user_led_n; active low)', pins: ['U16'], dir: 'out', iostandard: IO, group: 'LEDs', extra: { activeLow: true } },
      { name: 'rx', label: 'UART RX (serial rx, from the DAPLink)', pins: ['H18'], dir: 'in', iostandard: IO, group: 'UART' },
      { name: 'tx', label: 'UART TX (serial tx, to the DAPLink)', pins: ['J17'], dir: 'out', iostandard: IO, group: 'UART' },
      ...I5_HEADERS,
    ],
  },
];
