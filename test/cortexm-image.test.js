// The Cortex-M emulator's program images and memories (#6647, packages/silinx-cortexm/src/image.js, bus.js, mcu.js):
// an ELF linked by ld.lld (@silinx/clang-arm) read into its loadable segments (.data's initial values at their load
// address in the flash) and symbols, checked against LLVM's own tools on the same file: llvm-objcopy's Intel HEX and
// binary (the same bytes at the same addresses), llvm-nm's symbols; Intel HEX's records (the extended segment and linear
// addresses, the start address, a checksum or a count wrong); the part's memories (the flash read-only to a store and
// aliased at 0, a load where no memory is), and the reset from the loaded vector table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '@silinx/clang-arm';
import { build } from './cortexm-lib.mjs';
import { readElf, readHex, writeHex, readBinary, createMcu, Bus, BusError, PARTS } from '../packages/silinx-cortexm/src/index.js';

const C = `
int counter = 0x1234;
const char greeting[] = "hello";
static int calls;
int bump(int n) { calls++; return counter += n; }
`;

/** llvm-objcopy's output of the ELF in `format` (written to its standard output: its WASI build cannot write a file). */
async function objcopy(elf, format) {
  const chunks = [];
  await commands.objcopy(['-O', format, 'a.elf', '-'], { 'a.elf': elf }, { stdout: (b) => { if (b) chunks.push(b.slice()); }, stderr: () => {} });
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** The bytes of segments as address -> byte. */
const bytesOf = (segments) => {
  const m = new Map();
  for (const s of segments) s.bytes.forEach((b, i) => m.set(s.address + i, b));
  return m;
};

test('#6647 readElf: the loadable segments at their load addresses, the same bytes as llvm-objcopy\'s Intel HEX and binary', async () => {
  const elf = await build({ c: C });
  const { segments, entry, symbols } = readElf(elf);
  const hex = await objcopy(elf, 'ihex'), bin = await objcopy(elf, 'binary');
  const fromHex = readHex(new TextDecoder().decode(hex));
  assert.deepEqual([...bytesOf(segments)], [...bytesOf(fromHex.segments)]);
  assert.deepEqual([...bytesOf(segments)], [...bytesOf(readBinary(bin, 0x08000000).segments)]);
  assert.equal(fromHex.entry, entry, 'the start linear address record: the ELF\'s entry');
  // .data's initial value (0x1234) in the flash, after .text and .rodata, not at its SRAM address
  assert.ok(segments.every((s) => s.address >= 0x08000000 && s.address < 0x08010000));
  const data = symbols.get('counter');
  assert.equal(data.value, 0x20000000);
  const all = bytesOf(segments);
  const at = [...all.keys()].find((a) => all.get(a) === 0x34 && all.get(a + 1) === 0x12 && a > 0x08000000 + 8);
  assert.ok(at, '.data\'s value loaded from the flash');
});

test('#6647 readElf\'s symbols: llvm-nm\'s (their values; a Thumb function\'s bit 0 set), the mapping symbols left out', async () => {
  const elf = await build({ c: C });
  const { symbols } = readElf(elf);
  let text = '';
  await commands.nm(['a.elf'], { 'a.elf': elf }, { stdout: (b) => { if (b) text += new TextDecoder().decode(b); }, stderr: () => {} });
  const nm = new Map(text.trim().split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length === 3).map(([v, , n]) => [n, parseInt(v, 16)]));
  for (const name of ['bump', 'counter', 'greeting', 'calls', 'reset', 'halt']) {
    assert.equal(symbols.get(name)?.value & ~1, nm.get(name), name);
  }
  assert.equal(symbols.get('bump').value & 1, 1, 'a Thumb function');
  assert.ok(![...symbols.keys()].some((n) => n.startsWith('$')));
});

test('#6647 readElf refuses what is not a 32-bit little-endian ARM ELF', () => {
  assert.throws(() => readElf(new Uint8Array(64)), /^Error: not an ELF file$/);
  const elf = new Uint8Array(64);
  elf.set([0x7f, 0x45, 0x4c, 0x46, 2, 1]);
  assert.throws(() => readElf(elf), /^Error: not a 32-bit little-endian ELF file$/);
  elf[4] = 1;
  elf[18] = 62;
  assert.throws(() => readElf(elf), /^Error: an ELF file for machine 62, not ARM \(40\)$/);
});

