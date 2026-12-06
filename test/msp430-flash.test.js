// The MSP430 emulator's flash controller (#7362, packages/silinx-msp430/src/flash.js): the G2553's, as SLAU144 chapter 7
// has it, its flows the guide's (figures 7-5 to 7-11): MCLK 1 MHz (its calibration constants) divided by 3 (FSSEL_1, FN1),
// fFTG 333 kHz: a word written from the flash (the CPU held 30 fFTG cycles, 90 MCLK cycles, fetching 0x3FFF, JMP $), its
// bits only cleared; a segment erase (4819 cycles) by a dummy write; segment A protected by LOCKA, which a 1 written
// toggles; a mass erase from the RAM (10593 cycles; the information memory too with ERASE and LOCKA clear); a block write
// from the RAM (25 cycles its first word, 18 each after, WAIT between, BLKWRT's end 6 later); the access violations
// (Table 7-3, §7.3.4, §7.3.7: ACCVIFG, its NMI with ACCVIE, cleared as it is taken; a block write from the flash: LOCK);
// a wrong password: KEYV and a PUC (KEYV kept, cleared by a power-on); fFTG out of 257-476 kHz said; EMEX; the interrupts
// held while BUSY. Each message exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, cpuWith } from './msp430-lib.mjs';
import { Msp430, assemble } from '../packages/silinx-msp430/src/index.js';

const FCTL1 = 0x0128, FCTL3 = 0x012c;
// the guide's set-up: MCLK 1 MHz, fFTG MCLK / 3, unlocked (FCTL3 = FWKEY)
const SETUP = `
      mov.b &0x10FF, &0x0057
      mov.b &0x10FE, &0x0056
      mov #0xA542, &0x012A        ; FCTL2: FWKEY, FSSEL_1 (MCLK), FN1 (/3)
      mov #0xA500, &0x012C        ; FCTL3: FWKEY, LOCK cleared`;
// the cycles each step ends at while BUSY: its first and its last
function busySpan(cpu, steps = 100000) {
  let from = null, to = null;
  for (let i = 0; i < steps; i++) {
    const was = cpu.flash.busy;
    const c0 = cpu.cycles;
    cpu.step();
    if (!was && cpu.flash.busy) from = c0;
    if (was && !cpu.flash.busy) { to = cpu.cycles; break; }
  }
  return [from, to];
}
// a program in the RAM at 0x0280 (its code the guide's: the flash erased or block written from the RAM), called by the
// flash's code; the RAM's bytes loaded as a programmer loads them
function withRam(text, ram) {
  const { cpu } = cpuWith(G2553, `${SETUP}\n      call #0x0280\n      jmp $`, { init: true });
  const { bytes } = assemble(`\t.org 0x0280\n${ram}`);
  cpu.bus.load(bytes);
  return cpu;
}

test('#7362 a word written from the flash (WRT): the CPU held 30 fFTG cycles (90 MCLK cycles, fetching JMP $); its bits only cleared, a 1 over a 0 said', () => {
  const { cpu } = cpuWith(G2553, `${SETUP}
      mov #0xA540, &0x0128        ; FCTL1: FWKEY, WRT
      mov #0x1234, &0x1040
      mov #1, R5
      mov #0xFF0F, &0x1040        ; a second write: the bits ANDed
      mov #0xA500, &0x0128
      mov #0xA510, &0x012C        ; LOCK
      jmp $`, { init: true });
  while (cpu.bus.read16(FCTL1) !== 0x9640) cpu.step();
  const [from, to] = busySpan(cpu);
  assert.ok(Math.abs(to - from - 90) <= 4, `${to - from} cycles`);
  assert.equal(cpu.r[5], 0, 'held');
  cpu.run(2000);
  assert.deepEqual([cpu.r[5], cpu.bus.read16(0x1040), cpu.bus.read16(FCTL3)], [1, 0x1204, 0x9658]);
  assert.deepEqual(cpu.log, ['a flash write sets a 0 bit to 1 at 0x1040: only an erase does (the bits written are ANDed with the flash\'s)']);
});

