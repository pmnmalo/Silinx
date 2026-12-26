// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The AVR chips the bench runs (#10121), as their engine needs them (core/bench-sim-avr.js, over avr8js): each one's
// memories, its return address, the port pins its peripherals are on, the avr8js configuration of each; and the boards
// they are on: each header pin's own port pin. What a chip adds goes here, not in the engine: a chip's datasheet and its
// avr-libc header, a board's schematic and its Arduino variant (pins_arduino.h).
//
// A port pin is named as the datasheet names it ('PB5'), a pin with an ADC channel and no port 'ADC6'. Data, no avr8js:
// its configurations by their names. Isomorphic ES module, no DOM.

/** Optiboot's cycles from the reset to the program's start, the reset not the RESET pin's (which makes it wait for an
 *  upload): counted on Arduino's own optiboot_atmega328.hex. */
export const BOOT_CYCLES = 26;

/** The Arduino Mega 2560's bootloader's (stk500v2), counted the same way on Arduino's own stk500boot_v2_mega2560.hex: it
 *  waits for an upload at every reset, 0.84 s. */
const MEGA_BOOT_CYCLES = 13421797;

/** The Arduino Leonardo's (Caterina), counted on Arduino's own Caterina-Leonardo.hex: after a watchdog's reset it starts
 *  the program with no wait for an upload. */
const CATERINA_CYCLES = 1744;

// ---- the ATmega2560's peripherals (its data sheet, DS40002211A, and avr-libc's iomxx0_1.h)
// a 16-bit timer: its registers from TCCRnA on, its vectors from its capture's on, its pins
const timer16 = (n, base, vector, [A, B, C], clk, icp) => ({
  n, config: 'timer1Config', icp, pins: { A, B, C, clk },
  at: { TCCRA: base, TCCRB: base + 1, TCCRC: base + 2, TCNT: base + 4, ICR: base + 6, OCRA: base + 8, OCRB: base + 10, OCRC: base + 12, TIMSK: 0x6e + n, TIFR: 0x35 + n,
    captureInterrupt: vector, compAInterrupt: vector + 2, compBInterrupt: vector + 4, compCInterrupt: vector + 6, ovfInterrupt: vector + 8, OCFC: 0x08, OCIEC: 0x08 },
});
const usart = (base, vector, rxd, txd) => ({ config: 'usart0Config', rxd, txd,
  at: { UCSRA: base, UCSRB: base + 1, UCSRC: base + 2, UBRRL: base + 4, UBRRH: base + 5, UDR: base + 6, rxCompleteInterrupt: vector, dataRegisterEmptyInterrupt: vector + 2, txCompleteInterrupt: vector + 4 } });
// INTn, whose vector is its number's (2n + 2); PCINTn's group of eight, on the bits of a port `mask` has, `offset` up
const int = (index) => ({ EICR: index < 4 ? 0x69 : 0x6a, EIMSK: 0x3d, EIFR: 0x3c, index, iscOffset: 2 * (index % 4), interrupt: 2 * index + 2 });
const pcint = (group, mask = 0xff, offset = 0) => ({ PCIE: group, PCICR: 0x68, PCIFR: 0x3b, PCMSK: 0x6b + group, pinChangeInterrupt: 0x12 + 2 * group, mask, offset });
const NO = null;
// the ADC's inputs by MUX5:0 (Table 26-4), as avr8js has them: a channel (type 0), two and their gain (1), a voltage (2)
function mega2560Mux() {
  const mux = { 30: { type: 2, voltage: 1.1 }, 31: { type: 2, voltage: 0 } };
  for (const [at, ch] of [[0, 0], [32, 8]]) {
    for (let i = 0; i < 8; i++) {
      mux[at + i] = { type: 0, channel: ch + i };
      const pair = ch + 2 * (i >> 2);
      mux[at + 8 + i] = { type: 1, positiveChannel: pair + (i & 1), negativeChannel: pair, gain: i & 2 ? 200 : 10 };
      mux[at + 16 + i] = { type: 1, positiveChannel: ch + i, negativeChannel: ch + 1, gain: 1 };
      if (i < 6) mux[at + 24 + i] = { type: 1, positiveChannel: ch + i, negativeChannel: ch + 2, gain: 1 };
    }
  }
  return mux;
}

