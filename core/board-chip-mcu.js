// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller board's own chip under the Circuit editor's Show inside (#8225, after the FPGA boards'
// core/board-chip-wiring.js; web/js/circuit-draw-mcu-chip.js draws it): its microcontroller drawn where the board's drawing
// has it, in its real package (a DIP's two rows, a QFP's four sides), and the board's fixed wiring: a wire from each of its
// pins to what the board ties it to, its headers' pins (an Uno's PD0 its D0), its LED, its reset button, its crystal, its
// USB serial chip, its supply. The wires are the board's, not the program's: none changes; a double click on the chip
// opens the program. The boards drawn so: MCU_CHIP's, by family (the Arduinos first). In the board's drawing's
// coordinates (core/circuit-boards.js BOARD_ART). Isomorphic module.
import { BOARD_ART } from './circuit-boards.js';
import { explorerOfBoard } from './explorer-boards.js';
import { partDef } from './circuit-parts.js';
import { boardNodeId } from './bench-circuit.js';
import { mcuChipPart } from './mcu-chips.js';
import { AVR_BOARDS } from './avr-chips.js';
import { MATRIX_PINS } from './uno-r4-matrix.js';
import { UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS } from './uno-r4-pins.js';
import { turnPoint, turnedBox } from './board-chip-route.js';

// (a DIP's pins over the rectangle r: 1…n/2 along its bottom edge left to right, then back along its top edge; a QFP's from
// its left side's top, counter-clockwise: its left side down, its bottom, its right side up, its top; a module's along the
// sides `sides` lists ([side, count]), counter-clockwise likewise)
const dipPads = (names, r) => { const h = names.length / 2, s = r.w / (h - 1); return names.map((n, i) => [n, i < h ? [r.x + i * s, r.y + r.h] : [r.x + (names.length - 1 - i) * s, r.y], i < h ? 'bottom' : 'top']); };
const sidePads = (names, r, sides) => {
  const out = [];
  let i = 0;
  for (const [side, n] of sides) for (let j = 1; j <= n; j++, i++) {
    const sx = (r.w / (n + 1)) * j, sy = (r.h / (n + 1)) * j;
    out.push([names[i], { left: [r.x, r.y + sy], bottom: [r.x + sx, r.y + r.h], right: [r.x + r.w, r.y + r.h - sy], top: [r.x + r.w - sx, r.y] }[side], side]);
  }
  return out;
};
const qfpPads = (names, r) => sidePads(names, r, ['left', 'bottom', 'right', 'top'].map((s) => [s, names.length / 4]));

