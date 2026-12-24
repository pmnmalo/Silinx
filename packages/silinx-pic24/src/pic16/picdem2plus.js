// silinx-pic24 - the PICDEM 2 Plus (the older board, of 2002) around a PIC16F877A (#5506), its pins picdem2plus-pins.js's:
// its LEDs, its buttons with their pull-ups, its potentiometer, its 16x2 LCD on four data lines, Timer1's crystal, its I2C
// lines' pull-ups (what is on them attached by the user of this module: holdLow, onLevel). The newer board: its LCD's
// wiring given, `{ lcd: PICDEM_2_PLUS.newerLcd }`, its power switched by a pin.
//
//   const board = new Picdem2Plus(node.mcu);     // a Pic16Node's, or a Pic16f877a
//   board.press('S2'); node.run(1e9); board.release('S2'); board.leds(); board.lcd.lines();
//
// Not modelled here: the buzzer (RC2's level is its), the serial EEPROM and the thermal sensor; the buttons' bounce; S1 held (its press is one reset); the jumpers, all fitted but J7 (the canned
// oscillator is the clock); D2's faint light through S3's pull-up while RB0 is an input.

import { CharacterLcd } from '../lcd.js';
import { PICDEM_2_PLUS } from './picdem2plus-pins.js';

export { PICDEM_2_PLUS };

export class Picdem2Plus {
  /** lcd: its LCD's wiring (PICDEM_2_PLUS.lcd's fields). */
  constructor(mcu, { lcd = PICDEM_2_PLUS.lcd } = {}) {
    this.mcu = mcu;
    this.wiring = lcd;
    this.pressed = new Set();
    mcu.ports.pullUp([...Object.values(PICDEM_2_PLUS.buttons), ...Object.values(PICDEM_2_PLUS.i2c)]);
    this.setPotentiometer(0.5);
    mcu.timer1.crystal(PICDEM_2_PLUS.timer1Hz);
    this.lcd = new CharacterLcd({ now: () => mcu.eventTime, say: (t) => mcu.cpu.say('warning', t, 'lcd-busy') });
    mcu.ports.onLevel(lcd.e, (level) => (level ? this.enable() : this.latch()));
    if (lcd.power) mcu.ports.onLevel(lcd.power, () => this.lcd.reset());
  }

  get ports() { return this.mcu.ports; }
  get lcdPowered() { return !this.wiring.power || this.ports.level(this.wiring.power) === 1; }

  // E up: a read's nibble on the data lines, till E is down
  enable() {
    const { rs, rw, data } = this.wiring, { ports } = this;
    if (!ports.level(rw) || !this.lcdPowered) return;
    const v = this.lcd.read(ports.level(rs)) >> 4;
    this.reading = true;
    data.forEach((pin, i) => ports.setInput(pin, (v >> i) & 1));
  }

  // E down: a write's nibble taken (D3 to D0, not connected, read as 0)
  latch() {
    const { rs, rw, data, power } = this.wiring, { ports } = this;
    if (this.reading) {
      this.reading = false;
      for (const pin of data) ports.setInput(pin, null);
      return;
    }
    if (ports.level(rw)) return;
    if (!this.lcdPowered) {
      this.mcu.cpu.say('warning', `the LCD is written with its power off (${power} is not 1): the write is ignored`, 'lcd-power');
      return;
    }
    this.lcd.write(ports.level(rs), data.reduce((v, pin, i) => v | (ports.level(pin) << (i + 4)), 0));
  }

  /** The potentiometer R16 at a share of its travel (0 to 1: 0 V to the supply), on RA0. */
  setPotentiometer(share) {
    const v = Math.max(0, Math.min(1, Number(share))), pin = PICDEM_2_PLUS.analog.R16;
    this.potentiometer = v;
    this.mcu.adc.setAnalog(pin, v * this.mcu.vdd);
    this.ports.setInput(pin, v >= 0.5 ? 1 : 0);
  }

  /** A button pressed: S2's or S3's pin to 0; S1, the reset. */
  press(name) { this.button(name, true); }
  release(name) { this.button(name, false); }
  button(name, down) {
    if (name === PICDEM_2_PLUS.reset) {
      if (down && !this.pressed.has(name)) this.mcu.masterClear();
    } else {
      const pin = PICDEM_2_PLUS.buttons[name];
      if (!pin) throw new Error(`the PICDEM 2 Plus has no button '${name}' (S1, S2, S3)`);
      this.ports.setInput(pin, down ? 0 : null);
    }
    if (down) this.pressed.add(name); else this.pressed.delete(name);
  }

  /** The LEDs lit: { D2: true, … }: while the device drives its pin to 1. */
  leds() { return Object.fromEntries(Object.entries(PICDEM_2_PLUS.leds).map(([d, pin]) => [d, this.ports.driven.get(pin) === 1])); }
}