// ---- the ATmega32U4's (its data sheet, Atmel-7766J, and avr-libc's iom32u4.h): the ADC's inputs by MUX5:0 (Table 24-4)
function mega32u4Mux() {
  const mux = { 30: { type: 2, voltage: 1.1 }, 31: { type: 2, voltage: 0 }, 39: { type: 3 } };
  const pair = (at, positiveChannel, negativeChannel, gain) => { mux[at] = { type: 1, positiveChannel, negativeChannel, gain }; };
  for (const ch of [0, 1, 4, 5, 6, 7]) mux[ch] = { type: 0, channel: ch };
  for (let i = 0; i < 6; i++) mux[32 + i] = { type: 0, channel: 8 + i };
  pair(9, 1, 0, 10); pair(11, 1, 0, 200); pair(38, 1, 0, 40); pair(16, 0, 1, 1);
  for (let i = 4; i < 8; i++) {
    pair(16 + i, i, 1, 1);
    [10, 40, 200].forEach((gain, k) => { pair(36 + 8 * k + i, i, 0, gain); pair(40 + 8 * k + i, i, 1, gain); });
  }
  return mux;
}

/**
 * The chips, by avr-gcc's name (-mmcu). A peripheral's `config` is avr8js's, the ATmega328P's; `at` what the chip's has
 * otherwise (its addresses, its vectors), `pins` a timer's outputs' and clock's pins when they are not the ATmega328P's:
 *   flash, ram, eeprom   their sizes (bytes); ramStart: the RAM's first address, the I/O registers before it;
 *   retBytes             a return address's bytes on the stack (2: a 16-bit program counter's);
 *   ports                its ports' letters; portAt: a port's interrupts when they are not the ATmega328P's (avr8js's
 *                        `pinChange` and `externalInterrupts`, one per bit);
 *   timers               { config, icp, n }: avr8js's configuration, its input capture's pin, its number (its config's when none); asyncTimer: the one that may
 *                        have a crystal of its own and runs in power-save (its index; none: null);
 *   usarts               { config, rxd, txd }, as its board's Serial, Serial1…;
 *   spi, twi, adc        { config } and their pins; adc's `pins`: channel 0's, 1's…;
 *   extInts              the INTn whose edges its I/O clock samples, so do not wake it from a deep sleep: their name,
 *                        their vector's word address, their ISCn0 bit in their EICRx, their pin; wakes: what does;
 *   mux5                 the bit of ADCSRB that is the ADC's MUX5, when it is not avr8js's (bit 3);
 *   timer4, pll, usb     an ATmega32U4's own: core/bench-sim-avr-timer4.js, core/bench-sim-avr-usb.js;
 *   wdt                  its watchdog interrupt's vector (a word address).
 */
