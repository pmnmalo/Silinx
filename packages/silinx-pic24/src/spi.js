// silinx-pic24 - the SPI modules, SPI1 to SPI3 (#5481, DS30010074 section 16), in master mode: SPIxCON1L (SPIEN,
// MODE32 / MODE16: 8, 16 or 32 bits, MSTEN, CKP, CKE, ENHBUF), SPIxBRGL (Fsck = Fpb / (2 · (BRG + 1))), SPIxBUF, SPIxSTATL
// (SPIRBF, SPITBF, SPITBE, SPIRBE, SPIROV, SPIBUSY, SRMT), a word written to the buffer shifted out at the clock's rate, one
// written meanwhile waiting in the buffer (SPITBF, #11030), and the word shifted in at its end; the receive (SPI1 IRQ 58, SPI2 59, SPI3 60), transmit (10, 33, 91) and general (9,
// 32, 90, with SPIxIMSK1's SPIRBFEN and SPITBEN) interrupts. A device on the bus (the Explorer 16/32's 25LC256,
// spi.onTransfer) answers each word with its reply: the program's PPS mapping and the device's chip select decide
// whether it hears it. The word's waveforms on the pins (#6074): SCK's cycles and SDO's bits (MSB first) on the pins
// the program maps SCKxOUT and SDOx to, at the module's rate and mode (CKP SCK's rest level; CKE 1 the data changing
// on the active-to-rest edge: SPI mode 0 or 2, CKE 0 mode 1 or 3), SDI's pin read at each bit's sampling edge (SMP 1:
// at the end of its bit), the word read the pins' when no device answers (a link's peripheral, the System's); SCK at
// its rest level while the module is an enabled master.
//
// Not modelled: the slave mode, the framed and audio modes, the enhanced buffer's FIFOs beyond one word (ENHBUF's
// 8 deep: one word at a time), DISSCK and DISSDO, SPIxURDT, the sign extension.

const SPIS = [
  { n: 1, base: 0x03f4, rx: 58, tx: 10, gen: 9 },
  { n: 2, base: 0x0410, rx: 59, tx: 33, gen: 32 },
  { n: 3, base: 0x042c, rx: 60, tx: 91, gen: 90 },
];
const CON1L = 0x0, CON1H = 0x2, CON2L = 0x4, STATL = 0x8, STATH = 0xa, BUFL = 0xc, BUFH = 0xe, BRGL = 0x10, IMSK1 = 0x14, IMSK2 = 0x16;
const SPIEN = 0x8000, MSTEN = 0x0020, CKP = 0x0040, CKE = 0x0100, SMP = 0x0200, SPIRBF = 0x0001, SPITBF = 0x0002, SPITBE = 0x0008, SPIRBE = 0x0020, SPIROV = 0x0040, SRMT = 0x0080, SPIBUSY = 0x0800;

/** An SPI module: the PIC24FJ1024GB610's, the base of a dsPIC33's (dspic/spi.js, #5506), with its own registers (setUp, con, sck). */
export class Spi {
  /** pins: { out(signal, level, t): SCK's or SDO's level ('SCK', 'SDO'; undefined: not driven) from time t (ps) on, its event when it is to come,
   *  sdi(): SDI's pin's level now (0, 1, null floating), undefined when no pin is SDI's } (gb610.js: PPS's). */
  constructor(mcu, { n, base, rx, tx, gen }, pins = { out() {}, sdi() {} }) {
    Object.assign(this, { mcu, n, base, irq: { rx, tx, gen }, pins });
    this.samples = [];      // the word's SDI levels read so far
    this.devices = [];      // fn(word, bits) -> reply, or undefined (not selected)
    this.rxWord = 0;
    this.busy = null;       // the word in the shift register: its end's clock event
    this.waiting = null;    // the word in the transmit buffer: { word, bits }
    this.sent = false;      // (a word sent since the module is on, none left: SRMT; 0 at the reset, table 4-7)
    this.events = [];       // the word's SDI readings and pins' edges to come (a module turned off drives them no more, #10639)
    this.setUp(mcu, base);
    mcu.attach(this);
  }

  setUp(mcu, base) {
    mcu.register(base + CON1L, { reset: 0, mask: 0xbf7f, write: (v, old) => {
      if (!(v & SPIEN) && old & SPIEN) this.stop();
      if (v & SPIEN && !(v & MSTEN)) mcu.cpu.say('warning', `${this.name}: the slave mode (SPIxCON1L's MSTEN 0) is not emulated: it shifts nothing`, `${this.name}-slave`);
      this.rest();
    } });
    mcu.register(base + CON1H, { reset: 0 });
    mcu.register(base + CON2L, { reset: 0, mask: 0x001f });
    mcu.register(base + STATL, { reset: SPITBE | SPIRBE, mask: SPIROV, read: () => this.status() });
    mcu.register(base + STATH, { reset: 0, mask: 0 });
    mcu.register(base + BUFL, { reset: 0, read: () => this.read(0), write: (v) => this.write(v, 0) });
    mcu.register(base + BUFH, { reset: 0, read: () => this.read(1), write: (v) => this.write(v, 1) });
    mcu.register(base + BRGL, { reset: 0, mask: 0x1fff });
    mcu.register(base + IMSK1, { reset: 0 });
    mcu.register(base + IMSK2, { reset: 0 });
  }

  get con() { return this.mcu.get(this.base + CON1L); }
  get bits() { const m = (this.con >> 10) & 3; return m >= 2 ? 32 : m ? 16 : 8; }
  /** The clock's frequency: Fpb / (2 · (SPIxBRGL + 1)). */
  get sck() { return this.mcu.fpb / (2 * (this.mcu.get(this.base + BRGL) + 1)); }
  get name() { return `SPI${this.n}`; }

