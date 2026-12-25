// silinx-pic24 - the PIC32MX's interrupt controller (#5506, DS61108E, DS61143H section 7): the requests' flags (IFSx), their
// enables (IECx), each vector's priority and subpriority (IPCx), the one of all that the core is asked for, by its own
// vector or by a single one (INTCON's MVEC), with the shadow register set at priority 7 (or, with a single vector, by SS0),
// the external inputs' edges, and the proximity timer, which holds the lower priorities back to serve them together.
//
// A peripheral sets a request's flag by raise(name) at its event, or holds it (hold); only the program clears it. So does the core's timer: a
// flag cleared with Compare not yet written is not set again.

/** The requests by their numbers: [name, vector]. */
export const IRQS = {
  CT: [0, 0], CS0: [1, 1], CS1: [2, 2], INT0: [3, 3], T1: [4, 4], IC1: [5, 5], OC1: [6, 6], INT1: [7, 7], T2: [8, 8], IC2: [9, 9],
  OC2: [10, 10], INT2: [11, 11], T3: [12, 12], IC3: [13, 13], OC3: [14, 14], INT3: [15, 15], T4: [16, 16], IC4: [17, 17], OC4: [18, 18],
  INT4: [19, 19], T5: [20, 20], IC5: [21, 21], OC5: [22, 22], SPI1E: [23, 23], SPI1TX: [24, 23], SPI1RX: [25, 23], U1E: [26, 24],
  U1RX: [27, 24], U1TX: [28, 24], I2C1B: [29, 25], I2C1S: [30, 25], I2C1M: [31, 25], CN: [32, 26], AD1: [33, 27], PMP: [34, 28],
  CMP1: [35, 29], CMP2: [36, 30], SPI2E: [37, 31], SPI2TX: [38, 31], SPI2RX: [39, 31], U2E: [40, 32], U2RX: [41, 32], U2TX: [42, 32],
  I2C2B: [43, 33], I2C2S: [44, 33], I2C2M: [45, 33], FSCM: [46, 34], RTCC: [47, 35], DMA0: [48, 36], DMA1: [49, 37], DMA2: [50, 38],
  DMA3: [51, 39], FCE: [56, 44],
};
const VECTOR = new Map(Object.values(IRQS));
const MVEC = 0x1000, SS0 = 0x10000;
/** The priority whose handler has the shadow register set. */
const SHADOW_PRIORITY = 7;
const BASE = 0x81000;

export class InterruptController {
  constructor(mcu) {
    const { sfrs, cpu } = mcu, changed = () => this.update();
    this.mcu = mcu;
    this.cpu = cpu;
    this.held = new Map();   // name -> fn(): true while its peripheral holds the request
    this.externalListeners = [];
    this.con = sfrs.define('INTCON', BASE, { bits: 0x1171f, written: changed });
    sfrs.define('INTSTAT', BASE + 0x10, { bits: 0, plain: true, read: () => (this.level << 8) | this.vector });
    this.timer = sfrs.define('IPTMR', BASE + 0x20, { read: (v) => (this.window ? Math.max(0, this.window.end - cpu.now) : v) });
    const words = [0xffffffff, 0x010fffff];   // (the requests of each word that the chip has)
    this.ifs = words.map((bits, i) => sfrs.define(`IFS${i}`, BASE + 0x30 + 16 * i, { bits, written: changed }));
    this.iec = words.map((bits, i) => sfrs.define(`IEC${i}`, BASE + 0x60 + 16 * i, { bits, written: changed }));
    this.ipc = Array.from({ length: 12 }, (_, i) => (i === 10 ? null : sfrs.define(`IPC${i}`, BASE + 0x90 + 16 * i, { bits: i === 11 ? 0x1f : 0x1f1f1f1f, written: changed })));
    this.pins = [null, null, null, null, null];   // the external inputs' levels, unknown at first
    this.expired = () => { this.window = null; this.open = true; this.update(); };
    cpu.onTimer = (on) => { if (on) this.raise('CT'); };
    cpu.onSoftware = (bits) => { for (const i of [0, 1]) if (bits >> i & 1 && !(this.soft >> i & 1)) this.raise(`CS${i}`); this.soft = bits; };
    this.reset();
  }

  reset() {
    this.level = 0; this.vector = 0;   // the request the core has, or had last (INTSTAT)
    this.soft = 0;
    this.cpu.clearClockEvent(this.expired);
    this.window = null;                // the proximity timer running: { end }
    this.open = false;                 // it has run out: the requests it held go
    this.cpu.request(0);
  }

  /** A request's flag set, by its name. */
  raise(name) {
    const n = IRQS[name][0];
    this.ifs[n >> 5].value |= 1 << (n & 31);
    this.update();
  }
  flag(name) { const n = IRQS[name][0]; return (this.ifs[n >> 5].value >>> (n & 31)) & 1; }

  /** A request that its peripheral holds: while fn() is true its flag, cleared, is set again. */
  hold(name, fn) { this.held.set(name, fn); }

  /** The external input INTn at a level: a request at the edge that INTCON's INTnEP chooses (1 rising, 0 falling). */
  external(n, level) {
    const old = this.pins[n];
    this.pins[n] = level;
    if (old === null || old === level || level !== ((this.con.value >> n) & 1)) return;
    this.raise(`INT${n}`);
    for (const fn of this.externalListeners) fn(n);
  }
  /** fn(n): INTn's edge. */
  onExternal(fn) { this.externalListeners.push(fn); }

  /** A vector's priority and subpriority, as one number: priority * 4 + subpriority. */
  priority(vector) { return (this.ipc[vector >> 2].value >>> (8 * (vector & 3))) & 31; }

  /** The requests flagged and enabled again compared, and the core asked for the first of them: the highest priority, then
   *  subpriority, then the lowest vector. Those the proximity timer holds are left out. */
  update() {
    const tpc = (this.con.value >> 8) & 7;
    let best = 0, vector = 0, low = false;
    for (const [name, on] of this.held) if (on()) { const n = IRQS[name][0]; this.ifs[n >> 5].value |= 1 << (n & 31); }
    for (const w of [0, 1]) {
      for (let m = this.ifs[w].value & this.iec[w].value; m; m &= m - 1) {
        const v = VECTOR.get(32 * w + 31 - Math.clz32(m & -m)), p = this.priority(v);
        if (p < 4) continue;
        if (p >> 2 <= tpc) { low = true; if (!this.open) continue; }
        if (p > best || (p === best && v < vector)) { best = p; vector = v; }
      }
    }
    if (!low) this.open = false;
    else if (!this.open && !this.window) {
      const cycles = this.timer.value >>> 0;
      this.window = { end: this.cpu.now + cycles };
      this.cpu.addClockEvent(this.expired, cycles);
    }
    const multi = this.con.value & MVEC, level = best >> 2;
    if (level) { this.level = level; this.vector = vector; }
    this.cpu.request(level, multi ? vector : 0, multi ? (level === SHADOW_PRIORITY ? 1 : 0) : this.con.value & SS0 ? 1 : 0);
    if (level && this.mcu.asleep === 'sleep' && !this.cpu.requested) this.mcu.power('idle');   // (too low to wake the core)
  }
}
