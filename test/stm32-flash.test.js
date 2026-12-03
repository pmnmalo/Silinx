// The STM32's flash interface in the Cortex-M emulator (#6647, phase 4; packages/silinx-cortexm/src/stm32-flash.js),
// against PM0075 (the F1's FPEC) and RM0368 3.5 (the F4's): the keys' unlock and a wrong key's lock until a reset, the
// F1's halfword programming of erased halfwords only (PGERR; 0x0000 allowed), its page and mass erases, a byte or word
// refused; the F4's PSIZE width (PGPERR), alignment (PGAERR), a write without PG (PGSERR), its sectors' erase, its bits
// programmed to 0 only; SR's flags written 1 to clear, the FLASH interrupt; the part's identity (DBGMCU_IDCODE, F_SIZE,
// the unique ID); a system reset locks the flash again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStm32 } from '../packages/silinx-cortexm/src/index.js';

const F1 = 0x40022000, F4 = 0x40023c00, KEYR = 4, SR = 0x0c, CR = 0x10, AR = 0x14;
const FLASH = 0x08000000, ISPR0 = 0xe000e200;
const unlock = (bus, base) => { bus.write(base + KEYR, 4, 0x45670123); bus.write(base + KEYR, 4, 0xcdef89ab); };
const said = (soc) => soc.cpu.log.map((l) => l.message);

test('the F1\'s FPEC: unlocked by its keys, halfwords programmed when erased, pages and the whole flash erased', () => {
  const soc = createStm32('stm32f103c8'), bus = soc.bus;
  assert.throws(() => bus.write(FLASH, 2, 0x1234), { message: 'write to 0x08000000: the flash is written only with FLASH->CR\'s PG set (the FPEC unlocked)' });
  assert.equal(bus.read(F1 + CR, 4), 0x80, 'LOCK at reset');
  bus.write(F1 + CR, 4, 1);
  assert.equal(bus.read(F1 + CR, 4), 0x80, 'CR locked: the write ignored');
  unlock(bus, F1);
  assert.equal(bus.read(F1 + CR, 4), 0);
  bus.write(F1 + CR, 4, 1);   // PG
  bus.write(FLASH + 2, 2, 0x1234);
  assert.equal(bus.read(FLASH, 4), 0x1234ffff);
  assert.equal(bus.read(F1 + SR, 4), 0x20, 'EOP');
  bus.write(F1 + SR, 4, 0x20);
  bus.write(FLASH + 2, 2, 0x5678);
  assert.equal(bus.read(FLASH, 4), 0x1234ffff, 'not erased: not programmed');
  assert.equal(bus.read(F1 + SR, 4), 0x04, 'PGERR');
  bus.write(F1 + SR, 4, 0x04);
  bus.write(FLASH + 2, 2, 0);
  assert.equal(bus.read(FLASH, 4), 0x0000ffff, '0x0000 over a programmed halfword');
  bus.write(FLASH + 4, 4, 0);
  bus.write(FLASH + 8, 1, 0);
  assert.equal(bus.read(FLASH + 4, 4), 0xffffffff, 'a word or a byte: not programmed');
  assert.equal(bus.read(F1 + SR, 4) & 0x04, 0x04);
  assert.deepEqual(said(soc), ['the F1\'s flash is programmed by halfwords: a byte or word write sets PGERR']);
  bus.write(F1 + SR, 4, 0x34);
  bus.write(FLASH + 1024, 2, 0xabcd);
  bus.write(F1 + CR, 4, 2); bus.write(F1 + AR, 4, FLASH + 1500); bus.write(F1 + CR, 4, 0x42);   // PER, page 1
  assert.deepEqual([bus.read(FLASH, 4), bus.read(FLASH + 1024, 4)], [0x0000ffff, 0xffffffff], 'page 1 erased, page 0 kept');
  bus.write(F1 + CR, 4, 4); bus.write(F1 + CR, 4, 0x44);   // MER
  assert.equal(bus.read(FLASH, 4), 0xffffffff, 'all erased');
  bus.write(F1 + CR, 4, 0x80);
  assert.equal(bus.read(F1 + CR, 4), 0x80, 'locked by LOCK');
});