test('#7362 a segment erase (ERASE) by a dummy write: segment C erased, 4819 fFTG cycles; D kept; segment A protected by LOCKA, then unlocked by a 1 written (a toggle)', () => {
  const { cpu } = cpuWith(G2553, `${SETUP}
      mov #0xA540, &0x0128
      mov #0x1111, &0x1000        ; segment D
      mov #0x2222, &0x1040        ; segment C
      mov #0x3333, &0x107E
      mov #0xA502, &0x0128        ; FCTL1: ERASE
      clr &0x1050                 ; the dummy write: segment C
      mov #0xA502, &0x0128
      clr &0x10C0                 ; segment A, LOCKA set: not erased
      mov #0xA540, &0x012C        ; LOCKA written 1: toggled, unlocked
      mov &0x012C, R6
      mov #0xA502, &0x0128
      clr &0x10C0
      mov #0xA500, &0x0128
      mov #0xA550, &0x012C        ; LOCK, LOCKA toggled again: locked
      mov &0x012C, R7
      jmp $`, { init: true });
  cpu.bus.mem[0x10c0] = 0x55;   // (a programmer's write, not the CPU's)
  while (cpu.bus.read16(FCTL1) !== 0x9602) cpu.step();
  const [from, to] = busySpan(cpu);
  assert.ok(Math.abs(to - from - 4819 * 3) <= 4, `${to - from} cycles`);
  cpu.run(40000);
  assert.deepEqual([cpu.bus.read16(0x1000), cpu.bus.read16(0x1040), cpu.bus.read16(0x107e)], [0x1111, 0xffff, 0xffff]);
  assert.equal(cpu.bus.read8(0x10c0), 0xff, 'erased once LOCKA was toggled');
  assert.deepEqual([cpu.r[6] & 0x40, cpu.r[7] & 0x50], [0, 0x50]);
  assert.deepEqual(cpu.log, ['a segment erase of the information memory\'s segment A (0x10C0) while LOCKA protects it: not erased']);
});

test('#7362 a mass erase from the RAM (MERAS): the main memory, the information memory kept (LOCKA); with ERASE too and LOCKA clear, both; BUSY polled, reads 0x3FFF meanwhile', () => {
  const cpu = withRam('', `
      mov #0xA504, &0x0128        ; FCTL1: MERAS
      clr &0xC000                 ; the dummy write
      mov &0xC000, R8             ; read while BUSY: 0x3FFF, no violation
w1:   bit #1, &0x012C
      jnz w1
      mov #0xA540, &0x012C        ; LOCKA toggled: cleared
      mov #0xA506, &0x0128        ; MERAS, ERASE: everything
      clr &0xC000
w2:   bit #1, &0x012C
      jnz w2
      mov #0xA510, &0x012C
      mov #1, R9
      jmp $`);
  cpu.bus.mem[0x1040] = 0x12;
  const steps = () => { for (let i = 0; i < 100000 && !cpu.r[9]; i++) cpu.step(); };
  // (the first erase's time)
  while (!cpu.flash.busy) cpu.step();
  const c0 = cpu.cycles;
  while (cpu.flash.busy) cpu.step();
  assert.ok(Math.abs(cpu.cycles - c0 - 10593 * 3) <= 8, `${cpu.cycles - c0} cycles`);
  assert.deepEqual([cpu.bus.read8(0xc000), cpu.bus.read8(0xfffe), cpu.bus.read8(0x1040)], [0xff, 0xff, 0x12], 'the main memory erased, the information memory kept');
  steps();
  assert.equal(cpu.r[9], 1);
  assert.deepEqual([cpu.bus.read8(0x1040), cpu.bus.read8(0x10ff), cpu.r[8]], [0xff, 0xff, 0x3fff]);
  assert.equal(cpu.bus.read16(FCTL3) & 0x04, 0, 'no ACCVIFG');
  assert.deepEqual(cpu.log, []);
});

