// silinx-pic24 - the PICDEM 4 around an 18-pin or a 14-pin PIC16 or an 8-pin PIC12 (#10068), its pins picdem4-pins.js's: its LEDs, its
// buttons with their pull-ups, its potentiometers and Timer1's crystal, those that reach the chip, its jumpers. The chip is the device's own (PICDEM_4.chips).
//
//   const node = new Pic16Node({ device: device.PIC16F628A, hex, fosc: PICDEM_4.fosc });
//   const board = new Picdem4(node.mcu);     // { jumpers: ['J21', …] }: those on
//   board.press('S1'); node.run(1e9); board.leds();
//
// Not modelled here: the LCD (the messages its second PIC, U3, takes are not in the board's guide), the RS-232 port, the
// buttons' bounce, S2 held as MCLR (its press is one reset), what one part's load does to another on the same pin (a
// potentiometer's voltage with its LED's jumper on; Timer1's crystal with J21 on), the supercapacitor (J23, J28).

import { PICDEM_4, picdem4Of } from './picdem4-pins.js';

export { PICDEM_4, picdem4Of };

const NEEDS = { LP: 'a crystal (Y3)', XT: 'a crystal (Y3)', HS: 'a crystal (Y3)', EC: 'an oscillator (Y1)' };

export class Picdem4 {
  /** jumpers: the names of those that are on (PICDEM_4.on's); clock: whether a crystal or a canned oscillator was fitted
   *  (Y3 or Y1), of the device's own frequency. */
  constructor(mcu, { jumpers = PICDEM_4.on, clock = false } = {}) {
    if (!PICDEM_4.chips.includes(mcu.device.name)) throw new Error(`the PICDEM 4 takes no ${mcu.device.name} (${PICDEM_4.chips.join(', ')})`);
    for (const j of jumpers) if (!PICDEM_4.on.includes(j)) throw new Error(`the PICDEM 4's model has no jumper '${j}' (${PICDEM_4.on.join(', ')})`);
    this.mcu = mcu;
    this.jumpers = new Set(jumpers);
    this.turned = {};
    /** The parts that reach the chip, each on its own pin (picdem4Of). */
    this.parts = picdem4Of(mcu.device.name);
    mcu.ports.pullUp(Object.values(this.parts.buttons));
    for (const name of Object.keys(this.parts.analog)) this.setPotentiometer(name, 0.5);
    if (this.parts.crystal && PICDEM_4.jumpers.timer1.every((j) => this.jumpers.has(j))) mcu.timer1.crystal(PICDEM_4.timer1Hz);
    if (!clock) this.checkClock();
  }

  get ports() { return this.mcu.ports; }

  // (a clock that the configuration word asks for and the board has not: said, run all the same)
  checkClock() {
    const { oscillator } = this.mcu.cpu.config, needs = NEEDS[oscillator], { cpu } = this.mcu;
    if (needs) cpu.say('warning', `the configuration word's oscillator is ${oscillator}, which needs ${needs}: the PICDEM 4 has none as it comes, and the real one would not run`, 'picdem4-clock');
    else if (oscillator === 'RC' && !this.jumpers.has(PICDEM_4.jumpers.rc)) cpu.say('warning', 'the configuration word\'s oscillator is RC, which needs the jumper J14 on: the real PICDEM 4 would not run', 'picdem4-clock');
  }

  /** A potentiometer at a share of its travel (0 to 1: 0 V to the supply), on its pin while its jumper is on. */
  setPotentiometer(name, share) {
    const pin = this.parts.analog[name], v = Math.max(0, Math.min(1, Number(share)));
    if (!pin) throw new Error(`the PICDEM 4 has no potentiometer '${name}' (${Object.keys(this.parts.analog).join(', ')})`);
    this.turned[name] = v;
    if (!this.jumpers.has(PICDEM_4.jumpers[name])) return;
    if (this.mcu.device.analogPins.includes(pin)) this.ports.setAnalog(pin, v * this.mcu.vdd);   // (the PIC12F629's GP2 is none: its level alone)
    this.ports.setInput(pin, v >= 0.5 ? 1 : 0);
  }

  /** A button pressed: its pin to 0 (S2's a reset when the configuration word makes RA5 MCLR). */
  press(name) { this.button(name, true); }
  release(name) { this.button(name, false); }
  button(name, down) {
    const pin = this.parts.buttons[name];
    if (!pin) throw new Error(`the PICDEM 4 has no button '${name}' (${Object.keys(this.parts.buttons).join(', ')})`);
    this.ports.setInput(pin, down ? 0 : null);
  }

  /** The LEDs lit: { D9: true, … }: while the device drives its pin to 1 and its jumper is on. */
  leds() {
    const { ledsA, ledsB } = PICDEM_4.jumpers;
    return Object.fromEntries(Object.entries(this.parts.leds).map(([d, pin]) => [d, this.jumpers.has(PICDEM_4.leds[d][1] === 'A' ? ledsA : ledsB) && this.ports.driven.get(pin) === 1]));
  }
}
