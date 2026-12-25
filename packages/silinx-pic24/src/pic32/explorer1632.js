// silinx-pic24/pic32 - the Explorer 16/32 with the PIC32MX360F512L's module (#5506): the PIC24's board (../explorer1632.js: its
// LEDs, buttons, potentiometer, thermometer, LCD, EEPROM and USB-UART) by this module's pins (../explorer1632-pins.js).
//
//   const board = new Pic32Explorer1632(node);   // node: node.js's Pic32Node
//
// Its LCD is on the pins, not on the parallel port: E, R/W, RS and the data as the PMP moves them, or a program through the
// ports. The EEPROM hears SPI2's words, on its pins, as a master: one of 16 or 32 bits is its bytes, the highest first.

import { Explorer1632 } from '../explorer1632.js';
import { EXPLORER_1632_MX360 } from '../explorer1632-pins.js';

const EEPROM_SPI = 2;

export class Pic32Explorer1632 extends Explorer1632 {
  constructor(node) {
    const { cpu, ports, spis } = node.mcu;
    super({ node, ports, spis, mcu: { cpu, get time() { return node.timeAt(cpu.now); }, schedule: (t, fn) => cpu.addClockEvent(fn, node.cycleAt(t) - cpu.now) } }, EXPLORER_1632_MX360);
  }

  // R/W and RS as E rises; a write's data as it falls, a read's on the pins while it is up
  connectLcd() {
    const { ports } = this.dev, { data, rs, e, rw } = this.pins.lcd, at = (pin) => (ports.level(pin) === 1 ? 1 : 0);
    let access = null;
    ports.onLevel((pin, level) => {
      if (pin !== e || (level === 1) === (access !== null)) return;
      if (level === 1) {
        access = { rs: at(rs), reading: at(rw) === 1 };
        if (access.reading) { const v = this.lcd.read(access.rs); data.forEach((p, i) => ports.setInput(p, (v >> i) & 1)); }
        return;
      }
      const { rs: to, reading } = access;
      access = null;
      if (reading) for (const p of data) ports.setInput(p, null);
      else this.lcd.write(to, data.reduce((v, p, i) => v | (at(p) << i), 0));
    });
  }

  connectEeprom() {
    const { ports, spis } = this.dev, { cs } = this.pins.eeprom, spi = spis.find((s) => s.n === EEPROM_SPI);
    ports.setInput(cs, 1);   // (the board's pull-up)
    ports.onLevel((pin, level) => { if (pin === cs) { if (level === 0) this.eeprom.select(); else this.eeprom.end(); } });
    spi.onTransfer((word, bits) => {
      if (!spi.master || ports.level(cs) !== 0) return undefined;
      let back = 0;
      for (let shift = bits - 8; shift >= 0; shift -= 8) back = back * 256 + this.eeprom.transfer((word >>> shift) & 0xff);
      return back;
    });
  }

  // (AN5: RB5's)
  setVolts(an, volts) { this.dev.node.setAnalog(an.replace('AN', 'RB'), volts); }
}
