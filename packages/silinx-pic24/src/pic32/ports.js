// silinx-pic24 - the PIC32MX's I/O ports (#5506, DS61143H section 12): PORTA to PORTG of the 100-pin PIC32MX3XX, each with
// TRIS, PORT, LAT and ODC. A pin's level: a peripheral's output where one drives it (override), else its latch where TRIS
// makes it an output (an open drain's 1 released), else what drives it from outside (setInput), else its weak pull-up
// (CNPUE's), else floating (it reads as 0). A write to PORT writes LAT, by CLR, SET and INV too. An analog pin (AD1PCFG's bit
// 0, as after a reset) reads as 0.
//
// The JTAG port, on after a reset until DDPCON's JTAGEN is cleared, takes RA0, RA1, RA4 and RA5: the port drives none of
// them, a warning said the first time that the program makes one an output.
//
// Not modelled: the levels' volts and currents, the inputs' synchronisation (a read sees the level at once), the trace port.

/** The pins of each port, by its bits. */
export const PORT_PINS = { A: 0xc6ff, B: 0xffff, C: 0xf01e, D: 0xffff, E: 0x03ff, F: 0x31ff, G: 0xf3cf };
/** The change notification inputs' pins, CN0 to CN21: those with a pull-up. */
export const CN_PINS = ['RC14', 'RC13', 'RB0', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RG6', 'RG7', 'RG8', 'RG9', 'RB15', 'RD4', 'RD5', 'RD6', 'RD7', 'RF4', 'RF5',
  'RD13', 'RD14', 'RD15'];
const JTAG = { RA0: 'TMS', RA1: 'TCK', RA4: 'TDI', RA5: 'TDO' };
const BASE = 0x86000, CNPUE = 0x861e0, DDPCON = 0x0f200, AD1PCFG = 0x09060, JTAGEN = 8;

export class Ports {
  constructor(mcu) {
    const { sfrs } = mcu;
    this.mcu = mcu;
    this.pins = new Map();        // name -> { name, port, bit, cn }
    this.inputs = new Map();      // name -> its level from outside (0, 1)
    this.overrides = new Map();   // name -> a peripheral's output (0, 1, null: released)
    this.last = new Map();        // name -> [driven, level, offered] last told
    this.listeners = [];          // fn(name, driven): an output's change (0, 1, null when released)
    this.offerListeners = [];     // fn(name, offered): the same, a weak pull-up's 1 too
    this.levelListeners = [];     // fn(name, level): a pin's level changed
    this.readListeners = [];      // fn(port, value): a program's read of PORTx
    this.regs = {};
    Object.entries(PORT_PINS).forEach(([p, pins], k) => {
      const at = BASE + 0x40 * k, seen = () => this.update(p);
      const r = this.regs[p] = {
        tris: sfrs.define(`TRIS${p}`, at, { reset: pins, bits: pins, written: seen }),
        // (PORT's stored value is the latch's: what CLR, SET and INV work on)
        port: sfrs.define(`PORT${p}`, at + 0x10, { bits: pins, read: (v, program) => this.readPort(p, program), written: (v) => { r.lat.value = v; seen(); } }),
        lat: sfrs.define(`LAT${p}`, at + 0x20, { bits: pins, written: (v) => { r.port.value = v; seen(); } }),
        odc: sfrs.define(`ODC${p}`, at + 0x30, { bits: pins, written: seen }),
      };
      for (let b = 0; b < 16; b++) if ((pins >> b) & 1) this.pins.set(`R${p}${b}`, { name: `R${p}${b}`, port: p, bit: b, cn: CN_PINS.indexOf(`R${p}${b}`) });
    });
    const all = () => { for (const p of Object.keys(PORT_PINS)) this.update(p); };
    this.pullUps = sfrs.define('CNPUE', CNPUE, { bits: 0x3fffff, written: all });
    this.ddpcon = sfrs.define('DDPCON', DDPCON, { reset: JTAGEN, bits: 0xc, written: () => this.update('A') });
    this.pcfg = sfrs.define('AD1PCFG', AD1PCFG, { bits: 0xffff, written: () => { for (const fn of this.levelListeners) fn('RB0', this.level('RB0')); } });
    this.all = all;
  }

  /** After a reset: every pin an input again, told where it was an output. */
  reset() { this.all(); }

