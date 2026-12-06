// silinx-msp430 - the G2553's flash memory controller (#7362, SLAU144 chapter 7): FCTL1, FCTL2, FCTL3 at 0x0128-0x012C,
// word registers with their password (0xA5 written in the upper byte, 0x96 read; another value sets KEYV and is a PUC,
// KEYV kept until a power-on), so that a program writes and erases its own flash: its information memory's four 64-byte
// segments (D 0x1000, C 0x1040, B 0x1080, A 0x10C0: segment A's calibration constants protected by LOCKA, which a 1
// written toggles) and its main memory's 512-byte segments.
//
// The flash timing generator: FSSELx's clock (ACLK, MCLK, SMCLK) divided by FNx + 1, fFTG, said once when it is outside
// 257 kHz to 476 kHz; its stopped clock fails the operation (FAIL). The operations (LOCK cleared; each sets BUSY for its
// time): a byte or word write with WRT (30 fFTG cycles), its bits only cleared (a 1 needs an erase: said once, the bits
// ANDed; a word written more than twice between erasures said once); a segment erase with ERASE (4819 cycles), a mass
// erase with MERAS (the main memory; with ERASE too, the information memory as well unless LOCKA), started by a dummy
// write into what it erases (BUSY, ERASE and MERAS cleared at its end); a block write with BLKWRT and WRT, from the RAM
// only (25 cycles its first byte or word, 18 each after it, WAIT clear meanwhile; BLKWRT cleared ends it 6 cycles later).
// While BUSY the flash reads 0x3FFF (the CPU fetching JMP $ waits for the operation, as SLAU144 §7.3.4 has it) and the
// interrupts wait. EMEX stops an operation (FCTL1's bits reset; its result unpredictable on a device: left as it was).
//
// Access violations (ACCVIFG; its NMI with ACCVIE, which its acceptance clears): a write to the flash with WRT 0 (and no
// erase) or while it is locked (LOCK), a write while a byte or word write or an erase is under way, one while WAIT is
// clear in a block write (LOCK set too), a block write started from the flash (LOCK set too), FCTL1 written while an
// erase or a byte or word write is under way or while WAIT is clear, FCTL2 while BUSY. Each is said once.
//
// Not modelled: the cumulative programming time (tCPT), the marginal read mode, a watchdog or a reset during an erase
// (the operation stopped, the flash as it was).

