// The processor boards as a circuit's parts (#5215; core/circuit-boards.js, which has the FPGA boards and every board's part
// together): the Arduinos, the ESP32s and ESP8266s, the Picos, the STM32 boards, the LaunchPads, the micro:bit, the Explorer
// 16/32 and the PICDEMs, with their real pins, drawn where their headers are on the 0.1 inch grid. Isomorphic module.
import { mcuBoard } from './bench-doc.js';
import { pin, power, onHeaders, artSize } from './circuit-boards-grid.js';
import { explorerPart } from './explorer-boards.js';

// ------------------------------------------------------------------ the Arduinos
// an Uno, seen from above, its USB socket on the left: its digital header along its top edge (SCL, SDA, AREF, GND, D13…D8,
// then D7…D0 after the header's gap), its power and analog headers along its bottom edge, 1.9 inch below, A5 under D0
// (the real gap 0.16 inch, here 0.2: D7…D0 and the bottom headers 0.04 inch to the right of where they are)
// an Uno R4 Minima or WiFi (#10124) the same, its power header's first pin BOOT
function uno(id = 'arduino-uno') {
  const b = mcuBoard(id), r4 = id !== 'arduino-uno', V = { volts: b.vio };
  const top = ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', null, 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];
  const bottom = [null, null, null, null, r4 ? 'BOOT' : null, 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN', null, 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  const pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  top.forEach((s, x) => s && add(s, x, 0));
  bottom.forEach((s, x) => s && add(s, x, 19));
  const n = (s) => pins.find((p) => p.name === s).n;
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize(id),
    pins, bridges: [...power(pins), [n('SCL'), n('A5')], [n('SDA'), n('A4')]] };
}
// a Mega 2560 (#10121), seen as the Uno, its headers the Uno's and more: D14…D21 after D0 and A6…A15 after A5 (A6, A7 on A0's
// header), then its double header along its right end, D22…D53 two by two from the top, the even ones on the left, between
// two 5V at the top and two GND at the bottom; every header where it is on the board but SCL…D8, 0.04 inch to the left (the
// real gap before D7 0.16 inch, here 0.2)
function mega() {
  const b = mcuBoard('arduino-mega'), V = { volts: b.vio }, pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'].forEach((s, x) => add(s, x, 0));
  for (let k = 7; k >= 0; k--) add(`D${k}`, 18 - k, 0);
  for (let k = 14; k <= 21; k++) add(`D${k}`, 6 + k, 0);
  ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].forEach((s, x) => add(s, 5 + x, 19));
  for (let k = 0; k <= 15; k++) add(`A${k}`, (k < 8 ? 13 : 14) + k, 19);
  for (let r = 0; r < 18; r++) for (const c of [0, 1]) add(r === 0 ? '5V' : r === 17 ? 'GND' : `D${20 + 2 * r + c}`, 30 + c, r);
  const n = (s) => pins.find((p) => p.name === s).n;
  return { type: 'arduino-mega', title: 'Arduino Mega 2560', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize('arduino-mega'),
    pins, bridges: [...power(pins), [n('SCL'), n('D21')], [n('SDA'), n('D20')]],
    pulls: ['SCL', 'SDA'].map((x) => ({ pin: n(x), value: '1' })) };   // (10 kΩ each on the board, core/avr-chips.js's)
}
// a Leonardo (#10121), seen as the Uno, its headers the Uno's in their places on the board (SCL…D8 as the Mega's), and its ICSP header
// at its right end, two columns of three: the ATmega32U4's SPI is on no other (its pin 1, MISO, at the top left, Arduino's pinout's)
function leonardo() {
  const b = mcuBoard('arduino-leonardo'), V = { volts: b.vio }, pins = [];
  const add = (name, dx, dy) => pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name, V)));
  ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'].forEach((s, x) => add(s, x, 0));
  for (let k = 7; k >= 0; k--) add(`D${k}`, 18 - k, 0);
  ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].forEach((s, x) => add(s, 5 + x, 19));
  for (let k = 0; k <= 5; k++) add(`A${k}`, 13 + k, 19);
  ['MISO', '5V', 'SCK', 'MOSI', 'RESET', 'GND'].forEach((s, i) => add(s, 18 + (i % 2), 8 + (i >> 1)));
  const n = (s) => pins.filter((p) => p.name === s).map((p) => p.n);
  return { type: 'arduino-leonardo', title: 'Arduino Leonardo', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', size: artSize('arduino-leonardo'),
    pins, bridges: [...power(pins), n('RESET'), [...n('SCL'), ...n('D3')], [...n('SDA'), ...n('D2')]] };
}
// a Nano, a DIP-30 0.6 inch wide (it straddles a breadboard's channel in rows c and g), seen from above, its USB socket on
// the right (by D12 and D13): pins 1–15 (D1, D0, RST, GND, D2…D12) along its bottom row, 16–30 (D13, 3V3, AREF, A0…A7, 5V, RST, GND, VIN)
// back along its top row
function nano() {
  const b = mcuBoard('arduino-nano'), V = { volts: b.vio };
  const names = ['D1', 'D0', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12',
    'D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: 'arduino-nano', title: 'Arduino Nano', kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 30, size: artSize('arduino-nano'),
    pins, bridges: power(pins) };
}
// an Arduino Nano 33 BLE Rev2 (#10124), the Nano's shape and places, its USB on the right: TX, RX, RST, GND, D2…D12 along its
// bottom edge, VIN, GND, RST, 5V, A7…A0, AREF, 3V3, D13 along its top, 0.6 inch above; each pin the chip's; its 5V not connected as it is
// made (VUSB, its solder pads' name), nor VIN, AREF and RST simulated
export const NANO33_SILK = { P35: 'TX', P42: 'RX', P43: 'D2', P44: 'D3', P47: 'D4', P45: 'D5', P46: 'D6', P23: 'D7', P21: 'D8', P27: 'D9', P34: 'D10', P33: 'D11', P40: 'D12', P13: 'D13',
  P4: 'A0', P5: 'A1', P30: 'A2', P29: 'A3', P31: 'A4', P2: 'A5', P28: 'A6', P3: 'A7', VUSB: '5V' };