// the ATmega328P's TQFP-32 (the Nano's), its datasheet's pins (its ADC6 and ADC7 the Nano's A6 and A7)
const ATMEGA328P_TQFP32 = ['PD3', 'PD4', 'GND', 'VCC', 'GND', 'VCC', 'PB6', 'PB7', 'PD5', 'PD6', 'PD7', 'PB0', 'PB1', 'PB2',
  'PB3', 'PB4', 'PB5', 'AVCC', 'ADC6', 'AREF', 'GND', 'ADC7', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PD0', 'PD1', 'PD2'];
// (an ATmega328P's pin's Arduino pin: PD0 D0, PB0 D8, PC0 A0, ADC6 A6)
const arduinoPin = (s) => (/^PD[0-7]$/.test(s) ? `D${s[2]}` : /^PB[0-5]$/.test(s) ? `D${8 + +s[2]}` : /^PC[0-5]$/.test(s) ? `A${s[2]}` : /^ADC[67]$/.test(s) ? `A${s[3]}` : null);

// the ATmega2560's TQFP-100 (the Mega 2560's), its datasheet's pins (DS40002211A, figure 1-1), and each one's Arduino pin, the
// board's schematic's (A000067, sheet 1)
const ATMEGA2560_TQFP100 = ['PG5', 'PE0', 'PE1', 'PE2', 'PE3', 'PE4', 'PE5', 'PE6', 'PE7', 'VCC', 'GND', 'PH0', 'PH1', 'PH2', 'PH3', 'PH4', 'PH5', 'PH6', 'PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PB6',
  'PB7', 'PH7', 'PG3', 'PG4', 'RESET', 'VCC', 'GND', 'XTAL2', 'XTAL1', 'PL0', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'PL7', 'PD0', 'PD1', 'PD2', 'PD3', 'PD4', 'PD5', 'PD6', 'PD7',
  'PG0', 'PG1', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7', 'VCC', 'GND', 'PJ0', 'PJ1', 'PJ2', 'PJ3', 'PJ4', 'PJ5', 'PJ6', 'PG2', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3',
  'PA2', 'PA1', 'PA0', 'PJ7', 'VCC', 'GND', 'PK7', 'PK6', 'PK5', 'PK4', 'PK3', 'PK2', 'PK1', 'PK0', 'PF7', 'PF6', 'PF5', 'PF4', 'PF3', 'PF2', 'PF1', 'PF0', 'AREF', 'GND', 'AVCC'];
// (the Mega's double header, D22…D53, on the board's right end: a wire reaches an even pin along its own row, an odd one, in
// the outer column, along the gap under its row, so none runs over another's pad; D22…D24 out of the chip's top, D42…D49
// and D38 out of its bottom, D50…D53 out of its left side and under it; AVCC reaches its 5V, over D22, from the left)
function megaRoutes() {
  const out = { 'AVCC 5V': { exit: 'top', via: [{ v: 650 }, { v: 18 }] } };
  for (let n = 22; n <= 53; n++) {
    const y = 18 + 18 * ((n - (n % 2)) / 2 - 10), odd = n % 2 ? [{ v: y + 9 }] : [];
    out[`D${n}`] = n <= 24 ? { exit: 'top', via: [{ v: 600 + 2 * (n - 22) }, ...odd] }
      : n >= 50 ? { exit: 'left', via: [{ v: 268 + 2 * (n - 50) }, { v: 480 + 2 * (53 - n) }, ...odd] }
        : n >= 42 || n === 38 ? { exit: 'bottom', via: [{ v: 500 + 2 * (n === 38 ? 8 : 49 - n) }, ...odd] } : { exit: 'right', via: odd };
  }
  return out;
}
const portNames = (board) => new Map(Object.entries(AVR_BOARDS[board].pins).map(([name, port]) => [port, name]));
const MEGA_PINS = portNames('arduino-mega'), LEONARDO_PINS = portNames('arduino-leonardo'), PRO_MICRO_PINS = portNames('pro-micro');

// the ATmega32U4's TQFP-44 (the Leonardo's), its datasheet's pins (Atmel-7766J, figure 1-1)
const ATMEGA32U4_TQFP44 = ['PE6', 'UVCC', 'D-', 'D+', 'UGND', 'UCAP', 'VBUS', 'PB0', 'PB1', 'PB2', 'PB3', 'PB7', 'RESET', 'VCC', 'GND', 'XTAL2', 'XTAL1', 'PD0', 'PD1', 'PD2', 'PD3', 'PD5',
  'GND', 'AVCC', 'PD4', 'PD6', 'PD7', 'PB4', 'PB5', 'PB6', 'PC6', 'PC7', 'PE2', 'VCC', 'GND', 'PF7', 'PF6', 'PF5', 'PF4', 'PF1', 'PF0', 'AREF', 'GND', 'AVCC'];

// the RA4M1's LQFP64 (the Uno R4s'), its datasheet's pins (R01DS0355EJ0110, figure 1.5), and each board's own names of them
const RA4M1_LQFP64 = ['P400', 'P401', 'P402', 'VBATT', 'VCL', 'P215', 'P214', 'VSS', 'P213', 'P212', 'VCC', 'P411', 'P410', 'P409', 'P408', 'P407',
  'VSS_USB', 'P915', 'P914', 'VCC_USB', 'VCC_USB_LDO', 'P206', 'P205', 'P204', 'RES', 'P201', 'P200', 'P304', 'P303', 'P302', 'P301', 'P300',
  'P108', 'P109', 'P110', 'P111', 'P112', 'P113', 'VCC', 'VSS', 'P107', 'P106', 'P105', 'P104', 'P103', 'P102', 'P101', 'P100',
  'P500', 'P501', 'P502', 'P015', 'P014', 'P013', 'P012', 'AVCC0', 'AVSS0', 'P011', 'P010', 'P004', 'P003', 'P002', 'P001', 'P000'];
const ra4m1Pin = (pins) => { const by = new Map(Object.entries(pins).map(([name, pin]) => [pin, name])); return (s) => by.get(s) ?? null; };
// (what both boards wire alike: SDA and SCL, the reset, BOOT the mode's pin, the ADC's reference, the supplies, all at 5 V)
const UNO_R4_TO = { P101: ['SDA'], P100: ['SCL'], RES: ['RESET', 'RESET button'], P201: ['BOOT'], P010: ['AREF'], VCC: ['5V'], AVCC0: ['5V'], VSS: ['GND'], AVSS0: ['GND'], VSS_USB: ['GND'] };

/** Each microcontroller board drawn with its chip: { device, package, form ('dip' | 'qfp' | 'module': its pads along
 *  `sides`), names (its pins in their
 *  order: the bare chip's, core/mcu-chips.js, where it is one), chip: its body's place { x, y, w, h, rot (45 or -45: turned about its centre, core/board-chip-route.js) }, as(pin) the board's
 *  pin a chip's pin is (a header's), to: { pin: [what else it is wired to: a header's pin's name or a points' name] },
 *  points: { name: { x, y, dir ('in' | 'out' | 'io' | 'pwr'), exit, via } } (its own parts' places), route: { header pin:
 *  { exit, via } } }. */
// the ESP32 modules' pins, their datasheets' (seen from above, the antenna at the top: down the left side, along the bottom,
// up the right side, along the top; their middle's ground pads not drawn), and each one's board's pin
const WROOM32 = ['GND', '3V3', 'EN', 'SENSOR_VP', 'SENSOR_VN', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12',
  'GND', 'IO13', 'SD2', 'SD3', 'CMD', 'CLK', 'SD0', 'SD1', 'IO15', 'IO2',
  'IO0', 'IO4', 'IO16', 'IO17', 'IO5', 'IO18', 'IO19', 'NC', 'IO21', 'RXD0', 'TXD0', 'IO22', 'IO23', 'GND'];
const S3_WROOM1 = ['GND', '3V3', 'EN', 'IO4', 'IO5', 'IO6', 'IO7', 'IO15', 'IO16', 'IO17', 'IO18', 'IO8', 'IO19', 'IO20',
  'IO3', 'IO46', 'IO9', 'IO10', 'IO11', 'IO12', 'IO13', 'IO14', 'IO21', 'IO47', 'IO48', 'IO45',
  'IO0', 'IO35', 'IO36', 'IO37', 'IO38', 'IO39', 'IO40', 'IO41', 'IO42', 'RXD0', 'TXD0', 'IO2', 'IO1', 'GND'];
const C3_MINI1 = ['GND', 'GND', '3V3', 'NC', 'IO2', 'IO3', 'NC', 'EN', 'NC', 'NC', 'GND',
  'IO0', 'IO1', 'GND', 'NC', 'IO10', 'NC', 'IO4', 'IO5', 'IO6', 'IO7', 'IO8', 'IO9', 'NC',
  'NC', 'IO18', 'IO19', 'NC', 'NC', 'RXD0', 'TXD0', 'NC', 'NC', 'NC', 'NC', ...Array(13).fill('GND')];
// (a module's pin's board pin: IO4 GPIO4, its UART0's the board's, EN its reset's)
const esp32Pin = (uart, en = 'EN', more = {}) => (s) => more[s] ?? (/^IO\d+$/.test(s) ? `GPIO${s.slice(2)}` : s === 'RXD0' ? `GPIO${uart[0]}` : s === 'TXD0' ? `GPIO${uart[1]}` : s === 'EN' ? en : s);
// (each ESP32 board's module lies with its antenna on the left: its left side the drawing's bottom, its bottom the
// drawing's right side, its right side the drawing's top, its top the left)

// the RP2350A's QFN-60 pins (a Pico 2's), Raspberry Pi's RP2350 datasheet's (its figure 2, PINNED: the datasheet's copy read)
const RP2350A_QFN60 = ['IOVDD', 'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'DVDD', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'IOVDD', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO11',
  'GPIO12', 'GPIO13', 'GPIO14', 'GPIO15', 'IOVDD', 'XIN', 'XOUT', 'DVDD', 'SWCLK', 'SWDIO', 'RUN', 'GPIO16', 'GPIO17', 'GPIO18', 'IOVDD',
  'GPIO19', 'GPIO20', 'GPIO21', 'GPIO22', 'GPIO23', 'GPIO24', 'GPIO25', 'IOVDD', 'DVDD', 'GPIO26_ADC0', 'GPIO27_ADC1', 'GPIO28_ADC2', 'GPIO29_ADC3', 'ADC_AVDD', 'IOVDD',
  'VREG_AVDD', 'VREG_PGND', 'VREG_LX', 'VREG_VIN', 'VREG_FB', 'USB_DM', 'USB_DP', 'USB_OTP_VDD', 'QSPI_IOVDD', 'QSPI_SD3', 'QSPI_SCLK', 'QSPI_SD0', 'QSPI_SD2', 'QSPI_SD1', 'QSPI_SS'];
// the ESP32-C3's QFN-32 pins (a XIAO's bare chip, #10123), Espressif's ESP32-C3 data sheet v2.5's (its table 2-1; its pin 33
// the ground pad under it, not drawn), and each one's GPIO (its table 2-4: the JTAG's and the UART0's pins)
const C3_QFN32 = ['LNA_IN', 'VDD3P3', 'VDD3P3', 'XTAL_32K_P', 'XTAL_32K_N', 'GPIO2', 'CHIP_EN', 'GPIO3', 'MTMS', 'MTDI', 'VDD3P3_RTC', 'MTCK', 'MTDO', 'GPIO8', 'GPIO9', 'GPIO10',
  'VDD3P3_CPU', 'VDD_SPI', 'SPIHD', 'SPIWP', 'SPICS0', 'SPICLK', 'SPID', 'SPIQ', 'GPIO18', 'GPIO19', 'U0RXD', 'U0TXD', 'XTAL_N', 'XTAL_P', 'VDDA', 'VDDA'];
const C3_GPIO = { XTAL_32K_P: 'GPIO0', XTAL_32K_N: 'GPIO1', MTMS: 'GPIO4', MTDI: 'GPIO5', MTCK: 'GPIO6', MTDO: 'GPIO7', U0RXD: 'GPIO20', U0TXD: 'GPIO21' };
// (its VDD_SPI, the flash's supply inside it, on a net of its own)
const c3Pin = (s) => C3_GPIO[s] ?? (/^VDD(A|3P3)/.test(s) ? '3V3' : s);
// the ESP32-S3's QFN-56 pins (a XIAO's bare chip, #10123), Espressif's ESP32-S3 data sheet v2.2's (its table 2-1; its pin 57
// the ground pad under it, not drawn), and the GPIOs of those named otherwise (its table 2-4)
const S3_QFN56 = ['LNA_IN', 'VDD3P3', 'VDD3P3', 'CHIP_PU', 'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9',
  'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', 'VDD3P3_RTC', 'XTAL_32K_P', 'XTAL_32K_N', 'GPIO17', 'GPIO18', 'GPIO19', 'GPIO20', 'GPIO21', 'SPICS1',
  'VDD_SPI', 'SPIHD', 'SPIWP', 'SPICS0', 'SPICLK', 'SPIQ', 'SPID', 'SPICLK_N', 'SPICLK_P', 'GPIO33', 'GPIO34', 'GPIO35', 'GPIO36', 'GPIO37',
  'GPIO38', 'MTCK', 'MTDO', 'VDD3P3_CPU', 'MTDI', 'MTMS', 'U0TXD', 'U0RXD', 'GPIO45', 'GPIO46', 'XTAL_N', 'XTAL_P', 'VDDA', 'VDDA'];
const s3Pin = (s) => ({ U0TXD: 'GPIO43', U0RXD: 'GPIO44' })[s] ?? (/^VDD(A|3P3)/.test(s) ? '3V3' : s);
// the ESP8266EX's QFN-32 pins (a D1 mini's bare chip, #10123), Espressif's data sheet's (its table 2-1; its pin 33 the ground
// pad under it, not drawn), its GPIOs by their numbers; its TOUT the board's A0 (through its divider), EXT_RSTB its RST
const ESP8266_QFN32 = ['VDDA', 'LNA', 'VDD3P3', 'VDD3P3', 'VDD_RTC', 'TOUT', 'CHIP_EN', 'GPIO16', 'GPIO14', 'GPIO12', 'VDDPST', 'GPIO13', 'GPIO15', 'GPIO2', 'GPIO0', 'GPIO4',
  'VDDPST', 'GPIO9', 'GPIO10', 'GPIO11', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO5', 'GPIO3', 'GPIO1', 'XTAL_OUT', 'XTAL_IN', 'VDDD', 'VDDA', 'RES12K', 'EXT_RSTB'];
const esp8266Pin = (s) => ({ TOUT: 'A0', EXT_RSTB: 'RST' })[s] ?? (/^VDD(A|D|3P3|PST)$/.test(s) ? '3V3' : s);
// the ESP-12E module's 22 pins (a NodeMCU's, #10123), its board's schematic's (its sheet 2: down one side, along its end, up the
// other), its flash's by the board's names for them (SD0…SD3, CMD, CLK)
const ESP12E = ['RST', 'ADC', 'EN', 'GPIO16', 'GPIO14', 'GPIO12', 'GPIO13', 'VDD', 'CMD', 'SD0', 'SD2', 'SD3', 'SD1', 'CLK', 'GND', 'GPIO15', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'RXD0', 'TXD0'];
// the NINA-B306 module's 55 pins (a Nano 33 BLE Rev2's, #10124), u-blox's NINA-B3 data sheet's (R15: its table 8, its figure 4 where
// each lies), [its number, its nRF52840's pin], side by side from pin 1 counter-clockwise; those of its inner rows (26 to 46)
// among its nearest side's; its middle's and its antenna's ground pads not drawn
const NINA_B306 = [[1, 'P0.13'], [2, 'P0.14'], [31, 'VBUS'], [3, 'P0.15'], [32, 'P0.11'], [4, 'P0.16'], [33, 'P1.09'], [5, 'P0.24'], [34, 'P1.08'], [6, 'GND'], [35, 'P1.01'], [7, 'P0.25'], [36, 'P1.02'], [8, 'P1.00'], [9, 'VCC_IO'], [10, 'VCC'],
  [11, 'SWDCLK'], [12, 'GND'], [13, 'ANT'], [14, 'GND'], [15, 'SWDIO'],
  [16, 'P0.03'], [17, 'P0.28'], [18, 'P0.02'], [37, 'P1.03'], [19, 'RESET_N'], [38, 'P1.10'], [20, 'P0.31'], [39, 'P1.11'], [21, 'P1.12'], [40, 'P1.15'], [22, 'P1.13'], [41, 'P1.14'], [23, 'P0.29'], [42, 'P0.26'], [24, 'P0.30'], [25, 'P0.04'],
  [47, 'P0.23'], [48, 'P0.21'], [49, 'P0.22'], [26, 'GND'], [43, 'P0.06'], [50, 'P0.20'], [27, 'P0.05'], [44, 'P0.27'], [51, 'P0.17'], [28, 'P0.09'], [45, 'P0.07'], [52, 'P0.19'], [29, 'P0.10'], [46, 'P0.12'], [53, 'GND'], [30, 'GND'], [54, 'USB_DP'], [55, 'USB_DM']];
// the u-blox NORA-W106-10B's pads that an Arduino Nano ESP32 wires (#10123), its schematic V0.3's M1 ([its pad, its signal]; its other
// grounds and its pads not connected not drawn), here in the order of its sides: its top from the right, its left, its bottom, its right from below
const NORA_W106 = [['E3', 'GPIO48'], ['H7', 'GPIO46'], ['E8', 'GPIO1'], ['H8', 'GPIO2'], ['J9', 'GPIO3'], ['D8', 'GPIO4'], ['G3', 'GPIO11'], ['G2', 'GPIO12'], ['A6', 'GPIO13'], ['A5', 'GPIO14'], ['F7', 'GPIO0'],
  ['A9', 'GND'], ['G8', 'GPIO43'], ['G9', 'GPIO44'], ['J8', 'GPIO5'], ['F9', 'GPIO6'], ['E9', 'GPIO7'], ['H9', 'GPIO8'], ['E7', 'GPIO9'], ['H3', 'GPIO10'], ['A3', 'GPIO17'], ['B4', 'GPIO18'], ['C8', 'GPIO21'], ['A2', 'GPIO38'], ['F3', 'GPIO47'],
  ['F2', 'GPIO27'], ['D1', 'GPIO28'], ['C4', 'GPIO29'], ['F1', 'GPIO30'], ['E2', 'GPIO31'], ['D2', 'GPIO32'], ['F8', 'GPIO45'], ['C9', 'GPIO20'], ['D9', 'GPIO19'], ['J3', 'RESET_N'], ['A8', 'VCC'], ['B6', 'GPIO16'], ['C6', 'GPIO15']];
/** The sources read (#5649): the datasheets RP2350A_QFN60, C3_QFN32, S3_QFN56, ESP8266_QFN32 and NINA_B306 are read from, the schematics the ESP32 DevKit V1's, the XIAOs', the SuperMini's, the Nano ESP32's, the D1 mini's, the NodeMCU's, the Nano 33 BLE's and the Black Pill's wirings are. */
export const PINNED = [{ kind: 'sha256', name: 'Raspberry Pi\'s RP2350 datasheet (the RP2350A\'s QFN-60 pins, core/board-chip-mcu.js)', url: 'https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf',
  sha256: 'b048edd5bed92643912697e04c70f3e482c9b7db88375863d21faf1cae09c537', update: 'a new revision: its figure 2 (the QFN-60\'s pins) read again into RP2350A_QFN60, then its SHA-256 here' },
{ kind: 'sha256', name: 'Espressif\'s ESP32-C3 data sheet (the ESP32-C3\'s QFN-32 pins, core/board-chip-mcu.js)', url: 'https://documentation.espressif.com/esp32-c3_datasheet_en.pdf',
  sha256: 'fede706c39ce663c861136724ffe32dff3f1407fa7f2dac18bbd0d21f0634205', update: 'a new version: its table 2-1 (the pins) read again into C3_QFN32, then its SHA-256 here' },
{ kind: 'sha256', name: 'Seeed Studio\'s XIAO ESP32C3 schematic v1.3 (its chip\'s wiring, core/board-chip-mcu.js)', url: 'https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO_ESP32C3_v1.3_SCH_260116.pdf',
  sha256: '60d7d447d0d37b0c3ff6c50d372a45d50f750070b8b9d68ca7b906df43365081', update: 'a new revision: its sheet 3 (U4\'s nets) read again into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'Espressif\'s ESP32-S3 data sheet (the ESP32-S3\'s QFN-56 pins, core/board-chip-mcu.js)', url: 'https://documentation.espressif.com/esp32-s3_datasheet_en.pdf',
  sha256: '2d5a7cb7fd559d8d972bd88db32669c0196d23f22d7afaafb0f63d099b589a3f', update: 'a new version: its table 2-1 (the pins) read again into S3_QFN56, then its SHA-256 here' },
{ kind: 'sha256', name: 'Seeed Studio\'s XIAO ESP32S3 schematic v1.4 (its chip\'s wiring, core/board-chip-mcu.js)', url: 'https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/new-res/202003751_XIAO%20ESP32S3_v1.4_SCH_260226.pdf.pdf',
  sha256: '15993097cd695d177af352f4664ca91290a99c833f51d122d1165ef222f9923c', update: 'a new revision: its sheet 4 (U1\'s nets) read again into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'Nologo Tech\'s ESP32-C3 SuperMini schematic (its chip\'s wiring, core/board-chip-mcu.js)', url: 'https://www.nologo.tech/assets/img/esp32/esp32c3supermini/esp32c3schematicdiagram.png',
  sha256: '7fe2a9f3184dbe2c79c58eba3b9fc6e0a3882a8544137a12a2280ffc89e63ed6', update: 'a new drawing: its chip\'s nets read again into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'Arduino\'s Nano ESP32 schematic V0.3 (its module\'s pads and wiring, core/board-chip-mcu.js)', url: 'https://docs.arduino.cc/resources/schematics/ABX00083-schematics.pdf',
  sha256: 'ff7a7c1d0a997a9701ef16c4b598fe253ea8c1237a6ba0d380c78a6148de296a', update: 'a new revision: M1\'s pads and nets read again into NORA_W106 and MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'Espressif\'s ESP8266EX data sheet (the ESP8266EX\'s QFN-32 pins, core/board-chip-mcu.js)', url: 'https://documentation.espressif.com/0a-esp8266ex_datasheet_en.pdf',
  sha256: '3a038e2fd3040ad06d95d41b16afc8292090339e9f8e728ce46a83db439cecf1', update: 'a new version: its table 2-1 (the pins) read again into ESP8266_QFN32, then its SHA-256 here' },
{ kind: 'sha256', name: 'DOIT\'s ESP32 DevKit V1 schematic (its pins and its module\'s wiring, core/circuit-boards.js and core/board-chip-mcu.js)', url: 'https://raw.githubusercontent.com/SmartArduino/ESPboard/master/esp32manual.rar',
  sha256: '18de1f6924d7289aff219ab6c9e5b438a5bd7ba7febb3a3f1af4d2c6ae4fdba6', update: 'a new archive: its "esp32_Schematic Prints.pdf" (J1, J2, U3\'s nets) read again into DEVKIT_V1_J1, DEVKIT_V1_J2 and MCU_CHIP, then its SHA-256 here' },
 { kind: 'sha256', name: 'WEMOS\'s D1 mini V4.0.0 schematic (its chip\'s wiring, core/board-chip-mcu.js)', url: 'https://www.wemos.cc/en/latest/_static/files/sch_d1_mini_v4.0.0.pdf',
  sha256: '831c53db151995272787cae8bd8e01532b626314627920df88541be44e2364b4', update: 'a new revision: U1\'s nets read again into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'The NodeMCU DevKit v1.0\'s schematic (its module\'s pins and wiring, core/board-chip-mcu.js)', url: 'https://raw.githubusercontent.com/nodemcu/nodemcu-devkit-v1.0/master/NODEMCU_DEVKIT_V1.0.PDF',
  sha256: '235393563e2bcd8b75e30b36ed710f66882f240df6aac357afbf2de6e79b3d26', update: 'a new revision: its sheet 2 (the module\'s pins) read again into ESP12E, its other sheets into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'u-blox\'s NINA-B3 data sheet (the NINA-B306\'s pins, core/board-chip-mcu.js)', url: 'https://content.u-blox.com/sites/default/files/NINA-B3_DataSheet_UBX-17052099.pdf',
  sha256: 'e036969a27a1cedc5ec945a129fcbb271c256037e4b1e812ecc1127672d57c4c', update: 'a new revision: its table 8 and figure 4 (the pins) read again into NINA_B306, then its SHA-256 here' },
{ kind: 'sha256', name: 'Arduino\'s Nano 33 BLE Rev2 schematic (its module\'s wiring, core/board-chip-mcu.js)', url: 'https://docs.arduino.cc/resources/schematics/ABX00071-schematics.pdf',
  sha256: '8a7f05c68b111bf58366185d5ffd660e6717bcd67ad0eb4142ecd0b0418e66e7', update: 'a new revision: U1\'s nets read again into MCU_CHIP, then its SHA-256 here' },
{ kind: 'sha256', name: 'WeAct Studio\'s MiniSTM32F4x1 V3.1 schematic (a Black Pill\'s chip\'s wiring, core/board-chip-mcu.js)', url: 'https://raw.githubusercontent.com/WeActStudio/WeActStudio.MiniSTM32F4x1/master/Hardware/MiniF4x1Cx_V31%20SchDoc.pdf',
  sha256: '4ba1ee95b1d49f6a2dd3441f6910bc1b29be45d0431638368d56bfb59e08e565', update: 'a new revision: U1\'s nets read again into MCU_CHIP, its P1 and P2 into core/circuit-boards.js, then its SHA-256 here' }];

// (an RP2040's or an RP2350's pin's Pico pin: GPIO0 GP0, GPIO26_ADC0 GP26; its RUN, its supplies' (an RP2350's regulator's
// input, its OTP's and its flash's supplies the 3V3's, its regulator's ground the GND); its core's supply, DVDD, and its
// regulator's inductor and feedback (an RP2350's VREG_LX, VREG_FB) the chip's own, not drawn)
const picoPin = (s) => { const m = /^GPIO(\d+)/.exec(s); return m ? `GP${m[1]}` : { RUN: 'RUN', ADC_AVDD: 'ADC_VREF', IOVDD: '3V3', VREG_AVDD: '3V3', USB_OTP_VDD: '3V3', QSPI_IOVDD: '3V3', VREG_PGND: 'GND' }[s] ?? null; };
// (a Pico's and a Pico W's RP2040 (a Pico 2's and a Pico 2 W's RP2350A, `two`: its SWD pin SWDIO, its SMPS's PS the
// RT6154's), its regulator's input the 3V3's, its flash, its crystal and its SWD pads: the W's chip 23 px to the left, its
// crystal by it, its SWD pads between it and its wireless chip, its GP23, GP24, GP25 and GP29 its wireless chip's)
const pico = (w, two = false) => {
  const flash = (k) => ({ x: (w ? 166 : 197), y: 118 + 4 * k, dir: 'io' }), swd = w ? [288, 48] : [452, 77], xtal = w ? 273 : 314;
  return {
    device: two ? 'RP2350A' : 'RP2040', package: two ? 'QFN60' : 'QFN56', form: 'qfp',
    names: two ? () => RP2350A_QFN60 : () => mcuChipPart('chip:rp2040-qfn56').pins.map((q) => q.name),
    chip: { x: w ? 189 : 212, y: 66, w: 66, h: 66 }, as: picoPin,
    to: { XIN: ['XTAL1'], XOUT: ['XTAL2'], USB_DM: ['USB D-'], USB_DP: ['USB D+'], SWCLK: ['SWCLK'], [two ? 'SWDIO' : 'SWD']: ['SWDIO'], VREG_VIN: ['3V3'],
      QSPI_SD0: ['FLASH DI'], QSPI_SD1: ['FLASH DO'], QSPI_SD2: ['FLASH WP'], QSPI_SD3: ['FLASH HOLD'], QSPI_SCLK: ['FLASH CLK'], QSPI_SS: ['FLASH CS', 'BOOTSEL'],
      ...(w ? { GPIO23: ['WL_ON'], GPIO24: ['WL D'], GPIO25: ['WL CS'], GPIO29_ADC3: ['WL CLK'] }
        : { GPIO25: ['LED'], GPIO24: ['VBUS'], GPIO29_ADC3: ['VSYS'], GPIO23: ['SMPS PS'] }) },
    points: {
      // (its crystal's left edge, its USB socket's, its flash's right edge, its BOOTSEL button's top, its SWD pads (SWCLK the
      // one by the pins 1–20's side), its regulator's right edge)
      XTAL1: { x: xtal, y: 116, dir: 'in' }, XTAL2: { x: xtal, y: 126, dir: 'in' },
      'USB D-': { x: 44, y: 92, dir: 'io' }, 'USB D+': { x: 44, y: 104, dir: 'io' },
      'FLASH CS': flash(0), 'FLASH CLK': flash(1), 'FLASH DI': flash(2), 'FLASH DO': flash(3), 'FLASH WP': flash(4), 'FLASH HOLD': flash(5),
      BOOTSEL: { x: 112, y: 111, dir: 'in' }, SWCLK: { x: swd[0], y: swd[1] + 44, dir: 'in' }, SWDIO: { x: swd[0], y: swd[1], dir: 'io' },
      ...(w ? { WL_ON: { x: 306, y: 60, dir: 'out' }, 'WL D': { x: 306, y: 72, dir: 'io' }, 'WL CS': { x: 306, y: 84, dir: 'out' }, 'WL CLK': { x: 306, y: 102, dir: 'out' } }
        : { LED: { x: 42, y: 129, dir: 'out' }, 'SMPS PS': { x: 117, y: 99, dir: 'out' } }),
    },
    route: {},
  };
};

// the STM32s' pins, their datasheets' (the STM32F401RE's LQFP-64, the STM32F103C8's LQFP-48, the STM32F411CE's
// UFQFPN-48, DS10314's figure 10, its pad under it not drawn), their port pins by their names
const F4RE_LQFP64 = ['VBAT', 'PC13', 'PC14', 'PC15', 'PH0', 'PH1', 'NRST', 'PC0', 'PC1', 'PC2', 'PC3', 'VSSA', 'VDDA', 'PA0', 'PA1', 'PA2',
  'PA3', 'VSS', 'VDD', 'PA4', 'PA5', 'PA6', 'PA7', 'PC4', 'PC5', 'PB0', 'PB1', 'PB2', 'PB10', 'VCAP1', 'VSS', 'VDD',
  'PB12', 'PB13', 'PB14', 'PB15', 'PC6', 'PC7', 'PC8', 'PC9', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA13', 'VSS', 'VDD',
  'PA14', 'PA15', 'PC10', 'PC11', 'PC12', 'PD2', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'BOOT0', 'PB8', 'PB9', 'VSS', 'VDD'];
const F103C8_LQFP48 = ['VBAT', 'PC13', 'PC14', 'PC15', 'PD0', 'PD1', 'NRST', 'VSSA', 'VDDA', 'PA0', 'PA1', 'PA2',
  'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1', 'PB2', 'PB10', 'PB11', 'VSS', 'VDD',
  'PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA13', 'VSS', 'VDD',
  'PA14', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'BOOT0', 'PB8', 'PB9', 'VSS', 'VDD'];
const F411CE_UFQFPN48 = ['VBAT', 'PC13', 'PC14', 'PC15', 'PH0', 'PH1', 'NRST', 'VSSA', 'VDDA', 'PA0', 'PA1', 'PA2',
  'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1', 'PB2', 'PB10', 'VCAP1', 'VSS', 'VDD',
  'PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA13', 'VSS', 'VDD',
  'PA14', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'BOOT0', 'PB8', 'PB9', 'VSS', 'VDD'];
// (an STM32's pin's header pin: a port pin its own name, its supply's and its reset's the board's)
const stm32Pin = (supply) => (s) => (/^P[A-H]\d+$/.test(s) || s === 'BOOT0' || s === 'VBAT' ? s : { VSS: 'GND', VSSA: 'GND', NRST: supply.NRST, VDD: supply.VDD, VDDA: supply.VDDA }[s] ?? null);

// the MSP430s' pins, TI's datasheets' (the MSP430G2553's PDIP-20, the MSP430FR2433's VQFN-24, its exposed pad not drawn)
const G2553_PDIP20 = ['DVCC', 'P1.0', 'P1.1', 'P1.2', 'P1.3', 'P1.4', 'P1.5', 'P2.0', 'P2.1', 'P2.2',
  'P2.3', 'P2.4', 'P2.5', 'P1.6', 'P1.7', 'RST', 'TEST', 'P2.7', 'P2.6', 'DVSS'];
const FR2433_VQFN24 = ['RST', 'TEST', 'P1.4', 'P1.5', 'P1.6', 'P1.7', 'P1.0', 'P1.1', 'P1.2', 'P1.3', 'P2.2', 'P3.0',
  'P2.3', 'P3.1', 'P2.4', 'P2.5', 'P2.6', 'DVSS', 'P2.7', 'P3.2', 'P2.0', 'P2.1', 'DVSS', 'DVCC'];
// (an MSP430's pin's header pin: P1.0 P1_0, its supply's the board's)
const mspPin = (s) => (/^P\d\.\d$/.test(s) ? s.replace('.', '_') : { DVCC: '3V3', DVSS: 'GND', RST: 'RST', TEST: 'TEST' }[s] ?? null);
// (a LaunchPad's eZ-FET's J101, its jumpers' target side: the back-channel UART and Spy-Bi-Wire, from its `x0` every 18 px)
const j101 = (x0, y) => ({ 'J101 RXD': { x: x0 + 54, y, dir: 'io' }, 'J101 TXD': { x: x0 + 72, y, dir: 'io' },
  'J101 SBWTDIO': { x: x0 + 90, y, dir: 'io' }, 'J101 SBWTCK': { x: x0 + 108, y, dir: 'in' } });

// the PIC24FJ1024GB610's TQFP-100, Microchip's datasheet's pins (DS30010074, its table 5: each pin's port, else its name)
const GB610_TQFP100 = [
  'RG15', 'VDD', 'RE5', 'RE6', 'RE7', 'RC1', 'RC2', 'RC3', 'RC4', 'RG6', 'RG7', 'RG8', 'MCLR',
  'RG9', 'VSS', 'VDD', 'RA0', 'RE8', 'RE9', 'RB5', 'RB4', 'RB3', 'RB2', 'RB1', 'RB0', 'RB6',
  'RB7', 'RA9', 'RA10', 'AVDD', 'AVSS', 'RB8', 'RB9', 'RB10', 'RB11', 'VSS', 'VDD', 'RA1', 'RF13',
  'RF12', 'RB12', 'RB13', 'RB14', 'RB15', 'VSS', 'VDD', 'RD14', 'RD15', 'RF4', 'RF5', 'RF3', 'RF2',
  'RF8', 'RF7', 'VUSB3V3', 'RG3', 'RG2', 'RA2', 'RA3', 'RA4', 'RA5', 'VDD', 'RC12', 'RC15', 'VSS',
  'RA14', 'RA15', 'RD8', 'RD9', 'RD10', 'RD11', 'RD0', 'RC13', 'RC14', 'VSS', 'RD1', 'RD2', 'RD3',
  'RD12', 'RD13', 'RD4', 'RD5', 'RD6', 'RD7', 'VCAP', 'N/C', 'RF0', 'RF1', 'RG1', 'RG0', 'RA6',
  'RA7', 'RE0', 'RE1', 'RG14', 'RG12', 'RG13', 'RE2', 'RE3', 'RE4'];
// the dsPIC33EP512MU810's TQFP-100 (DS70616G's pin diagram): the same package's, but its pin 54 its VBUS and 86 a VDD (#5506)
const MU810_TQFP100 = GB610_TQFP100.map((s, i) => ({ 53: 'VBUS', 85: 'VDD' }[i] ?? s));
// the PIC32MX360F512L's (DS61143H's): its pins 54 and 55 SPI1's ports, 86 its regulator's ENVREG (#5506)
const MX360_TQFP100 = GB610_TQFP100.map((s, i) => ({ 53: 'RF7', 54: 'RF6', 85: 'ENVREG' }[i] ?? s));
// (an Explorer 16/32's: each device pin to the I/O pin access headers' pins its module puts it on, its row's `pim`, and to
// the board's parts, its row's `parts`; its supply's the PIM's, its MCLR on the PIM's pin 13)
const explorerTo = (id) => {
  const { pim, parts: x, nc } = explorerOfBoard(id), to = { MCLR: ['P13', 'MCLR'] };
  for (const [n, dev] of Object.entries(pim)) if (!nc.has(`P${n}`)) (to[dev] ??= []).push(`P${n}`);
  const add = (pin, name) => { if (pin) to[pin].push(name); };
  for (const [name, pin] of [...Object.entries(x.leds), ...Object.entries(x.buttons)]) add(pin, name);
  // (R6 on the PIM's 20, U4 on its 21; the USB-UART's TX the device's RX; the crystal Y3 on its 63 and 64)
  add(pim[20], 'R6'); add(pim[21], 'U4'); add(x.uart.rx, 'U10 TX'); add(x.uart.tx, 'U10 RX'); add(pim[63], 'Y3 OSCI'); add(pim[64], 'Y3 OSCO');
  add(x.eeprom.sck, 'U5 SCK'); add(x.eeprom.so, 'U5 SO'); add(x.eeprom.si, 'U5 SI'); add(x.eeprom.cs, 'J27 CS');
  x.lcd.data.forEach((pin, k) => add(pin, `LCD DB${k}`));
  add(x.lcd.rs, 'LCD RS'); add(x.lcd.e, 'LCD E'); add(x.lcd.rw, 'LCD R/W');
  return to;
};
const ledX = (k) => 241 + (7 - k) * 18;

/** An Explorer 16/32's wiring, its module's chip in a TQFP100 (`names`: its pins'), the board's parts where they are. */
const explorerChip = (id, names) => ({
  device: explorerOfBoard(id).chip, package: 'TQFP100', form: 'qfp', names,
  chip: { x: 265, y: 282, w: 69, h: 60 }, as: (s) => ({ VDD: 'VDD_PIM', AVDD: 'VDD_PIM', VUSB3V3: 'VDD_PIM', VSS: 'GND', AVSS: 'GND' }[s] ?? null),
  to: explorerTo(id),
  points: {
    // (its LEDs D3-D10 (RA0-RA7) and its buttons S3-S6 below the PIM, MCLR (S1), the potentiometer R6's wiper, the
    // TC1047A (U4), the MCP2221A (U10), the 8 MHz crystal Y3, the 25LC256 (U5) and its CS jumper J27, the LCD's lines at
    // its module's bottom right)
    ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`D${k + 3}`, { x: ledX(k), y: 446, dir: 'out' }])),
    S3: { x: 240, y: 472, dir: 'in' }, S6: { x: 295, y: 472, dir: 'in' }, S5: { x: 351, y: 472, dir: 'in' }, S4: { x: 417, y: 472, dir: 'in' },
    MCLR: { x: 123, y: 198, dir: 'in' }, R6: { x: 245, y: 184, dir: 'in' }, U4: { x: 340, y: 416, dir: 'in' },
    'U10 TX': { x: 74, y: 367, dir: 'in' }, 'U10 RX': { x: 74, y: 379, dir: 'out' }, 'Y3 OSCI': { x: 401, y: 304, dir: 'in' }, 'Y3 OSCO': { x: 401, y: 324, dir: 'in' },
    'U5 SCK': { x: 417, y: 214, dir: 'out' }, 'U5 SO': { x: 417, y: 219, dir: 'in' }, 'U5 SI': { x: 417, y: 224, dir: 'out' }, 'J27 CS': { x: 393, y: 175, dir: 'out' },
    ...Object.fromEntries(['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'RS', 'E', 'R/W'].map((n, i) => [`LCD ${n}`, { x: 350 + 2.8 * i, y: 139, dir: n === 'R/W' || n === 'E' || n === 'RS' ? 'out' : 'io' }])),
  },
  route: {},
});

/** A Nucleo-64's wiring (MB1136, UM1724), its chip an STM32F4 in an LQFP64: the F401RE, the F446RE. */
const nucleo = (device) => ({
  device, package: 'LQFP64', form: 'qfp', names: () => F4RE_LQFP64,
  chip: { x: 196, y: 381, w: 76, h: 76 }, as: stm32Pin({ NRST: 'RESET', VDD: 'VDD', VDDA: 'AVDD' }),
  to: { PA5: ['LD2'], PC13: ['B1'], NRST: ['B2'], PC14: ['X2 IN'], PC15: ['X2 OUT'], PA2: ['ST-LINK RX'], PA3: ['ST-LINK TX'], PA13: ['ST-LINK SWDIO'], PA14: ['ST-LINK SWCLK'] },
  points: {
    // (its LD2 on PA5, its buttons' lower edges (B1 on PC13, B2 its reset), its 32.768 kHz crystal X2, its ST-LINK's virtual COM
    // port (USART2) and SWD on its chip's bottom edge)
    LD2: { x: 318, y: 308, dir: 'out' }, B1: { x: 191, y: 230, dir: 'in' }, B2: { x: 312, y: 230, dir: 'in' },
    'X2 IN': { x: 171, y: 519, dir: 'in' }, 'X2 OUT': { x: 171, y: 531, dir: 'in' },
    'ST-LINK RX': { x: 228, y: 146, dir: 'io' }, 'ST-LINK TX': { x: 240, y: 146, dir: 'io' }, 'ST-LINK SWDIO': { x: 256, y: 146, dir: 'io' }, 'ST-LINK SWCLK': { x: 268, y: 146, dir: 'in' },
  },
  route: {},
});

export const MCU_CHIP = {
  'arduino-uno': {
    device: 'ATMEGA328P', package: 'PDIP28', form: 'dip', names: () => mcuChipPart('chip:atmega328p-pdip28').pins.map((q) => q.name),
    chip: { x: 200, y: 250, w: 250, h: 46 }, as: arduinoPin,
    to: { PB5: ['L'], PD0: ['16U2 TX'], PD1: ['16U2 RX'], PB6: ['XTAL1'], PB7: ['XTAL2'], PC6: ['RESET', 'RESET button'],
      PC4: ['SDA'], PC5: ['SCL'], VCC: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'] },
    points: {
      // (its LED L, its USB serial chip's pins on its right edge, its reset button, its 16 MHz resonator by the chip)
      L: { x: 205.2, y: 70, dir: 'out' }, '16U2 TX': { x: 154, y: 100, dir: 'io', exit: 'bottom', via: [{ v: 183 }] },
      '16U2 RX': { x: 154, y: 112, dir: 'io', exit: 'bottom', via: [{ v: 186 }] },
      'RESET button': { x: 52, y: 25, dir: 'in', exit: 'bottom', via: [{ v: 180 }] }, XTAL1: { x: 353.8, y: 318, dir: 'in' }, XTAL2: { x: 373.1, y: 318, dir: 'in' },
    },
    // (D0…D8 of its bottom row down a channel right of it, then along lanes over it, the farthest left the innermost and
    // the lowest; A0…A5 of its top row down a channel left of it, then along lanes under it, A5 the innermost and the
    // highest; AVCC to 5V likewise)
    route: {
      ...Object.fromEntries(Array.from({ length: 9 }, (_, k) => [`D${k}`, { exit: 'bottom', via: [{ v: 455 + 1.5 * (8 - k) }, { v: 206 + 1.5 * k }] }])),
      ...Object.fromEntries(Array.from({ length: 6 }, (_, k) => [`A${k}`, { exit: 'top', via: [{ v: 186.5 + 1.5 * k }, { v: 334 - 2 * k }] }])),
      'AVCC 5V': { exit: 'top', via: [{ v: 195.5 }, { v: 338 }] },
    },
  },
  'arduino-nano': {
    device: 'ATMEGA328P', package: 'TQFP32', form: 'qfp', names: () => ATMEGA328P_TQFP32,
    chip: { x: 235, y: 58, w: 56, h: 56 }, as: arduinoPin,
    to: { PB5: ['L'], PB6: ['XTAL1'], PB7: ['XTAL2'], PC6: ['RST', 'RST button'], VCC: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'] },
    points: {
      // (its LED L, its reset button, its 16 MHz crystal by the chip)
      L: { x: 143, y: 48, dir: 'out' }, 'RST button': { x: 192, y: 87, dir: 'in' },
      XTAL1: { x: 222, y: 112, dir: 'in' }, XTAL2: { x: 222, y: 120, dir: 'in' },
    },
    route: {},
  },
  // (its chip turned 45 degrees, its pin 1 toward the serial header, as SparkFun's picture has it)
  'arduino-pro-mini': {
    device: 'ATMEGA328P', package: 'TQFP32', form: 'qfp', names: () => ATMEGA328P_TQFP32,
    chip: { x: 149, y: 53, w: 62, h: 62, rot: -45 }, as: arduinoPin,
    to: { PB5: ['LED'], PB6: ['XTAL1'], PB7: ['XTAL2'], PC6: ['RST', 'RST button'], PD0: ['JP1 RXI'], PD1: ['JP1 TXO'], VCC: ['VCC'], AVCC: ['VCC'], GND: ['GND'] },
    points: {
      // (its green LED on D13, its reset button, its 16 MHz resonator by the chip, its serial header's RXI and TXO)
      LED: { x: 295, y: 38, dir: 'out' }, 'RST button': { x: 266, y: 84, dir: 'in' }, XTAL1: { x: 126, y: 124, dir: 'in' }, XTAL2: { x: 138, y: 124, dir: 'in' },
      'JP1 RXI': { x: 12, y: 72, dir: 'io' }, 'JP1 TXO': { x: 12, y: 48, dir: 'io' },
    },
    // (round its A6 and A7, inside: D10…D12 along lanes under them, D13 between them, AVCC over them)
    route: { D10: { exit: 'right', via: [{ v: 58 }] }, D11: { exit: 'right', via: [{ v: 55 }] }, D12: { exit: 'right', via: [{ v: 52 }] }, D13: { exit: 'right' }, 'AVCC VCC': { exit: 'right', via: [{ v: 25 }] } },
  },
  // (its chip as Arduino's picture has it, its pin 1 at the top left)
  'arduino-mega': {
    device: 'ATMEGA2560', package: 'TQFP100', form: 'qfp', names: () => ATMEGA2560_TQFP100,
    chip: { x: 309, y: 127, w: 101, h: 100 }, as: (s) => MEGA_PINS.get(s) ?? null,
    to: { PB7: ['L'], PE0: ['16U2 TX'], PE1: ['16U2 RX'], XTAL1: ['XTAL1'], XTAL2: ['XTAL2'], RESET: ['RESET', 'RESET button'],
      PD0: ['SCL'], PD1: ['SDA'], VCC: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'] },
    points: {
      // (its LED L, its USB serial chip's pins on its right edge, its reset button, its 16 MHz resonator by the chip)
      L: { x: 207, y: 79, dir: 'out' }, '16U2 TX': { x: 156, y: 122, dir: 'io' }, '16U2 RX': { x: 156, y: 130, dir: 'io' },
      'RESET button': { x: 58, y: 40, dir: 'in' }, XTAL1: { x: 344, y: 246, dir: 'in' }, XTAL2: { x: 340, y: 246, dir: 'in' },
    },
    route: megaRoutes(),
  },
  // (its chip as Arduino's picture has it, turned: its pin 1 at the bottom left)
  'arduino-leonardo': {
    device: 'ATMEGA32U4', package: 'TQFP44', form: 'module', names: () => ATMEGA32U4_TQFP44, sides: [['bottom', 11], ['right', 11], ['top', 11], ['left', 11]],
    chip: { x: 298, y: 225, w: 71, h: 71 }, as: (s) => LEONARDO_PINS.get(s) ?? null,
    to: { PC7: ['L'], PD5: ['TX'], PB0: ['RX'], 'D-': ['USB D-'], 'D+': ['USB D+'], XTAL1: ['XTAL1'], XTAL2: ['XTAL2'], RESET: ['RESET', 'RESET button'],
      PD0: ['SCL'], PD1: ['SDA'], VCC: ['5V'], UVCC: ['5V'], VBUS: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'], UGND: ['GND'] },
    points: {
      // (its LEDs L, TX and RX by the USB socket, the socket's data pins, its reset button, its 16 MHz crystal by the chip)
      L: { x: 42, y: 234, dir: 'out' }, TX: { x: 42, y: 207, dir: 'out' }, RX: { x: 42, y: 180, dir: 'out' }, 'USB D-': { x: 28, y: 103, dir: 'io' }, 'USB D+': { x: 28, y: 109, dir: 'io' },
      'RESET button': { x: 75, y: 28, dir: 'in' }, XTAL1: { x: 341, y: 188, dir: 'in' }, XTAL2: { x: 351, y: 188, dir: 'in' },
    },
    // (its ICSP header's: along its row, the outer column's in the gap under it, so
    // none runs over another's pad)
    route: { MISO: { exit: 'bottom', via: [{ v: 426 }] }, SCK: { exit: 'bottom', via: [{ v: 429 }] }, MOSI: { exit: 'bottom', via: [{ v: 432 }, { v: 189 }] },
      'RESET RESET': { exit: 'right', via: [{ v: 198 }] }, 'GND GND': { exit: 'right', via: [{ v: 207 }] }, 'VCC 5V': { exit: 'right', via: [{ v: 171 }] },
      'AVCC 5V': { exit: 'top', via: [{ v: 414 }, { v: 171 }] } },
  },
  // (the Uno R4s, #10124: the RA4M1's place their pinouts', which do not say how it is turned: taken as its wires are the
  // shortest, pins 1 to 16 along the Minima's bottom, along the WiFi's right)
  'uno-r4-minima': {
    device: 'R7FA4M1AB3CFM', package: 'LQFP64', form: 'module', names: () => RA4M1_LQFP64, sides: [['bottom', 16], ['right', 16], ['top', 16], ['left', 16]],
    chip: { x: 273.3, y: 118.7, w: 70.7, h: 70.7 }, as: ra4m1Pin(UNO_R4_MINIMA_PINS),
    to: { ...UNO_R4_TO, P111: ['L'], P012: ['TX'], P013: ['RX'], P914: ['USB D+'], P915: ['USB D-'], P300: ['SWCLK'], P108: ['SWDIO'] },
    points: {
      // (its LEDs L, TX and RX, its USB socket's data pins, its reset button, its SWD header's)
      L: { x: 203, y: 78.7, dir: 'out' }, TX: { x: 203, y: 118.7, dir: 'out' }, RX: { x: 203, y: 134.8, dir: 'out' }, 'USB D+': { x: 39, y: 105, dir: 'io' }, 'USB D-': { x: 39, y: 112, dir: 'io' },
      'RESET button': { x: 65, y: 27, dir: 'in' }, SWDIO: { x: 441, y: 71.5, dir: 'io' }, SWCLK: { x: 441, y: 80.5, dir: 'in' },
    },
    route: {},
  },
  'uno-r4-wifi': {
    device: 'R7FA4M1AB3CFM', package: 'LQFP64', form: 'module', names: () => RA4M1_LQFP64, sides: [['right', 16], ['top', 16], ['left', 16], ['bottom', 16]],
    chip: { x: 337.4, y: 90.3, w: 70.2, h: 70.2 }, as: ra4m1Pin(UNO_R4_WIFI_PINS),
    to: { ...UNO_R4_TO, P102: ['L'], P109: ['TX', 'ESP32-S3 RXD'], P110: ['ESP32-S3 TXD'], VBATT: ['VRTC'], P400: ['QWIIC SCL'], P401: ['QWIIC SDA'],
      ...Object.fromEntries(MATRIX_PINS.map((p, i) => [p, [`MATRIX ${i}`]])) },
    points: {
      // (its LEDs L and TX, its ESP32-S3 through its level translator, its reset button, its battery's pad, its Qwiic
      // connector, its matrix's resistors, one to each of its eleven pins)
      L: { x: 193, y: 80.2, dir: 'out' }, TX: { x: 193, y: 119.8, dir: 'out' }, 'ESP32-S3 RXD': { x: 145, y: 140, dir: 'out' }, 'ESP32-S3 TXD': { x: 145, y: 147, dir: 'in' },
      'RESET button': { x: 65, y: 28.8, dir: 'in' }, VRTC: { x: 160.8, y: 360.6, dir: 'pwr' }, 'QWIIC SCL': { x: 453, y: 270, dir: 'io' }, 'QWIIC SDA': { x: 453, y: 277, dir: 'io' },
      ...Object.fromEntries(MATRIX_PINS.map((_, i) => [`MATRIX ${i}`, { x: 426.5, y: 191 + 10 * i, dir: 'out' }])),
    },
    // (the matrix's: each down a lane of its own, right of the resistors, the lowest's the outermost)
    route: Object.fromEntries(MATRIX_PINS.map((p, i) => [`MATRIX ${i}`, { exit: { P204: 'top', P205: 'top', P206: 'top', P212: 'right', P213: 'right' }[p] ?? 'bottom', via: [...(/^P21/.test(p) ? [{ v: 175 + 2 * (i - 9) }] : []), { v: 429 + 1.1 * i }] }])),
  },
  // (its chip turned 45 degrees, its pin 1 toward the USB socket, as SparkFun's picture has it: a QFN-44, its pins the TQFP-44's; its RX
  // and TX LEDs' places by the chip's pins' sides, the picture names neither; HWB tied to GND)
  'pro-micro': {
    device: 'ATMEGA32U4', package: 'QFN44', form: 'qfp', names: () => ATMEGA32U4_TQFP44,
    chip: { x: 146, y: 51, w: 66, h: 66, rot: -45 }, as: (s) => PRO_MICRO_PINS.get(s) ?? null,
    to: { PB0: ['RX'], PD5: ['TX'], 'D-': ['USB D-'], 'D+': ['USB D+'], VBUS: ['USB 5V'], UVCC: ['USB 5V'], XTAL1: ['XTAL1'], XTAL2: ['XTAL2'], RESET: ['RST'], VCC: ['VCC'], AVCC: ['VCC'], GND: ['GND'], UGND: ['GND'], PE2: ['GND'] },
    points: {
      RX: { x: 265, y: 125, dir: 'out' }, TX: { x: 265, y: 43, dir: 'out' }, 'USB D-': { x: 36, y: 78, dir: 'io' }, 'USB D+': { x: 36, y: 86, dir: 'io' }, 'USB 5V': { x: 36, y: 70, dir: 'pwr' },
      XTAL1: { x: 274, y: 92, dir: 'in' }, XTAL2: { x: 274, y: 76, dir: 'in' },
    },
    route: {},
  },
  pico: pico(false),
  'pico-w': pico(true),
  pico2: pico(false, true),
  'pico2-w': pico(true, true),
  'nucleo-f401re': nucleo('STM32F401RE'),
  // (#10122: the same board and the same package, its pins the same: DS10693's table 10)
  'nucleo-f446re': nucleo('STM32F446RE'),
  bluepill: {
    device: 'STM32F103C8', package: 'LQFP48', form: 'qfp', names: () => F103C8_LQFP48,
    chip: { x: 220, y: 74, w: 68, h: 68 }, as: stm32Pin({ NRST: 'NRST', VDD: '3V3', VDDA: '3V3' }),
    to: { PC13: ['LED'], NRST: ['RESET button'], PD0: ['XTAL IN'], PD1: ['XTAL OUT'], BOOT0: ['BOOT0 jumper'], PB2: ['BOOT1 jumper'],
      PA13: ['SWD IO'], PA14: ['SWD CLK'], PA11: ['USB D-'], PA12: ['USB D+'] },
    points: {
      // (its PC13 LED, its reset button's right edge, its 8 MHz crystal's left edge, its BOOT0 and BOOT1 jumpers, its SWD header, its
      // USB socket)
      LED: { x: 417, y: 145, dir: 'out' }, 'RESET button': { x: 158, y: 135, dir: 'in' }, 'XTAL IN': { x: 316, y: 100, dir: 'in' }, 'XTAL OUT': { x: 316, y: 114, dir: 'in' },
      'BOOT0 jumper': { x: 137, y: 76, dir: 'in' }, 'BOOT1 jumper': { x: 137, y: 98, dir: 'in' }, 'SWD IO': { x: 467, y: 120, dir: 'io' }, 'SWD CLK': { x: 467, y: 96, dir: 'in' },
      'USB D-': { x: 50, y: 102, dir: 'io' }, 'USB D+': { x: 50, y: 114, dir: 'io' },
    },
    route: {},
  },
  blackpill: {
    device: 'STM32F411CE', package: 'UFQFPN48', form: 'qfp', names: () => F411CE_UFQFPN48,
    chip: { x: 215, y: 65, w: 66, h: 66 }, as: stm32Pin({ NRST: 'NRST', VDD: '3V3', VDDA: '3V3' }),
    to: { PC13: ['C13'], NRST: ['NRST button'], PH0: ['Y2 IN'], PH1: ['Y2 OUT'], BOOT0: ['BOOT0 button'], PA0: ['KEY'],
      PA13: ['SWD DIO'], PA14: ['SWD SCK'], PA11: ['USB D-'], PA12: ['USB D+'] },
    points: {
      // (its C13 LED, its NRST, BOOT0 and KEY buttons, its 25 MHz crystal, its SWD header, its USB-C socket)
      C13: { x: 394, y: 58, dir: 'out' }, 'NRST button': { x: 164, y: 76, dir: 'in' }, 'BOOT0 button': { x: 164, y: 120, dir: 'in' }, KEY: { x: 368, y: 117, dir: 'in' },
      'Y2 IN': { x: 322, y: 68, dir: 'in' }, 'Y2 OUT': { x: 322, y: 80, dir: 'in' }, 'SWD DIO': { x: 424, y: 110, dir: 'io' }, 'SWD SCK': { x: 424, y: 86, dir: 'in' },
      'USB D-': { x: 78, y: 94, dir: 'io' }, 'USB D+': { x: 78, y: 104, dir: 'io' },
    },
    route: {},
  },
  'msp-exp430g2et': {
    // (its MSP430G2553 in its DIP-20 socket, pin 1 at the top left)
    device: 'MSP430G2553', package: 'PDIP20', form: 'module', names: () => G2553_PDIP20, sides: [['left', 10], ['right', 10]],
    chip: { x: 174, y: 269, w: 46, h: 187 }, as: mspPin,
    to: { 'P1.0': ['D1'], 'P1.6': ['D2'], 'P2.1': ['D3 red'], 'P2.3': ['D3 green'], 'P2.5': ['D3 blue'], 'P1.3': ['S1'], RST: ['Reset', 'J101 SBWTDIO'],
      TEST: ['J101 SBWTCK'], 'P1.1': ['J101 RXD'], 'P1.2': ['J101 TXD'], 'P2.6': ['Y1 XIN'], 'P2.7': ['Y1 XOUT'] },
    points: {
      // (its LEDs' jumpers J6, J8 (D3's red, green, blue) and J7, S1 on its left edge, the eZ-FET's reset button, its crystal Y1)
      D1: { x: 104, y: 457, dir: 'out' }, D2: { x: 294, y: 457, dir: 'out' },
      'D3 green': { x: 187, y: 470, dir: 'out' }, 'D3 red': { x: 187, y: 486, dir: 'out' }, 'D3 blue': { x: 187, y: 502, dir: 'out' },
      S1: { x: 22, y: 215, dir: 'in' }, Reset: { x: 345, y: 21, dir: 'in' }, 'Y1 XIN': { x: 266, y: 310, dir: 'in' }, 'Y1 XOUT': { x: 266, y: 340, dir: 'in' },
      ...j101(92, 241),
    },
    route: {},
  },
  'msp-exp430fr2433': {
    device: 'MSP430FR2433', package: 'VQFN24', form: 'qfp', names: () => FR2433_VQFN24,
    chip: { x: 196, y: 344, w: 36, h: 36 }, as: mspPin,
    to: { 'P1.0': ['LED1'], 'P1.1': ['LED2'], 'P2.3': ['S1'], 'P2.7': ['S2'], RST: ['Reset', 'J101 SBWTDIO'], TEST: ['J101 SBWTCK'],
      'P1.5': ['J101 RXD'], 'P1.4': ['J101 TXD'], 'P2.1': ['Q1 XIN'], 'P2.0': ['Q1 XOUT'] },
    points: {
      // (its LEDs' jumpers, S1 and S2 on its edges, the eZ-FET's reset button, its crystal Q1 above the chip)
      LED1: { x: 116, y: 439, dir: 'out' }, LED2: { x: 286, y: 439, dir: 'out' }, S1: { x: 22, y: 224, dir: 'in' }, S2: { x: 408, y: 224, dir: 'in' },
      Reset: { x: 336, y: 21, dir: 'in' }, 'Q1 XIN': { x: 207, y: 302, dir: 'in' }, 'Q1 XOUT': { x: 221, y: 302, dir: 'in' },
      ...j101(84, 215),
    },
    route: {},
  },
  'explorer-1632': explorerChip('explorer-1632', () => GB610_TQFP100),
  'explorer-1632-dspic33': explorerChip('explorer-1632-dspic33', () => MU810_TQFP100),
  'explorer-1632-pic32': explorerChip('explorer-1632-pic32', () => MX360_TQFP100),
  'esp32-devkitc': {
    device: 'ESP32-WROOM-32', package: 'module', form: 'module', names: () => WROOM32, sides: [['bottom', 14], ['right', 10], ['top', 14]],
    chip: { x: 66, y: 47, w: 177, h: 170 }, as: esp32Pin([3, 1], 'EN', { SENSOR_VP: 'GPIO36', SENSOR_VN: 'GPIO39' }),
    to: { EN: ['EN button'], IO0: ['BOOT button'], TXD0: ['CP2102 RX'], RXD0: ['CP2102 TX'], '3V3': ['LDO'] },
    points: {
      // (its EN and BOOT buttons, its USB serial chip CP2102's pins, its regulator)
      'EN button': { x: 461, y: 202, dir: 'in' }, 'BOOT button': { x: 461, y: 56, dir: 'in' },
      'CP2102 RX': { x: 372, y: 128, dir: 'io' }, 'CP2102 TX': { x: 372, y: 140, dir: 'io' }, LDO: { x: 302, y: 130, dir: 'pwr' },
    },
    route: {},
  },
  // (DOIT's schematic: U3, its module, IO0 on its BOOT button alone (the sheet's FLASH), its LED on IO2, its CP2102 U2, its regulator U1)
  'esp32-devkit-v1': {
    device: 'ESP32-WROOM-32', package: 'module', form: 'module', names: () => WROOM32, sides: [['bottom', 14], ['right', 10], ['top', 14]],
    chip: { x: 64, y: 48, w: 181, h: 172 }, as: esp32Pin([3, 1], 'EN', { SENSOR_VP: 'GPIO36', SENSOR_VN: 'GPIO39' }),
    to: { EN: ['EN button'], IO0: ['BOOT button'], IO2: ['LED'], TXD0: ['CP2102 RXD'], RXD0: ['CP2102 TXD'], '3V3': ['LDO'] },
    points: {
      'EN button': { x: 437, y: 211, dir: 'in' }, 'BOOT button': { x: 437, y: 56, dir: 'in' }, LED: { x: 268, y: 87, dir: 'out' },
      'CP2102 RXD': { x: 347, y: 72, dir: 'io' }, 'CP2102 TXD': { x: 347, y: 82, dir: 'io' }, LDO: { x: 340, y: 180, dir: 'pwr' },
    },
    route: {},
  },
  'esp32-c3-devkitm': {
    device: 'ESP32-C3-MINI-1', package: 'module', form: 'module', names: () => C3_MINI1, sides: [['bottom', 11], ['right', 13], ['top', 11], ['left', 13]],
    chip: { x: 45, y: 58, w: 113, h: 125 }, as: esp32Pin([20, 21], 'RST'),
    to: { EN: ['RST button'], IO9: ['BOOT button'], TXD0: ['USB-UART RX'], RXD0: ['USB-UART TX'], IO8: ['RGB'], '3V3': ['LDO'] },
    points: {
      // (its RST and BOOT buttons, its USB serial chip's pins, its RGB LED on IO8, its regulator)
      'RST button': { x: 368, y: 50, dir: 'in' }, 'BOOT button': { x: 368, y: 188, dir: 'in' },
      'USB-UART RX': { x: 260, y: 130, dir: 'io' }, 'USB-UART TX': { x: 260, y: 142, dir: 'io' }, RGB: { x: 189, y: 58, dir: 'out' }, LDO: { x: 187, y: 128, dir: 'pwr' },
    },
    route: {},
  },
  'esp32-s3-devkitc': {
    device: 'ESP32-S3-WROOM-1', package: 'module', form: 'module', names: () => S3_WROOM1, sides: [['bottom', 14], ['right', 12], ['top', 14]],
    chip: { x: 62, y: 35, w: 181, h: 170 }, as: esp32Pin([44, 43], 'RST'),
    to: { EN: ['RST button'], IO0: ['BOOT button'], TXD0: ['USB-UART RX'], RXD0: ['USB-UART TX'], IO38: ['RGB'], IO19: ['USB D-'], IO20: ['USB D+'], '3V3': ['LDO'] },
    points: {
      // (its RST and BOOT buttons, its USB serial chip's pins, its RGB LED on IO38, its USB socket's D- and D+ (the ESP32-S3's
      // own USB), its regulator)
      'RST button': { x: 509, y: 77, dir: 'in' }, 'BOOT button': { x: 509, y: 167, dir: 'in' },
      'USB-UART RX': { x: 439, y: 107, dir: 'io' }, 'USB-UART TX': { x: 439, y: 119, dir: 'io' }, RGB: { x: 373, y: 170, dir: 'out' },
      'USB D-': { x: 596, y: 53, dir: 'io' }, 'USB D+': { x: 596, y: 65, dir: 'io' }, LDO: { x: 280, y: 124, dir: 'pwr' },
    },
    route: {},
  },
  // (Seeed's schematic v1.3, sheet 3: U4; its shield hides the chip, 5 mm square, and no document says how it is turned: here
  // its USB pins towards the USB socket)
  'xiao-esp32c3': {
    device: 'ESP32-C3FH4', package: 'QFN32', form: 'module', names: () => C3_QFN32, sides: [['bottom', 8], ['right', 8], ['top', 8], ['left', 8]],
    chip: { x: 106, y: 61, w: 47, h: 47 }, as: c3Pin,
    to: { LNA_IN: ['antenna'], CHIP_EN: ['RESET button'], GPIO9: ['BOOT button'], GPIO18: ['USB D-'], GPIO19: ['USB D+'] },
    points: {
      // (its antenna's connector, its R and B buttons, its USB socket's end: the chip's own USB)
      antenna: { x: 189, y: 85, dir: 'io' }, 'RESET button': { x: 188, y: 42, dir: 'in' }, 'BOOT button': { x: 188, y: 127, dir: 'in' },
      'USB D-': { x: 69, y: 66, dir: 'io' }, 'USB D+': { x: 69, y: 72, dir: 'io' },
    },
    route: {},
  },
  // (Seeed's schematic v1.4, sheet 4: U1, 7 mm square, under the shield too, turned here so that
  // its wires are the shortest; its flash and the expansion connector's wires not drawn)
  'xiao-esp32s3': {
    device: 'ESP32-S3R8', package: 'QFN56', form: 'module', names: () => S3_QFN56, sides: [['left', 14], ['bottom', 14], ['right', 14], ['top', 14]],
    chip: { x: 98, y: 51, w: 66, h: 66 }, as: s3Pin,
    to: { LNA_IN: ['antenna'], CHIP_PU: ['RESET button'], GPIO0: ['BOOT button'], GPIO19: ['USB D-'], GPIO20: ['USB D+'], GPIO21: ['LED'] },
    points: {
      // (its antenna's connector, its R and B buttons, its USB socket's end: the chip's own USB; its LED)
      antenna: { x: 187, y: 127, dir: 'io' }, 'RESET button': { x: 41, y: 134, dir: 'in' }, 'BOOT button': { x: 41, y: 34, dir: 'in' },
      'USB D-': { x: 72, y: 80, dir: 'io' }, 'USB D+': { x: 72, y: 88, dir: 'io' }, LED: { x: 56, y: 29, dir: 'out' },
    },
    route: {},
  },
  // (Nologo Tech's schematic; its dimension drawing has the chip turned by 45°, its pin 1's corner on the right here: drawn
  // square, its pins 1 to 8 on the right)
  'esp32c3-supermini': {
    device: 'ESP32-C3FN4', package: 'QFN32', form: 'module', names: () => C3_QFN32, sides: [['right', 8], ['top', 8], ['left', 8], ['bottom', 8]],
    chip: { x: 131, y: 55, w: 47, h: 47 }, as: c3Pin,
    to: { LNA_IN: ['antenna'], CHIP_EN: ['RST button'], GPIO9: ['BOOT button'], GPIO18: ['USB D-'], GPIO19: ['USB D+'], GPIO8: ['LED'], XTAL_P: ['CY1 P'], XTAL_N: ['CY1 N'] },
    points: {
      // (its antenna's edge, its RST and BOOT buttons, its USB-C socket's end: the chip's own USB; its LED, its 40 MHz crystal)
      antenna: { x: 208, y: 86, dir: 'io' }, 'RST button': { x: 115, y: 60, dir: 'in' }, 'BOOT button': { x: 115, y: 112, dir: 'in' },
      'USB D-': { x: 73, y: 92, dir: 'io' }, 'USB D+': { x: 73, y: 98, dir: 'io' }, LED: { x: 123, y: 42, dir: 'out' },
      'CY1 P': { x: 180, y: 111, dir: 'in' }, 'CY1 N': { x: 188, y: 111, dir: 'in' },
    },
    route: {},
  },
  // (Arduino's schematic V0.3: M1, its pads under it, so on the sides here where their wires are the shortest; its flash U3)
  'nano-esp32': {
    device: 'NORA-W106-10B', package: 'module', form: 'module', names: () => NORA_W106.map(([, n]) => n), sides: [['top', 11], ['left', 1], ['bottom', 13], ['right', 13]],
    chip: { x: 28, y: 39, w: 100, h: 90 }, as: (s) => ({ VCC: '3V3', RESET_N: 'RST' })[s] ?? s,
    to: { GPIO48: ['L'], GPIO46: ['RGB red'], GPIO0: ['RGB green'], GPIO45: ['RGB blue'], RESET_N: ['RST button'], GPIO19: ['USB D-'], GPIO20: ['USB D+'], GPIO15: ['Y1 1'], GPIO16: ['Y1 2'],
      GPIO29: ['FLASH CS'], GPIO30: ['FLASH CLK'], GPIO32: ['FLASH IO0'], GPIO31: ['FLASH IO1'], GPIO28: ['FLASH IO2'], GPIO27: ['FLASH IO3'] },
    points: {
      // (its LED, its RGB LED, its reset button, its USB socket's end, its 32 kHz crystal, its flash)
      L: { x: 384, y: 29, dir: 'out' }, 'RGB red': { x: 301, y: 115, dir: 'out' }, 'RGB green': { x: 301, y: 118, dir: 'out' }, 'RGB blue': { x: 301, y: 121, dir: 'out' },
      'RST button': { x: 292, y: 84, dir: 'in' }, 'USB D-': { x: 354, y: 78, dir: 'io' }, 'USB D+': { x: 354, y: 90, dir: 'io' }, 'Y1 1': { x: 145, y: 58, dir: 'in' }, 'Y1 2': { x: 145, y: 78, dir: 'in' },
      'FLASH CS': { x: 214, y: 112, dir: 'out' }, 'FLASH CLK': { x: 214, y: 104, dir: 'out' }, 'FLASH IO0': { x: 214, y: 88, dir: 'io' }, 'FLASH IO1': { x: 214, y: 96, dir: 'io' }, 'FLASH IO2': { x: 214, y: 120, dir: 'io' }, 'FLASH IO3': { x: 214, y: 128, dir: 'io' },
    },
    route: {},
  },
  // (WEMOS's schematic V4.0.0: U1, 5 mm square, turned as its dimension drawing's crystal and antenna have it: their pins
  // towards them; its LED through its resistor, its A0 through its divider; its flash U2, its CH340C U4)
  'd1-mini': {
    device: 'ESP8266EX', package: 'QFN32', form: 'module', names: () => ESP8266_QFN32, sides: [['right', 8], ['top', 8], ['left', 8], ['bottom', 8]],
    chip: { x: 174, y: 121, w: 48, h: 49 }, as: esp8266Pin,
    to: { LNA: ['antenna'], EXT_RSTB: ['RST button'], GPIO2: ['LED'], GPIO1: ['CH340C RXD'], GPIO3: ['CH340C TXD'], XTAL_IN: ['XTAL1'], XTAL_OUT: ['XTAL2'],
      GPIO11: ['FLASH CS'], GPIO6: ['FLASH CLK'], GPIO7: ['FLASH DO'], GPIO8: ['FLASH DI'], GPIO9: ['FLASH HOLD'], GPIO10: ['FLASH WP'] },
    points: {
      // (its antenna's end, its reset button's corner, its LED, its CH340C's and its flash's pins, its crystal's edge: which way
      // round those two chips lie no document says, here the one with the shortest wires)
      antenna: { x: 280, y: 118, dir: 'io' }, 'RST button': { x: 58, y: 27, dir: 'in' }, LED: { x: 26, y: 174, dir: 'out' },
      'CH340C RXD': { x: 145, y: 180, dir: 'out' }, 'CH340C TXD': { x: 145, y: 192, dir: 'in' }, XTAL1: { x: 206, y: 183, dir: 'in' }, XTAL2: { x: 194, y: 183, dir: 'in' },
      'FLASH CS': { x: 175, y: 42, dir: 'out' }, 'FLASH DO': { x: 175, y: 54, dir: 'in' }, 'FLASH WP': { x: 175, y: 66, dir: 'io' },
      'FLASH DI': { x: 224, y: 78, dir: 'out' }, 'FLASH CLK': { x: 224, y: 66, dir: 'out' }, 'FLASH HOLD': { x: 224, y: 54, dir: 'io' },
    },
    route: {},
  },
  // (its schematic: U1, the ESP-12E, its pin 1 by its A0 (sheet 8); its LED1 on GPIO16, its CP2102 U2, its regulator U4; its
  // module's own LED, GPIO2's, inside it)
  'nodemcu-v1': {
    device: 'ESP-12E', package: 'module', form: 'module', names: () => ESP12E, sides: [['top', 8], ['left', 6], ['bottom', 8]],
    chip: { x: 229, y: 44, w: 152, h: 152 }, as: (s) => ({ ADC: 'A0', RXD0: 'GPIO3', TXD0: 'GPIO1', VDD: '3V3' })[s] ?? s,
    to: { RST: ['RST button'], GPIO0: ['FLASH button'], GPIO16: ['LED1'], TXD0: ['CP2102 RXD'], RXD0: ['CP2102 TXD'], VDD: ['LDO'] },
    points: {
      'RST button': { x: 48, y: 61, dir: 'in' }, 'FLASH button': { x: 48, y: 178, dir: 'in' }, LED1: { x: 113, y: 72, dir: 'out' },
      'CP2102 RXD': { x: 91, y: 156, dir: 'out' }, 'CP2102 TXD': { x: 95, y: 156, dir: 'in' }, LDO: { x: 188, y: 160, dir: 'pwr' },
    },
    route: {},
  },
  // (Arduino's schematic V6.3: U1, its antenna on the left; its sensors U2 and U7 on its second I²C, fed by P0.22; its LEDs L
  // (through its transistor), ON (P1.09's) and RGB; its test pads, under the board, its I²C pull-ups (P1.00) and its open
  // solder jumpers (P0.09, P0.10) not drawn)
  'nano-33-ble': {
    device: 'NINA-B306', package: 'module', form: 'module', names: () => NINA_B306.map(([, n]) => n), sides: [['top', 16], ['left', 5], ['bottom', 16], ['right', 18]],
    chip: { x: 36, y: 38, w: 107, h: 93 }, as: (s) => { const m = /^P([01])\.(\d+)$/.exec(s); return m ? `P${32 * m[1] + +m[2]}` : { VCC: '3V3', VCC_IO: '3V3', RESET_N: 'RST' }[s] ?? s; },
    to: { 'P0.13': ['L'], 'P1.09': ['ON'], 'P0.24': ['RGB red'], 'P0.16': ['RGB green'], 'P0.06': ['RGB blue'], RESET_N: ['RST button'], VBUS: ['USB VBUS'], USB_DM: ['USB D-'], USB_DP: ['USB D+'],
      'P0.14': ['BMI270 SDA', 'BMM150 SDA'], 'P0.15': ['BMI270 SCL', 'BMM150 SCL'], 'P0.11': ['BMI270 INT1'], 'P0.20': ['BMI270 INT2'], 'P0.22': ['BMI270 VDD', 'BMM150 VDD'] },
    points: {
      L: { x: 380, y: 35.6, dir: 'out' }, ON: { x: 380, y: 132.4, dir: 'out' }, 'RGB red': { x: 151, y: 115, dir: 'out' }, 'RGB green': { x: 151, y: 119, dir: 'out' }, 'RGB blue': { x: 151, y: 123, dir: 'out' },
      'RST button': { x: 294, y: 84, dir: 'in' }, 'USB VBUS': { x: 367, y: 64, dir: 'pwr' }, 'USB D-': { x: 367, y: 72, dir: 'io' }, 'USB D+': { x: 367, y: 80, dir: 'io' },
      'BMI270 SDA': { x: 222, y: 75, dir: 'io' }, 'BMI270 SCL': { x: 222, y: 80, dir: 'out' }, 'BMI270 INT1': { x: 222, y: 84, dir: 'in' }, 'BMI270 INT2': { x: 222, y: 88, dir: 'in' }, 'BMI270 VDD': { x: 222, y: 93, dir: 'out' },
      'BMM150 SDA': { x: 191, y: 104, dir: 'io' }, 'BMM150 SCL': { x: 191, y: 108.5, dir: 'out' }, 'BMM150 VDD': { x: 191, y: 113, dir: 'out' },
    },
    route: {},
  },
};
// (the Pro Mini and the Pro Micro at 3.3 V, #10430: the same boards, their resonator or crystal another)
MCU_CHIP['arduino-pro-mini-3v3'] = MCU_CHIP['arduino-pro-mini'];
MCU_CHIP['pro-micro-3v3'] = MCU_CHIP['pro-micro'];

/** How a microcontroller board's wires are routed (core/board-chip-route.js routeWires): its lanes packed, close. */
export const MCU_LANES = { pack: true, lane0: 3, lane: 2.2 };

/** Whether the board part `d` (its definition, core/circuit-boards.js BOARD_PARTS') is a microcontroller board drawn with
 *  its chip under Show inside. */
export const hasMcuChip = (d) => !!MCU_CHIP[d?.board] && d?.kind === 'board';

/** The board part `d`'s chip's fixed wiring: { chip: { device, package }, pins: [[name, [x, y], side]] (its pins' places), wires:
 *  [{ pin, from (its place: a supply's first pin's), side, name (a header's pin's or a part's), dir, header }] } (a pin to
 *  each of its board's pins and parts, in the chip's pins' order), or null for a board not drawn so. */
export function mcuWiring(d) {
  const c = MCU_CHIP[d?.board];
  if (!c) return null;
  const names = c.names(), pads = c.form === 'dip' ? dipPads(names, c.chip) : c.form === 'module' ? sidePads(names, c.chip, c.sides) : qfpPads(names, c.chip);
  const pins = pads.map(([n, at, side]) => [n, turnPoint(c.chip, at), side]);
  const header = new Set((d.pins ?? []).map((q) => q.name)), wires = [], seen = new Set();
  for (const [pin, from, side] of pins) {
    if (seen.has(pin)) continue;
    seen.add(pin);
    const to = [c.as(pin), ...(c.to[pin] ?? [])].filter((n) => n && (header.has(n) || c.points[n]));
    for (const name of new Set(to)) wires.push({ pin, from, side, name, header: header.has(name), dir: header.has(name) ? (/^(5V|3V3|GND|VCC|AREF|VIN)$/.test(name) ? 'pwr' : 'io') : c.points[name].dir });
  }
  return { chip: { device: c.device, package: c.package }, pins, wires };
}

// (a chip turned 45 degrees: a pin of its side `s` faces two sides of the box `r` it covers: the one the point `at` lies farthest
// beyond, else the first)
const AROUND = ['left', 'bottom', 'right', 'top'];
function turnedSide(rot, s, at, r) {
  const i = AROUND.indexOf(s), two = rot < 0 ? [s, AROUND[(i + 1) % 4]] : [AROUND[(i + 3) % 4], s];
  const past = { left: r.x - at.x, right: at.x - r.x - r.w, top: r.y - at.y, bottom: at.y - r.y - r.h };
  return past[two[1]] > Math.max(0, past[two[0]]) ? two[1] : two[0];
}

/** The connection point of each of the board part `d`'s wires (`w` mcuWiring's), in their order: { x, y, exit, via }, a
 *  header's pin's on its pad (of those of its name, the nearest beyond the pin's side of the chip: a GND's), a part's its
 *  own; its route `route`'s for that wire ('pin name'), else for its point's name, else out of the chip by its pin's side:
 *  to a point beyond another side, along a lane of its own short of it, round the chip by its nearer end where the point is
 *  behind it. */
export function mcuPoints(d, w) {
  const c = MCU_CHIP[d.board], a = BOARD_ART[d.art ?? d.board], r = turnedBox(c.chip);
  const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, lanes = {}, lane = (k) => (lanes[k] = (lanes[k] ?? -1) + 1);
  const beyond = (s, p) => (s === 'bottom' ? p.y > r.y + r.h : s === 'top' ? p.y < r.y : s === 'left' ? p.x < r.x : p.x > r.x + r.w);
  return w.wires.map((x) => {
    const route = c.route[`${x.pin} ${x.name}`] ?? c.route[x.name];
    let at = c.points[x.name], s = x.side;
    if (x.header) {
      const all = (d.pins ?? []).filter((q) => q.name === x.name).map((q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch }));
      const near = (u, v) => Math.hypot(u.x - x.from[0], u.y - x.from[1]) - Math.hypot(v.x - x.from[0], v.y - x.from[1]);
      at = [...all.filter((p) => beyond(s, p)).sort(near), ...all.filter((p) => !beyond(s, p)).sort(near)][0];
    }
    if (c.chip.rot) s = turnedSide(c.chip.rot, s, at, r);
    if (route || at.exit) return { ...at, exit: s, ...route };
    const up = at.y < r.y, down = at.y > r.y + r.h, out = (j) => 12 + 2 * j;
    // (behind the chip: out by its side, round its nearer end, along a lane short of the point)
    if ((s === 'bottom' && up) || (s === 'top' && down)) {
      const j = lane(`${s} round`), v = at.x < mid.x ? r.x - 8 - 2 * j : r.x + r.w + 8 + 2 * j;
      return { ...at, exit: s, via: [{ v }, { v: at.y + (up ? 1 : -1) * out(j) }] };
    }
    if ((s === 'right' && at.x < r.x) || (s === 'left' && at.x > r.x + r.w)) {
      const j = lane(`${s} round`);
      return { ...at, exit: s, via: [{ v: at.y < mid.y ? r.y - 8 - 2 * j : r.y + r.h + 8 + 2 * j }] };
    }
    if ((s === 'left' || s === 'right') && (up || down)) return { ...at, exit: s, via: [{ v: at.y + (up ? 1 : -1) * out(lane(`${s} ${up}`)) }] };
    return { ...at, exit: s };
  });
}

/** What Show inside shows of the microcontroller boards of the circuit `m`: { part id: mcuWiring's }. */
export function mcuInsideData(m) {
  const out = {};
  for (const p of m?.parts ?? []) {
    const d = partDef(p.type);
    if (hasMcuChip(d)) out[p.id] = mcuWiring(d);
  }
  return out;
}

/** mcuInsideData's, a line each (the MCP's check_drawing, inside): `Inside uno (Arduino Uno): ATMEGA328P PDIP28, its
 *  pins wired by the board: PC6 → A… RESET, RESET button; PD0 → D0, 16U2 TX; …`. */
export function mcuInsideLines(m) {
  return Object.entries(mcuInsideData(m)).map(([id, w]) => {
    const p = m.parts.find((x) => x.id === id), by = new Map();
    for (const x of w.wires) by.set(x.pin, [...(by.get(x.pin) ?? []), x.name]);
    return `Inside ${boardNodeId(p)} (${partDef(p.type).title}): ${w.chip.device} ${w.chip.package}, its pins wired by the board: ${[...by].map(([pin, to]) => `${pin} → ${to.join(', ')}`).join('; ')}`;
  });
}