test('#6647 readHex: the extended segment and linear addresses, the start address, the end of file; its errors by line', () => {
  const rec = (type, address, data) => {
    const bytes = [data.length, address >> 8, address & 0xff, type, ...data];
    const sum = (-bytes.reduce((a, b) => a + b, 0)) & 0xff;
    return `:${[...bytes, sum].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')}`;
  };
  const text = [
    rec(4, 0, [0x08, 0x00]), rec(0, 0x0000, [1, 2, 3, 4]), rec(0, 0x0004, [5, 6]),
    rec(2, 0, [0x10, 0x00]), rec(0, 0x0010, [7]),
    rec(5, 0, [0x08, 0x00, 0x01, 0x23]), rec(1, 0, []), rec(0, 0x0020, [9]),
  ].join('\r\n');
  const { segments, entry } = readHex(text);
  assert.deepEqual(segments.map((s) => [s.address, [...s.bytes]]), [[0x08000000, [1, 2, 3, 4, 5, 6]], [0x10010, [7]]]);
  assert.equal(entry, 0x08000123);
  assert.throws(() => readHex(`${rec(0, 0, [1])}\n:0100000001FF`), /^Error: line 2: checksum wrong$/);
  assert.throws(() => readHex('hello'), /^Error: line 1: not an Intel HEX record$/);
  assert.throws(() => readHex(':0300000001FC'), /^Error: line 1: a record shorter than its count$/);
  // (#9288: a character that is not hexadecimal, not a 0; a record longer than its count; a file cut short)
  assert.throws(() => readHex(':01000000ZZFF\n:00000001FF\n'), /^Error: line 1: not an Intel HEX record$/);
  assert.throws(() => readHex(':0100000001FE00\n:00000001FF\n'), /^Error: line 1: a record longer than its count$/);
  assert.throws(() => readHex(`${rec(4, 0, [8, 0])}\n${rec(0, 0, [1, 2])}\n`), /^Error: no end-of-file record: the file is cut short$/);
  assert.throws(() => readHex(''), /^Error: no end-of-file record: the file is cut short$/);
  assert.deepEqual(readHex(writeHex([{ address: 0x08000000, bytes: new Uint8Array([1, 2]) }])).segments, [{ address: 0x08000000, bytes: new Uint8Array([1, 2]) }], 'Silinx\'s own');
});

test('#6647 the part\'s memories: the flash aliased at 0, read-only to a store, erased past the program; the reset from the vector table', async () => {
  const elf = await build({ c: C, part: 'stm32f401re' });
  const mcu = createMcu('stm32f401re');
  const image = readElf(elf);
  mcu.load(image);
  assert.equal(mcu.bus.read(0, 4), mcu.bus.read(0x08000000, 4));
  assert.equal(mcu.cpu.r[13], 0x20000000 + 96 * 1024, 'SP from the vector\'s first word');
  assert.equal(mcu.cpu.pc, image.symbols.get('reset').value & ~1);
  assert.equal(mcu.bus.read(0x08000000 + PARTS.stm32f401re.flash - 4, 4), 0xffffffff, 'erased');
  assert.throws(() => mcu.bus.write(0x08000000, 4, 0), (e) => e instanceof BusError && e.message === 'write to 0x08000000: flash is read-only');
  assert.throws(() => mcu.bus.write(0, 2, 0), /write to 0x00000000: flash is read-only/);
  assert.throws(() => mcu.bus.read(0x20000000 + 96 * 1024, 4), /^Error: read of 0x20018000: no memory or device there$/);
  assert.throws(() => mcu.bus.load(0x30000000, new Uint8Array(4)), /^Error: write to 0x30000000: no memory there to load$/);
  // a program larger than the flash
  assert.throws(() => mcu.load({ segments: [{ address: 0x08000000 + 512 * 1024 - 2, bytes: new Uint8Array(4) }] }), /no memory there to load/);
});

test('#6647 a part with no program: the core locked up at its reset, said', () => {
  const bus = new Bus();
  bus.memory('sram', 0x20000000, 1024);
  const mcu = createMcu('stm32f103c8');
  mcu.cpu.reset();
  assert.equal(mcu.cpu.r[13], 0xfffffffc, 'the erased flash\'s SP');
  mcu.cpu.run(100);
  assert.match(mcu.cpu.log.at(-1).message, /^lockup: /);
  assert.equal(PARTS.stm32f103c8.core, 'cortex-m3');
});

test('#9232 readElf of another machine: only when it is asked for, read as ARM\'s; another refused by its name', async () => {
  const elf = await build({ c: C }), arm = readElf(elf), riscv = elf.slice();
  riscv[18] = 243;
  assert.deepEqual(readElf(riscv, { machine: 243 }), arm);
  assert.throws(() => readElf(riscv), /^Error: an ELF file for machine 243, not ARM \(40\)$/);
  assert.throws(() => readElf(elf, { machine: 243 }), /^Error: an ELF file for machine 40, not RISC-V \(243\)$/);
  assert.throws(() => readElf(elf, { machine: 8 }), /^Error: an ELF file for machine 40, not machine \(8\)$/);
});