const PW = 0xa5, PW_READ = 0x9600;
const BLKWRT = 0x80, WRT = 0x40, MERAS = 0x04, ERASE = 0x02;
const FAIL = 0x80, LOCKA = 0x40, EMEX = 0x20, LOCK = 0x10, WAIT = 0x08, ACCVIFG = 0x04, KEYV = 0x02, BUSY = 0x01;
const T = { word: 30, segment: 4819, mass: 10593, first: 25, next: 18, end: 6 };
const INFO = [0x1000, 0x10ff], MAIN = [0xc000, 0xffff], SEG_A = 0x10c0;
const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(4, '0')}`;

export function attachFlash(cpu) {
  const bus = cpu.bus;
  const s = { ctl1: 0, ctl2: 0x42, ctl3: LOCKA | LOCK | WAIT, op: null, event: null, block: null, writes: new Map() };
  const say = (key, text) => bus.say(`flash ${key}`, text);
  const clockOf = () => ['ACLK', 'MCLK', 'SMCLK', 'SMCLK'][(s.ctl2 >> 6) & 3];
  const ftg = () => cpu.clocks.freq(clockOf()) / ((s.ctl2 & 0x3f) + 1);
  const violation = (key, text, lock = false) => { s.ctl3 |= ACCVIFG | (lock ? LOCK : 0); say(`accv ${key}`, `a flash access violation (ACCVIFG): ${text}`); };
  const busy = () => !!(s.ctl3 & BUSY);
  // (while BUSY: the flash reads 0x3FFF, the interrupts wait)
  const hold = (on) => { bus.nvmHold = on ? (addr) => bus.regionAt(addr)?.nvm === 'flash' : null; };
  // an operation of `cycles` fFTG cycles: BUSY until its end, then `done`
  const operate = (op, cycles, done) => {
    const f = ftg();
    if (!f) { s.ctl3 |= FAIL; say('fail', `the flash timing generator has no clock (FSSELx ${clockOf()} stopped): the operation fails (FAIL)`); return false; }
    if (f < 257e3 || f > 476e3) say('ftg', `the flash timing generator runs at ${Math.round(f / 1e3)} kHz, outside 257 to 476 kHz (FCTL2's FSSELx and FNx): a real device's write or erase is unreliable then`);
    s.op = op;
    s.ctl3 |= BUSY;
    hold(true);
    s.event = cpu.addClockEvent(() => { s.event = null; done(); }, Math.max(1, Math.round((cycles / f) * cpu.clocks.freq('MCLK'))));
    return true;
  };
  const finish = () => { s.op = null; s.ctl3 &= ~BUSY; hold(false); };
  const stop = () => { if (s.event) cpu.clearClockEvent(s.event); s.event = null; s.block = null; finish(); s.ctl3 |= WAIT; };

  // a byte or a word programmed: its bits cleared only
  const program = (addr, value, size) => {
    for (let k = 0; k < size; k++) {
      const a = addr + k, v = (value >> (8 * k)) & 0xff;
      if (v & ~bus.mem[a]) say('one', `a flash write sets a 0 bit to 1 at ${hex(a)}: only an erase does (the bits written are ANDed with the flash's)`);
      bus.mem[a] &= v;
    }
    const w = addr & ~1, n = (s.writes.get(w) ?? 0) + 1;
    s.writes.set(w, n);
    if (n > 2) say('twice', `the flash word at ${hex(w)} is written more than twice between erasures (SLAU144 §7.3.3: it may be damaged)`);
  };
  const erased = (lo, hi) => {
    bus.mem.fill(0xff, lo, hi + 1);
    for (const w of [...s.writes.keys()]) if (w >= lo && w <= hi) s.writes.delete(w);
  };
  const inInfo = (a) => a >= INFO[0] && a <= INFO[1];
  // a dummy write's erase: the segment holding it, or the main memory (and the information memory)
  const erase = (addr) => {
    const mass = !!(s.ctl1 & MERAS), all = mass && !!(s.ctl1 & ERASE);
    const lockA = !!(s.ctl3 & LOCKA);
    if (!mass && inInfo(addr) && addr >= SEG_A && lockA) { say('locka', `a segment erase of the information memory's segment A (${hex(addr)}) while LOCKA protects it: not erased`); return; }
    const ranges = !mass ? [inInfo(addr) ? [addr & ~0x3f, (addr & ~0x3f) + 0x3f] : [addr & ~0x1ff, (addr & ~0x1ff) + 0x1ff]]
      : [MAIN, ...(all && !lockA ? [INFO] : [])];
    operate('erase', mass ? T.mass : T.segment, () => { for (const [lo, hi] of ranges) erased(lo, hi); s.ctl1 &= ~(MERAS | ERASE); finish(); });
  };
  // a write to the flash by the CPU: an erase's dummy write, a byte or word write, a block write's next one
  bus.nvmWrite = (addr, value, size) => {
    const wait = !!(s.ctl3 & WAIT);
    if (s.op === 'block') {
      if (!wait) { violation('block wait', `a block write's next byte or word at ${hex(addr)} written while WAIT is clear (FCTL3): lost, LOCK set`, true); return; }
      if (addr >> 6 !== s.block) say('block', `a block write goes past its 64-byte block (${hex(addr)}): each block is written by a block write of its own`);
      program(addr, value, size);
      s.ctl3 &= ~WAIT;
      if (s.event) cpu.clearClockEvent(s.event);
      const f = ftg();
      s.event = cpu.addClockEvent(() => { s.event = null; s.ctl3 |= WAIT; }, Math.max(1, Math.round((T.next / f) * cpu.clocks.freq('MCLK'))));
      return;
    }
    if (busy()) { violation('busy', `a write to the flash at ${hex(addr)} while it is being ${s.op === 'erase' ? 'erased' : 'written'} (BUSY): lost`); return; }
    if (s.ctl3 & LOCK) { violation('lock', `a write to the flash at ${hex(addr)} while it is locked (FCTL3's LOCK): lost`); return; }
    if (s.ctl1 & (ERASE | MERAS)) { erase(addr); return; }
    if (!(s.ctl1 & WRT)) { violation('wrt', `a write to the flash at ${hex(addr)} with FCTL1's WRT clear: lost`); return; }
    if (inInfo(addr) && addr >= SEG_A && s.ctl3 & LOCKA) { say('locka', `a write to the information memory's segment A (${hex(addr)}) while LOCKA protects it: lost`); return; }
    if (s.ctl1 & BLKWRT) {
      if (bus.regionAt(cpu.lastPc)?.nvm === 'flash') { violation('block flash', 'a block write started by a program in the flash (only the RAM\'s may: SLAU144 §7.3.3): lost, LOCK set', true); return; }
      program(addr, value, size);
      s.block = addr >> 6;
      s.ctl3 &= ~WAIT;
      operate('block', T.first, () => { s.ctl3 |= WAIT; });
      return;
    }
    operate('word', T.word, () => { program(addr, value, size); finish(); });
  };

  // FCTLx: the password checked (a wrong one KEYV and a PUC), then each register's write
  const reg = (addr, read, write) => bus.attach(addr, {
    read: () => PW_READ | read(),
    write: (v, mask) => {
      if (mask !== 0xffff || v >> 8 !== PW) { s.ctl3 |= KEYV; cpu.requestReset(`a flash controller register (${hex(addr)}) written with a wrong password (${hex(v & mask)})`); return; }
      write(v & 0xff);
    },
  });
  reg(0x0128, () => s.ctl1, (v) => {
    if (s.op === 'block' && s.ctl3 & WAIT) {
      s.ctl1 = v & 0xc6;
      // (BLKWRT cleared: the block's end, BUSY cleared after tend)
      if (!(v & BLKWRT)) { s.op = 'end'; s.event = cpu.addClockEvent(() => { s.event = null; s.block = null; finish(); }, Math.max(1, Math.round((T.end / ftg()) * cpu.clocks.freq('MCLK')))); }
      return;
    }
    if (busy()) { violation('fctl1', `FCTL1 written while the flash is ${s.op === 'block' ? 'being block written and WAIT is clear' : s.op === 'erase' ? 'being erased' : 'being written'}: ignored`); return; }
    s.ctl1 = v & 0xc6;
  });
  reg(0x012a, () => s.ctl2, (v) => {
    if (busy()) { violation('fctl2', 'FCTL2 written while the flash is busy (BUSY): ignored'); return; }
    s.ctl2 = v;
  });
  reg(0x012c, () => s.ctl3, (v) => {
    // (EMEX: the operation stopped, FCTL1's bits reset)
    if (v & EMEX && busy()) { stop(); s.ctl1 = 0; say('emex', 'a flash operation stopped by EMEX: its result is unpredictable on a device (the flash left as it was)'); }
    // (LOCK set in a block write while WAIT: its end, normally)
    if (v & LOCK && s.op === 'block' && s.ctl3 & WAIT) { stop(); s.ctl1 &= ~(BLKWRT | WRT); }
    const toggled = v & LOCKA ? s.ctl3 ^ LOCKA : s.ctl3;
    s.ctl3 = (toggled & (LOCKA | WAIT | BUSY)) | (v & (FAIL | LOCK | ACCVIFG | KEYV));
  });
  cpu.addInterrupt({ vector: 0xfffc, pending: () => !!(s.ctl3 & ACCVIFG) && cpu.sfr.get('ACCVIE'), accept: () => cpu.sfr.set('ACCVIE', false) });
  const api = {
    get busy() { return busy(); },
    /** A power-on's or a PUC's: the registers as they reset (KEYV kept by a PUC), nothing under way. */
    reset(powerOn) {
      stop();
      const keyv = powerOn ? 0 : s.ctl3 & KEYV;
      Object.assign(s, { ctl1: 0, ctl2: 0x42, ctl3: LOCKA | LOCK | WAIT | keyv, op: null });
    },
  };
  cpu.holdInterrupts = busy;
  cpu.flash = api;
  return api;
}
