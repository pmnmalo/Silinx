// A Raspberry Pi Pico's C program compiled (#9231, phase 2; core/rp2040-compile.js, core/rp2040-boot2.js,
// core/rp2040-header.js, core/rp2040-uf2.js, core/rp2040-device-build.js): boot2 (its machine code clang-arm's of its
// assembly, its CRC-32 the bootrom's, as MicroPython's and CircuitPython's own boot2 have it), the UF2 file (MicroPython's
// and CircuitPython's .uf2 written again byte for byte from their pages, as the Pico SDK's elf2uf2 writes them), the
// startup and the linker script, the program's files and refusals, the ELF checked (boot2's CRC, the flash); programs
// built by clang (@silinx/clang-arm's Cortex-M0+ multilib, as the browser and the local server build them) with no
// warning and run on rp2040js from boot2 (the vector table, SystemInit's clocks at 125 MHz, the timer's microsecond): its
// LED blinked every 10 ms, printf on UART0 at 115200 baud, a 64-bit division and floating point.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { commands } from '@silinx/clang-arm';
import { BOOT2_SOURCE, BOOT2_CODE, boot2Bytes, crc32Mpeg2 } from '../core/rp2040-boot2.js';
import { writeUf2, UF2_FAMILIES } from '../core/rp2040-uf2.js';
import { rp2040Program, rp2040Startup, rp2040LinkerScript, rp2040SilinxFiles, rp2040Elf, rp2040HexUf2, RP2040_PARTS } from '../core/rp2040-compile.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';
import { readUf2 } from '../packages/silinx-cortexm/src/uf2.js';
import { readHex, writeHex } from '../packages/silinx-cortexm/src/image.js';
import { RP2040_FILES } from '../core/rp2040-firmware.js';
import { rp2040Source, loadUf2 } from '../core/bench-sim-rp2040.js';
import { clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let lib = null, bootrom = null;
before(async () => {
  await import('../server/rp2040-firmware.js');
  lib = await import('rp2040js');
  const words = RP2040_FILES.find((f) => f.words);
  const b = await rp2040Source(words.file);
  bootrom = new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
});

const decoder = new TextDecoder();

test('#9231 boot2: clang-arm assembles its source to its machine code; 256 bytes, its CRC-32 (CRC-32/MPEG-2: 0x0376E6E7 of "123456789")', async () => {
  assert.equal(crc32Mpeg2(new TextEncoder().encode('123456789')), 0x0376e6e7);
  let tree = { 'boot2.S': BOOT2_SOURCE };
  let out = '';
  tree = await commands.clang(['--target=thumbv6m-none-eabi', '-mcpu=cortex-m0plus', '-c', 'boot2.S', '-o', 'boot2.o'], tree, { stderr: (b) => { if (b) out += decoder.decode(b); } });
  assert.equal(out, '', 'no message');
  // (its .text: llvm-objdump's bytes, its literal pool's words included)
  let dump = '';
  await commands.objdump(['-s', '-j', '.text', 'boot2.o'], tree, { stdout: (b) => { if (b) dump += decoder.decode(b); } });
  const hex = dump.split('\n').filter((l) => /^ [0-9a-f]{4} /.test(l)).map((l) => l.slice(6, 41).replace(/ /g, '')).join('');
  assert.equal(hex, BOOT2_CODE);
  const b = boot2Bytes();
  assert.equal(b.length, 256);
  assert.deepEqual([...b.subarray(BOOT2_CODE.length / 2, 252)], new Array(252 - BOOT2_CODE.length / 2).fill(0));
  assert.equal(new DataView(b.buffer).getUint32(252, true), crc32Mpeg2(b.subarray(0, 252)));
});

test('#9231 the UF2 file: MicroPython\'s and CircuitPython\'s .uf2 for the Pico written again byte for byte from their pages; their boot2\'s CRC the same rule', async () => {
  for (const f of RP2040_FILES.filter((x) => x.runtime)) {
    const bytes = await rp2040Source(f.file);
    const r = readUf2(bytes);
    assert.deepEqual([...r.families], [UF2_FAMILIES.rp2040], f.file);
    assert.deepEqual(Buffer.compare(Buffer.from(writeUf2(r.segments, UF2_FAMILIES.rp2040)), Buffer.from(bytes)), 0, f.file);
    const first = r.segments[0];
    assert.equal(first.address, 0x10000000);
    assert.equal(crc32Mpeg2(first.bytes.subarray(0, 252)), new DataView(first.bytes.buffer, first.bytes.byteOffset).getUint32(252, true), `${f.file}: its boot2's CRC`);
  }
  // pages: a segment across two pages, a page's bytes it has not zeros, the blocks in their addresses' order
  const u = writeUf2([{ address: 0x10000300, bytes: new Uint8Array([9]) }, { address: 0x100000fe, bytes: new Uint8Array([1, 2, 3]) }], UF2_FAMILIES.rp2350);
  const v = new DataView(u.buffer), block = (n, at) => v.getUint32(n * 512 + at, true);
  // (the sector's page the image has not, before its last one: zeros, elf2uf2's; none after the last)
  assert.equal(u.length, 4 * 512);
  assert.deepEqual([0, 1, 2, 3].map((n) => [block(n, 12), block(n, 16), block(n, 20), block(n, 24), block(n, 28), block(n, 8)]),
    [0x10000000, 0x10000100, 0x10000200, 0x10000300].map((a, n) => [a, 256, n, 4, 0xe48bff59, 0x2000]));
  assert.deepEqual([u[32 + 0xfe], u[32 + 0xff], u[512 + 32], u[512 + 33], u[1536 + 32]], [1, 2, 3, 0, 9]);
  assert.ok(u.subarray(1024 + 32, 1024 + 508).every((b) => b === 0));
});

test('#9231 the startup and the linker script: boot2 first (its section, 256 bytes, its CRC), the vector table after it by CMSIS\'s names (the Pico SDK\'s: UART0_IRQ_IRQHandler); the flash and the SRAM', () => {
  const s = rp2040Startup('rp2040');
  assert.match(s, /__attribute__\(\(section\("\.boot2"\), used\)\)\nconst uint8_t boot2\[256\] = \{\n  0x00, 0xb5, 0x0c, 0x4b/);
  const b2 = boot2Bytes();
  assert.match(s, new RegExp(`0x${b2[252].toString(16).padStart(2, '0')}, 0x${b2[253].toString(16).padStart(2, '0')}, 0x${b2[254].toString(16).padStart(2, '0')}, 0x${b2[255].toString(16).padStart(2, '0')},\n\\};`));
  for (const h of ['SysTick_Handler', 'TIMER_IRQ_0_IRQHandler', 'UART0_IRQ_IRQHandler', 'RTC_IRQ_IRQHandler']) assert.match(s, new RegExp(`void ${h}\\(void\\) __attribute__\\(\\(weak, alias\\("Default_Handler"\\)\\)\\);`));
  assert.equal(RP2040_PARTS.rp2040.irqs.length, 26);
  const ld = rp2040LinkerScript('rp2040');
  assert.match(ld, /FLASH \(rx\) : ORIGIN = 0x10000000, LENGTH = 2048K\n {2}RAM \(rwx\) {2}: ORIGIN = 0x20000000, LENGTH = 264K/);
  assert.match(ld, /\.boot2 : \{ KEEP\(\*\(\.boot2\)\) \} > FLASH\n {2}ASSERT\(SIZEOF\(\.boot2\) == 256, "boot2 is not 256 bytes"\)\n {2}\.isr_vector : \{ KEEP\(\*\(\.isr_vector\)\) \} > FLASH/);
  // Silinx's files: the Pico's LED its library's PICO_DEFAULT_LED_PIN, the Pico W's none
  assert.deepEqual(Object.keys(rp2040SilinxFiles('rp2040')), ['rp2040.h', 'pico.h', 'pico.c', 'system.c', 'startup.c', 'rp2040.ld']);
  assert.match(rp2040SilinxFiles('rp2040')['pico.h'], /#define SILINX_PICO_LED 25\n#ifdef SILINX_PICO_LED\n#define PICO_DEFAULT_LED_PIN SILINX_PICO_LED/);
  assert.doesNotMatch(rp2040SilinxFiles('rp2040', { led: null })['pico.h'], /#define SILINX_PICO_LED \d/);
  assert.deepEqual(Object.keys(rp2040SilinxFiles('rp2040', { startup: true, script: true })), ['rp2040.h', 'pico.h', 'pico.c', 'system.c']);
});

test('#9231 the program\'s files: its C, headers, assembly and linker script under its folder; a startup or a linker script of its own; its refusals', () => {
  const p = rp2040Program('rp2040', ['pico/main.c', 'pico/lib/led.c', 'pico/lib/led.h', 'pico/main.py', 'other/x.c'], { dir: 'pico', name: 'pico' });
  assert.deepEqual([p.sources, p.units, p.startup, p.script, p.elf, p.ld, p.libdir], [['pico/lib/led.c', 'pico/lib/led.h', 'pico/main.c'], ['pico/lib/led.c', 'pico/main.c'], null, null, 'out/pico.elf', 'silinx/rp2040.ld', '/usr/arm-none-eabi/lib/thumb/v6-m/nofp']);
  assert.deepEqual(p.silinxUnits, ['silinx/startup.c', 'silinx/system.c', 'silinx/pico.c']);
  const own = rp2040Program('rp2040', ['pico/main.c', 'pico/startup.s', 'pico/my.ld'], { dir: 'pico', name: 'pico' });
  assert.deepEqual([own.startup, own.script, own.silinxUnits, Object.keys(own.silinxFiles)], ['pico/startup.s', 'pico/my.ld', ['silinx/system.c', 'silinx/pico.c'], ['rp2040.h', 'pico.h', 'pico.c', 'system.c']]);
  assert.deepEqual(rp2040Program('rp2040', ['pico/main.py'], { dir: 'pico', name: 'pico' }), { error: 'pico: no C in pico (its main.c)' });
  assert.deepEqual(rp2040Program('rp2040', ['pico/main.c', 'pico/a.ld', 'pico/b.ld'], { dir: 'pico', name: 'pico' }), { error: 'pico: two linker scripts (pico/a.ld, pico/b.ld): one, or none for Silinx\'s' });
  assert.deepEqual(rp2040Program('rp2350', ['pico/main.c']), { error: 'rp2350: not a Raspberry Pi chip of Silinx\'s C programs (the RP2040)' });
});

// a program built by clang-arm as the browser and the local server build it (core/rp2040-device-build.js)
const node = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' };
async function build(texts, n = node, led = 25) {
  const prog = { part: 'rp2040', sources: Object.keys(texts), hex: 'pico/build/pico.hex', led };
  return buildRp2040Node(n, prog, async (f) => texts[f], clangRun, { where: 'in WebAssembly on this computer' });
}

// the firmware run on rp2040js from boot2 (as the bootrom enters it) for `ms` milliseconds or until `until` is on UART0
function run(hex, ms, { until = null, pins = [25] } = {}) {
  const { RP2040, ConsoleLogger, LogLevel } = lib;
  const mcu = new RP2040();
  mcu.logger = new ConsoleLogger(LogLevel.Error);
  mcu.loadBootrom(bootrom);
  const image = readHex(hex);
  const uf2 = writeUf2(image.segments, UF2_FAMILIES.rp2040);
  loadUf2(uf2, mcu.flash);
  let uart = '';
  mcu.uart[0].onByte = (b) => { uart += String.fromCharCode(b); };
  const changes = [];
  for (const p of pins) mcu.gpio[p].addListener((s) => changes.push([p, s, Math.round(mcu.clock.nanos / 1e3)]));
  mcu.core.PC = 0x10000000;
  const clock = mcu.clock;
  while (clock.nanos < ms * 1e6 && !(until && until.test(uart))) {
    if (mcu.core.waiting) clock.tick(Math.max(8, Math.min(clock.nanosToNextAlarm, ms * 1e6 - clock.nanos)));
    else clock.tick(mcu.core.executeInstruction() * 8);
  }
  return { uart, changes, mcu };
}

const BLINK = `#include <stdio.h>
#include "pico.h"
int main(void) {
  stdio_init_all();
  printf("hello %d\\n", 6 * 7);
  gpio_init(PICO_DEFAULT_LED_PIN);
  gpio_set_dir(PICO_DEFAULT_LED_PIN, GPIO_OUT);
  for (int i = 0; i < 4; i++) { gpio_put(PICO_DEFAULT_LED_PIN, 1); sleep_ms(10); gpio_put(PICO_DEFAULT_LED_PIN, 0); sleep_ms(10); }
  volatile unsigned long long big = 12345678901234ull; volatile float x = 2.0f;
  printf("%llu %d done\\n", big / 1000u, (int) (x * 1.5f * 100));
  for (;;) { }
}
`;

test('#9231 a Pico\'s C built by clang with no warning: its firmware\'s Intel HEX (boot2 at 0x10000000), its memory report; run from boot2 on rp2040js: printf on UART0, its LED every 10 ms', async () => {
  const r = await build({ 'pico/main.c': BLINK });
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.equal(r.warnings, 0);
  assert.equal(r.lines[0], 'pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), by clang and lld in WebAssembly on this computer.');
  assert.ok(!r.lines.some((l) => /^(WARNING|ERROR)/.test(l)), r.lines.join('\n'));
  assert.match(r.lines[1], /^pico: its firmware pico\/build\/pico\.hex, \d+ byte\(s\) of flash\.$/);
  assert.match(r.lines[2], /^Memory of pico \(RP2040, Raspberry Pi Pico\):$/);
  assert.match(r.lines[3], /^ {2}Flash: \d+ of 2097152 bytes \(0%\)$/);
  const image = readHex(r.hex);
  assert.equal(image.segments[0].address, 0x10000000);
  assert.deepEqual([...image.segments[0].bytes.subarray(0, 256)], [...boot2Bytes()]);
  // its UF2: the image's pages
  assert.deepEqual(readUf2(r.uf2).segments.map((s) => s.address), [0x10000000]);
  const { uart, changes } = run(r.hex, 200, { until: /done\r\n/ });
  assert.equal(uart, 'hello 42\r\n12345678901 300 done\r\n');
  // (its first changes as it is made an output; then 1 and 0 every 10 ms, to the microsecond)
  const led = changes.filter(([p, v]) => p === 25 && v < 2).map(([, v, t]) => [v, t]), t0 = led[1][1];
  assert.deepEqual(led.slice(1), [1, 0, 1, 0, 1, 0, 1, 0].map((v, k) => [v, t0 + k * 10000]));
});

// a UF2 file read by Microsoft's specification alone (github.com/microsoft/uf2: the offsets of a 512-byte block), none of Silinx's code
function uf2Blocks(bytes) {
  const b = Buffer.from(bytes), out = [];
  assert.equal(b.length % 512, 0);
  for (let o = 0; o < b.length; o += 512) {
    assert.deepEqual([b.toString('latin1', o, o + 4), b.readUInt32LE(o + 4), b.readUInt32LE(o + 508)], ['UF2\n', 0x9e5d5157, 0x0ab16f30]);
    assert.ok(b.subarray(o + 288, o + 508).every((x) => x === 0), 'the data past the payload');
    out.push({ flags: b.readUInt32LE(o + 8), address: b.readUInt32LE(o + 12), size: b.readUInt32LE(o + 16), number: b.readUInt32LE(o + 20), total: b.readUInt32LE(o + 24), family: b.readUInt32LE(o + 28), data: b.subarray(o + 32, o + 288) });
  }
  return out;
}

test('#9231 Program\'s .uf2, from the .hex: its blocks by Microsoft\'s specification, a size no multiple of a page; run from it on rp2040js; MicroPython\'s own .uf2 made again from its image as Intel HEX', async () => {
  const r = await build({ 'pico/main.c': BLINK });
  const { segments: [{ address, bytes }], segments } = readHex(r.hex);
  assert.deepEqual([segments.length, address], [1, 0x10000000]);
  assert.notEqual(bytes.length % 256, 0, 'its last page partly used');
  const made = rp2040HexUf2('pico/build/pico.hex', r.hex), blocks = uf2Blocks(made.uf2), total = Math.ceil(bytes.length / 256);
  assert.equal(made.error, undefined);
  assert.deepEqual([made.blocks, blocks.length], [total, total]);
  blocks.forEach((b, n) => {
    assert.deepEqual([b.flags, b.address, b.size, b.number, b.total, b.family], [0x2000, 0x10000000 + n * 256, 256, n, total, 0xe48bff56]);
    const page = Buffer.alloc(256);
    page.set(bytes.subarray(n * 256, (n + 1) * 256));
    assert.ok(b.data.equals(page), `block ${n}`);
  });
  // (the flash written from its blocks alone: the program runs)
  const flash = Buffer.concat(blocks.map((b) => b.data));
  assert.equal(run(writeHex([{ address: 0x10000000, bytes: new Uint8Array(flash) }]), 200, { until: /done\r\n/ }).uart, 'hello 42\r\n12345678901 300 done\r\n');
  // (made by the Pico SDK's own tool)
  const py = await rp2040Source(RP2040_FILES.find((f) => f.runtime === 'micropython').file);
  assert.equal(Buffer.compare(Buffer.from(rp2040HexUf2('m.hex', writeHex(readUf2(py).segments)).uf2), Buffer.from(py)), 0);
});

test('#9231 a .hex that is no Pico\'s program: no .uf2, said why', () => {
  const of = (segments) => rp2040HexUf2('p/build/p.hex', writeHex(segments)), image = (n) => { const b = new Uint8Array(n); b.set(boot2Bytes()); return b; };
  assert.equal(of([{ address: 0x10000000, bytes: image(300) }]).blocks, 2);
  assert.deepEqual(of([]), { error: 'its firmware p/build/p.hex: nothing to load' });
  assert.deepEqual(of([{ address: 0, bytes: new Uint8Array(4) }]), { error: 'its firmware p/build/p.hex: a segment at 0x00000000–0x00000003, outside the RP2040\'s flash 0x10000000–0x101FFFFF (its linker script)' });
  assert.deepEqual(of([{ address: 0x10000100, bytes: new Uint8Array(300) }]), { error: 'its firmware p/build/p.hex: no boot2 at the flash\'s start 0x10000000 and vector table at 0x10000100 (its linker script)' });
  const bad = image(300);
  bad[0] ^= 1;
  assert.match(of([{ address: 0x10000000, bytes: bad }]).error, /^its firmware p\/build\/p\.hex: its boot2's CRC-32 is wrong \(0x[0-9A-F]{8}\): the bootrom would not run it$/);
  assert.deepEqual(rp2040HexUf2('p.hex', writeHex([{ address: 0x10000000, bytes: image(300) }]).replace(':00000001FF\n', '')), { error: 'its firmware p.hex: no end-of-file record: the file is cut short' });
});

test('#9231 the compiler\'s messages by the project\'s file and line; the flash overflowed said as such; boot2\'s CRC checked', async () => {
  const bad = await build({ 'pico/main.c': '#include "pico.h"\nint main(void) {\n  int unused;\n  gpio_put(25, 1);\n  return nothing;\n}\n' });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['ERROR: pico/main.c:5:10: use of undeclared identifier \'nothing\'']);
  const warned = await build({ 'pico/main.c': 'int main(void) {\n  int unused;\n  return 0;\n}\n' });
  assert.deepEqual([warned.ok, warned.warnings], [true, 1]);
  assert.deepEqual(warned.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: pico/main.c:2:7: unused variable \'unused\' [-Wunused-variable]']);
  // (nine tables of 256 KB, a file each: clang-arm's file system is slow at one large object)
  const nine = [...Array(9).keys()];
  const big = await build({ 'pico/main.c': `extern const unsigned char ${nine.map((k) => `t${k}[]`).join(', ')};\nint main(void) { return ${nine.map((k) => `t${k}[0]`).join(' + ')}; }\n`,
    ...Object.fromEntries(nine.map((k) => [`pico/t${k}.s`, `.section .rodata.t${k},"a"\n.globl t${k}\nt${k}: .space 262144\n`])) });
  assert.equal(big.ok, false);
  assert.deepEqual(big.lines.filter((l) => /^(ERROR|WARNING)/.test(l)).map((l) => l.replace(/\d+ bytes too many/, 'N bytes too many')), ['ERROR: the program does not fit in the RP2040\'s 2048 KB of flash: N bytes too many']);
  // an ELF whose boot2's CRC is wrong, or outside the flash: refused
  const ok = await build({ 'pico/main.c': 'int main(void) { return 0; }\n' });
  assert.equal(ok.ok, true, ok.lines.join('\n'));
  const elf = new Uint8Array(ok.elf);
  const at = Buffer.from(elf).indexOf(Buffer.from(boot2Bytes()));
  elf[at + 252] ^= 1;
  assert.match(rp2040Elf(elf).error, /^its ELF: its boot2's CRC-32 is wrong \(0x[0-9A-F]{8}\): the bootrom would not run it$/);
  assert.equal(rp2040Elf(new Uint8Array(8)).error.startsWith('its ELF: '), true);
});

test('#9231 the Pico W: no LED of its library (its own is the wireless chip\'s); a program on GP15 built and run', async () => {
  const w = { ...node, board: 'pico-w' };
  const none = await build({ 'pico/main.c': '#include "pico.h"\nint main(void) { gpio_put(PICO_DEFAULT_LED_PIN, 1); return 0; }\n' }, w, null);
  assert.deepEqual(none.lines.filter((l) => /^ERROR/.test(l)), ['ERROR: pico/main.c:2:27: use of undeclared identifier \'PICO_DEFAULT_LED_PIN\'']);
  const r = await build({ 'pico/main.c': '#include "pico.h"\nint main(void) { gpio_init(15); gpio_set_dir(15, GPIO_OUT); for (;;) { gpio_xor_mask(1u << 15); sleep_ms(5); } }\n' }, w, null);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.equal(r.lines[0], 'pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico W), by clang and lld in WebAssembly on this computer.');
  const { changes } = run(r.hex, 30, { pins: [15] });
  assert.ok(changes.length >= 5, JSON.stringify(changes));
});

test('#9231 stm32ClangBuild\'s steps for the Pico: the Cortex-M0+\'s target and multilib, Silinx\'s units, its linker script', async () => {
  const prog = rp2040Program('rp2040', ['pico/main.c'], { dir: 'pico', name: 'pico' });
  const steps = [];
  await stm32ClangBuild(prog, { 'pico/main.c': '' }, async (tool, args, tree) => { steps.push([tool, args]); return { tree, output: '', ok: true }; });
  assert.deepEqual(steps.map(([t, a]) => [t, a.find((x) => x.startsWith('--target=')) ?? null, a[a.indexOf(t === 'clang' ? '-c' : '-o') + 1]]), [
    ['clang', '--target=thumbv6m-none-eabi', 'silinx/startup.c'], ['clang', '--target=thumbv6m-none-eabi', 'silinx/system.c'],
    ['clang', '--target=thumbv6m-none-eabi', 'silinx/pico.c'], ['clang', '--target=thumbv6m-none-eabi', 'src/main.c'], ['ld.lld', null, 'out/pico.elf']]);
  const link = steps.at(-1)[1];
  assert.deepEqual(link.slice(0, 3), ['-T', 'silinx/rp2040.ld', '--gc-sections']);
  assert.ok(link.includes('-L/usr/arm-none-eabi/lib/thumb/v6-m/nofp'));
  assert.ok(steps[0][1].includes('-mcpu=cortex-m0plus'));
});