  /** A device on the bus: fn(word, bits) -> its reply, or undefined when it does not hear the word. */
  onTransfer(fn) { this.devices.push(fn); }

  status() {
    let s = this.mcu.get(this.base + STATL) & SPIROV;
    if (this.full) s |= SPIRBF; else s |= SPIRBE;
    s |= this.waiting ? SPITBF : SPITBE;
    if (this.busy) s |= SPIBUSY; else if (this.sent) s |= SRMT;
    return s;
  }

  // a word to the buffer (its 32 bits in BUFH:BUFL: the write of BUFL starts an 8- or 16-bit word, of BUFH a 32-bit
  // one): to the shift register at once when it is free (DS70005136A figure 3-2, note 3), else when it is
  write(v, half) {
    if (!(this.con & SPIEN) || !(this.con & MSTEN)) return;
    if (this.bits === 32 && half === 0) { this.lowHalf = v; return; }
    if (this.waiting) { this.mcu.cpu.say('warning', `${this.name}: SPIxBUF written while its transmit buffer is full (SPITBF): the word is lost`, `${this.name}-tbf`); return; }
    const bits = this.bits, word = bits === 32 ? ((v << 16) | (this.lowHalf ?? 0)) >>> 0 : v & (bits === 16 ? 0xffff : 0xff);
    if (this.busy) this.waiting = { word, bits }; else this.shiftOut(word, bits);
  }

  // a word in the shift register: out over its bits' time, the reply in at the end
  shiftOut(word, bits) {
    const end = this.mcu.time + bits / this.sck * 1e12;
    this.wave(word, bits);
    this.busy = this.mcu.schedule(end, () => this.done(word, bits));
  }

  // SCK's and SDO's levels while the module is an enabled master: SCK at its rest level (CKP), SDO low; else not driven
  rest() {
    const on = (this.con & SPIEN) && (this.con & MSTEN), t = this.mcu.time;
    this.pins.out('SCK', on ? (this.con & CKP ? 1 : 0) : undefined, t);
    if (!on) this.pins.out('SDO', undefined, t); else if (!this.idle) this.pins.out('SDO', 0, t);
    this.idle = !!on;
  }

  // a word's waveforms from now: each bit on SDO, SCK's leading (rest to active) and trailing edges, SDI read at its
  // sampling edge (CKE 1: data out half a cycle before the leading edge, read on it; CKE 0: out on the leading edge,
  // read just before the trailing one; SMP 1: read at the bit's end)
  wave(word, bits) {
    const t0 = this.mcu.time, half = 1e12 / this.sck / 2, con = this.con, cpol = con & CKP ? 1 : 0, cke = !!(con & CKE), late = !!(con & SMP);
    this.samples = [];
    for (let i = 0; i < bits; i++) {
      const bit = Number((BigInt(word) >> BigInt(bits - 1 - i)) & 1n), lead = t0 + (2 * i + 1) * half, trail = lead + half;
      this.events.push(this.pins.out('SDO', bit, cke ? lead - half : lead), this.pins.out('SCK', 1 - cpol, lead), this.pins.out('SCK', cpol, trail));
      const at = late ? trail - half / 4 : cke ? lead : trail - half / 8;
      this.events.push(this.mcu.schedule(at, () => this.samples.push(this.pins.sdi())));
    }
  }

  done(word, bits) {
    this.busy = null;
    this.sent = true;
    this.events = [];
    let reply;
    for (const fn of this.devices) { const r = fn(word, bits); if (r !== undefined) reply = r; }
    // (no device: the word the SDI pin gave, a floating bit a 1; no pin SDI's: ones)
    const mask = bits === 32 ? 0xffffffff : (1 << bits) - 1;
    if (reply === undefined && this.samples.length === bits && this.samples.some((v) => v !== undefined)) {
      reply = this.samples.reduce((w, v) => w * 2 + (v === 0 ? 0 : 1), 0);
    }
    const lost = this.full || !!this.deaf;
    if (!lost) { this.rxWord = (reply ?? mask) >>> 0; this.full = true; }
    this.received(lost);
    const next = this.waiting;
    this.waiting = null;
    if (next) this.shiftOut(next.word, next.bits);
  }

  // a word in (lost: the buffer was full): SPIROV, its interrupts
  received(lost) {
    if (lost) this.mcu.set(this.base + STATL, this.mcu.get(this.base + STATL) | SPIROV);
    const cpu = this.mcu.cpu, imsk = this.mcu.get(this.base + IMSK1);
    cpu.raise(this.irq.rx);
    cpu.raise(this.irq.tx);
    if (imsk & 0x0009) cpu.raise(this.irq.gen);
  }

  // SPIxBUF read: the word received (BUFL its low half; a 32-bit word's read ends at BUFH)
  read(half) {
    const v = half ? this.rxWord >>> 16 : this.rxWord & 0xffff;
    if (this.bits !== 32 || half) this.full = false;
    return v;
  }

  stop() {
    this.mcu.cancel(this.busy);
    for (const e of this.events) this.mcu.cancel(e);
    this.events = [];
    this.busy = this.waiting = null;
    this.sent = this.full = false;
  }
  reset() { this.stop(); this.lowHalf = 0; this.idle = false; this.rest(); }
}

/** The three SPI modules; pins(n): SPIn's pins' hooks (Spi's constructor's). */
export function createSpis(mcu, pins = () => undefined) { return SPIS.map((s) => new Spi(mcu, s, pins(s.n))); }