function nano33() {
  const b = mcuBoard('nano-33-ble'), V = { volts: b.vio };
  const names = ['P35', 'P42', 'RST', 'GND', 'P43', 'P44', 'P47', 'P45', 'P46', 'P23', 'P21', 'P27', 'P34', 'P33', 'P40',
    'P13', '3V3', 'AREF', 'P4', 'P5', 'P30', 'P29', 'P31', 'P2', 'P28', 'P3', 'VUSB', 'RST', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 30, size: artSize(b.id), pins, bridges: power(pins) };
}
// a Pro Mini (#10121), a DIP-24 0.6 inch wide, seen from above, turned as the Nano, its serial header on the left: pins 1–12 (its TXO
// D1, its RXI D0, RST, GND, D2…D9) along its bottom row, 13–24 (D10…D13, A0…A3, VCC, RST, GND, RAW) back along its top row; A4
// to A7 inside, off the grid as on the board (SparkFun's drawing of it): not in a breadboard's holes, a wire's end on each. Its serial
// header (GND, GND, VCC, RXI, TXO, DTR, half a pitch off the rows) drawn, not pins: an adapter's place
// (which inner hole is which: inferred from SparkFun's pin data sheet's order and the chip's pins, no document names each)
const PRO_MINI_INNER = [['A4', 4.42], ['A5', 3.42], ['A6', 8.5], ['A7', 7.51]];
function proMini(id) {   // (the one at 5 V, or at 3.3 V: the same board, its VCC its own)
  const b = mcuBoard(id), V = { volts: b.vio };
  const names = ['D1', 'D0', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'VCC', 'RST', 'GND', 'RAW'];
  const pins = [...names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 12 ? i : 23 - i, i < 12 ? 0 : -6, mcuMore(b, s, V))),
    ...PRO_MINI_INNER.map(([s, x], i) => pin(25 + i, s, ...mcuPin(b, s), x, -4.81, { ...mcuMore(b, s, V), onboard: true }))];
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 24, size: artSize(id),
    pins, bridges: [...power(pins), pins.filter((p) => p.name === 'RST').map((p) => p.n)] };
}
// a Pro Micro (#10121), a DIP-24 0.6 inch wide, seen from above, its USB socket on the left: pins 1–12 (its TXO D1, its RXI D0,
// GND, GND, D2…D9) along its bottom row, 13–24 (D10, D16, D14, D15, A0…A3, VCC, RST, GND, RAW) back along its top row
function proMicro(id) {   // (the one at 5 V, or at 3.3 V)
  const b = mcuBoard(id), V = { volts: b.vio };
  const names = ['D1', 'D0', 'GND', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D16', 'D14', 'D15', 'A0', 'A1', 'A2', 'A3', 'VCC', 'RST', 'GND', 'RAW'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 12 ? i : 23 - i, i < 12 ? 0 : -6, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'A', dip: 24, size: artSize(id), pins, bridges: power(pins) };
}
// an ESP32 DevKitC (V4, #5495), seen from above, its module's antenna on the left and its micro-USB socket on the right:
// J2 (3V3, EN, GPIO36…, 5V) along its bottom edge, J3 (GND, GPIO23…, CLK) along its top edge, 1 inch above, each from its
// antenna's end (too wide for one breadboard: one header on each); the flash's pins (SD0…SD3, CMD, CLK) and EN not
// simulated
const ESP32_J2 = ['3V3', 'EN', 'GPIO36', 'GPIO39', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GND', 'GPIO13', 'SD2', 'SD3', 'CMD', '5V'];
const ESP32_J3 = ['GND', 'GPIO23', 'GPIO22', 'GPIO1', 'GPIO3', 'GPIO21', 'GND', 'GPIO19', 'GPIO18', 'GPIO5', 'GPIO17', 'GPIO16', 'GPIO4', 'GPIO0', 'GPIO2', 'GPIO15', 'SD1', 'SD0', 'CLK'];
function esp32() {
  const b = mcuBoard('esp32-devkitc'), V = { volts: b.vio };
  const pins = [...ESP32_J2.map((s, i) => [s, i, 0]), ...ESP32_J3.map((s, i) => [s, i, -10])].map(([s, dx, dy], i) => pin(i + 1, s, ...mcuPin(b, s), dx, dy, mcuMore(b, s, V)));
  return { type: 'esp32-devkitc', title: 'ESP32 DevKitC', kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize('esp32-devkitc'),
    pins: pins.map((p, i) => ({ ...p, conn: i < ESP32_J2.length ? 'J2' : 'J3' })), bridges: power(pins) };
}
// an ESP32 DevKit V1 (#10123), seen from above as the DevKitC: J1 along its bottom edge (EN…VIN), J2 along its top edge (GPIO23…3V3),
// 1 inch above, each numbered by DOIT's schematic from its USB's end (its pin 1 VIN, or 3V3); EN not simulated
const DEVKIT_V1_J1 = ['EN', 'GPIO36', 'GPIO39', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GPIO13', 'GND', '5V'];
const DEVKIT_V1_J2 = ['GPIO23', 'GPIO22', 'GPIO1', 'GPIO3', 'GPIO21', 'GPIO19', 'GPIO18', 'GPIO5', 'GPIO17', 'GPIO16', 'GPIO4', 'GPIO2', 'GPIO15', 'GND', '3V3'];
/** The ESP32 DevKit V1's pins' names on the board, by its part's (#10123). */
export const DEVKIT_V1_SILK = { GPIO36: 'VP', GPIO39: 'VN', GPIO1: 'TX0', GPIO3: 'RX0', GPIO17: 'TX2', GPIO16: 'RX2', '5V': 'VIN' };
function devkitV1() {
  const b = mcuBoard('esp32-devkit-v1'), V = { volts: b.vio };
  const pins = [...DEVKIT_V1_J1, ...DEVKIT_V1_J2].map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i % 15, i < 15 ? 0 : -10, { ...mcuMore(b, s, V), conn: i < 15 ? 'J1' : 'J2', no: 15 - (i % 15) }));
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(b.id), pins, bridges: power(pins) };
}
// Espressif's ESP32-C3-DevKitM-1 and ESP32-S3-DevKitC-1 (#6645), seen from above as the DevKitC, their module's antenna on
// the left and their USB sockets on the right: J1 along the bottom edge, J3 along the top edge (each its pin 1 at the
// antenna's end), the rows `apart` pitches apart; RST, and the C3's GPIO18 and GPIO19 (its USB's), not simulated
const ESP32C3_J1 = ['GND', '3V3', '3V3', 'GPIO2', 'GPIO3', 'GND', 'RST', 'GND', 'GPIO0', 'GPIO1', 'GPIO10', 'GND', '5V', '5V', 'GND'];
const ESP32C3_J3 = ['GND', 'GPIO21', 'GPIO20', 'GND', 'GPIO9', 'GPIO8', 'GND', 'GPIO7', 'GPIO6', 'GPIO5', 'GPIO4', 'GND', 'GPIO18', 'GPIO19', 'GND'];
const ESP32S3_J1 = ['3V3', '3V3', 'RST', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO15', 'GPIO16', 'GPIO17', 'GPIO18', 'GPIO8', 'GPIO3', 'GPIO46', 'GPIO9', 'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', '5V', 'GND'];
const ESP32S3_J3 = ['GND', 'GPIO43', 'GPIO44', 'GPIO1', 'GPIO2', 'GPIO42', 'GPIO41', 'GPIO40', 'GPIO39', 'GPIO38', 'GPIO37', 'GPIO36', 'GPIO35', 'GPIO0', 'GPIO45', 'GPIO48', 'GPIO47', 'GPIO21', 'GPIO20', 'GPIO19', 'GND', 'GND'];
/** The ESP32-C3's and ESP32-S3's DevKits' headers (#6645): { board: { j1, j3, apart } }, the drawings' too. */
export const ESP32_DEVKIT_HEADERS = { 'esp32-c3-devkitm': { j1: ESP32C3_J1, j3: ESP32C3_J3, apart: 9 }, 'esp32-s3-devkitc': { j1: ESP32S3_J1, j3: ESP32S3_J3, apart: 9 } };
function esp32Devkit(id) {
  const b = mcuBoard(id), V = { volts: b.vio }, { j1, j3, apart } = ESP32_DEVKIT_HEADERS[id];
  const pins = [...j1.map((s, i) => [s, i, 0]), ...j3.map((s, i) => [s, i, -apart])].map(([s, dx, dy], i) => pin(i + 1, s, ...mcuPin(b, s), dx, dy, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(id), pins: onHeaders(pins, [['J1', j1.length], ['J3', j3.length]]), bridges: power(pins) };
}
// a Seeed Studio XIAO (#10123), seen from above, its USB-C socket on the left: D0…D6 along its bottom edge, D7…D10, 3V3, GND
// and 5V back along its top edge, 0.6 inch above (it straddles a breadboard's channel), by Seeed's pinout picture; each pad
// here its GPIO, its name on the board XIAO_SILK's
const XIAO_PADS = { 'xiao-esp32c3': ['GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO21', 'GPIO20', 'GPIO8', 'GPIO9', 'GPIO10', '3V3', 'GND', '5V'],
  'xiao-esp32s3': ['GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO43', 'GPIO44', 'GPIO7', 'GPIO8', 'GPIO9', '3V3', 'GND', '5V'] };
/** The XIAOs' pads' names on the board, in their order (#10123). */
export const XIAO_SILK = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', '3V3', 'GND', '5V'];
function xiao(id) {
  const b = mcuBoard(id), V = { volts: b.vio };
  const pins = XIAO_PADS[id].map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 7 ? i : 13 - i, i < 7 ? 0 : -6, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 14, size: artSize(id), pins, bridges: power(pins) };
}
// the ESP32-C3 SuperMini (#10123), seen from above, its USB-C socket on the left: its header H1 (GPIO5, at the socket, to GPIO21) along its bottom
// edge, H2 (GPIO0 to 5V, at the socket) back along its top edge, by Nologo Tech's pin map and schematic
const SUPERMINI_PADS = ['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21', 'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', '3V3', 'GND', '5V'];
function supermini() {
  const id = 'esp32c3-supermini', b = mcuBoard(id), V = { volts: b.vio };
  const pins = SUPERMINI_PADS.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 8 ? i : 15 - i, i < 8 ? 0 : -6, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 16, size: artSize(id), pins: onHeaders(pins, [['H1', 8], ['H2', 8]]), bridges: power(pins) };
}
// an Arduino Nano ESP32 (#10123), the Nano's shape and places, its USB-C socket on the right: its header JP2 (D1, D0, RST, GND,
// D2…D12, numbered as its schematic V0.3 has it) along its bottom edge, JP1 (D13, 3V3, B0, A0…A7, VBUS, B1, GND, VIN) back along its top;
// each pin its GPIO, its name on the board NANO_ESP32_SILK's; VIN and RST not simulated
/** The Arduino Nano ESP32's pins' names on the board, by its part's (#10123). */
export const NANO_ESP32_SILK = { GPIO43: 'D1', GPIO44: 'D0', GPIO5: 'D2', GPIO6: 'D3', GPIO7: 'D4', GPIO8: 'D5', GPIO9: 'D6', GPIO10: 'D7', GPIO17: 'D8', GPIO18: 'D9', GPIO21: 'D10', GPIO38: 'D11', GPIO47: 'D12', GPIO48: 'D13',
  GPIO46: 'B0', GPIO1: 'A0', GPIO2: 'A1', GPIO3: 'A2', GPIO4: 'A3', GPIO11: 'A4', GPIO12: 'A5', GPIO13: 'A6', GPIO14: 'A7', '5V': 'VBUS', GPIO0: 'B1' };
