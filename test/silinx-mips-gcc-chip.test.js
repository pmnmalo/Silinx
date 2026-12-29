// @silinx/mips-gcc's PIC32MX360F512L (#11103, packages/silinx-mips-gcc/build): its registers, read from the table made of its data sheet,
// against silinx-pic24's own PIC32 (the addresses, those with CLR, SET and INV, the bits a program may write), the interrupts' vectors and
// bits against the emulator's; the header's structs, their fields where the table has them, each filling its word; the linker script's
// addresses, its memories, and the code its vectors are made of. The runtime built by a compiler: the package's own tests, on its dist/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Pic32Mcu, device } from '../packages/silinx-pic24/src/pic32/index.js';
import { IRQS } from '../packages/silinx-pic24/src/pic32/interrupts.js';
import { readRegisters, REGISTERS, MEMORY, VECTORS, SLOTS, physical } from '../packages/silinx-mips-gcc/build/mx360.mjs';
import { runtimeFiles } from '../packages/silinx-mips-gcc/build/gen-runtime.mjs';
import { M32, op } from './pic24-pic32-lib.mjs';

const SFR = 0xbf800000, FILES = runtimeFiles(), HEADER = FILES['include/p32mx360f512l.h'], LD = FILES['pic32mx360f512l.ld'];
const mcu = new Pic32Mcu(':00000001FF\n');
const mask = (fields) => fields.reduce((m, [, b, w]) => m + (2 ** w - 1) * 2 ** b, 0);

test('#11103 the registers read: names, addresses, fields; a line that is none, a name or an address twice, fields one over another refused', () => {
  assert.deepEqual(readRegisters('# a note\n\nT1CON BF800600 TCS:1 TCKPS:4+2 ON:15\nSYSKEY BF80F230 only\n'), {
    T1CON: { address: 0xbf800600, set: true, fields: [['TCS', 1, 1], ['TCKPS', 4, 2], ['ON', 15, 1]] }, SYSKEY: { address: 0xbf80f230, set: false, fields: [] } });
  for (const [text, error] of [['PR1', /line 1: not a register: PR1/], ['PR1 BF800620\nPR1 BF800630', /line 2: not a register/], ['PR1 BF800620\nPR2 BF800620', /line 2: not a register/],
    ['PR1 0620', /not a register/], ['T1CON BF800600 ON', /line 1: T1CON: not a field: ON/], ['T1CON BF800600 A:3+2 B:4', /not a field: B:4/], ['T1CON BF800600 A:31+2', /not a field: A:31\+2/]]) {
    assert.throws(() => readRegisters(text), error);
  }
  assert.equal(Object.keys(REGISTERS).length, 246);
  for (const [n, r] of Object.entries(REGISTERS)) assert.ok(r.address % 16 === 0 && r.address >= SFR && r.address < 0xbf900000, n);
});

test('#11103 the emulator\'s registers are the table\'s: name, address, no bit a program may write that the table has not', () => {
  assert.ok(mcu.sfrs.names.size > 100);
  const plain = [];
  for (const [name, r] of mcu.sfrs.names) {
    const t = REGISTERS[name];
    assert.ok(t, name);
    assert.equal(t.address - SFR, r.offset, name);
    if (t.set === r.plain) plain.push(name);
    // (a register with no fields is a number: the timers' counts and periods, the data)
    // (a UART's data: its byte has no name in the map, its ninth bit TX8)
    if (t.fields.length) assert.equal((r.bits & ~mask(t.fields)) >>> 0, /^U\dTXREG$/.test(name) ? 0xff : 0, name);
  }
  // (DDPCON's map has no note of CLR, SET and INV; the emulator takes them)
  assert.deepEqual(plain, ['DDPCON']);
});

