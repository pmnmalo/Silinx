// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Show inside's microcontroller boards (#8225, core/board-chip-mcu.js): each one's chip and its fixed wiring, against the
// boards' pin maps written out here from their schematics (an independent reference): each header pin of the board's its
// one chip's pin, the board's own parts' wires, every point on the drawing, no wire across the chip's body nor off the
// board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_CHIP, MCU_LANES, hasMcuChip, mcuWiring, mcuPoints, mcuInsideData, mcuInsideLines } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { BOARD_ART, EXPLORER_NC } from '../core/circuit-boards.js';
import { PIM_PINS } from '../packages/silinx-pic24/src/explorer1632-pins.js';
import { routeWires, turnPoint, turnedBox } from '../core/board-chip-route.js';
import { mcuBoard } from '../core/bench-doc.js';

// the Arduino Uno R3's and Nano's schematics: each ATmega328P port pin's Arduino pin
const ARDUINO = { PD0: 'D0', PD1: 'D1', PD2: 'D2', PD3: 'D3', PD4: 'D4', PD5: 'D5', PD6: 'D6', PD7: 'D7', PB0: 'D8', PB1: 'D9',
  PB2: 'D10', PB3: 'D11', PB4: 'D12', PB5: 'D13', PC0: 'A0', PC1: 'A1', PC2: 'A2', PC3: 'A3', PC4: 'A4', PC5: 'A5' };
// (the ATmega328P datasheet's TQFP-32 pins by number)
const TQFP32 = { 1: 'PD3', 3: 'GND', 4: 'VCC', 7: 'PB6', 12: 'PB0', 17: 'PB5', 19: 'ADC6', 22: 'ADC7', 23: 'PC0', 29: 'PC6', 30: 'PD0', 32: 'PD2' };