function nanoEsp32() {
  const b = mcuBoard('nano-esp32'), V = { volts: b.vio };
  const names = ['GPIO43', 'GPIO44', 'RST', 'GND', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO17', 'GPIO18', 'GPIO21', 'GPIO38', 'GPIO47',
    'GPIO48', '3V3', 'GPIO46', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14', '5V', 'GPIO0', 'GND', 'VIN'];
  const pins = names.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < 15 ? i : 29 - i, i < 15 ? 0 : -6, mcuMore(b, s, V)));
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', dip: 30, size: artSize(b.id), pins: onHeaders(pins, [['JP2', 15], ['JP1', 15]]), bridges: power(pins) };
}
// a Raspberry Pi Pico (or Pico W, #5898; or Pico 2, #6644: the same pinout), seen from above, its micro-USB socket on the left: its pins 1–20 (GP0, GP1, GND,
// GP2…GP15) along its bottom edge, 21–40 (GP16…GP22, RUN, GP26…GP28, ADC_VREF, 3V3, 3V3_EN, GND, VSYS, VBUS) back along its
// top edge, 0.7 inch above (it straddles a breadboard's channel); VBUS its USB's 5 V, RUN, ADC_VREF, 3V3_EN and VSYS not
// simulated
const PICO_PINS = ['GP0', 'GP1', 'GND', 'GP2', 'GP3', 'GP4', 'GP5', 'GND', 'GP6', 'GP7', 'GP8', 'GP9', 'GND', 'GP10', 'GP11', 'GP12', 'GP13', 'GND', 'GP14', 'GP15',
  'GP16', 'GP17', 'GND', 'GP18', 'GP19', 'GP20', 'GP21', 'GND', 'GP22', 'RUN', 'GP26', 'GP27', 'GND', 'GP28', 'ADC_VREF', '3V3', '3V3_EN', 'GND', 'VSYS', 'VBUS'];
