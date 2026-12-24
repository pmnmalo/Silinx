// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 2 Plus's two devices on its I²C lines (#5506; core/bench-sim-pic16.js), RC3 (SCL) and RC4 (SDA), pulled up by the
// board: the serial EEPROM U4, a 24LC256 at 0x50 (32 KB, erased: 0xFF; two address bytes, pages of 64 bytes, a write
// done after its STOP in 5 ms, not acknowledging meanwhile), and the thermal sensor U5, a TC74 at 0x4D (its temperature,
// whole °C, in its register 0; its configuration in its register 1: bit 7 standby, bit 6 a temperature ready).
// Isomorphic ES module, no DOM.
//
//   const i2c = new PicdemI2c(mcu);      // a silinx-pic24/pic16 Pic16f877a with its board's pull-ups
//   i2c.setTemperature(30); i2c.eeprom[0];
import { PICDEM_2_PLUS } from '../packages/silinx-pic24/src/pic16/index.js';
import { createI2cPeripheral } from './circuit-i2c.js';

const EEPROM = 0x50, TC74 = 0x4d, SIZE = 0x8000, PAGE = 64, WRITE_PS = 5e9;
/** The TC74's range (°C) and what it reads at rest. */
export const TC74_RANGE = { min: -40, max: 125, rest: 25 };

export class PicdemI2c {
  constructor(mcu) {
    const { scl, sda } = PICDEM_2_PLUS.i2c, { ports } = mcu;
    this.mcu = mcu;
    this.eeprom = new Uint8Array(SIZE).fill(0xff);
    this.busyUntil = 0;
    this.temperature = TC74_RANGE.rest;
    this.parts = [this.memory(), this.sensor()];
    const see = () => {
      const c = String(ports.level(scl)), d = String(ports.level(sda));
      for (const p of this.parts) p.feed(c, d);
      ports.holdLow(sda, this.parts.some((p) => p.pulling));
    };
    ports.onLevel(scl, see);
    ports.onLevel(sda, see);
    see();
  }

  /** The TC74's temperature (°C, kept whole, in its range). */
  setTemperature(v) { this.temperature = Math.max(TC74_RANGE.min, Math.min(TC74_RANGE.max, Math.round(Number(v)))); }

  memory() {
    const { eeprom, mcu } = this;
    let at = 0, n = 0, page = [];
    return createI2cPeripheral(() => (mcu.eventTime < this.busyUntil ? -1 : EEPROM), {
      onStart: (read) => { if (!read) { n = 0; page = []; } },
      onByte: (v) => {
        if (n === 0) at = (v << 8 | (at & 0xff)) & (SIZE - 1);
        else if (n === 1) at = (at & 0xff00) | v;
        else { page.push([at, v]); at = (at & ~(PAGE - 1)) | ((at + 1) & (PAGE - 1)); }   // (past its page's end: from its start)
        n++;
      },
      onRead: () => { const v = eeprom[at]; at = (at + 1) & (SIZE - 1); return v; },
      onStop: () => {
        if (!page.length) return;
        for (const [a, v] of page) eeprom[a] = v;
        page = [];
        this.busyUntil = mcu.eventTime + WRITE_PS;
      },
    });
  }

  sensor() {
    let reg = 0, n = 0, standby = false, held = 0;
    return createI2cPeripheral(TC74, {
      onStart: (read) => { if (!read) n = 0; },
      onByte: (v) => {
        if (n++ === 0) reg = v;
        else if (reg === 1) { if (v & 0x80 && !standby) held = this.temperature; standby = (v & 0x80) !== 0; }
      },
      onRead: () => (reg === 1 ? (standby ? 0x80 : 0x40) : (standby ? held : this.temperature) & 0xff),
    });
  }
}