test('#8225 the Arduinos: each of the board\'s pins its one chip\'s pin, as their schematics; its own parts\' wires', () => {
  for (const id of ['arduino-uno', 'arduino-nano']) {
    const d = partDef(id), w = mcuWiring(d);
    assert.ok(hasMcuChip(d), id);
    const to = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
    for (const [pin, name] of Object.entries(ARDUINO)) assert.ok(to(pin).includes(name), `${id}: ${pin} → ${name}`);
    // (each of the board's program pins one wire's, one chip's pin's)
    for (const p of mcuBoard(id).pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, `${id}: ${p}`);
    assert.deepEqual(to('PB5'), ['D13', 'L'], id);
    assert.deepEqual(to('PB6'), ['XTAL1'], id);
  }
  const uno = mcuWiring(partDef('arduino-uno')), nano = mcuWiring(partDef('arduino-nano'));
  assert.deepEqual([uno.chip, uno.wires.length, uno.pins.length], [{ device: 'ATMEGA328P', package: 'PDIP28' }, 33, 28]);
  assert.deepEqual([nano.chip, nano.wires.length, nano.pins.length], [{ device: 'ATMEGA328P', package: 'TQFP32' }, 31, 32]);
  // (the Uno's: its USB serial chip on D0 and D1, its reset; A4 and A5 its SDA and SCL too)
  const on = (w, pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
  assert.deepEqual([on(uno, 'PD0'), on(uno, 'PD1'), on(uno, 'PC6'), on(uno, 'PC4'), on(uno, 'PC5')], [['D0', '16U2 TX'], ['D1', '16U2 RX'], ['RESET', 'RESET button'], ['A4', 'SDA'], ['A5', 'SCL']]);
  // (the Nano's: its A6 and A7 the TQFP's ADC6 and ADC7; its TQFP's pins by number)
  assert.deepEqual([on(nano, 'ADC6'), on(nano, 'ADC7'), on(nano, 'PC6')], [['A6'], ['A7'], ['RST', 'RST button']]);
  for (const [n, name] of Object.entries(TQFP32)) assert.equal(nano.pins[n - 1][0], name, `TQFP-32 pin ${n}`);
  // (the supply's wires red, the parts' by their kind)
  assert.deepEqual(uno.wires.filter((x) => x.dir === 'pwr').map((x) => `${x.pin} ${x.name}`), ['VCC 5V', 'GND GND', 'AVCC 5V', 'AREF AREF']);
  assert.equal(uno.wires.find((x) => x.name === 'L').dir, 'out');
  assert.equal(mcuWiring(partDef('fpga-basys2')), null);
});

// the ESP32 modules' datasheets' pin tables (Espressif's: pin number → name), some of each
const MODULES = {
  'esp32-devkitc': { 1: 'GND', 3: 'EN', 4: 'SENSOR_VP', 5: 'SENSOR_VN', 14: 'IO12', 15: 'GND', 17: 'SD2', 20: 'CLK', 24: 'IO2', 25: 'IO0', 32: 'NC', 34: 'RXD0', 35: 'TXD0', 38: 'GND' },
  'esp32-s3-devkitc': { 1: 'GND', 3: 'EN', 8: 'IO15', 12: 'IO8', 14: 'IO20', 15: 'IO3', 16: 'IO46', 26: 'IO45', 27: 'IO0', 36: 'RXD0', 37: 'TXD0', 39: 'IO1', 40: 'GND' },
  'esp32-c3-devkitm': { 3: '3V3', 5: 'IO2', 8: 'EN', 12: 'IO0', 16: 'IO10', 18: 'IO4', 23: 'IO9', 26: 'IO18', 30: 'RXD0', 31: 'TXD0', 36: 'GND', 48: 'GND' },
};

test('#8225 the ESP32 boards: each module\'s pins its datasheet\'s, each of the board\'s pins one module pin\'s, its own parts\' wires', () => {
  for (const [id, table] of Object.entries(MODULES)) {
    const d = partDef(id), w = mcuWiring(d);
    for (const [n, name] of Object.entries(table)) assert.equal(w.pins[n - 1][0], name, `${id}: pin ${n}`);
    for (const p of mcuBoard(id).pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, `${id}: ${p}`);
  }
  const parts = (id) => mcuWiring(partDef(id)).wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`);
  assert.deepEqual(parts('esp32-devkitc'), ['3V3 LDO', 'EN EN button', 'IO0 BOOT button', 'RXD0 CP2102 TX', 'TXD0 CP2102 RX']);
  assert.deepEqual(parts('esp32-c3-devkitm'), ['3V3 LDO', 'EN RST button', 'IO8 RGB', 'IO9 BOOT button', 'RXD0 USB-UART TX', 'TXD0 USB-UART RX']);
  assert.deepEqual(parts('esp32-s3-devkitc'), ['3V3 LDO', 'EN RST button', 'IO19 USB D-', 'IO20 USB D+', 'IO0 BOOT button', 'IO38 RGB', 'RXD0 USB-UART TX', 'TXD0 USB-UART RX']);
  // (a module's pin its board's: the DevKitC's SENSOR_VP GPIO36, RXD0 GPIO3; the S3's RXD0 GPIO44, EN its RST)
  const to = (id, pin) => mcuWiring(partDef(id)).wires.filter((x) => x.pin === pin && x.header).map((x) => x.name);
  assert.deepEqual([to('esp32-devkitc', 'SENSOR_VP'), to('esp32-devkitc', 'RXD0'), to('esp32-s3-devkitc', 'RXD0'), to('esp32-s3-devkitc', 'EN'), to('esp32-c3-devkitm', 'TXD0')],
    [['GPIO36'], ['GPIO3'], ['GPIO44'], ['RST'], ['GPIO21']]);
  assert.deepEqual(mcuWiring(partDef('esp32-devkitc')).chip, { device: 'ESP32-WROOM-32', package: 'module' });
});

// the RP2040 datasheet's QFN-56 pins by number
const RP2040 = { 1: 'IOVDD', 2: 'GPIO0', 18: 'GPIO15', 20: 'XIN', 24: 'SWCLK', 26: 'RUN', 27: 'GPIO16', 37: 'GPIO25', 38: 'GPIO26_ADC0', 46: 'USB_DM', 52: 'QSPI_SCLK', 56: 'QSPI_SS' };

test('#8225 the Picos: the RP2040\'s pins its datasheet\'s, each header pin of the board one GPIO\'s, its own parts\' wires', () => {
  for (const id of ['pico', 'pico-w']) {
    const d = partDef(id), w = mcuWiring(d), header = new Set(d.pins.map((q) => q.name));
    assert.deepEqual([w.chip, w.pins.length], [{ device: 'RP2040', package: 'QFN56' }, 56], id);
    for (const [n, name] of Object.entries(RP2040)) assert.equal(w.pins[n - 1][0], name, `${id}: pin ${n}`);
    for (const p of mcuBoard(id).pins.filter((x) => header.has(x))) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [`GPIO${p.slice(2)}${+p.slice(2) >= 26 ? `_ADC${p.slice(2) - 26}` : ''}`], `${id}: ${p}`);
  }
  const parts = (id) => mcuWiring(partDef(id)).wires.filter((x) => !x.header && !/^FLASH/.test(x.name)).map((x) => `${x.pin} ${x.name}`);
  assert.deepEqual(parts('pico'), ['XIN XTAL1', 'XOUT XTAL2', 'SWCLK SWCLK', 'SWD SWDIO', 'GPIO23 SMPS PS', 'GPIO25 LED', 'USB_DM USB D-', 'USB_DP USB D+', 'QSPI_SS BOOTSEL']);
  assert.deepEqual(parts('pico-w'), ['XIN XTAL1', 'XOUT XTAL2', 'SWCLK SWCLK', 'SWD SWDIO', 'GPIO23 WL_ON', 'GPIO24 WL D', 'GPIO25 WL CS', 'GPIO29_ADC3 WL CLK', 'USB_DM USB D-', 'USB_DP USB D+', 'QSPI_SS BOOTSEL']);
  // (its flash on its QSPI pins; its GP24 and GP29 VBUS's and VSYS's senses, a Pico's)
  assert.equal(mcuWiring(partDef('pico')).wires.filter((x) => /^FLASH/.test(x.name)).length, 6);
  assert.deepEqual(mcuWiring(partDef('pico')).wires.filter((x) => ['GPIO24', 'GPIO29_ADC3'].includes(x.pin)).map((x) => x.name), ['VBUS', 'VSYS']);
  // (its regulator's input, VREG_VIN, the 3V3's, as the Pico's and the Pico W's schematics have it, not the VSYS's)
  for (const id of ['pico', 'pico-w']) assert.deepEqual(mcuWiring(partDef(id)).wires.filter((x) => x.pin === 'VREG_VIN').map((x) => x.name), ['3V3'], id);
});

// the RP2350 datasheet's QFN-60 pins by number (the RP2350A's, its figure 2; its DVDD pin 23 its text's too)
const RP2350A = { 1: 'IOVDD', 2: 'GPIO0', 6: 'DVDD', 15: 'GPIO11', 16: 'GPIO12', 21: 'XIN', 23: 'DVDD', 25: 'SWDIO', 26: 'RUN', 27: 'GPIO16', 31: 'GPIO19',
  37: 'GPIO25', 40: 'GPIO26_ADC0', 43: 'GPIO29_ADC3', 46: 'VREG_AVDD', 48: 'VREG_LX', 51: 'USB_DM', 56: 'QSPI_SCLK', 60: 'QSPI_SS' };

test('#8225 the Pico 2s: the RP2350A\'s pins its datasheet\'s, each header pin of the board one GPIO\'s, its own parts\' wires', () => {
  for (const id of ['pico2', 'pico2-w']) {
    const d = partDef(id), w = mcuWiring(d), header = new Set(d.pins.map((q) => q.name)), names = w.pins.map((q) => q[0]);
    assert.deepEqual([w.chip, w.pins.length], [{ device: 'RP2350A', package: 'QFN60' }, 60], id);
    for (const [n, name] of Object.entries(RP2350A)) assert.equal(names[n - 1], name, `${id}: pin ${n}`);
    // (its 30 GPIOs, each once; its four ADC inputs GPIO26 to GPIO29)
    assert.deepEqual(names.filter((n) => /^GPIO/.test(n)).map((n) => +/\d+/.exec(n)[0]).sort((a, b) => a - b), [...Array(30).keys()], id);
    assert.deepEqual(names.filter((n) => /_ADC/.test(n)), ['GPIO26_ADC0', 'GPIO27_ADC1', 'GPIO28_ADC2', 'GPIO29_ADC3'], id);
    for (const p of mcuBoard(id).pins.filter((x) => header.has(x))) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [`GPIO${p.slice(2)}${+p.slice(2) >= 26 ? `_ADC${p.slice(2) - 26}` : ''}`], `${id}: ${p}`);
    // (its supplies the 3V3's: its I/O's, its regulator's input, its OTP's, its flash's; its regulator's ground the GND)
    assert.deepEqual([...new Set(w.wires.filter((x) => x.name === '3V3').map((x) => x.pin))].sort(), ['IOVDD', 'QSPI_IOVDD', 'USB_OTP_VDD', 'VREG_AVDD', 'VREG_VIN'], id);
    assert.deepEqual(w.wires.filter((x) => x.name === 'GND').map((x) => x.pin), ['VREG_PGND'], id);
  }
  const parts = (id) => mcuWiring(partDef(id)).wires.filter((x) => !x.header && !/^FLASH/.test(x.name)).map((x) => `${x.pin} ${x.name}`);
  assert.deepEqual(parts('pico2'), ['XIN XTAL1', 'XOUT XTAL2', 'SWCLK SWCLK', 'SWDIO SWDIO', 'GPIO23 SMPS PS', 'GPIO25 LED', 'USB_DM USB D-', 'USB_DP USB D+', 'QSPI_SS BOOTSEL']);
  assert.deepEqual(parts('pico2-w'), ['XIN XTAL1', 'XOUT XTAL2', 'SWCLK SWCLK', 'SWDIO SWDIO', 'GPIO23 WL_ON', 'GPIO24 WL D', 'GPIO25 WL CS', 'GPIO29_ADC3 WL CLK', 'USB_DM USB D-', 'USB_DP USB D+', 'QSPI_SS BOOTSEL']);
  assert.equal(mcuWiring(partDef('pico2')).wires.filter((x) => /^FLASH/.test(x.name)).length, 6);
});

// the STM32 datasheets' pin tables (ST's: the STM32F401RE's LQFP-64, the STM32F103C8's LQFP-48), some of each
const STM32 = {
  'nucleo-f401re': ['STM32F401RE', 'LQFP64', { 1: 'VBAT', 2: 'PC13', 5: 'PH0', 7: 'NRST', 14: 'PA0', 21: 'PA5', 29: 'PB10', 30: 'VCAP1', 46: 'PA13', 49: 'PA14', 54: 'PD2', 55: 'PB3', 60: 'BOOT0', 64: 'VDD' }],
  bluepill: ['STM32F103C8', 'LQFP48', { 1: 'VBAT', 2: 'PC13', 5: 'PD0', 7: 'NRST', 10: 'PA0', 20: 'PB2', 22: 'PB11', 34: 'PA13', 37: 'PA14', 39: 'PB3', 44: 'BOOT0', 48: 'VDD' }],
};

test('#8225 the STM32 boards: the chip\'s pins its datasheet\'s, each port pin of the board its own, its own parts\' wires', () => {
  for (const [id, [device, pkg, table]] of Object.entries(STM32)) {
    const d = partDef(id), w = mcuWiring(d);
    assert.deepEqual(w.chip, { device, package: pkg }, id);
    for (const [n, name] of Object.entries(table)) assert.equal(w.pins[n - 1][0], name, `${id}: pin ${n}`);
    for (const p of mcuBoard(id).pins) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [p], `${id}: ${p}`);
  }
  const parts = (id) => mcuWiring(partDef(id)).wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`);
  assert.deepEqual(parts('nucleo-f401re'), ['PC13 B1', 'PC14 X2 IN', 'PC15 X2 OUT', 'NRST B2', 'PA2 ST-LINK RX', 'PA3 ST-LINK TX', 'PA5 LD2', 'PA13 ST-LINK SWDIO', 'PA14 ST-LINK SWCLK']);
  assert.deepEqual(parts('bluepill'), ['PC13 LED', 'PD0 XTAL IN', 'PD1 XTAL OUT', 'NRST RESET button', 'PB2 BOOT1 jumper', 'PA11 USB D-', 'PA12 USB D+', 'PA13 SWD IO', 'PA14 SWD CLK', 'BOOT0 BOOT0 jumper']);
  // (their supply and reset the board's names)
  const to = (id, pin) => mcuWiring(partDef(id)).wires.filter((x) => x.pin === pin && x.header).map((x) => x.name);
  assert.deepEqual([to('nucleo-f401re', 'NRST'), to('nucleo-f401re', 'VDDA'), to('bluepill', 'VDD'), to('bluepill', 'VSS')], [['RESET'], ['AVDD'], ['3V3'], ['GND']]);
});