function pico(id) {
  const b = mcuBoard(id), V = { volts: b.vio };
  const pins = PICO_PINS.map((s, i) => (s === 'VBUS' ? pin(i + 1, s, 'vcc', 39 - i, -7, { supply: true, volts: 5 })
    : pin(i + 1, s, ...mcuPin(b, s), i < 20 ? i : 39 - i, i < 20 ? 0 : -7, mcuMore(b, s, V))));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'RP', dip: 40, size: artSize(id), pins, bridges: power(pins) };
}
// the STM32 boards (#6647). A Blue Pill seen from above, its micro-USB socket on the left: its two rows as its silkscreen
// names them (B12…, then 5V, G, 3.3 along its bottom edge; G, G, 3.3, R, B11… C13, VB along its top), here by their
// port pins (PB12); 3.3 and 5V power the breadboard, R (its NRST) and VB (VBAT) not connected
const BLUEPILL_BOTTOM = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'GND', '3V3'];
const BLUEPILL_TOP = ['GND', 'GND', '3V3', 'NRST', 'PB11', 'PB10', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'PC15', 'PC14', 'PC13', 'VBAT'];
// a Nucleo-64's morpho connectors (UM1724, its morpho connectors' table), each 2 x 19 seen from above, pin 1 at the top:
// CN7 by its left edge (its odd pins the outer column), CN10 by its right (its odd pins the inner column); a pin a
// port pin, a supply (3V3, 5V, GND) or one not connected here (VDD, E5V, BOOT0, IOREF, RESET, VIN, VBAT, AVDD, U5V…)
const CN7 = ['PC10', 'PC11', 'PC12', 'PD2', 'VDD', 'E5V', 'BOOT0', 'GND', 'NC', 'NC', 'NC', 'IOREF', 'PA13', 'RESET', 'PA14', '3V3', 'PA15', '5V', 'GND', 'GND',
  'PB7', 'GND', 'PC13', 'VIN', 'PC14', 'NC', 'PC15', 'PA0', 'PH0', 'PA1', 'PH1', 'PA4', 'VBAT', 'PB0', 'PC2', 'PC1', 'PC3', 'PC0'];
