// silinx-cortexm - the STM32's flash interface (#6647, phase 4): its wait states (ACR, read by the RCC, stm32-rcc.js) and
// its programming, as a probe (core/stlink.js) or a program itself drives it, and the part's identity a probe reads.
//   - the F1's FPEC (PM0075, RM0008 3.3): KEYR's two keys unlock CR (a wrong key locks it until a reset, said); CR's PER
//     with AR and STRT erases a page (1 KB on the medium density parts), MER and STRT the whole flash; with PG a
//     halfword written into the flash programs it, and only an erased one (0xFFFF; but 0x0000) else PGERR; a byte or a
//     word is refused (PGERR, said); SR's EOP, PGERR, WRPRTERR written 1 to clear, the FLASH interrupt (EOPIE, ERRIE);
//   - the F4's (RM0368 3.5): KEYR the same; CR's SER with SNB and STRT erases a sector (16, 16, 16, 16, 64, 128… KB),
//     MER the whole flash; with PG a write of PSIZE's width programs its bits to 0 (a write of another width: PGPERR;
//     unaligned: PGAERR); a write without PG: PGSERR; SR's EOP, OPERR, WRPERR, PGAERR, PGPERR, PGSERR;
//   - the identity: DBGMCU_IDCODE (0xE0042000: DEV_ID, REV_ID) and DBGMCU_CR, the flash's size (F_SIZE, in KB:
//     0x1FFFF7E0 on the F1, 0x1FFF7A22 on the F4) and the 96-bit unique ID beside it.
// An operation ends at once (BSY never reads 1: the erase's 20-40 ms and the programming's microseconds are not timed);
// the option bytes (read and write protection) are not modelled: their registers read their unprotected values.
import { BusError } from './bus.js';
import { Peripheral } from './stm32-periph.js';

const KEY1 = 0x45670123, KEY2 = 0xcdef89ab;

/** The families' flash interfaces: their registers' base, ACR's reset, the identity's addresses, and the parts'
 *  DBGMCU_IDCODE (DEV_ID, REV_ID) and erase units. */
const F1 = { base: 0x40022000, acrReset: 0x30, idBase: 0x1ffff7e0, fSize: 0, uid: 8 };
const F4 = { base: 0x40023c00, acrReset: 0, idBase: 0x1fff7a10, fSize: 0x12, uid: 0 };
const FLASH_PARTS = {
  stm32f103c8: { idcode: 0x20036410, page: 1024 },
  stm32f401re: { idcode: 0x10016433, sectors: [16, 16, 16, 16, 64, 128, 128, 128].map(k => k * 1024) },
  stm32f411ce: { idcode: 0x10006431, sectors: [16, 16, 16, 16, 64, 128, 128, 128].map(k => k * 1024) },   // (RM0383 3.3 and 23.6.1)
  stm32f446re: { idcode: 0x10000421, sectors: [16, 16, 16, 16, 64, 128, 128, 128].map(k => k * 1024) },   // (RM0390 3.3 and 33.6.1)
};

const flashFamily = (family) => (family === 'f1' ? F1 : F4);

/** The flash interface's registers: ACR (the RCC's wait states) and the programming's. */
export class FlashInterface extends Peripheral {
  constructor(soc, rcc) {
    super(soc, { name: 'FLASH', base: flashFamily(soc.family).base, enable: null, irq: 4 });
    this.rcc = rcc;
    this.f1 = soc.family === 'f1';
    this.memory = soc.mcu.flash;
    this.spec = FLASH_PARTS[soc.partId] || {};
    this.memory.store = (off, size, value) => this.program(off, size, value);
    this.reset();
    identity(soc, this);
  }

  reset() {
    this.cr = this.f1 ? 0x80 : 0x80000000;   // LOCK
    this.sr = 0;
    this.ar = 0;
    this.key = 0;          // the keys written: 1 after KEY1
    this.keyLocked = false;
    this.update();
  }

  get locked() { return (this.cr & (this.f1 ? 0x80 : 0x80000000)) !== 0; }

  read(off) {
    switch (off) {
      case 0x00: return this.rcc.acr;
      case 0x0c: return this.sr;
      case 0x10: return this.cr >>> 0;
      case 0x14: return this.f1 ? this.ar : 0x0fffaaed;   // F4's OPTCR: no protection, RDP level 0
      case 0x1c: return this.f1 ? 0x03fffffc : 0;          // F1's OBR: no read protection, the user bytes erased
      case 0x20: return this.f1 ? 0xffffffff : 0;          // F1's WRPR: no page write-protected
      default: return 0;
    }
  }

  write(off, value) {
    if (off === 0x00) this.rcc.writeAcr(value);
    else if (off === 0x04) this.writeKey(value >>> 0);
    else if (off === 0x0c) { this.sr &= ~(value & (this.f1 ? 0x34 : 0xf3)); this.update(); }
    else if (off === 0x10) this.writeCr(value >>> 0);
    else if (off === 0x14 && this.f1) { if (!this.locked) this.ar = value >>> 0; }
  }