// TI's datasheets' pin tables (the MSP430G2553's PDIP-20, the MSP430FR2433's VQFN-24), some of each
const MSP430 = {
  'msp-exp430g2et': ['MSP430G2553', 'PDIP20', { 1: 'DVCC', 2: 'P1.0', 8: 'P2.0', 14: 'P1.6', 16: 'RST', 17: 'TEST', 18: 'P2.7', 19: 'P2.6', 20: 'DVSS' }],
  'msp-exp430fr2433': ['MSP430FR2433', 'VQFN24', { 1: 'RST', 2: 'TEST', 3: 'P1.4', 7: 'P1.0', 12: 'P3.0', 18: 'DVSS', 19: 'P2.7', 22: 'P2.1', 23: 'DVSS', 24: 'DVCC' }],
};

test('#8225 the MSP430 LaunchPads: the chip\'s pins its datasheet\'s, each port pin of the board its own, its own parts\' wires', () => {
  for (const [id, [device, pkg, table]] of Object.entries(MSP430)) {
    const d = partDef(id), w = mcuWiring(d);
    assert.deepEqual(w.chip, { device, package: pkg }, id);
    for (const [n, name] of Object.entries(table)) assert.equal(w.pins[n - 1][0], name, `${id}: pin ${n}`);
    for (const p of mcuBoard(id).pins.filter((x) => /^P\d_\d$/.test(x))) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [p.replace('_', '.')], `${id}: ${p}`);
  }
  const parts = (id) => mcuWiring(partDef(id)).wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`);
  assert.deepEqual(parts('msp-exp430g2et'), ['P1.0 D1', 'P1.1 J101 RXD', 'P1.2 J101 TXD', 'P1.3 S1', 'P2.1 D3 red', 'P2.3 D3 green', 'P2.5 D3 blue', 'P1.6 D2',
    'RST Reset', 'RST J101 SBWTDIO', 'TEST J101 SBWTCK', 'P2.7 Y1 XOUT', 'P2.6 Y1 XIN']);
  assert.deepEqual(parts('msp-exp430fr2433'), ['RST Reset', 'RST J101 SBWTDIO', 'TEST J101 SBWTCK', 'P1.4 J101 TXD', 'P1.5 J101 RXD', 'P1.0 LED1', 'P1.1 LED2',
    'P2.3 S1', 'P2.7 S2', 'P2.0 Q1 XOUT', 'P2.1 Q1 XIN']);
});

// Microchip's datasheet's TQFP-100 (DS30010074, table 5: the PIC24FJxxxGB610's), some of its pins
const GB610 = { 1: 'RG15', 2: 'VDD', 13: 'MCLR', 17: 'RA0', 24: 'RB1', 25: 'RB0', 30: 'AVDD', 55: 'VUSB3V3', 63: 'RC12', 85: 'VCAP', 86: 'N/C', 92: 'RA7', 100: 'RE4' };

test('#8225 the Explorer 16/32: the PIC24\'s pins its datasheet\'s, each pin of its I/O headers the PIM\'s device pin\'s, its own parts\' wires', () => {
  const d = partDef('explorer-1632'), w = mcuWiring(d);
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'PIC24FJ1024GB610', package: 'TQFP100' }, 100]);
  for (const [n, name] of Object.entries(GB610)) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  // (each header pin P<n> the PIM's pin n: the device pin PIM_PINS puts on it, none on those not connected)
  for (const q of d.pins.filter((x) => /^P\d+$/.test(x.name))) {
    const n = q.name.slice(1), want = EXPLORER_NC.has(q.name) || !PIM_PINS[n] ? (n === '13' ? ['MCLR'] : []) : [PIM_PINS[n]];
    assert.deepEqual(w.wires.filter((x) => x.name === q.name).map((x) => x.pin), want, q.name);
  }
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['RE5 LCD DB5', 'RE6 LCD DB6', 'RE7 LCD DB7', 'RG6 U5 SCK', 'RG7 U5 SO', 'RG8 U5 SI',
    'MCLR MCLR', 'RA0 D3', 'RB5 R6', 'RB4 U4', 'RA1 D4', 'RB15 LCD RS', 'RF4 U10 TX', 'RF5 U10 RX', 'RA2 D5', 'RA3 D6', 'RA4 D7', 'RA5 D8', 'RC12 Y3 OSCI',
    'RC15 Y3 OSCO', 'RD13 S4', 'RD4 LCD E', 'RD5 LCD R/W', 'RD6 S3', 'RD7 S6', 'RG0 J27 CS', 'RA6 D9', 'RA7 D10', 'RA7 S5', 'RE0 LCD DB0', 'RE1 LCD DB1',
    'RE2 LCD DB2', 'RE3 LCD DB3', 'RE4 LCD DB4']);
  // (its supplies the PIM's)
  assert.deepEqual([...new Set(w.wires.filter((x) => ['VDD', 'AVDD', 'VSS', 'AVSS'].includes(x.pin)).map((x) => `${x.pin} ${x.name}`))], ['VDD VDD_PIM', 'VSS GND', 'AVDD VDD_PIM', 'AVSS GND']);
});

test('#8225 each microcontroller board drawn with its chip: its chip and its points on its drawing, no wire across the chip', () => {
  for (const [id, c] of Object.entries(MCU_CHIP)) {
    const d = partDef(id), w = mcuWiring(d), a = BOARD_ART[id], b = c.chip, r = turnedBox(b), at = mcuPoints(d, w);
    // (a point as its chip not turned has it: a Pro Mini's is turned, #10121)
    const back = (q) => (b.rot ? turnPoint({ ...b, rot: -b.rot }, q) : q), near = (x, y) => Math.abs(x - y) < 1e-9;
    const inArt = (x, y) => x >= 0 && y >= 0 && x <= a.w && y <= a.h;
    assert.ok(inArt(r.x, r.y) && inArt(r.x + r.w, r.y + r.h), `${id}: its chip on its drawing`);
    at.forEach((p, n) => assert.ok(Number.isFinite(p.x) && inArt(p.x, p.y), `${id}: ${w.wires[n].name}'s point on its drawing`));
    // (its pins on its body's edges)
    for (const [name, q] of w.pins) { const [x, y] = back(q); assert.ok(near(x, b.x) || near(x, b.x + b.w) || near(y, b.y) || near(y, b.y + b.h), `${id}: ${name} on an edge`); }
    const paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: at[n] })), MCU_LANES);
    const inside = (px, py) => { const [x, y] = back([px, py]); return x > b.x + 0.5 && x < b.x + b.w - 0.5 && y > b.y + 0.5 && y < b.y + b.h - 0.5; };
    paths.forEach((p, n) => {
      assert.ok(p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]), `${id}: ${w.wires[n].pin}'s wire horizontal and vertical`);
      assert.ok(p.every(([x, y]) => inArt(x, y)), `${id}: ${w.wires[n].pin} → ${w.wires[n].name} on the board`);
      for (let i = 1; i < p.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) {
        assert.ok(!inside(p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t), `${id}: ${w.wires[n].pin} → ${w.wires[n].name} across the chip`);
      }
    });
  }
});

test('#8225 a circuit\'s microcontroller boards: their wiring, a line each', () => {
  const m = { parts: [{ id: 'A1', type: 'arduino-nano', label: 'nano' }, { id: 'B1', type: 'fpga-basys2' }] };
  assert.deepEqual(Object.keys(mcuInsideData(m)), ['A1']);
  const [line, ...rest] = mcuInsideLines(m);
  assert.deepEqual(rest, []);
  assert.match(line, /^Inside nano \(Arduino Nano\): ATMEGA328P TQFP32, its pins wired by the board: PD3 → D3; PD4 → D4; GND → GND; VCC → 5V; /);
  assert.match(line, /; PC6 → RST, RST button; PD0 → D0; PD1 → D1; PD2 → D2$/);
  assert.deepEqual(mcuInsideLines({ parts: [] }), []);
});