const CN10 = ['PC9', 'PC8', 'PB8', 'PC6', 'PB9', 'PC5', 'AVDD', 'U5V', 'GND', 'NC', 'PA5', 'PA12', 'PA6', 'PA11', 'PA7', 'PB12', 'PB6', 'NC', 'PC7', 'GND',
  'PA9', 'PB2', 'PA8', 'PB1', 'PB10', 'PB15', 'PB4', 'PB14', 'PB5', 'PB13', 'PB3', 'AGND', 'PA10', 'PC4', 'PA2', 'NC', 'PA3', 'NC'];
// an STM32 board's pin: its port pin's at 3.3 V; a supply's (3V3, 5V, GND, AGND a GND); else not connected
function stm32Pin(b, n, name, dx, dy) {
  if (name === '3V3' || name === '5V') return pin(n, name, 'vcc', dx, dy, { supply: true, volts: name === '5V' ? 5 : 3.3 });
  if (name === 'GND' || name === 'AGND') return pin(n, 'GND', 'gnd', dx, dy, { supply: true });
  return b.pins.includes(name) ? pin(n, name, 'board', dx, dy, { volts: b.vio }) : pin(n, name, 'nc', dx, dy);
}
function bluepill() {
  const b = mcuBoard('bluepill');
  const pins = [...BLUEPILL_BOTTOM.map((s, i) => stm32Pin(b, i + 1, s, i, 0)), ...BLUEPILL_TOP.map((s, i) => stm32Pin(b, 21 + i, s, i, -6))];
  return { type: 'bluepill', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'BP', size: artSize('bluepill'), pins, bridges: power(pins) };
}
// (#10122: the Black Pill's, WeAct Studio's board shape and schematic (V3.1): its USB-C socket on the left, its row P2 (B12…
// B9, 5V, G, 3V3) along its bottom edge, its row P1 (5V, G, 3V3, B10… C13, VB) along its top, each from its pin 1 on the left)
const BLACKPILL_P2 = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'GND', '3V3'];
const BLACKPILL_P1 = ['5V', 'GND', '3V3', 'PB10', 'PB2', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'NRST', 'PC15', 'PC14', 'PC13', 'VBAT'];
function blackpill() {
  const b = mcuBoard('blackpill');
  const pins = [...BLACKPILL_P2.map((s, i) => stm32Pin(b, i + 1, s, i, 0)), ...BLACKPILL_P1.map((s, i) => stm32Pin(b, 21 + i, s, i, -6))];
  return { type: 'blackpill', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'BK', size: artSize('blackpill'), pins: onHeaders(pins, [['P2', 20], ['P1', 20]]), bridges: power(pins) };
}
function nucleo(id, prefix) {
  const b = mcuBoard(id);
  // (PA2 and PA3, its ST-LINK's serial port, reach CN10 only by solder bridges open as shipped: UM1724 7.10, `unbridged`)
  const cn10 = (s) => (s === 'PA2' || s === 'PA3' ? { unbridged: 'CN10' } : {});
  const pins = [...CN7.map((s, i) => stm32Pin(b, i + 1, s, i % 2, i >> 1)), ...CN10.map((s, i) => ({ ...stm32Pin(b, 39 + i, s, 24 + (i % 2), i >> 1), ...cn10(s) }))];
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix, size: artSize(id), pins: onHeaders(pins, [['CN7', CN7.length], ['CN10', CN10.length]]), bridges: power(pins) };
}
// the MSP430 LaunchPads (#6648), seen from above, their eZ-FET at the top: their BoosterPack headers J1 (by the left edge,
// pins 1-10 top to bottom) and J2 (1.8 inch to its right, pin 20 at the top down to 11), and J3 beside J1's top (5V,
// GND); a pin a port pin at 3.3 V, a supply (3V3, 5V, GND) or one not simulated (TEST, RST)
const G2ET_HEADERS = { j1: ['3V3', 'P1_0', 'P1_1', 'P1_2', 'P1_3', 'P1_4', 'P1_5', 'P2_0', 'P2_1', 'P2_2'], j2: ['GND', 'P2_6', 'P2_7', 'TEST', 'RST', 'P1_7', 'P1_6', 'P2_5', 'P2_4', 'P2_3'] };
const FR2433_HEADERS = { j1: ['3V3', 'P1_0', 'P1_5', 'P1_4', 'P1_6', 'P1_7', 'P2_4', 'P2_7', 'P1_3', 'P1_2'], j2: ['GND', 'P1_1', 'P2_2', 'P3_2', 'RST', 'P2_6', 'P2_5', 'P3_1', 'P2_1', 'P2_0'] };
function launchpad(id, h) {
  const b = mcuBoard(id);
  const one = (n, name, dx, dy) => (name === '3V3' || name === '5V' ? pin(n, name, 'vcc', dx, dy, { supply: true, volts: name === '5V' ? 5 : 3.3 })
    : name === 'GND' ? pin(n, name, 'gnd', dx, dy, { supply: true }) : b.pins.includes(name) ? pin(n, name, 'board', dx, dy, { volts: b.vio }) : pin(n, name, 'nc', dx, dy));
  const pins = [...h.j1.map((s, i) => ({ ...one(i + 1, s, 0, i), conn: 'J1', no: i + 1 })), ...h.j2.map((s, i) => ({ ...one(20 - i, s, 18, i), conn: 'J2', no: 20 - i })),
    ...[one(21, '5V', 1, 0), one(22, 'GND', 1, 1)].map((p) => ({ ...p, conn: 'J3' }))];
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: id === 'msp-exp430g2et' ? 'LP' : 'LF', size: artSize(id), pins, bridges: power(pins) };
}
// a BBC micro:bit v2 (#6646), seen from the front: its edge connector's pins in their order, left to right, as an edge
// connector's breakout has them, 0.1 inch apart: P0, P1 and P2 its rings, 3V and GND its supply's (3V powers the
// breadboard); buttons A and B are P5 and P11, the display's columns P3, P4, P6, P7 and P10
const MICROBIT_EDGE = ['P3', 'P0', 'P4', 'P5', 'P6', 'P7', 'P1', 'P8', 'P9', 'P10', 'P11', 'P12', 'P2', 'P13', 'P14', 'P15', 'P16', '3V', 'P19', 'P20', 'GND'];
function microbit() {
  const b = mcuBoard('microbit-v2'), V = { volts: b.vio };
  const pins = MICROBIT_EDGE.map((s, i) => (s === '3V' ? pin(i + 1, s, 'vcc', i, 0, { supply: true, volts: 3.3 }) : pin(i + 1, s, ...mcuPin(b, s), i, 0, mcuMore(b, s, V))));
  return { type: 'microbit-v2', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'MB', size: artSize('microbit-v2'), pins, bridges: power(pins) };
}
// the Explorer 16/32 (#5484), its part whatever its module: core/explorer-boards.js (#5506)
const explorer = (id) => explorerPart(mcuBoard(id), { pin, mcuPin, mcuMore, onHeaders, power, artSize });
// the PICDEM 2 Plus of 2002 (#5506), seen from above: its ports' headers, one hole a pin of the device (RA, RB, RC and RD side
// by side, RE over RD), each named and numbered from 0 as its silkscreen has it (DS51275D, figure A-1: RA PORT to RE PORT),
// and the nearest +5V and GND holes of its prototype area, no connector's, which power the breadboard; their places the drawing's (web/js/emulator-picdem2plus.js PICDEM_HOLES)
function picdem() {
  const b = mcuBoard('picdem2plus'), at = { A: [0, 0], B: [1, 0], C: [2, 0], D: [3, 0], E: [3, -4] };
  const pins = b.pins.map((s, i) => { const [x, y] = at[s[1]]; return pin(i + 1, s, 'board', x, y + Number(s[2]), { volts: b.vio, conn: `${s.slice(0, 2)} PORT`, no: Number(s[2]) }); });
  pins.push(pin(34, '5V', 'vcc', 6, -8, { supply: true, volts: 5 }), pin(35, 'GND', 'gnd', 6, -2, { supply: true }));
  // (no shield: its buttons and display are its own, core/processor-shield.js)
  return { type: 'picdem2plus', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'PD', size: artSize('picdem2plus'), shield: false, pins, bridges: power(pins) };
}
// the PICDEM 4 of 2003 (#10068), seen from above: its prototype area's column J15, a hole for each of the device's pins (RB0
// to RB7, RA0 to RA7, its OSC2 RA6 and its OSC1 RA7) and the +5V and GND, which power the breadboard, numbered 1 to 18 from
// RB0 as its schematic has it (DS51337B, figure A-7); their places the drawing's (web/js/emulator-picdem4.js PICDEM4_HOLES)
function picdem4() {
  const b = mcuBoard('picdem4');
  const j15 = (row) => ({ conn: 'J15', no: row + 1 });
  const pins = b.pins.map((s, i) => { const row = Number(s[2]) + (s[1] === 'A' ? 8 : 0); return pin(i + 1, s, 'board', 0, row, { volts: b.vio, ...j15(row) }); });
  pins.push(pin(17, '5V', 'vcc', 0, 16, { supply: true, volts: 5, ...j15(16) }), pin(18, 'GND', 'gnd', 0, 17, { supply: true, ...j15(17) }));
  return { type: 'picdem4', title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'PD', size: artSize('picdem4'), shield: false, pins, bridges: power(pins) };
}
// the board's pin a header's SCL or SDA is (an Uno's A5 and A4, a Mega 2560's D21 and D20, a Leonardo's D3 and D2), from its row: its Wire's,
// or its `headerI2c` when no I²C of its is simulated (an Uno R4's); none named, none: such a pin not simulated
const headerI2c = (b, name) => (name === 'SCL' || name === 'SDA' ? (b.i2cs?.Wire ?? b.headerI2c)?.[name.toLowerCase()] : null);
// a microcontroller's pin: its direction (a board's pin; a supply's terminal; one not simulated) and what it is
function mcuPin(b, name) {
  if (name === '5V' || name === '3V3' || name === 'VCC') return ['vcc'];   // (VCC: a Pro Mini's and a Pro Micro's, its own voltage)
  if (name === 'GND') return ['gnd'];
  return [b.pins.includes(name) || headerI2c(b, name) ? 'board' : 'nc'];
}
function mcuMore(b, name, V) {
  if (name === 'VCC') return { supply: true, volts: b.vio };
  if (name === '5V' || name === '3V3' || name === 'GND') return { supply: true, ...(name === 'GND' ? {} : { volts: name === '5V' ? 5 : 3.3 }) };
  const as = headerI2c(b, name);
  if (as) return { ...V, as };
  if (!b.pins.includes(name)) return {};
  return { ...V, ...(b.inputOnly?.includes(name) ? { inputOnly: true } : {}) };
}