  writeKey(value) {
    if (this.keyLocked || !this.locked) return;
    if (this.key === 0 && value === KEY1) { this.key = 1; return; }
    if (this.key === 1 && value === KEY2) { this.key = 0; this.cr &= this.f1 ? ~0x80 : 0x7fffffff; return; }
    this.keyLocked = true;
    this.soc.say('FLASH->KEYR written with a wrong key: the flash stays locked until a reset', 'flash-key');
  }

  writeCr(value) {
    if (this.locked) return;
    if (this.f1) {
      this.cr = value & 0x16f7;
      if (value & 0x40) this.start(value);
    } else {
      this.cr = value & 0x8301037f;
      if (value & 0x10000) this.start(value);
      this.cr &= ~0x10000;
    }
    this.update();
  }

  /** CR's STRT: an erase. */
  start(cr) {
    const bytes = this.memory.bytes;
    if (cr & 4) { bytes.fill(0xff); this.done(); return; }   // MER
    if (this.f1 && (cr & 2)) {
      const page = this.spec.page, off = ((this.ar >>> 0) - 0x08000000) & ~(page - 1);
      if (off < 0 || off >= bytes.length) { this.soc.say(`FLASH->AR (0x${(this.ar >>> 0).toString(16)}) is not in the flash: no page erased`, 'flash-ar'); return; }
      bytes.fill(0xff, off, off + page);
      this.done();
    } else if (!this.f1 && (cr & 2)) {
      const snb = (cr >>> 3) & 15, sectors = this.spec.sectors;
      if (snb >= sectors.length) { this.sr |= 0x80; this.soc.say(`FLASH->CR's SNB (${snb}) names no sector of the part's flash`, 'flash-snb'); return; }
      const off = sectors.slice(0, snb).reduce((a, b) => a + b, 0);
      bytes.fill(0xff, off, off + sectors[snb]);
      this.done();
    }
  }

  done() { this.sr |= 0x01 << (this.f1 ? 5 : 0); }

  /** A write into the flash (its offset): programmed with CR's PG, as the family allows. */
  program(off, size, value) {
    const bytes = this.memory.bytes, view = this.memory.view;
    if (this.f1) {
      if (this.locked || !(this.cr & 1)) return this.refuse(off, 'the flash is written only with FLASH->CR\'s PG set (the FPEC unlocked)');
      if (size !== 2) { this.sr |= 0x04; this.soc.say('the F1\'s flash is programmed by halfwords: a byte or word write sets PGERR', 'flash-width'); this.update(); return; }
      const old = view.getUint16(off, true), v = value & 0xffff;
      if (old !== 0xffff && v !== 0) { this.sr |= 0x04; this.update(); return; }   // PGERR: not erased
      view.setUint16(off, v, true);
    } else {
      if (this.locked || !(this.cr & 1)) { this.sr |= 0x80; this.soc.say('a write into the flash without FLASH->CR\'s PG sets PGSERR', 'flash-pgs'); this.update(); return; }
      if (size !== 1 << ((this.cr >>> 8) & 3)) { this.sr |= 0x40; this.update(); return; }   // PGPERR
      if (off & (size - 1)) { this.sr |= 0x20; this.update(); return; }                    // PGAERR
      for (let i = 0; i < size; i++) bytes[off + i] &= (value >>> (8 * i)) & 0xff;
    }
    this.done();
    this.update();
  }

  refuse(off, why) { throw new BusError(0x08000000 + off, true, why); }

  /** The FLASH interrupt: EOP with EOPIE, an error with ERRIE. */
  update() {
    const eop = this.f1 ? this.sr & 0x20 : this.sr & 1, err = this.f1 ? this.sr & 0x14 : this.sr & 0xf2;
    const eopie = this.f1 ? this.cr & 0x1000 : this.cr & 0x1000000, errie = this.f1 ? this.cr & 0x400 : this.cr & 0x2000000;
    this.interrupt((eop && eopie) || (err && errie));
  }
}

/** DBGMCU and the flash's size and unique ID, on the bus. */
function identity(soc, flash) {
  const f = flashFamily(soc.family), idcode = flash.spec.idcode ?? 0;
  let dbgCr = 0;
  soc.bus.device('DBGMCU', 0xe0042000, 0x10, {
    read: (off) => (off === 0 ? idcode : off === 4 ? dbgCr : 0),
    write: (off, size, value) => { if (off === 4) dbgCr = value >>> 0; },
  });
  const kb = soc.mcu.flash.size / 1024, uid = [0x00320041, 0x3134510b, 0x36373733];
  soc.bus.device('ID', f.idBase, 0x20, {
    read: (off, size) => {
      const word = (o) => (o === (f.fSize & ~3) ? kb << ((f.fSize & 3) * 8) : o >= f.uid && o < f.uid + 12 ? uid[(o - f.uid) >> 2] : 0);
      const v = word(off & ~3) >>> ((off & 3) * 8);
      return size === 4 ? v >>> 0 : v & (size === 2 ? 0xffff : 0xff);
    },
  });
}
