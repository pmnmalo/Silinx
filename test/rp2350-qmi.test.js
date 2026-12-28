// The RP2350 part's QMI in direct mode (#11271; packages/silinx-cortexm/src/rp2350-qmi.js): bare-metal programs compiled by
// LLVM (@silinx/clang-arm) for the Cortex-M33, checked against the Pico SDK's hardware/regs/qmi.h (its registers' bits,
// written here) and the two pieces of the SDK that use it: boot2_w25q080's start-up (a wait for TXEMPTY and no BUSY, which
// never ended while the registers were only kept: CircuitPython 11 stopped there on the Pico 2; its status register 2
// 0x02) and flash_do_cmd (the FIFOs' flags, the JEDEC ID); a transfer's time at CLKDIV; DIRECT_RX full, the next transfer
// held; the write enable; a command not emulated said, an erase or a program too, with no endless wait; the flash's chip select high while nothing reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, RP2350_H } from './rp2350-lib.mjs';

const H = `${RP2350_H}
#define CSR REG(0x400d0000u)
#define TX REG(0x400d0004u)
#define RX REG(0x400d0008u)
#define EN 1u
#define BUSY 2u
#define ASSERT_CS0N 4u
#define AUTO_CS0N 0x40u
#define TXFULL 0x400u
#define TXEMPTY 0x800u
#define RXEMPTY 0x10000u
#define RXFULL 0x20000u
volatile uint32_t seen[8];
static void ready(void) { while (!(CSR & TXEMPTY)) {} while (CSR & BUSY) {} }
`;
const said = (op) => `XIP_QMI: the flash's command 0x${op} in direct mode is not emulated: it answers 0xFF, the flash is as it was`;
async function ran(main, ms = 5) {
  const soc = boot(await build({ c: `${H}\nint main(void) {\n${main}\n  return 0;\n}` }));
  soc.runTo(ms * 1e9);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1, 'the program ended');
  return { soc, seen: Array.from({ length: 8 }, (_, i) => soc.bus.read(soc.sym('seen') + 4 * i, 4)), log: soc.cpu.log.map((m) => m.message) };
}

test('#11271 the SDK\'s start-up (boot2_w25q080): the flash\'s status register 2 read in direct mode, its quad enable set', async () => {
  const { seen, log } = await ran(`
  CSR = 30u << 22 | EN | AUTO_CS0N;
  while (CSR & BUSY) {}
  TX = 0x35; TX = 0x35;
  ready();
  (void)RX; seen[0] = RX;
  seen[1] = CSR;
  CLR(0x400d0000u) = EN;
  seen[2] = CSR & EN;`);
  assert.equal(seen[0], 2);
  assert.equal(seen[1], (30 << 22 | 0x10000 | 0x800 | 0x40 | 1) >>> 0, 'both FIFOs empty, not busy');
  assert.equal(seen[2], 0);
  assert.deepEqual(log, []);
});

test('#11271 flash_do_cmd: the JEDEC ID by the FIFOs\' flags, the chip select asserted by the program; two bytes a transfer', async () => {
  const { seen, log } = await ran(`
  static const uint8_t cmd[4] = {0x9f, 0, 0, 0};
  uint32_t tx = 0, rx = 0;
  SET(0x400d0000u) = ASSERT_CS0N;
  SET(0x400d0000u) = EN;
  while (tx < 4 || rx < 4) {
    uint32_t f = CSR;
    if (!(f & TXFULL) && tx < 4) TX = cmd[tx++];
    if (!(f & RXEMPTY)) seen[rx++] = RX;
  }
  CLR(0x400d0000u) = ASSERT_CS0N;
  SET(0x400d0000u) = ASSERT_CS0N;
  TX = 1u << 18 | 0x9f; TX = 1u << 18;
  ready();
  seen[4] = RX; seen[5] = RX;
  CLR(0x400d0000u) = EN | ASSERT_CS0N;`);
  assert.deepEqual(seen.slice(0, 4), [0xff, 0xef, 0x40, 0x16], 'Winbond, 4 MB');
  assert.deepEqual(seen.slice(4, 6), [0xefff, 0x1640], 'the first byte the low one');
  assert.deepEqual(log, []);
});