// the LOLIN D1 mini V4.0.0 (#10123), its USB on the left: its two rows of 8 holes, 0.9 inch apart, from its 5V, then back
// along the other from its RST; its RST not simulated
const D1_MINI_PADS = ['5V', 'GND', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'GPIO3', 'GPIO1', 'RST', 'A0', 'GPIO16', 'GPIO14', 'GPIO12', 'GPIO13', 'GPIO15', '3V3'];
// the NodeMCU DevKit v1.0 (#10123), its USB on the left: its row from its 3V3 to its D0, then back from its A0 to its Vin (its pin map)
const NODEMCU_PADS = ['3V3', 'GND', 'GPIO1', 'GPIO3', 'GPIO15', 'GPIO13', 'GPIO12', 'GPIO14', 'GND', '3V3', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'GPIO16',
  'A0', 'RSV', 'RSV', 'SD3', 'SD2', 'SD1', 'CMD', 'SD0', 'CLK', 'GND', '3V3', 'EN', 'RST', 'GND', '5V'];
// (an ESP8266's board `id`: its pads in two rows of the same number, 0.9 inch apart)
function esp8266(id, pads) {
  const n = pads.length / 2, b = mcuBoard(id), V = { volts: b.vio };
  const pins = pads.map((s, i) => pin(i + 1, s, ...mcuPin(b, s), i < n ? i : 2 * n - 1 - i, i < n ? 0 : -9, mcuMore(b, s, V)));
  return { type: id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'E', size: artSize(id), pins, bridges: power(pins) };
}