test('the F1: a wrong key locks the FPEC until a reset; EOP\'s interrupt; a system reset locks it again', () => {
  const soc = createStm32('stm32f103c8'), bus = soc.bus;
  bus.write(F1 + KEYR, 4, 0x45670123);
  bus.write(F1 + KEYR, 4, 0x12345678);
  unlock(bus, F1);
  assert.equal(bus.read(F1 + CR, 4), 0x80, 'still locked');
  assert.deepEqual(said(soc), ['FLASH->KEYR written with a wrong key: the flash stays locked until a reset']);
  soc.resetPeripherals();
  unlock(bus, F1);
  assert.equal(bus.read(F1 + CR, 4), 0, 'unlocked after the reset');
  bus.write(F1 + CR, 4, 0x1001);   // PG, EOPIE
  bus.write(FLASH, 2, 0);
  assert.equal(bus.read(ISPR0, 4) & (1 << 4), 1 << 4, 'the FLASH interrupt (IRQ 4) pending');
  soc.resetPeripherals();
  assert.equal(bus.read(F1 + CR, 4), 0x80);
});

test('the F4\'s flash: PSIZE\'s width, alignment, PG\'s sequence, its sectors erased, bits programmed to 0', () => {
  const soc = createStm32('stm32f401re'), bus = soc.bus;
  assert.equal(bus.read(F4 + CR, 4), 0x80000000);
  bus.write(FLASH, 4, 0);
  assert.equal(bus.read(F4 + SR, 4), 0x80, 'PGSERR: no PG');
  bus.write(F4 + SR, 4, 0x80);
  unlock(bus, F4);
  bus.write(F4 + CR, 4, 0x201);   // PG, PSIZE x32
  bus.write(FLASH, 4, 0x12345678);
  assert.equal(bus.read(FLASH, 4), 0x12345678);
  bus.write(FLASH, 4, 0xffff0000);
  assert.equal(bus.read(FLASH, 4), 0x12340000, 'only to 0');
  bus.write(FLASH + 4, 2, 0);
  assert.equal(bus.read(F4 + SR, 4) & 0x40, 0x40, 'PGPERR: a halfword with PSIZE x32');
  bus.write(F4 + CR, 4, 0x101);   // PSIZE x16
  bus.write(FLASH + 5, 2, 0);
  assert.equal(bus.read(F4 + SR, 4) & 0x20, 0x20, 'PGAERR');
  assert.equal(bus.read(FLASH + 4, 4), 0xffffffff);
  bus.write(F4 + SR, 4, 0xf3);
  assert.equal(bus.read(F4 + SR, 4), 0);
  bus.write(FLASH + 0x4000, 2, 0);   // sector 1
  bus.write(F4 + CR, 4, 0x202 | (1 << 3)); bus.write(F4 + CR, 4, 0x10202 | (1 << 3));   // SER, SNB 1, STRT
  assert.deepEqual([bus.read(FLASH, 4), bus.read(FLASH + 0x4000, 4)], [0x12340000, 0xffffffff], 'sector 1 erased, sector 0 kept');
  assert.equal(bus.read(F4 + CR, 4) & 0x10000, 0, 'STRT reads 0');
  bus.write(F4 + CR, 4, 0x10202 | (9 << 3));
  assert.equal(bus.read(F4 + SR, 4) & 0x80, 0x80, 'no sector 9 on the F401RE');
  assert.deepEqual(said(soc), ['a write into the flash without FLASH->CR\'s PG sets PGSERR', 'FLASH->CR\'s SNB (9) names no sector of the part\'s flash']);
  assert.equal(bus.read(F4 + 0x14, 4), 0x0fffaaed, 'OPTCR: no protection');
});

test('the parts\' identity: DBGMCU_IDCODE, the flash\'s size, the unique ID', () => {
  const f1 = createStm32('stm32f103c8').bus, f4 = createStm32('stm32f401re').bus;
  assert.equal(f1.read(0xe0042000, 4), 0x20036410);
  assert.equal(f4.read(0xe0042000, 4), 0x10016433);
  assert.equal(f1.read(0x1ffff7e0, 2), 64);
  assert.equal(f4.read(0x1fff7a22, 2), 512);
  assert.equal(f4.read(0x1fff7a20, 4) >>> 16, 512, 'F_SIZE in its word\'s top half');
  assert.equal(f1.read(0x1ffff7e8, 4), f4.read(0x1fff7a10, 4), 'the unique ID\'s first word');
  f1.write(0xe0042004, 4, 0x100);
  assert.equal(f1.read(0xe0042004, 4), 0x100, 'DBGMCU_CR');
});