test('#11103 the interrupts: the emulator\'s vectors, and each request\'s flag, enable and priority where the emulator has them', () => {
  const field = (reg, name) => REGISTERS[reg].fields.find((f) => f[0] === name);
  for (const [name, [irq, vector]] of Object.entries(IRQS)) {
    const own = VECTORS[name] ? name : Object.keys(VECTORS).find((v) => name.startsWith(v) && VECTORS[v][0] === vector);
    assert.equal(VECTORS[own]?.[0], vector, name);
    assert.deepEqual(field(`IFS${irq >> 5}`, `${name}IF`), [`${name}IF`, irq & 31, 1]);
    assert.deepEqual(field(`IEC${irq >> 5}`, `${name}IE`), [`${name}IE`, irq & 31, 1]);
    assert.deepEqual(field(`IPC${vector >> 2}`, `${own}IP`), [`${own}IP`, 8 * (vector & 3) + 2, 3]);
    assert.deepEqual(field(`IPC${vector >> 2}`, `${own}IS`), [`${own}IS`, 8 * (vector & 3), 2]);
  }
  assert.deepEqual(new Set(Object.values(VECTORS).map(([v]) => v)), new Set(Object.values(IRQS).map(([, v]) => v)));
  assert.equal(new Set(Object.values(VECTORS).map(([, n]) => n)).size, Object.keys(VECTORS).length);
  for (const [v, n] of Object.values(VECTORS)) assert.ok(HEADER.includes(`\n#define _${n}_VECTOR ${v}\n`), n);
});

test('#11103 a repeated peripheral\'s registers are the first one\'s, moved', () => {
  for (const [first, others, by] of [[/^(IC)1(.*)$/, [2, 3, 4, 5], 0x200], [/^(OC)1(.*)$/, [2, 3, 4, 5], 0x200], [/^(DCH)0(.*)$/, [1, 2, 3], 0xc0], [/^(SPI)1(.*)$/, [2], 0x200], [/^(I2C)1(.*)$/, [2], 0x200], [/^(U)1(.*)$/, [2], 0x200]]) {
    const own = Object.keys(REGISTERS).filter((n) => first.test(n));
    assert.ok(own.length >= 2, String(first));
    for (const name of own) for (const n of others) {
      const [, f, rest] = first.exec(name), k = n - (f === 'DCH' ? 0 : 1), a = REGISTERS[name], b = REGISTERS[`${f}${n}${rest}`];
      assert.equal(b.address, a.address + k * by, `${f}${n}${rest}`);
      assert.equal(b.set, a.set);
      // (I2CT1DATA, I2CR1DATA: the number in the field's name)
      assert.deepEqual(b.fields.map(([x, ...at]) => [x.replace(/^(I2C[TR])\dDATA$/, '$1DATA'), ...at]), a.fields.map(([x, ...at]) => [x.replace(/^(I2C[TR])\dDATA$/, '$1DATA'), ...at]));
    }
  }
});

/** A struct's fields as C lays them, from bit 0: [[name, bit, width]…] and the bits it has. */
function layout(body) {
  let at = 0;
  const fields = [];
  for (const [, name, w] of body.matchAll(/unsigned (\w*):(\d+);/g)) { if (name) fields.push([name, at, Number(w)]); at += Number(w); }
  return { fields, bits: at };
}

test('#11103 the header: every register declared with those beside it; its struct\'s fields the table\'s, a wide one\'s single bits too, 32 bits in all; the masks', () => {
  const declared = [...HEADER.matchAll(/^extern volatile unsigned int (.*);$/gm)].flatMap((m) => m[1].split(', '));
  assert.deepEqual(declared, Object.entries(REGISTERS).flatMap(([n, r]) => [n, ...(r.set ? [`${n}CLR`, `${n}SET`, `${n}INV`] : [])]));
  const types = new Map([...HEADER.matchAll(/^typedef (.*) __(\w+)bits_t;$/gm)].map((m) => [m[2], [...m[1].matchAll(/struct \{ ([^{}]*) \}/g)].map((s) => layout(s[1]))]));
  for (const [name, { fields }] of Object.entries(REGISTERS)) {
    assert.equal(types.has(name), fields.length > 0, name);
    if (!fields.length) continue;
    const [all, single] = types.get(name);
    assert.deepEqual(all.fields, [...fields].sort((a, b) => a[1] - b[1]), name);
    // (a struct that ends before its word is read and written by GCC in part: a halfword of T1CON)
    for (const s of types.get(name)) assert.equal(s.bits, 32, name);
    for (const [f, b, w] of fields) {
      if (w > 1) for (let i = 0; i < w; i++) assert.ok(single.fields.some(([n, at, one]) => n === `${f}${i}` && at === b + i && one === 1) || fields.some(([n]) => n === `${f}${i}`), `${name}.${f}${i}`);
      assert.ok(HEADER.includes(`#define _${name}_${f}_POSITION ${b}\n#define _${name}_${f}_MASK 0x${((2 ** w - 1) * 2 ** b).toString(16).toUpperCase().padStart(8, '0')}u\n`), `${name}.${f}`);
    }
    // C takes no name twice in a union's structs
    const names = types.get(name).flatMap((s) => s.fields.map(([n]) => n));
    assert.equal(new Set(names).size, names.length, name);
  }
});

