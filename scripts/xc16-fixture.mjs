#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The XC16 fixture of the tests (#7069: test/fixtures/xc16-vars) cut from XC16's output of a program of ours, so that it
// holds none of Microchip's code: of XC16's ELF (built with -g), only the .text of our program's source (the sections
// its line table's rows for it fall in), its .debug_line as XC16 wrote it (a zero after each byte) and the symbols of
// its functions and of its globals in the data memory; its .hex those .text words at their PCs, started by a few
// instructions of Silinx's own PIC24 assembler (its stack set, a call of main; the configuration words the blinky
// example's: the watchdog and the JTAG port off) in place of XC16's start-up code, so its .dinit (its initialised
// globals' values) is not run: an initialised global starts at 0.
//
//   node scripts/xc16-fixture.mjs <XC16's ELF> <the program's source name, main.c> <out folder>
//
// Writes <out>/vars.elf and <out>/vars.hex.
import fs from 'node:fs';
import path from 'node:path';
import { elfSections, elfSection, dwarfLines } from '../core/elf-dwarf.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { writeHex } from '../packages/silinx-pic24/src/hex.js';

const RAM = [0x0800, 0x8800];

/** The fixture's ELF and .hex from XC16's ELF `elf` (bytes) of the source named `source`: { elf, hex }. */
function xc16Fixture(elf, source) {
  const secs = elfSections(elf), v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength);
  const padded = elfSection(elf, '.debug_line');
  const rows = dwarfLines(elf, padded.filter((_, i) => !(i & 1))).filter(r => r.file === source && !r.end);
  const texts = secs.filter(s => s.name === '.text' && rows.some(r => r.addr >= s.addr && r.addr < s.addr + s.size / 2));
  if (!texts.length) throw new Error(`no .text of ${source} in its line table`);
  const inText = a => texts.some(s => a >= s.addr && a < s.addr + s.size / 2);
  // (its symbols: its functions in those .text sections, its globals in the data memory; each as XC16 wrote it)
  const symtab = secs.find(s => s.type === 2), strs = secs[symtab.link];
  const cstr = o => { let s = ''; while (elf[o]) s += String.fromCharCode(elf[o++]); return s; };
  const syms = [];
  for (let o = symtab.offset; o + 16 <= symtab.offset + symtab.size; o += 16) {
    const name = cstr(strs.offset + v.getUint32(o, true)), value = v.getUint32(o + 4, true), size = v.getUint32(o + 8, true), info = elf[o + 12];
    const type = info & 15;
    if ((type === 2 && inText(value)) || (type === 1 && size > 0 && value >= RAM[0] && value < RAM[1] && !name.startsWith('__'))) syms.push({ name, value, size, info, other: elf[o + 13], text: type === 2 });
  }
  // (the program words: the start-up's, then the .text's at their PCs)
  const start = assembleProgram(['    .include "p24FJ1024GB610.inc"', '    config __FWDT, FWDTEN_OFF', '    config __FICD, JTAGEN_OFF', '    .global __reset', '    .text',
    '__reset:', '    mov #0x0900, w15', `    call 0x${syms.find(s => s.name === '_main').value.toString(16)}`]);
  if (start.errors.length) throw new Error(start.errors.map(e => e.message).join('; '));
  const end = Math.max(...texts.map(s => s.addr + s.size / 2)) >> 1;
  if (start.words.length > Math.min(...texts.map(s => s.addr)) >> 1) throw new Error('the start-up runs into the program\'s .text');
  const flash = new Uint32Array(end).fill(0xffffff);
  flash.set(start.words);
  for (const s of texts) for (let o = 0; o < s.size; o += 4) flash[(s.addr >> 1) + (o >> 2)] = elf[s.offset + o] | (elf[s.offset + o + 1] << 8) | (elf[s.offset + o + 2] << 16);
  let hex = writeHex(flash).replace(/:00000001FF\n$/, '');
  for (const [addr, w] of Object.entries(start.config).sort((a, b) => a[0] - b[0])) hex += writeHex([w], Number(addr)).replace(/:00000001FF\n$/, '');
  hex += ':00000001FF\n';
  return { elf: writeElf(elf, texts.map(s => elf.subarray(s.offset, s.offset + s.size)), texts, padded, syms), hex };
}