  pin(name) {
    const p = this.pins.get(name);
    if (!p) throw new Error(`the ${this.mcu.device.name} has no pin '${name}'`);
    return p;
  }

  /** What the chip drives on a pin: 0, 1, or null (an input, an open drain's 1). */
  driven(name) {
    const { port, bit } = this.pin(name), r = this.regs[port];
    if (port === 'A' && JTAG[name] && this.ddpcon.value & JTAGEN) return null;
    if (this.overrides.has(name)) return this.overrides.get(name);
    if ((r.tris.value >> bit) & 1) return null;
    const lat = (r.lat.value >> bit) & 1;
    return lat && (r.odc.value >> bit) & 1 ? null : lat;
  }

  /** A pin's level: driven, else from outside, else its pull-up's 1, else null (floating). */
  level(name) {
    return this.driven(name) ?? this.inputs.get(name) ?? (this.hasPullUp(name) ? 1 : null);
  }
  hasPullUp(name) { const { cn } = this.pin(name); return cn >= 0 && ((this.pullUps.value >> cn) & 1) === 1; }
  /** Whether the chip only pulls a pin up now: a weak 1. */
  pulled(name) { return this.driven(name) === null && this.hasPullUp(name); }
  /** What the chip gives a pin whatever is outside: driven, else its pull-up's 1, else null. */
  offered(name) { return this.driven(name) ?? (this.hasPullUp(name) ? 1 : null); }
  /** What the chip drives strongly: as driven(), null for a port's open drain too, whose 0 shorts nothing. */
  strong(name) {
    const { port, bit } = this.pin(name);
    return !this.overrides.has(name) && (this.regs[port].odc.value >> bit) & 1 ? null : this.driven(name);
  }

  isInput(name) { const { port, bit } = this.pin(name); return ((this.regs[port].tris.value >> bit) & 1) === 1; }
  /** A pin as a program reads it: 1 or 0; an analog one's 0. */
  digital(name) {
    const { port, bit } = this.pin(name);
    return port === 'B' && !((this.pcfg.value >> bit) & 1) ? 0 : this.level(name) === 1 ? 1 : 0;
  }

  readPort(p, program = false) {
    let v = 0;
    for (let b = 0; b < 16; b++) if ((PORT_PINS[p] >> b) & 1) v |= this.digital(`R${p}${b}`) << b;
    if (program) for (const fn of this.readListeners) fn(p, v);
    return v;
  }

  /** A pin driven from outside: 0, 1, or null, released. */
  setInput(name, value) {
    const { port } = this.pin(name);
    if (value == null) this.inputs.delete(name); else this.inputs.set(name, value ? 1 : 0);
    this.update(port);
  }

  /** A peripheral drives a pin (0, 1; null: an open drain's 1), or leaves it to the port (undefined). */
  override(name, value) {
    const { port } = this.pin(name);
    if (value === undefined) this.overrides.delete(name); else this.overrides.set(name, value);
    this.update(port);
  }

  onChange(fn) { this.listeners.push(fn); }
  onOffer(fn) { this.offerListeners.push(fn); }
  onLevel(fn) { this.levelListeners.push(fn); }
  onRead(fn) { this.readListeners.push(fn); }

  /** A port's pins seen again: the changes of what they drive, and of their levels, told. */
  update(p) {
    for (let b = 0, name; b < 16; b++) {
      if (!((PORT_PINS[p] >> b) & 1)) continue;
      name = `R${p}${b}`;
      const driven = this.driven(name), level = this.level(name), offered = this.offered(name), [d, l, o] = this.last.get(name) ?? [null, null, null];
      if (p === 'A' && JTAG[name] && this.ddpcon.value & JTAGEN && !((this.regs.A.tris.value >> b) & 1)) {
        this.mcu.cpu.say('warning', `${name} is the JTAG port's ${JTAG[name]} until DDPCON's JTAGEN is cleared: the port does not drive it`, `jtag-${name}`);
      }
      if (driven === d && level === l && offered === o) continue;
      this.last.set(name, [driven, level, offered]);
      if (driven !== d) for (const fn of this.listeners) fn(name, driven);
      if (offered !== o) for (const fn of this.offerListeners) fn(name, offered);
      if (level !== l) for (const fn of this.levelListeners) fn(name, level);
    }
  }
}
