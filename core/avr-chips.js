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

/**
 * The chips, by avr-gcc's name (-mmcu):
 *   flash, ram, eeprom   their sizes (bytes); ramStart: the RAM's first address, the I/O registers before it;
 *   retBytes             a return address's bytes on the stack (2: a 16-bit program counter's);
 *   ports                its ports' letters;
 *   timers               { config, icp }: avr8js's configuration, its input capture's pin; asyncTimer: the one that may
 *                        have a crystal of its own and runs in power-save (its index; none: null);
 *   usarts               { config, rxd, txd }, as its board's Serial, Serial1…;
 *   spi, twi, adc        { config } and their pins; adc's `pins`: channel 0's, 1's…;
 *   extInts              INT0, INT1… whose edges its I/O clock samples, so do not wake it from a deep sleep: their
 *                        vector's word address, their ISCn0 bit in EICRA, their pin;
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
    extInts: [{ vector: 2, isc: 0, pin: 'PD2' }, { vector: 4, isc: 2, pin: 'PD3' }],
    wdt: 0x0c,
  },
};

// names in order, each its port pin: D0 PD0, D1 PD1…
const named = (prefix, pins) => Object.fromEntries(pins.split(' ').map((p, i) => [`${prefix}${i}`, p]));

const UNO = { ...named('D', 'PD0 PD1 PD2 PD3 PD4 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5'), ...named('A', 'PC0 PC1 PC2 PC3 PC4 PC5') };

/** The boards (core/bench-doc.js's ids): their chip, their pins ({ D13: 'PB5' }), `boot`: their bootloader's cycles from a
 *  reset not the RESET pin's to the program. */
export const AVR_BOARDS = {
  'arduino-uno': { chip: 'atmega328p', pins: UNO, boot: BOOT_CYCLES },
  'arduino-nano': { chip: 'atmega328p', pins: { ...UNO, A6: 'ADC6', A7: 'ADC7' }, boot: BOOT_CYCLES },
};

/** A port pin's letter and bit ({ port: 'B', bit: 5 }), or null (an ADC channel with no port, no pin). */
export function portPin(name) {
  const m = /^P([A-L])([0-7])$/.exec(name ?? '');
  return m && { port: m[1], bit: Number(m[2]) };
}

/** A board as its engine needs it: { chip, boot, at: each pin's { port, bit } by its name, nameOf(port pin): its board's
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
  return { chip: AVR_CHIPS[b.chip], boot: b.boot, at, nameOf: (pin) => names.get(pin) ?? null };
}
