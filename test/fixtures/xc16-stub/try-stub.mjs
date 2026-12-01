// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A stand-in for XC16's build of Try it's program (#6652, core/try-c-pic24.js; XC16 itself is not in the repository): the
// C file TRY_C "compiled" as xc16-gcc -O1 would, by hand, in XC16's calling convention (the arguments in W0..W7, a
// 32-bit one in an even pair; the result in W0, or W1:W0; a C name's symbol with its underscore), the caller's main()
// made from the harness's call, start-up code that sets the stack and calls main (as XC16's crt0); assembled by
// silinx-pic24's assembler (linked as XC16's linker places a program), its symbols written into a 32-bit ELF as
// xc16-ld's (the functions in .text, the globals in .nbss, data memory's). The xc16-gcc stand-in (bin/xc16-gcc) links
// with it; the unit tests build with it directly.
import { assembleProgram } from '../../../packages/silinx-pic24/src/asm.js';
import { TYPES } from '../../../core/try-c.js';

/** The C file the stand-in "compiles" (its functions' code: FUNCTIONS). */
export const TRY_C = `#include <xc.h>
#include <stdbool.h>
int count;
long total;
int add(int a, int b) { count++; return a + b; }
long sum(long a, long b) { total = a + b; return total; }
char neg(char c) { return -c; }
float half(float x) { return x / 2; }
void led(bool on) { ANSA = 0; TRISAbits.TRISA2 = 0; LATAbits.LATA2 = on; }
void forever(int n) { while (n) count++; }
int *ptr(int *p) { return p; }
int main(void) { for (;;) ; }
`;

// TRY_C's code, as xc16-gcc -O1 makes it (its main() renamed by -Dmain=__silinx_user_main)
const FUNCTIONS = [
  '.bss', '_count: .space 2', '_total: .space 4', '.text',
  '_add: inc _count', 'add w0, w1, w0', 'return',
  '_sum: add w0, w2, w0', 'addc w1, w3, w1', 'mov w0, _total', 'mov w1, _total+2', 'return',
  '_neg: neg.b w0, w0', 'return',
  '_half: mov #0x80, w2', 'sub w1, w2, w1', 'return',   // (x / 2: its exponent one less)
  '_led: clr ANSA', 'bclr TRISA, #2', 'btsc w0, #0', 'bset LATA, #2', 'return',
  '_forever: cp0 w0', 'bra z, forever_done', 'forever_loop: inc _count', 'bra forever_loop', 'forever_done: return',
  '_ptr: return',
  '___silinx_user_main: bra ___silinx_user_main',
];

// the harness's main(): its call's arguments in their registers, the call, then waiting
function mainOf(harness) {
  const m = /(\w+)\(((?:\([^)]*\)\([^)]*\)(?:, )?)*)\);/.exec(String(harness).split('\n').find(l => /^int main\(void\)/.test(l)) ?? '');
  if (!m) return null;
  const out = ['_main:'];
  let w = 0;
  for (const [, type, v] of m[2].matchAll(/\(([^)]*)\)\(([^)]*?)L?\)/g)) {
    const [n, , float] = TYPES[type];
    const bits = float ? new DataView(Float32Array.of(Number(v)).buffer).getUint32(0, true) : Number(BigInt.asUintN(32, BigInt(Math.trunc(Number(v)))));
    if (n === 4) { w += w & 1; out.push(`mov #${bits & 0xffff}, w${w}`, `mov #${bits >>> 16}, w${w + 1}`); w += 2; } else out.push(`mov #${bits & 0xffff}, w${w++}`);
  }
  return [...out, `call _${m[1]}`, 'main_wait: bra main_wait'];
}

const CRT0 = ['.global __reset', '.text', '__reset: mov #0x1000, w15', 'mov #0x87fe, w0', 'mov w0, 0x0020', 'call _main'];

/** Try it's program built from its caller's text `harness`: { ok, elf (its bytes), hex, log }, or { ok: false, log }. */
export function stubTryBuild(harness) {
  const main = mainOf(harness);
  if (!main) return { ok: false, log: '__silinx_try.c:5:1: error: stub: no call in main()' };
  const r = assembleProgram([...CRT0, ...main, 'config __FWDT, FWDTEN_OFF', ...FUNCTIONS].join('\n'), { file: 'try.s' });
  if (r.errors.length) return { ok: false, log: r.errors.map(e => `try.s:${e.line}: Error: ${e.message}`).join('\n') };
  const fns = Object.entries(r.labels).filter(([n]) => /^_[a-z]/.test(n) && !r.data.some(d => d.name === n)).map(([name, value]) => ({ name, value, size: 0, type: 2, section: 1 }));
  const objs = r.data.map(d => ({ name: d.name, value: d.addr, size: d.size, type: 1, section: 2 }));
  return { ok: true, elf: pic30Elf([...fns, ...objs]), hex: r.hex, log: '' };
}

/** A 32-bit ELF as xc16-ld's (elf32-pic30, EM 118) with only its sections .text (1) and .nbss (2) and the symbols
 *  `syms` ([{ name, value, size, type (1 an object, 2 a function), section }]). */
export function pic30Elf(syms) {
  const names = ['', '.text', '.nbss', '.symtab', '.strtab', '.shstrtab'], enc = s => [...new TextEncoder().encode(s), 0];
  const strtab = [0], shstr = [0], nameAt = [], secAt = [];
  for (const s of syms) { nameAt.push(strtab.length); strtab.push(...enc(s.name)); }
  for (const n of names) { secAt.push(n ? shstr.length : 0); if (n) shstr.push(...enc(n)); }
  const symtab = new Uint8Array(16 * (syms.length + 1)), sv = new DataView(symtab.buffer);
  syms.forEach((s, i) => { const o = 16 * (i + 1); sv.setUint32(o, nameAt[i], true); sv.setUint32(o + 4, s.value, true); sv.setUint32(o + 8, s.size, true); symtab[o + 12] = 0x10 | s.type; sv.setUint16(o + 14, s.section, true); });
  const body = [symtab, Uint8Array.from(strtab), Uint8Array.from(shstr)], at = [52];
  for (const b of body) at.push(at[at.length - 1] + b.length);
  const shoff = at[3] + (4 - (at[3] % 4)) % 4, out = new Uint8Array(shoff + 40 * names.length), v = new DataView(out.buffer);
  out.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1]);
  v.setUint16(16, 2, true); v.setUint16(18, 118, true); v.setUint32(20, 1, true); v.setUint32(32, shoff, true);
  v.setUint16(40, 52, true); v.setUint16(46, 40, true); v.setUint16(48, names.length, true); v.setUint16(50, 5, true);
  body.forEach((b, i) => out.set(b, at[i]));
  // [type, flags, addr, offset, size, link, info, entsize] of each section
  const secs = [[0, 0, 0, 0, 0, 0, 0, 0], [1, 6, 0x200, 52, 0, 0, 0, 0], [8, 3, 0x800, 52, 0, 0, 0, 0],
    [2, 0, 0, at[0], symtab.length, 4, 1, 16], [3, 0, 0, at[1], strtab.length, 0, 0, 0], [3, 0, 0, at[2], shstr.length, 0, 0, 0]];
  const OFFSETS = [4, 8, 12, 16, 20, 24, 28, 36];   // (their places in a section header, its alignment's left 0)
  secs.forEach((s, i) => { const o = shoff + 40 * i; v.setUint32(o, secAt[i], true); s.forEach((x, k) => v.setUint32(o + OFFSETS[k], x, true)); });
  return out;
}
