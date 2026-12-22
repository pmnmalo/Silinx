// The files of an ESP32-C3's C program (#9232, phase 3; core/esp32c3-compile.js, core/esp32c3-header.js,
// core/esp32c3-image.js): the startup assembled by the tests' assembler and run on the emulated chip (the watchdogs off,
// .bss, the traps), the linker script by clang-arm's ld.lld (a RISC-V object written here), the ELF's checks, the image's
// bytes against Espressif's documented structures. The library: test/esp32c3-library.test.js. Nothing here is compiled
// for RISC-V: no such compiler is in Silinx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESP32C3_PART, esp32c3Startup, esp32c3LinkerScript, esp32c3SilinxFiles, esp32c3Elf } from '../core/esp32c3-compile.js';
import { writeEspImage } from '../core/esp32c3-image.js';
import { stm32Messages } from '../core/stm32-compile.js';
import { Esp32c3 } from '../packages/silinx-riscv/src/index.js';
import { assemble } from './riscv-asm.mjs';
import { clangRun } from './stm32-lib.mjs';

const IRAM = 0x40380000, DRAM = 0x3fc80000, MS = 1e9;
const externs = { _estack: 0x3fce0000, __global_pointer$: 0x3fc90800, _sbss: 0x3fc90000, _ebss: 0x3fc90010 };

/** The startup with `rest` (SystemInit, main…) on the chip, its .bss full of ones. */
function boot(rest) {
  const { bytes, symbols } = assemble(`${esp32c3Startup()}\n.option rvc\n.text\n${rest}`, { base: IRAM, externs });
  const c = new Esp32c3();
  c.cpu.debug = true;
  c.load({ entry: symbols.get('_start'), segments: [{ address: IRAM, data: bytes }, { address: 0x3fc90000, data: new Uint8Array(0x14).fill(0xff) }] });
  c.sym = (n) => symbols.get(n);
  c.messages = () => c.cpu.log.map((m) => m.message);
  return c;
}

test('#9232 the startup: the stack, gp, mtvec and .bss as the linker script has them, SystemInit before main', () => {
  const c = boot('SystemInit: li s0, 7\n ret\nmain: mv s1, s0\n ebreak');
  c.runTo(MS);
  const x = c.cpu.x ?? c.cpu.r;
  assert.ok(c.cpu.halted, c.messages().join('; '));
  assert.equal(c.cpu.pc, c.sym('main') + 4);
  assert.deepEqual([x[2] >>> 0, x[3] >>> 0, x[9]], [0x3fce0000, 0x3fc90800, 7]);
  assert.deepEqual([0, 4, 8, 12, 16].map((o) => c.bus.read(0x3fc90000 + o, 4)), [0, 0, 0, 0, 0xffffffff], '.bss zeroed, no word more');
  assert.equal(c.sym('_vectors') % 256, 0);
  assert.deepEqual(c.messages(), []);
});

test('#9232 the startup turns the watchdogs off: main returns to a loop and nothing resets the chip in 3 s', () => {
  const c = boot('SystemInit: ret\nmain: ret');
  c.runTo(3000 * MS);
  assert.equal(c.rtc.cause, 1, 'the reset is the power\'s still');
  assert.deepEqual(c.messages(), []);
  // (as a program without it is)
  const bare = new Esp32c3();
  const { bytes } = assemble('here: j here', { base: IRAM });
  bare.load({ entry: IRAM, segments: [{ address: IRAM, data: bytes }] });
  bare.runTo(1500 * MS);
  assert.match(bare.cpu.log.map((m) => m.message).join(), /^the chip was reset: /);
});

test('#9232 the traps: an interrupt and an exception at their vectors; a program\'s own handler by its name, Default_Handler\'s loop else', () => {
  // (CPU_INTR_FROM_CPU_0, source 50, on interrupt 5, its priority 1)
  const raise = `main: li t0, 0x600C2000
    li t1, 5
    sw t1, 200(t0)
    li t1, 1
    sw t1, 0x128(t0)
    li t1, 0x20
    sw t1, 0x104(t0)
    csrrsi zero, mstatus, 8
    li t0, 0x600C0028
    li t1, 1
    sw t1, 0(t0)
    nop
    nop
  here: j here
  SystemInit: ret\n`;
  const own = boot(`${raise}Interrupt5_Handler: ebreak`);
  own.runTo(MS);
  assert.ok(own.cpu.halted, 'its own handler');
  assert.equal(own.cpu.pc, own.sym('Interrupt5_Handler'));
  const none = boot(raise);
  none.runTo(MS);
  assert.equal(none.cpu.pc, none.sym('Default_Handler'));
  const bad = boot('SystemInit: ret\nmain: .word 0\nException_Handler: ebreak');
  bad.runTo(MS);
  assert.equal(bad.cpu.pc, bad.sym('Exception_Handler'));
});