export const AVR_CHIPS = {
  atmega328p: {
    name: 'ATmega328P', flash: 32768, ram: 2048, ramStart: 0x100, eeprom: 1024, retBytes: 2,
    ports: ['B', 'C', 'D'],
    timers: [{ config: 'timer0Config' }, { config: 'timer1Config', icp: 'PB0' }, { config: 'timer2Config' }], asyncTimer: 2,
    usarts: [{ config: 'usart0Config', rxd: 'PD0', txd: 'PD1' }],
    spi: { config: 'spiConfig', sck: 'PB5', mosi: 'PB3', miso: 'PB4' },
    twi: { config: 'twiConfig', scl: 'PC5', sda: 'PC4' },
    adc: { config: 'adcConfig', pins: ['PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'ADC6', 'ADC7'] },
    extInts: [{ name: 'INT0', vector: 2, eicr: 0x69, isc: 0, pin: 'PD2' }, { name: 'INT1', vector: 4, eicr: 0x69, isc: 2, pin: 'PD3' }],
    wakes: 'only a low level, or a pin change interrupt',
    wdt: 0x0c,
  },
  atmega2560: {
    name: 'ATmega2560', flash: 262144, ram: 8192, ramStart: 0x200, eeprom: 4096, retBytes: 3,
    ports: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L'],
    portAt: {
      B: { pinChange: pcint(0) }, C: { pinChange: NO }, D: { pinChange: NO, externalInterrupts: [int(0), int(1), int(2), int(3)] },
      E: { pinChange: pcint(1, 0x01), externalInterrupts: [NO, NO, NO, NO, int(4), int(5), int(6), int(7)] },
      J: { pinChange: pcint(1, 0x7f, 1) }, K: { pinChange: pcint(2) },
    },
    timers: [
      { config: 'timer0Config', pins: { A: 'PB7', B: 'PG5', clk: 'PD7' }, at: { compAInterrupt: 0x2a, compBInterrupt: 0x2c, ovfInterrupt: 0x2e } },
      timer16(1, 0x80, 0x20, ['PB5', 'PB6', 'PB7'], 'PD6', 'PD4'),
      { config: 'timer2Config', pins: { A: 'PB4', B: 'PH6' }, at: { compAInterrupt: 0x1a, compBInterrupt: 0x1c, ovfInterrupt: 0x1e } },
      timer16(3, 0x90, 0x3e, ['PE3', 'PE4', 'PE5'], 'PE6', 'PE7'),
      timer16(4, 0xa0, 0x52, ['PH3', 'PH4', 'PH5'], 'PH7', 'PL0'),
      timer16(5, 0x120, 0x5c, ['PL3', 'PL4', 'PL5'], 'PL2', 'PL1'),
    ], asyncTimer: 2,
    usarts: [usart(0xc0, 0x32, 'PE0', 'PE1'), usart(0xc8, 0x48, 'PD2', 'PD3'), usart(0xd0, 0x66, 'PH0', 'PH1'), usart(0x130, 0x6c, 'PJ0', 'PJ1')],
    spi: { config: 'spiConfig', sck: 'PB1', mosi: 'PB2', miso: 'PB3', at: { spiInterrupt: 0x30 } },
    twi: { config: 'twiConfig', scl: 'PD0', sda: 'PD1', at: { twiInterrupt: 0x4e } },
    adc: { config: 'adcConfig', pins: ['PF0', 'PF1', 'PF2', 'PF3', 'PF4', 'PF5', 'PF6', 'PF7', 'PK0', 'PK1', 'PK2', 'PK3', 'PK4', 'PK5', 'PK6', 'PK7'],
      at: { adcInterrupt: 0x3a, numChannels: 16, muxInputMask: 0x3f, muxChannels: mega2560Mux(), adcReferences: [1, 0, 2, 3] } },
    eepromAt: { eepromReadyInterrupt: 0x3c },
    extInts: [4, 5, 6, 7].map((n) => ({ name: `INT${n}`, vector: 2 * n + 2, eicr: 0x6a, isc: 2 * (n - 4), pin: `PE${n}` })),
    wakes: 'on INT4 to INT7 only a low level, on INT0 to INT3 an edge too, or a pin change interrupt',
    wdt: 0x18, xmem: true,
  },
  atmega32u4: {
    name: 'ATmega32U4', flash: 32768, ram: 2560, ramStart: 0x100, eeprom: 1024, retBytes: 2,
    ports: ['B', 'C', 'D', 'E', 'F'],
    portAt: {
      B: { pinChange: pcint(0) }, C: { pinChange: NO }, D: { pinChange: NO, externalInterrupts: [int(0), int(1), int(2), int(3)] },
      E: { pinChange: NO, externalInterrupts: [NO, NO, NO, NO, NO, NO, int(6), NO] },
    },
    timers: [
      { config: 'timer0Config', pins: { A: 'PB7', B: 'PD0', clk: 'PD7' }, at: { compAInterrupt: 0x2a, compBInterrupt: 0x2c, ovfInterrupt: 0x2e } },
      timer16(1, 0x80, 0x20, ['PB5', 'PB6', 'PB7'], 'PD6', 'PD4'),
      timer16(3, 0x90, 0x3e, ['PC6'], null, 'PC7'),
    ], asyncTimer: null,
    timer4: {
      at: { TCNT: 0xbe, TCH: 0xbf, TCCRA: 0xc0, TCCRB: 0xc1, TCCRC: 0xc2, TCCRD: 0xc3, TCCRE: 0xc4, OCRA: 0xcf, OCRB: 0xd0, OCRC: 0xd1, OCRD: 0xd2, DT: 0xd4, TIMSK: 0x72, TIFR: 0x39,
        compAInterrupt: 0x4c, compBInterrupt: 0x4e, compDInterrupt: 0x50, ovfInterrupt: 0x52, faultInterrupt: 0x54 },
      pins: { A: ['PC7', 'PC6'], B: ['PB6', 'PB5'], D: ['PD7', 'PD6'] }, fault: 'PD0',
    },
    pll: { PLLCSR: 0x49, PLLFRQ: 0x52 }, usb: { general: 0x14, endpoint: 0x16, PLLFRQ: 0x52 },
    usarts: [usart(0xc8, 0x32, 'PD2', 'PD3')],
    spi: { config: 'spiConfig', sck: 'PB1', mosi: 'PB2', miso: 'PB3', at: { spiInterrupt: 0x30 } },
    twi: { config: 'twiConfig', scl: 'PD0', sda: 'PD1', at: { twiInterrupt: 0x48 } },
    adc: { config: 'adcConfig', pins: ['PF0', 'PF1', null, null, 'PF4', 'PF5', 'PF6', 'PF7', 'PD4', 'PD6', 'PD7', 'PB4', 'PB5', 'PB6'], mux5: 0x20,
      at: { adcInterrupt: 0x3a, numChannels: 14, muxInputMask: 0x1f, muxChannels: mega32u4Mux(), adcReferences: [1, 0, 4, 3] } },
    eepromAt: { eepromReadyInterrupt: 0x3c },
    extInts: [{ name: 'INT6', vector: 0x0e, eicr: 0x6a, isc: 4, pin: 'PE6' }],
    wakes: 'on INT6 only a low level, on INT0 to INT3 an edge too, or a pin change interrupt',
    wdt: 0x18,
  },
};

// names in order, each its port pin: D0 PD0, D1 PD1…
const named = (prefix, pins) => Object.fromEntries(pins.split(' ').map((p, i) => [`${prefix}${i}`, p]));

const MEGA = {
  ...named('D', ['PE0 PE1 PE4 PE5 PG5 PE3 PH3 PH4 PH5 PH6 PB4 PB5 PB6 PB7 PJ1 PJ0 PH1 PH0 PD3 PD2 PD1 PD0',
    'PA0 PA1 PA2 PA3 PA4 PA5 PA6 PA7 PC7 PC6 PC5 PC4 PC3 PC2 PC1 PC0 PD7 PG2 PG1 PG0 PL7 PL6 PL5 PL4 PL3 PL2 PL1 PL0 PB3 PB2 PB1 PB0'].join(' ')),
  ...named('A', 'PF0 PF1 PF2 PF3 PF4 PF5 PF6 PF7 PK0 PK1 PK2 PK3 PK4 PK5 PK6 PK7'),
};
const UNO = { ...named('D', 'PD0 PD1 PD2 PD3 PD4 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5'), ...named('A', 'PC0 PC1 PC2 PC3 PC4 PC5') };

// (its SPI on the ICSP header alone; A6 to A11 are D4, D6, D8, D9, D10 and D12)
const LEONARDO = {
  ...named('D', 'PD2 PD3 PD1 PD0 PD4 PC6 PD7 PE6 PB4 PB5 PB6 PB7 PD6 PC7'), ...named('A', 'PF7 PF6 PF5 PF4 PF1 PF0'),
  MISO: 'PB3', SCK: 'PB1', MOSI: 'PB2',
};
// (SparkFun's names, the Leonardo's core's numbers; its bootloader taken as the Leonardo's Caterina, SparkFun's not read: its SPI on D14 to D16; D17 its RX LED's alone, on no header)
const PRO_MICRO = { ...named('D', 'PD2 PD3 PD1 PD0 PD4 PC6 PD7 PE6 PB4 PB5 PB6'), D14: 'PB3', D15: 'PB1', D16: 'PB2', D17: 'PB0', ...named('A', 'PF7 PF6 PF5 PF4') };

/** The boards (core/bench-doc.js's ids): their chip, their pins ({ D13: 'PB5' }), `boot`: their bootloader's cycles from a
 *  reset not the RESET pin's to the program, `pullUps`: the pins the board pulls up (a Mega's SDA and SCL, 10 kΩ, RN1 of its
 *  schematic; an Uno has none), `keepsWatchdog`: its bootloader leaves MCUSR and the watchdog as they are (the Pro Mini's,
 *  Arduino's ATmegaBOOT_168_atmega328.hex, run instruction by instruction: it reads neither and has no `wdr`), so after a
 *  watchdog reset, the watchdog on at 16 ms, its 22,209,788 cycles (1.39 s) never end: reset again until its power is cut. */
export const AVR_BOARDS = {
  'arduino-uno': { chip: 'atmega328p', pins: UNO, boot: BOOT_CYCLES },
  'arduino-nano': { chip: 'atmega328p', pins: { ...UNO, A6: 'ADC6', A7: 'ADC7' }, boot: BOOT_CYCLES },
  'arduino-mega': { chip: 'atmega2560', pins: MEGA, boot: MEGA_BOOT_CYCLES, pullUps: ['D20', 'D21'] },
  'arduino-leonardo': { chip: 'atmega32u4', pins: LEONARDO, boot: CATERINA_CYCLES },
  'arduino-pro-mini': { chip: 'atmega328p', pins: { ...UNO, A6: 'ADC6', A7: 'ADC7' }, keepsWatchdog: true },
  // (#10430: Arduino's ATmegaBOOT_168_atmega328_pro_8MHz.hex does the same: 11,109,791 cycles, 1.39 s at 8 MHz)
  'arduino-pro-mini-3v3': { chip: 'atmega328p', pins: { ...UNO, A6: 'ADC6', A7: 'ADC7' }, keepsWatchdog: true },
  'pro-micro': { chip: 'atmega32u4', pins: PRO_MICRO, boot: CATERINA_CYCLES },
  // (#10430: SparkFun's own Caterina for 8 MHz not read either: the same count taken for it)
  'pro-micro-3v3': { chip: 'atmega32u4', pins: PRO_MICRO, boot: CATERINA_CYCLES },
};

/** A port pin's letter and bit ({ port: 'B', bit: 5 }), or null (an ADC channel with no port, no pin). */
export function portPin(name) {
  const m = /^P([A-L])([0-7])$/.exec(name ?? '');
  return m && { port: m[1], bit: Number(m[2]) };
}

/** The flash of the AVR board `id` (bytes): what its firmware's file is read into. */
export const avrFlash = (id) => avrBoard(id)?.chip.flash;

/** A peripheral's configuration for avr8js (`lib`): the ATmega328P's by its name, with what the chip's has otherwise; a
 *  timer's pins as avr8js takes them, a port's address and a bit (none: 0). */
export function avrConfig(lib, { config, at = {}, pins = null }) {
  const c = { ...lib[config], ...at };
  if (!pins) return c;
  const set = (port, pin, name) => { const p = portPin(name); c[port] = p ? lib[`port${p.port}Config`].PORT : 0; c[pin] = p ? p.bit : 0; };
  for (const k of ['A', 'B', 'C']) set(`compPort${k}`, `compPin${k}`, pins[k]);
  set('externalClockPort', 'externalClockPin', pins.clk);
  return c;
}

/** A board as its engine needs it: { chip, boot, keepsWatchdog, pullUps (a Set), at: each pin's { port, bit } by its name, nameOf(port pin): its board's
 *  name, or null }; null for a board with no AVR chip described. */
export function avrBoard(id) {
  const b = Object.hasOwn(AVR_BOARDS, id) ? AVR_BOARDS[id] : null;
  if (!b) return null;
  const at = new Map(), names = new Map();
  for (const [name, pin] of Object.entries(b.pins)) {
    const p = portPin(pin);
    if (p) at.set(name, p);
    if (!names.has(pin)) names.set(pin, name);
  }
  return { chip: AVR_CHIPS[b.chip], boot: b.boot, keepsWatchdog: !!b.keepsWatchdog, pullUps: new Set(b.pullUps), at, nameOf: (pin) => names.get(pin) ?? null };
}