test('#11103 the linker script: the registers\' addresses, the emulator\'s memories, the .hex\'s addresses the physical ones', () => {
  const symbols = Object.fromEntries([...LD.matchAll(/(?:^| )(\w+) = (0xFFFFFFFF[0-9A-F]{8}|\w+);/gm)].map((m) => [m[1], m[2].replace(/^0xFFFFFFFF/, '0x')]));
  // every address from 0x80000000 on with its sign: without it the linker's errors name no file and no line
  assert.deepEqual(LD.match(/(?:= |^ {2}\.\w+ )0x[89A-F][0-9A-F]{7}\b(?![0-9A-F])/gm), null);
  for (const [n, r] of Object.entries(REGISTERS)) {
    assert.equal(Number(symbols[n]), r.address, n);
    assert.equal(symbols[`${n}bits`], r.fields.length ? n : undefined, n);
    for (const [a, o] of [['CLR', 4], ['SET', 8], ['INV', 12]]) assert.equal(symbols[n + a] === undefined ? undefined : Number(symbols[n + a]), r.set ? r.address + o : undefined, n + a);
  }
  const chip = device.PIC32MX360F512L;
  assert.deepEqual([MEMORY.flash.size, MEMORY.ram.size, MEMORY.boot.size + MEMORY.config.size], [chip.flashBytes, chip.ramBytes, chip.bootBytes]);
  assert.deepEqual([MEMORY.flash, MEMORY.ram, MEMORY.boot].map((m) => physical(m.at)), [device.FLASH_BASE, device.RAM_BASE, device.BOOT_BASE]);
  assert.equal(MEMORY.boot.at, device.RESET_VECTOR);
  assert.equal(physical(MEMORY.config.at), chip.config.DEVCFG3);
  for (const [name, { at, size }] of [['boot_flash', MEMORY.boot], ['config_words', MEMORY.config], ['program_flash', MEMORY.flash], ['ram', MEMORY.ram]]) {
    assert.match(LD, new RegExp(`^  ${name} \\(\\w+\\) : ORIGIN = 0xFFFFFFFF${at.toString(16).toUpperCase()}, LENGTH = ${size}$`, 'm'));
  }
  // every section the flash holds is loaded at its own address without its top bits
  for (const [, name, load] of LD.matchAll(/^ {2}(\.\w[\w.]*)(?: 0x[0-9A-F]+)? : (?:AT\((.*?)\) )?\{(?=[^]*?\} > (?:boot_flash|config_words|program_flash))/gm)) {
    if (name !== '.data') assert.equal(load, `ADDR(${name}) & 0x1FFFFFFF`, name);
  }
  // the words in their order in the memory, DEVCFG3 first
  assert.deepEqual([...LD.matchAll(/LONG\(DEFINED\((__DEVCFG\d)\) \? \1 : (0x[0-9A-F]{8})\)/g)].map((m) => [m[1], Number(m[2])]),
    [['__DEVCFG3', 0xffffffff], ['__DEVCFG2', 0xffffffff], ['__DEVCFG1', 0xffffffff], ['__DEVCFG0', 0x7fffffff]]);
});