test('#11271 a transfer lasts its bits at CLKDIV; DIRECT_RX full holds the next one until it is read; NOPUSH keeps nothing', async () => {
  const { soc, seen, log } = await ran(`
  CSR = 200u << 22 | EN | AUTO_CS0N;
  TX = 0x05;
  seen[0] = CSR;
  ready();
  seen[1] = CSR;
  (void)RX;
  TX = 0x05; TX = 0; TX = 0; TX = 0;
  while (!(CSR & RXFULL)) {}
  TX = 0;
  for (volatile int i = 0; i < 2000; i++) {}
  seen[2] = CSR;
  (void)RX;
  while (!(CSR & TXEMPTY) || CSR & BUSY) {}
  seen[3] = CSR;
  for (int i = 0; i < 4; i++) (void)RX;
  TX = 1u << 20 | 0x05;
  ready();
  seen[4] = CSR;`, 50);
  const flags = (v) => v & 0x1f7c02;
  assert.equal(flags(seen[0]), 0x10000 | 0x800 | 2, 'being sent: busy, nothing waiting, nothing got');
  assert.equal(flags(seen[1]), 0x800 | 1 << 18, 'one byte got');
  assert.equal(flags(seen[2]), 0x20000 | 4 << 18 | 1 << 12 | 2, 'DIRECT_RX full: the fifth byte waits');
  assert.equal(flags(seen[3]), 0x20000 | 4 << 18 | 0x800, 'read once: the fifth byte in');
  assert.equal(flags(seen[4]), 0x10000 | 0x800, 'NOPUSH: nothing got');
  assert.deepEqual(log, []);
  // (8 bits at clk_sys / 200, a clock each)
  const q = soc.byName.get('XIP_QMI');
  q.write(0, (200 << 22 | 0x41) >>> 0);
  assert.equal(q.lasts(0x05), 1600 * soc.psPerCycle);
  assert.equal(q.lasts(1 << 18 | 2 << 16), 800 * soc.psPerCycle, 'two bytes, four bits a clock');
});

test('#11271 the status registers written after the write enable alone; a command not emulated said; nothing on CS1', async () => {
  const { seen, log } = await ran(`
  CSR = 4u << 22 | EN | AUTO_CS0N;
  TX = 0x01; TX = 0x1c; ready(); (void)RX; (void)RX;
  TX = 0x05; TX = 0; ready(); (void)RX; seen[0] = RX;
  TX = 0x06; ready(); (void)RX;
  TX = 0x05; TX = 0; ready(); (void)RX; seen[1] = RX;
  TX = 0x01; TX = 0x1c; TX = 0x02; ready(); (void)RX; (void)RX; (void)RX;
  TX = 0x05; TX = 0; ready(); (void)RX; seen[2] = RX;
  TX = 0x5a; TX = 0; ready(); (void)RX; seen[3] = RX;
  CSR = 4u << 22 | EN | 0x80u;
  TX = 0x9f; TX = 0; ready(); (void)RX; seen[4] = RX;
  seen[5] = REG(0x40030018u);`);
  assert.deepEqual(seen.slice(0, 5), [0, 2, 0x1c, 0xff, 0xff]);
  assert.equal(seen[5], 0x22200, 'GPIO_QSPI_SS_STATUS: driven, high');
  assert.deepEqual(log, [said('5A')]);
});

test('#11271 the flash erased and programmed through the QMI itself: said, the flash as it was, the waits for its end over; the boot ROM\'s functions do them', async () => {
  const { soc, seen, log } = await ran(`
  static uint32_t page[64];
  volatile uint32_t *at = (volatile uint32_t *)0x10100000u;
  CSR = 4u << 22 | EN | AUTO_CS0N;
  TX = 0x06; ready(); (void)RX;
  TX = 0x20; TX = 0x10; TX = 0; TX = 0; ready(); for (int i = 0; i < 4; i++) (void)RX;
  uint32_t sr;
  do { TX = 0x05; TX = 0; ready(); (void)RX; sr = RX; } while (sr & 3);
  TX = 0x06; ready(); (void)RX;
  SET(0x400d0000u) = ASSERT_CS0N;
  TX = 1u << 20 | 0x02; TX = 1u << 20 | 0x10; TX = 1u << 20; TX = 1u << 20; ready();
  for (int i = 0; i < 256; i++) { while (CSR & TXFULL) {} TX = 1u << 20 | 0x55; }
  ready();
  CLR(0x400d0000u) = ASSERT_CS0N;
  do { TX = 0x05; TX = 0; ready(); (void)RX; sr = RX; } while (sr & 3);
  CSR = 0;
  seen[0] = at[0];
  uint32_t (*lookup)(uint32_t, uint32_t) = (uint32_t (*)(uint32_t, uint32_t))(uint32_t)*(volatile uint16_t *)0x16u;
  void (*program)(uint32_t, const uint8_t *, uint32_t) = (void (*)(uint32_t, const uint8_t *, uint32_t))lookup('R' | 'P' << 8, 4);
  for (int i = 0; i < 64; i++) page[i] = 0x12345678u;
  program(0x100000u, (const uint8_t *)page, 256);
  seen[1] = at[0]; seen[2] = at[63]; seen[3] = at[64];`, 50);
  assert.equal(seen[0], 0xffffffff, 'not written');
  assert.deepEqual(seen.slice(1, 4), [0x12345678, 0x12345678, 0xffffffff], 'the boot ROM\'s flash_range_program writes it');
  assert.deepEqual(log, [said('20'), said('02')]);
  assert.equal(soc.flash.bytes[0x100000], 0x78);
});