/** The processor boards as a circuit's parts, in core/circuit-boards.js BOARD_PARTS' order: the Arduinos, the ESP32s, the Picos
 *  (#5898), the micro:bit, the STM32 boards, the MSP430 LaunchPads, the Explorer 16/32 (#5484) and the PICDEMs. */
export const MCU_BOARD_PARTS = [uno(), nano(), proMini('arduino-pro-mini'), proMini('arduino-pro-mini-3v3'), mega(), leonardo(), proMicro('pro-micro'), proMicro('pro-micro-3v3'), nano33(), uno('uno-r4-minima'), uno('uno-r4-wifi'), esp32(), devkitV1(), esp32Devkit('esp32-c3-devkitm'), esp32Devkit('esp32-s3-devkitc'), xiao('xiao-esp32c3'), xiao('xiao-esp32s3'), supermini(), nanoEsp32(), esp8266('d1-mini', D1_MINI_PADS), esp8266('nodemcu-v1', NODEMCU_PADS), pico('pico'), pico('pico-w'), pico('pico2'), pico('pico2-w'), microbit(), bluepill(), blackpill(), nucleo('nucleo-f401re', 'NU'), nucleo('nucleo-f446re', 'NF'), launchpad('msp-exp430g2et', G2ET_HEADERS), launchpad('msp-exp430fr2433', FR2433_HEADERS), explorer('explorer-1632'), explorer('explorer-1632-dspic33'), explorer('explorer-1632-pic32'), picdem(), picdem4()];
