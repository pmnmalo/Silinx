// silinx-cortexm - the RA4M1's I/O ports (#10124): each PORT's direction, output and input registers with the set and
// reset ones (PCNTR1 to PCNTR3), and each pin's PmnPFS with the same bits, its pull-up (PCR), open drain (NCODR), the
// peripheral it is given to (PMR, PSEL), written only once PWPR's B0WI is cleared, then its PFSWE set.
// The manual's (R01UH0887) section 19. Not modelled: the event link's (PCNTR4), the drive strength, the 5 V-tolerant pins' own rules.
import { Block } from './ra4m1-periph.js';
import { PSEL, RA4M1_PINS } from './ra4m1-maps.js';

const PODR = 1, PDR = 4, PCR = 0x10, NCODR = 0x40, ASEL = 0x8000, PMR = 0x10000;
const KEPT = 0x1f01fd75;   // (PmnPFS's bits a program writes)
const PORTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const INPUT_ONLY = new Set(['P200', 'P214', 'P215']);
// (every pin's function: [its port, its number, PSEL, the block's name])
const FUNCTIONS = Object.entries(PSEL).flatMap(([pin, fns]) => Object.entries(fns).map(([k, [block, signal]]) => ({ pin, port: Number(pin[1]), n: Number(pin.slice(2)), k: Number(k), block, signal })));
const pinOf = (port, n) => `P${port}${String(n).padStart(2, '0')}`;

class Port extends Block {
  constructor(soc, io, port) {
    super(soc, { name: `PORT${port}`, base: 0x40040000 + 0x20 * port }, { 0: 4, 4: 4, 8: 4, 12: 4 }, 0x20, { mirrored: true });
    Object.assign(this, { io, port });
  }

  bits(bit) { let v = 0; for (let n = 0; n < 16; n++) if (this.io.pfs[this.port * 16 + n] & bit) v |= 1 << n; return v; }

  read(off) {
    if (off === 0) return (this.bits(PODR) << 16) | this.bits(PDR);
    if (off !== 4) return 0;
    let v = 0;
    for (let n = 0; n < 16; n++) v |= this.io.input(this.port, n) << n;
    return v;
  }

  write(off, v) {
    const high = v >>> 16, low = v & 0xffff;
    for (let n = 0; n < 16; n++) {
      const i = this.port * 16 + n, b = 1 << n;
      if (!this.io.has.has(pinOf(this.port, n)) || INPUT_ONLY.has(pinOf(this.port, n))) continue;   // (reserved: read as 0)
      let p = this.io.pfs[i];
      if (off === 0) p = (p & ~(PODR | PDR)) | (high & b ? PODR : 0) | (low & b ? PDR : 0);
      else if (off === 8) { if (low & b) p |= PODR; else if (high & b) p &= ~PODR; }   // (POSR, PORR)
      if (p !== this.io.pfs[i]) { this.io.pfs[i] = p; this.io.refresh(this.port, n); }
    }
  }
}

export class Io extends Block {
  constructor(soc) {
    super(soc, { name: 'PFS', base: 0x40040800 }, Object.fromEntries(PORTS.flatMap((p) => Array.from({ length: 16 }, (_, n) => [64 * p + 4 * n, 4]))), 0x280, { mirrored: true });
    this.has = new Set(RA4M1_PINS);
    this.pfs = new Uint32Array(PORTS.length * 16);
    this.pwpr = new Block(soc, { name: 'PMISC', base: 0x40040d00 }, { 3: 1 }, 0x10);
    this.pwpr.read = () => this.protect;
    this.pwpr.write = (off, v) => { this.protect = (v & 0x80) | ((this.protect & 0x80) ? this.protect & 0x40 : v & 0x40); };
    this.ports = PORTS.map((p) => new Port(soc, this, p));
    this.reset();
  }

  reset() {
    this.protect = 0x80;
    this.kept = null;
    this.pfs.fill(0);
    // (the debug port's P108, P109, P110 and P300, the mode's P201, the USB's P914 and P915: 19.2.5's note 2)
    for (const [port, n, v] of [[1, 8, PMR | PCR], [1, 9, PMR], [1, 10, PMR | PCR], [2, 1, PCR], [3, 0, PMR | PCR], [9, 14, PMR], [9, 15, PMR]]) this.pfs[port * 16 + n] = v;
    this.refreshAll();
  }

  refreshAll() { for (const p of PORTS) for (let n = 0; n < 16; n++) this.refresh(p, n); }

  /** The pins given to a block (PMR, PSEL), as its FUNCTIONS: found once, until a PFS is written (asked at every edge of a bus). */
  givenTo(block) {
    this.kept ??= new Map();
    let pins = this.kept.get(block);
    if (!pins) this.kept.set(block, pins = FUNCTIONS.filter((f) => { const c = this.pfs[f.port * 16 + f.n]; return f.block === block && c & PMR && ((c >>> 24) & 31) === f.k; }));
    return pins;
  }

  /** The pins given to a block told again: its outputs changed. */
  refreshOf(block) { for (const f of this.givenTo(block)) this.refresh(f.port, f.n); }

  /** A pin's drive and pull told to the part. */
  refresh(port, n) {
    const name = pinOf(port, n);
    if (!this.has.has(name)) return;
    const c = this.pfs[port * 16 + n], given = c & PMR ? PSEL[name]?.[(c >>> 24) & 31] : null, drain = !!(c & NCODR) || !!given?.[0].startsWith('IIC');   // (an IIC's pins: open drain)
    let v = null, out = !(c & PMR) && !!(c & PDR);
    if (c & PMR) { v = given ? this.soc.block(given[0])?.output(given[1]) ?? null : null; out = given?.[1] === 'TXD' || v !== null; }
    else if (out) v = c & PODR;
    this.soc.pinChanged(name, drain && v === 1 ? null : v, (c & PCR) && !out ? 1 : null, drain);
  }

  /** What a program reads on a pin: its level, 0 when it floats or is analog. */
  input(port, n) { return this.pfs[port * 16 + n] & ASEL ? 0 : this.soc.pinLevel(pinOf(port, n)) ?? 0; }

  /** Whether a pin is an analog one (ASEL). */
  analog(pin) { return !!(this.pfs[Number(pin[1]) * 16 + Number(pin.slice(2))] & ASEL); }

  /** The first pin given to a block's signal, or null. */
  pinFor(block, signal) {
    for (const f of this.givenTo(block)) if (f.signal === signal) return f.pin;
    return null;
  }

  read(off) { const i = off >> 2; return (this.pfs[i] | (this.input(i >> 4, i & 15) << 1)) >>> 0; }

  write(off, v) {
    const i = off >> 2;
    if (!(this.protect & 0x40)) {
      this.soc.say(`${pinOf(i >> 4, i & 15)}'s PFS written while PWPR protects it (PFSWE is 0): the write is lost`, 'pwpr');
      return;
    }
    this.kept = null;
    this.pfs[i] = v & (INPUT_ONLY.has(pinOf(i >> 4, i & 15)) ? KEPT & ~(PDR | PODR) : KEPT);
    this.refresh(i >> 4, i & 15);
  }
}
