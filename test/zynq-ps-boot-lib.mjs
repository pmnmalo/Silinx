// Test helper (not a test file): a Zynq's boot image started without a board (#4692, test/zynq-ps-boot*.test.js): a stand-in of the chip's
// boot ROM, as UG585 describes it, on the Cortex-A9 emulator, the simulated Zynq's registers behind it
// (test/fixtures/zynq-dap-sim.js, zynq-devcfg-sim.js).
import assert from 'node:assert/strict';
import { STAGE } from '../core/zynq-ps-boot.js';
import { DDR_START } from '../core/zynq-ps-ddr.js';
import { Bus, Cpu } from '../packages/silinx-cortexa/src/index.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { SimDevcfg } from './fixtures/zynq-devcfg-sim.js';

/** A little-endian word of bytes `b` at `a`. */
export const u32 = (b, a) => new DataView(b.buffer, b.byteOffset).getUint32(a, true);
/** A program of `size` bytes at `addr`, its first instruction a wait (b .), then bytes of its own. */
export const program = (size, addr = 0) => {
  const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 7 + 3) & 0xff);
  bytes.set([0xfe, 0xff, 0xff, 0xea]);
  return writeElf32([{ addr, bytes, memsz: size + 0x4100 }], { entry: addr });
};

/** BOOT.bin started as UG585 says the boot ROM does: a CPU at its start, the image in the on-chip memory, the board `dap` behind; `devcfg`: a
 *  SimDevcfg's options, its device configuration and its PL (cpu.devcfg), with the on-chip memory's upper 64 KB it reads. */
export function bootRom(file, dap, uart = {}, devcfg = null) {
  assert.equal(u32(file, 0x24), 0x584C4E58);
  let sum = 0;
  for (let a = 0x20; a <= 0x48; a += 4) sum = (sum + u32(file, a)) >>> 0;
  assert.equal(sum, 0xFFFFFFFF, 'its checksum: the words\' sum inverted');
  const from = u32(file, 0x30), length = u32(file, 0x34), start = u32(file, 0x3C);
  assert.ok(from >= 0x8C0 && from % 64 === 0 && length <= 192 * 1024 && start % 64 === 0 && start < 0x30000);
  const bus = new Bus(), at = (base) => ({ read: (off, size) => { assert.equal(size, 4); return dap.ahbRead(base + off); }, write: (off, size, v) => { assert.equal(size, 4); dap.ahbWrite(base + off, v >>> 0); } });
  bus.memory('ocm', 0, 0x30000);
  bus.load(0, file.slice(from, from + length));
  bus.device('ddr', DDR_START, 0x20000000 - DDR_START, at(DDR_START));
  bus.device('uart', 0xE0000000, 0x1000, uart);
  bus.device('slcr', 0xF8000000, 0x1000, at(0xF8000000));
  bus.device('ddrc', 0xF8006000, 0x1000, at(0xF8006000));
  const cpu = new Cpu({ bus, pc: start });
  cpu.start = start;
  if (devcfg) {
    bus.memory('high', 0xFFFF0000, 0xFE00);   // (up to where CPU 1 waits, 0xFFFFFE00, which nothing may write)
    cpu.devcfg = new SimDevcfg({ read: (a) => bus.read(a, 4), ...devcfg });
    bus.device('devcfg', 0xF8007000, 0x100, { read: (off) => cpu.devcfg.get(off), write: (off, size, v) => { assert.equal(size, 4); cpu.devcfg.set(off, v); } });
  }
  return cpu;
}
/** The first stage run until it jumps out of itself (or for `steps`): the program's entry, where it has not run yet. */
export function stage(cpu, steps = 200000) {
  const inside = () => cpu.pc >= cpu.start && cpu.pc < cpu.start + 4 * STAGE.length;
  for (let i = 0; i < steps && inside(); i++) cpu.run(1);
  return inside();
}
/** The CPU once the first stage has jumped: in the DDR (`dap`'s words, the emulator's core fetching from no device) a memory with them. */
export function inMemory(cpu, dap, uart) {
  if (cpu.pc < DDR_START) return cpu;
  const bus = new Bus();
  bus.memory('ddr', DDR_START, 2 ** 20);
  for (const [a, v] of dap.ddrWords) if (a < DDR_START + 2 ** 20) bus.write(a, 4, v);
  bus.device('uart', 0xE0000000, 0x1000, uart);
  return new Cpu({ bus, pc: cpu.pc });
}

/** A configuration packet of type 1 that writes `n` words to register `reg` (UG470's). */
export const T1 = (reg, n = 1) => ((1 << 29) | (2 << 27) | (reg << 13) | n) >>> 0;

/** A .bit of our own, its header as UG470's and its packets' words given after the sync word. */
export function bitOf(words, { cut = 0 } = {}) {
  const all = [0xFFFFFFFF, 0x000000BB, 0x11220044, 0xFFFFFFFF, 0xAA995566, ...words], b = new Uint8Array(20 + 5 + 4 * all.length), v = new DataView(b.buffer);
  b[20] = 0x65;
  v.setUint32(21, 4 * all.length);
  all.forEach((w, i) => v.setUint32(25 + 4 * i, w));
  return b.slice(0, b.length - cut);
}
/** The packets that start the device, and those of its ID code. */
export const START = [T1(4), 5], id = (code) => [T1(0x0C), code];
/** A small .bit for the XC7Z010 (or the ID code `code`), `n` words of frames. */
export const small = (n, code = 0x03722093) => bitOf([...id(code), T1(2, 0), ((2 << 29) | (2 << 27) | n) >>> 0, ...Array.from({ length: n }, (_, i) => (i % 40 < 30 ? 0 : (i * 0x9E3779B1) >>> 0)), ...START]);