// an ELF32 of XC16's machine and flags with the sections .text (each), .debug_line, .symtab, .strtab, .shstrtab
function writeElf(orig, codes, texts, line, syms) {
  const names = ['', ...texts.map(() => '.text'), '.debug_line', '.symtab', '.strtab', '.shstrtab'];
  const shstr = [], shAt = names.map(n => { const at = shstr.length; shstr.push(...Buffer.from(`${n}\0`)); return at; });
  const str = [0], symtab = new Uint8Array(16 * (syms.length + 1)), sv = new DataView(symtab.buffer);
  syms.forEach((s, i) => {
    const o = 16 * (i + 1);
    sv.setUint32(o, str.length, true); str.push(...Buffer.from(`${s.name}\0`));
    sv.setUint32(o + 4, s.value, true); sv.setUint32(o + 8, s.size, true);
    symtab[o + 12] = s.info; symtab[o + 13] = s.other;
    sv.setUint16(o + 14, s.text ? 1 + texts.findIndex(t => s.value >= t.addr && s.value < t.addr + t.size / 2) : 0xfff1, true);
  });
  const datas = [...codes, line, symtab, Uint8Array.from(str), Uint8Array.from(shstr)];
  let at = 52;
  const offs = datas.map(d => { const o = at; at += d.length; at += (4 - (at % 4)) % 4; return o; });
  const shoff = at, out = new Uint8Array(shoff + 40 * names.length), w = new DataView(out.buffer);
  out.set(orig.subarray(0, 16));   // (its identification: 32-bit, little-endian)
  w.setUint16(16, 2, true); w.setUint16(18, orig[18] | (orig[19] << 8), true); w.setUint32(20, 1, true);
  w.setUint32(36, new DataView(orig.buffer, orig.byteOffset).getUint32(36, true), true);   // (e_flags, XC16's)
  w.setUint32(32, shoff, true); w.setUint16(40, 52, true); w.setUint16(46, 40, true); w.setUint16(48, names.length, true); w.setUint16(50, names.length - 1, true);
  datas.forEach((d, i) => out.set(d, offs[i]));
  const n = texts.length, types = [...texts.map(() => 1), 1, 2, 3, 3];
  for (let i = 1; i < names.length; i++) {
    const o = shoff + 40 * i;
    w.setUint32(o, shAt[i], true); w.setUint32(o + 4, types[i - 1], true);
    w.setUint32(o + 8, i <= n ? 6 : 0, true);   // (the code's: alloc, exec)
    w.setUint32(o + 12, i <= n ? texts[i - 1].addr : 0, true);
    w.setUint32(o + 16, offs[i - 1], true); w.setUint32(o + 20, datas[i - 1].length, true);
    if (i === n + 2) { w.setUint32(o + 24, n + 3, true); w.setUint32(o + 28, 1, true); w.setUint32(o + 36, 16, true); }   // (.symtab: its strings', its first global)
    w.setUint32(o + 32, i <= n ? 2 : 1, true);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, source, dir] = process.argv.slice(2);
  if (!dir) { console.error('usage: node scripts/xc16-fixture.mjs <XC16\'s ELF> <its source name> <out folder>'); process.exit(2); }
  const r = xc16Fixture(new Uint8Array(fs.readFileSync(input)), source);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'vars.elf'), r.elf);
  fs.writeFileSync(path.join(dir, 'vars.hex'), r.hex);
  console.log(`${path.join(dir, 'vars.elf')}: ${r.elf.length} bytes; ${path.join(dir, 'vars.hex')}`);
}