// a RISC-V relocatable object (ELF32, System V ABI): sections [name, bytes or a size (.bss)], symbols [name, section, value]
function object(sections, symbols) {
  const strings = [0], str = (s) => { const at = strings.length; strings.push(...Buffer.from(s), 0); return at; };
  const sh = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], data = [];
  let at = 52;
  const add = (name, type, flags, bytes, link = 0, info = 0, align = 4, ent = 0) => {
    const size = typeof bytes === 'number' ? bytes : bytes.length;
    sh.push([str(name), type, flags, 0, at, size, link, info, align, ent]);
    if (typeof bytes !== 'number') { const pad = [...bytes, ...new Array((4 - (size % 4)) % 4).fill(0)]; data.push(...pad); at += pad.length; }
  };
  for (const [name, bytes] of sections) add(name, typeof bytes === 'number' ? 8 : 1, name.startsWith('.text') ? 6 : name.startsWith('.rodata') ? 2 : 3, bytes);
  const n = sections.length, w = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
  const sym = [new Array(16).fill(0), ...symbols.map(([name, s, v]) => [...w(str(name)), ...w(v), ...w(0), 0x10, 0, s === null ? 0 : sections.findIndex(([x]) => x === s) + 1, 0])].flat();
  add('.symtab', 2, 0, sym, n + 2, 1, 4, 16);
  str('.strtab');
  sh.push([strings.length, 3, 0, 0, at, 0, 0, 0, 1, 0]);
  strings.push(...Buffer.from('.strtab'), 0);
  sh.at(-1)[5] = strings.length;
  while (strings.length % 4) strings.push(0);
  const head = [0x7f, 0x45, 0x4c, 0x46, 1, 1, 1, ...new Array(9).fill(0), 1, 0, 243, 0, ...w(1), ...w(0), ...w(0), ...w(at + strings.length), ...w(1), 52, 0, 0, 0, 0, 0, 40, 0, sh.length, 0, sh.length - 1, 0];
  return Uint8Array.from([...head, ...data, ...strings, ...sh.flat().flatMap(w)]);
}

/** The object of `sections` linked by Silinx's script. */
async function link(sections, script = esp32c3LinkerScript()) {
  const symbols = [['_start', '.text.start', 0], ...['_sdata', '_edata', '_sbss', '_ebss', '_estack', 'end', '__global_pointer$'].map((n) => [n, null, 0])];
  const r = await clangRun('ld.lld', ['-m', 'elf32lriscv', '-T', 'p.ld', 'a.o', '-o', 'a.elf'], { 'a.o': object(sections, symbols), 'p.ld': script });
  return { ...r, elf: r.tree['a.elf'] };
}
const fill = (n, v) => new Uint8Array(n).fill(v);
const CODE = [['.text.vectors', fill(128, 2)], ['.text.start', fill(6, 1)], ['.text.main', fill(101, 3)]];

test('#9232 the linker script: the code at the SRAM\'s start, the data after it by the data\'s addresses, .bss; its image', async () => {
  const r = await link([...CODE, ['.data.a', fill(5, 5)], ['.rodata.a', fill(3, 4)], ['.sdata.b', fill(4, 6)], ['.bss.c', 100]]);
  assert.equal(r.output, '');
  const e = esp32c3Elf(r.elf), sym = (n) => e.symbols.get(n).value;
  assert.equal(e.error, undefined);
  assert.equal(e.entry, IRAM);
  // 256 of the start's, 128 of the vectors', 101 of main's, to a multiple of 16
  const text = 496;
  assert.deepEqual(e.segments.map((s) => [s.address, s.bytes.length]), [[IRAM, text], [DRAM + text, 24]]);
  assert.deepEqual([...e.segments[1].bytes], [4, 4, 4, 0, 0, 0, 0, 0, 5, 5, 5, 5, 5, 0, 0, 0, 6, 6, 6, 6, 0, 0, 0, 0]);
  assert.equal(e.segments[0].bytes[256], 2, 'the vectors at a multiple of 256');
  assert.deepEqual([sym('_sdata'), sym('_edata'), sym('_sbss'), sym('_ebss'), sym('end')], [text, text + 24, text + 24, text + 128, text + 128].map((o) => DRAM + o));
  assert.equal(sym('_estack'), 0x3fce0000);
  assert.deepEqual([sym('__heap_start'), sym('__heap_end')], [DRAM + 624, 0x3fcd0000], 'malloc\'s room, from .bss to the stack\'s 64 KB');
  assert.equal(e.sram, text + 128);
  assert.deepEqual(e.image, writeEspImage(e.segments, IRAM));
});

test('#9232 the linker script: a program with no data keeps its .bss off its code', async () => {
  const r = await link([...CODE, ['.bss.c', 8]]);
  assert.equal(r.output, '');
  const e = esp32c3Elf(r.elf);
  assert.deepEqual(e.segments.map((s) => [s.address, s.bytes.length]), [[IRAM, 496]]);
  assert.equal(e.symbols.get('_sbss').value, DRAM + 496);
});