test('#11103 the vectors: 32 bytes each from EBase + 0x200, the handler\'s address in $k0 and a jump to the common code, BREAK where there is none', () => {
  const body = /\.vectors 0xFFFFFFFF9D000000 : [^{]*\{([^]*?)\n {2}\} > program_flash/.exec(LD)[1];
  /** The table's words with the handlers at `isr` (vector -> address), the common code's entries at two places. */
  const words = (isr) => {
    const out = new Map(), names = { __silinx_interrupt: 0x9d001230, __silinx_exception: 0x9d004560 };
    let at = 0;
    for (const line of body.split('\n').map((l) => l.trim())) {
      const skip = /^\. \+= (\w+);/.exec(line), long = /^LONG\((.*)\)$/.exec(line);
      if (skip) at += Number(skip[1]);
      if (!long) continue;
      const js = long[1].replace(/SIZEOF\(\.isr_(\d+)\)/g, (_, v) => (v in isr ? 8 : 0)).replace(/ADDR\(\.isr_(\d+)\)/g, (_, v) => isr[v] ?? 0x9d009998).replace(/__silinx_\w+/g, (n) => names[n]);
      assert.match(js, /^[\w\s?:|&>()]+$/);
      // (the linker's numbers have 64 bits: >> is JavaScript's >>>)
      out.set(at, new Function(`return (${js.replaceAll('>>', '>>>')}) >>> 0`)());
      at += 4;
    }
    return { out, size: at };
  };
  const handled = Object.values(VECTORS).map(([v]) => v), isr = Object.fromEntries(handled.map((v) => [v, 0x9d00a000 + 0x8124 * v]));
  const jump = (to) => op(M32, 'J', { j: (to >>> 2) & 0x3ffffff }) >>> 0;
  const { out, size } = words(isr);
  assert.equal(size, 0x200 + 32 * SLOTS);
  assert.deepEqual([out.get(0x180), out.get(0x184)], [jump(0x9d004560), 0]);
  for (let v = 0; v < SLOTS; v++) {
    const at = 0x200 + 32 * v, slot = [0, 4, 8, 12].map((o) => out.get(at + o));
    if (!handled.includes(v)) { assert.deepEqual(slot, [op(M32, 'BREAK') >>> 0, undefined, undefined, undefined], `vector ${v}`); continue; }
    assert.deepEqual(slot, [op(M32, 'LUI', { t: 26, i: isr[v] >>> 16 }) >>> 0, op(M32, 'ORI', { t: 26, s: 26, i: isr[v] & 0xffff }) >>> 0, jump(0x9d001230), 0], `vector ${v}`);
    assert.ok(LD.includes(`  .isr_${v} : AT(ADDR(.isr_${v}) & 0x1FFFFFFF) { KEEP(*(.isr.${v})) } > program_flash\n`));
  }
  const none = words({}).out;
  for (const v of handled) assert.equal(none.get(0x200 + 32 * v), op(M32, 'BREAK') >>> 0, `vector ${v}`);
  // the two entries, named by the vectors alone, are kept by --gc-sections
  assert.ok(LD.includes('KEEP(*(.text.__silinx_interrupt .text.__silinx_exception))'));
});

test('#11103 the start-up code: every register a C function may change is saved, each in a place of its own of the frame', () => {
  const S = FILES['crt0.S'];
  assert.equal(S, fs.readFileSync(new URL('../packages/silinx-mips-gcc/build/crt0.S', import.meta.url), 'utf8'));
  const each = [...S.matchAll(/^ {4}\\op {5}\$(\w+), (\d+)\(\$sp\)$/gm)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(each.map(([r]) => r), ['v0', 'v1', 'a0', 'a1', 'a2', 'a3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 'ra']);
  const defined = Object.fromEntries([...S.matchAll(/^#define (\w+) +(\d+)$/gm)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(defined, { FRAME: 112, EPC: 96, STATUS: 100, SRSCTL: 104 });
  // $at at 16, HI and LO at 88 and 92; the first 16 bytes are the called function's (o32); the frame a multiple of 8
  const places = [16, 88, 92, 96, 100, 104, ...each.map(([, at]) => at)];
  assert.equal(new Set(places).size, places.length);
  assert.ok(places.every((p) => p % 4 === 0 && p >= 16 && p < 112) && 112 % 8 === 0);
  for (const save of ['sw      $at, 16($sp)', 'sw      $t0, 88($sp)', 'sw      $t0, 92($sp)', 'lw      $at, 16($sp)', 'lw      $t0, 88($sp)', 'lw      $t0, 92($sp)']) assert.ok(S.includes(save), save);
});