test('#7362 a block write from the RAM (BLKWRT, WRT): four words, WAIT polled between them (25, then 18 fFTG cycles), BLKWRT cleared: BUSY clear 6 cycles later', () => {
  const cpu = withRam('', `
      mov #0xA5C0, &0x0128        ; FCTL1: BLKWRT, WRT
      mov #0x1040, R4
      mov #4, R5
next: mov R5, 0(R4)
      incd R4
w:    bit #8, &0x012C             ; WAIT
      jz w
      dec R5
      jnz next
      mov #0xA500, &0x0128        ; BLKWRT cleared: the block's end
b:    bit #1, &0x012C
      jnz b
      mov #0xA510, &0x012C
      mov #1, R9
      jmp $`);
  const waits = [];
  let clear = null;
  for (let i = 0; i < 20000 && !cpu.r[9]; i++) {
    const w = cpu.bus.read16(FCTL3) & 8, c0 = cpu.cycles;
    cpu.step();
    if (w && !(cpu.bus.read16(FCTL3) & 8)) clear = c0;
    if (!w && cpu.bus.read16(FCTL3) & 8 && clear !== null) { waits.push(cpu.cycles - clear); clear = null; }
  }
  assert.equal(cpu.r[9], 1);
  assert.deepEqual([...Array(4).keys()].map((i) => cpu.bus.read16(0x1040 + 2 * i)), [4, 3, 2, 1]);
  assert.equal(waits.length, 4);
  assert.ok(Math.abs(waits[0] - 75) <= 6 && waits.slice(1).every((w) => Math.abs(w - 54) <= 6), waits.join(' '));
  assert.deepEqual(cpu.log, []);
});

test('#7362 the access violations: a write with WRT 0, a write while BUSY, a block write from the flash (LOCK set); ACCVIFG\'s NMI with ACCVIE, ACCVIE cleared as it is taken', () => {
  const cpu = withRam('', `
      bis.b #0x20, &0x0000        ; ACCVIE
      mov #0x1111, &0x1040        ; WRT 0: ACCVIFG, its NMI
      mov #0xA540, &0x0128
      mov #0x2222, &0x1040
      mov #0x3333, &0x1042        ; while BUSY: ACCVIFG (its NMI waits: interrupts held)
w:    bit #1, &0x012C
      jnz w
      mov #0xA500, &0x0128
      mov #1, R9
      ret`);
  const { bytes } = assemble(`\t.org 0xD000\nnmi:\tinc R10\n\tmov #0xA500, &0x012C\n\treti\n\t.org 0xFFFC\n\t.word nmi`);
  cpu.bus.load([...bytes].filter(([a]) => a >= 0xd000));
  for (let i = 0; i < 20000 && !cpu.r[9]; i++) cpu.step();
  assert.equal(cpu.r[9], 1);
  // (the first NMI cleared ACCVIE: the second violation sets ACCVIFG with no NMI; the handler had cleared the first's)
  assert.deepEqual([cpu.r[10], cpu.bus.read16(0x1040), cpu.bus.read16(0x1042), cpu.bus.read16(FCTL3) & 0x04, cpu.bus.read8(0) & 0x20], [1, 0x2222, 0xffff, 0x04, 0]);
  assert.deepEqual(cpu.log, [
    'a flash access violation (ACCVIFG): a write to the flash at 0x1040 with FCTL1\'s WRT clear: lost',
    'a flash access violation (ACCVIFG): a write to the flash at 0x1042 while it is being written (BUSY): lost',
  ]);
  // a block write started by a program in the flash
  const { cpu: f } = cpuWith(G2553, `${SETUP}
      mov #0xA5C0, &0x0128
      mov #0x4444, &0x1080
      jmp $`, { init: true });
  f.run(200);
  assert.deepEqual([f.bus.read16(0x1080), f.bus.read16(FCTL3) & 0x14], [0xffff, 0x14]);
  assert.deepEqual(f.log, ['a flash access violation (ACCVIFG): a block write started by a program in the flash (only the RAM\'s may: SLAU144 §7.3.3): lost, LOCK set']);
});

test('#7362 a wrong password (or a byte write) to FCTLx: KEYV and a PUC, KEYV kept by it, cleared by a power-on; FCTLx read 0x96 in their upper byte', () => {
  const { cpu, symbols } = cpuWith(G2553, `
      mov &0x012A, R5
      mov #0x9640, &0x0128
      jmp $`);
  cpu.step();
  cpu.step();
  assert.equal(cpu.r[5], 0x9642, 'FCTL2 at its reset value');
  assert.equal(cpu.pc, symbols.get('__start'));
  assert.equal(cpu.bus.read16(FCTL3), 0x965a, 'KEYV after the PUC');
  assert.deepEqual(cpu.log, ['reset: a flash controller register (0x0128) written with a wrong password (0x9640)']);
  cpu.reset();
  assert.equal(cpu.bus.read16(FCTL3), 0x9658);
  const { cpu: b } = cpuWith(G2553, '\tmov.b #0x40, &0x0128\n\tjmp $');
  b.step();
  assert.deepEqual(b.log, ['reset: a flash controller register (0x0128) written with a wrong password (0x0040)']);
});

