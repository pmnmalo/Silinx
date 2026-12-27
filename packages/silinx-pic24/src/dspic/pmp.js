// silinx-pic24/dspic - the dsPIC33EP512MU810's parallel master port (#5506, DS70616G section 28), in its two master modes: a write of PMDIN1 is
// a write cycle, a read of it gives the last cycle's byte and starts a read cycle (so the first one's is stale), at PMADDR's address on the
// lines PMAEN enables, its chip selects as CSF has them, the address moved after each cycle (INCM); MODE16 two bytes a cycle, the low one
// first; BUSY for the cycle's time (WAITB, WAITM, WAITE), IRQ 45 at its end with IRQM 01. A device on the bus (the Explorer 16/32's LCD,
// pmp.attach, as the PIC24's pmp.js) answers its cycles, those whose strobe is enabled (PTWREN, PTRDEN); one with a direction
// and an enable (`rwE`, an LCD's R/W on PMRD and E on PMWR) only those of Master Mode 1, both active high (WRSP, RDSP): in
// Master Mode 2 PMRD, high in a write, is its R/W saying a read (#11227).
//
// Not modelled: the slave modes and the multiplexed addresses (ADRMUX), said; the strobes' waveforms, their polarities, PMBE.

const PMCON = 0x0600, PMMODE = 0x0602, PMADDR = 0x0604, PMDOUT2 = 0x0606, PMDIN1 = 0x0608, PMDIN2 = 0x060a, PMAEN = 0x060c, PMSTAT = 0x060e, IRQ = 45;
const PMPEN = 0x8000, PTWREN = 0x0200, PTRDEN = 0x0100, WRSP = 2, RDSP = 1, BUSY = 0x8000, MODE16 = 0x0400;
const RW_E = "the LCD takes nothing from the parallel port: its R/W is on PMRD and its E on PMWR, Master Mode 1 with both enabled and active high (PMMODE's MODE 11; PMCON's PTWREN, PTRDEN, WRSP and RDSP)";

export class DspPmp {
  constructor(mcu) {
    Object.assign(this, { mcu, devices: [], event: null });
    mcu.register(PMCON, { reset: 0, mask: 0xbfff, write: (v) => { if (!(v & PMPEN)) this.stop(); else this.check(); } });
    mcu.register(PMMODE, { reset: 0, mask: 0x7fff, write: () => this.check() });
    for (const a of [PMADDR, PMDOUT2, PMDIN2, PMAEN]) mcu.register(a, { reset: 0 });
    mcu.register(PMDIN1, { reset: 0, read: () => this.read(), write: (v, old) => { mcu.set(PMDIN1, old); this.start(v); } });
    mcu.register(PMSTAT, { reset: 0x008f, mask: 0x4040 });
    mcu.attach(this);
  }

  get mode() { return (this.mcu.get(PMMODE) >> 8) & 3; }
  get master() { return (this.mcu.get(PMCON) & PMPEN) !== 0 && this.mode >= 2; }
  /** A cycle's time (s): the wait states', or one peripheral clock with WAITM 0. */
  get cycleTime() {
    const m = this.mcu.get(PMMODE), waitm = (m >> 2) & 15;
    return (waitm ? ((m >> 6) & 3) + 1 + waitm + 1 + (m & 3) + 1 : 1) / this.mcu.fpb;
  }

  /** A device on chip select cs (1, 2, or 'any': its strobe any cycle's): its write(address, byte) and read(address) -> byte;
   *  rwE: it has a direction (PMRD) and an enable (PMWR), active high, not two strobes. */
  attach(cs, device) { this.devices.push({ cs, ...device }); }

  check() {
    const say = (text) => this.mcu.cpu.say('warning', text, text);
    if (!(this.mcu.get(PMCON) & PMPEN)) return;
    if (this.mode < 2) say("the parallel port's slave modes (PMMODE's MODE 0x) are not emulated: it answers no master");
    else if ((this.mcu.get(PMCON) >> 11) & 3) say("the parallel port's multiplexed addresses (PMCON's ADRMUX) are not emulated: taken as on pins of their own");
  }

  // PMDIN1 read: the last cycle's data, and the next cycle
  read() {
    const v = this.mcu.get(PMDIN1);
    this.start(null);
    return v;
  }

  // a cycle (v: the data written; null: a read), its end after the wait states
  start(v) {
    const mcu = this.mcu;
    if (!this.master) return;
    if (this.event) { mcu.cpu.say('warning', "PMDIN1 used while the parallel port is busy (PMMODE's BUSY): no cycle", 'pmp-busy'); return; }
    const bytes = mcu.get(PMMODE) & MODE16 ? 2 : 1, addr = mcu.get(PMADDR);
    if (v != null) for (let k = 0; k < bytes; k++) this.cycle(addr, (v >> (8 * k)) & 0xff);
    mcu.set(PMMODE, mcu.get(PMMODE) | BUSY);
    this.event = mcu.schedule(mcu.time + bytes * this.cycleTime * 1e12, () => {
      this.event = null;
      const m = mcu.get(PMMODE), step = [0, 1, -1, 0][(m >> 11) & 3];
      if (v == null) { let d = 0; for (let k = 0; k < bytes; k++) d |= this.cycle(addr, null) << (8 * k); mcu.set(PMDIN1, d); }
      if (step) mcu.set(PMADDR, mcu.get(PMADDR) + step);   // (written meanwhile: the new address)
      mcu.set(PMMODE, m & ~BUSY);
      if (((m >> 13) & 3) === 1) mcu.cpu.raise(IRQ);
    });
  }

  // a byte on the bus: to the devices selected, by the strobe when it is enabled
  cycle(addr, v) {
    const con = this.mcu.get(PMCON), csf = (con >> 6) & 3, strobe = this.mode === 3 ? PTWREN | PTRDEN : v == null ? PTRDEN : PTWREN;
    const strobed = (con & strobe) === strobe, rwE = strobed && this.mode === 3 && (con & (WRSP | RDSP)) === (WRSP | RDSP);
    const selected = (cs) => cs === 'any' || (cs === 2 && (csf === 1 || csf === 2) && addr & 0x8000) || (cs === 1 && csf === 2 && addr & 0x4000);
    const lines = csf === 2 ? 0x3fff : csf === 1 ? 0x7fff : 0xffff, at = addr & this.mcu.get(PMAEN) & lines;
    let d = 0;
    for (const dev of this.devices) if (selected(dev.cs)) {
      if (dev.rwE && !rwE) this.mcu.cpu.say('warning', RW_E, 'pmp-lcd');
      else if (!strobed) continue;
      else if (v == null) d = dev.read?.(at) ?? 0; else dev.write?.(at, v);
    }
    return d & 0xff;
  }

  stop() { this.mcu.cancel(this.event); this.event = null; this.mcu.set(PMMODE, this.mcu.get(PMMODE) & ~BUSY); }
  reset() { this.mcu.cancel(this.event); this.event = null; }
}