test('#9232 a program too big: said by the SRAM\'s name', async () => {
  const data = await link([...CODE, ['.bss.c', 0x50000]]);
  assert.equal(data.ok, false);
  assert.deepEqual(stm32Messages(data.output, () => null, ESP32C3_PART).errors, ['ERROR: the program does not fit in the ESP32-C3\'s SRAM (its code and data, the stack\'s 64 KB kept): 496 bytes too many']);
});

const elfOf = async (script, sections = CODE) => { const r = await link(sections, script); assert.ok(r.ok, r.output); return esp32c3Elf(r.elf); };

test('#9232 an ELF that is not the chip\'s program is refused', async () => {
  const ld = (body) => `ENTRY(_start) _sdata = 0; _edata = 0; _sbss = 0; _ebss = 0; _estack = 0; end = 0; __global_pointer$ = 0; SECTIONS { ${body} }`;
  assert.deepEqual(await elfOf(ld('. = 0x42000000; .text : { *(.text .text.*) }')), { error: 'its ELF: a segment at 0x42000000–0x420000EC, outside the SRAM a program is loaded in, 0x40380000–0x403CFFFF and 0x3FC80000–0x3FCCFFFF (its linker script)' });
  assert.deepEqual(await elfOf(ld('. = 0x403CFFF0; .text : { *(.text .text.*) }')), { error: 'its ELF: a segment at 0x403CFFF0–0x403D00DC, outside the SRAM a program is loaded in, 0x40380000–0x403CFFFF and 0x3FC80000–0x3FCCFFFF (its linker script)' });
  assert.deepEqual(await elfOf(ld('. = 0x3FC80000; .data : { *(.data) } . = 0x40380000; .text : { *(.text .text.*) }'), [...CODE, ['.data', fill(4, 1)]]), { error: 'its ELF: the segments at 0x3FC80000 and 0x40380000 are the same part of the SRAM (its linker script)' });
  assert.deepEqual(await elfOf(ld('. = 0x3FC80000; .text : { *(.text .text.*) }')), { error: 'its ELF: its entry 0x3FC80080 is not in its code (its linker script)' });
  assert.deepEqual(esp32c3Elf(new Uint8Array(100)), { error: 'its ELF: not an ELF file' });
  const arm = object([['.text', fill(4, 0)]], []);
  arm[18] = 40;
  assert.deepEqual(esp32c3Elf(arm), { error: 'its ELF: an ELF file for machine 40, not RISC-V (243)' });
  assert.deepEqual(esp32c3Elf(object([['.text', fill(4, 0)]], [])), { error: 'its ELF: nothing to load' });
});

test('#9232 the image: Espressif\'s header, the segments, the checksum last in a multiple of 16', () => {
  const im = writeEspImage([{ address: IRAM, bytes: Uint8Array.from([1, 2, 3, 4, 5]) }, { address: DRAM + 16, bytes: Uint8Array.from([0x80]) }], IRAM + 2);
  assert.deepEqual([...im], [
    0xe9, 2, 2, 0x20, 0x02, 0x00, 0x38, 0x40, 0xee, 0, 0, 0, 5, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 0, 0, 0,
    0x00, 0x00, 0x38, 0x40, 8, 0, 0, 0, 1, 2, 3, 4, 5, 0, 0, 0,
    0x10, 0x00, 0xc8, 0x3f, 4, 0, 0, 0, 0x80, 0, 0, 0,
    ...new Array(11).fill(0), 0xef ^ 1 ^ 2 ^ 3 ^ 4 ^ 5 ^ 0x80]);
  // (52 bytes and the checksum; a body that ends on a multiple of 16 takes 16 more)
  assert.equal(im.length, 64);
  assert.equal(writeEspImage([{ address: IRAM, bytes: fill(16, 0) }], IRAM).length, 64);
  assert.throws(() => writeEspImage([], IRAM), /^Error: an image of 0 segments: from 1 to 16$/);
  assert.throws(() => writeEspImage(new Array(17).fill({ address: IRAM, bytes: fill(4, 0) }), IRAM), /^Error: an image of 17 segments: from 1 to 16$/);
  assert.throws(() => writeEspImage([{ address: IRAM + 2, bytes: fill(4, 0) }], IRAM), /^Error: a segment at 0x40380002, not a multiple of 4$/);
});

test('#9232 Silinx\'s files: the program\'s own startup and linker script in place of Silinx\'s', () => {
  assert.deepEqual(Object.keys(esp32c3SilinxFiles()), ['esp32c3.h', 'silinx.h', 'pico.h', 'silinx.c', 'system.c', 'startup.s', 'esp32c3.ld']);
  assert.deepEqual(Object.keys(esp32c3SilinxFiles({ startup: true, script: true })), ['esp32c3.h', 'silinx.h', 'pico.h', 'silinx.c', 'system.c']);
});