test('#7362 fFTG outside 257-476 kHz said (MCLK / 1); EMEX stops an erase (FCTL1 reset, the flash as it was); the interrupts held while BUSY, taken after', () => {
  const cpu = withRam('', `
      mov #0xA540, &0x012A        ; FCTL2: MCLK / 1, 1 MHz
      mov #0xA502, &0x0128
      clr &0x1040
      mov #0xA520, &0x012C        ; EMEX
      mov &0x0128, R6
      mov #0xA542, &0x012A
      mov #0xA540, &0x0128
      mov #0x0010, &0x0162        ; TA0CCTL0: CCIE
      mov #20, &0x0172
      eint
      mov #0x0210, &0x0160        ; TA0CTL: SMCLK, up: its interrupt in 20 cycles, while the word is written
      mov #0x0F0F, &0x1002
w:    bit #1, &0x012C
      jnz w
      mov #0xA500, &0x0128
      mov #1, R9
      jmp $`);
  cpu.bus.mem[0x1040] = 0x12;
  const { bytes } = assemble(`\t.org 0xD000\ntick:\tinc R10\n\tmov &0x012C, R11\n\tbic #0x10, &0x0162\n\treti\n\t.org 0xFFF2\n\t.word tick`);
  cpu.bus.load([...bytes].filter(([a]) => a >= 0xd000));
  for (let i = 0; i < 20000 && !cpu.r[9]; i++) cpu.step();
  cpu.run(500);
  assert.deepEqual([cpu.bus.read8(0x1040), cpu.r[6], cpu.bus.read16(0x1002)], [0x12, 0x9600, 0x0f0f]);
  assert.deepEqual([cpu.r[10], cpu.r[11] & 1], [1, 0], 'the timer\'s interrupt taken once BUSY was clear');
  assert.deepEqual(cpu.log, [
    'the flash timing generator runs at 1000 kHz, outside 257 to 476 kHz (FCTL2\'s FSSELx and FNx): a real device\'s write or erase is unreliable then',
    'a flash operation stopped by EMEX: its result is unpredictable on a device (the flash left as it was)',
  ]);
});

// a program in C (msp430-elf-gcc's, TI's msp430.h), as TI's examples keep data in the information memory: segment C
// read, erased, its counter written back plus one; run, reset (a PUC: the flash kept), run again
test('#7362 a C program keeps a counter in the information memory\'s segment C across resets', async () => {
  const os = await import('node:os');
  const path = await import('node:path');
  const { MSP430_GCC } = await import('../core/msp430-gcc-pin.js');
  process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
  const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
  const gcc = await serverMsp430Gcc();
  const r = await gcc.build({ device: 'msp430g2553', files: { 'main.c': `#include <msp430.h>
#define COUNT ((volatile unsigned int *) 0x1040)
volatile unsigned int seen;
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  BCSCTL1 = CALBC1_1MHZ; DCOCTL = CALDCO_1MHZ;
  unsigned int n = *COUNT == 0xFFFF ? 0 : *COUNT;
  seen = n;
  FCTL2 = FWKEY | FSSEL_1 | FN1;
  FCTL3 = FWKEY;
  FCTL1 = FWKEY | ERASE;
  *COUNT = 0;
  FCTL1 = FWKEY | WRT;
  *COUNT = n + 1;
  FCTL1 = FWKEY;
  FCTL3 = FWKEY | LOCK;
  for (;;) { }
}
` } });
  assert.equal(r.ok, true, r.log);
  assert.equal(r.log.trim().split('\n').length, 1, `no warning: ${r.log}`);
  const { parseHex } = await import('../packages/silinx-msp430/src/index.js');
  const cpu = new Msp430(G2553);
  cpu.load(parseHex(r.hex));
  const counts = [];
  for (let i = 0; i < 3; i++) {
    cpu.run(40000);
    counts.push(cpu.bus.read16(0x1040));
    cpu.reset('a test\'s PUC');
  }
  assert.deepEqual(counts, [1, 2, 3]);
  assert.equal(cpu.bus.read16(0x1042), 0xffff, 'the rest of segment C erased');
  assert.deepEqual(cpu.log.filter((l) => !/^reset: a test/.test(l)), []);
});
