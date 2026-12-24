#!/usr/bin/env node
// An AVR chip's names for Silinx's AVR assembler (#5933, #10121: core/avr-asm.js), made from avr-libc's device header
// (avr/include/avr/iom328p.h, Atmel's; iom2560.h and the iomxx0_1.h it includes; under the BSD licence its notice states:
// kept in the file written) into core/avr-m328p.js, core/avr-m2560.js, core/avr-m32u4.js: its registers (an I/O register at its I/O address, as avrasm2's m328Pdef.inc gives it; one
// past the I/O space at its data address), their bits, its vectors (`<name>addr`, a word address: INT0addr) and its
// memory's sizes (RAMEND, FLASHEND, E2END…). Run again when the header changes:
//
//   node scripts/avr-symbols.mjs ATmega328P <path to iom328p.h> > core/avr-m328p.js
//   node scripts/avr-symbols.mjs ATmega2560 <path to iom2560.h> <path to iomxx0_1.h> > core/avr-m2560.js
//   node scripts/avr-symbols.mjs ATmega32U4 <path to iom32u4.h> > core/avr-m32u4.js
import fs from 'node:fs';

const [chip, ...files] = process.argv.slice(2);
if (!files.length) { console.error('usage: node scripts/avr-symbols.mjs <chip> <its header.h> [<a header it includes.h>]'); process.exit(2); }
// (a header it includes first, so its own names win)
const text = files.toReversed().map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const notices = [...new Set([...text.matchAll(/\/\*\s*(Copyright[\s\S]*?)\*\//g)].map((m) => m[1].trimEnd()))];
const names = files.map((f) => `avr/include/avr/${f.split('/').pop()}`).join(' and '), def = `m${chip.slice(6)}def.inc`;
const num = (s) => (/^0x/i.test(s) ? parseInt(s, 16) : /^\d+$/.test(s) ? parseInt(s, 10) : null);
const regs = {}, bits = {}, other = {};
// (the memory's ends, some headers' as (0x100) or (RAMSTART + RAMSIZE - 1): sums of numbers and of names before them)
const ENDS = /^(RAMSTART|RAMSIZE|RAMEND|XRAMEND|E2END|E2PAGESIZE|FLASHEND|SPM_PAGESIZE)$/, ends = {};
const end = (s) => s.replace(/[()]/g, '').split(/\s*(?=[+-])/).reduce((n, x) => { const m = /^([+-]?)\s*(\w+)$/.exec(x); return n + (m?.[1] === '-' ? -1 : 1) * (num(m?.[2] ?? '') ?? ends[m?.[2]] ?? NaN); }, 0);
let vectors = {};
for (const [, name, value] of text.matchAll(/^#[ \t]*define[ \t]+(\w+)[ \t]+([^\n/]*?)[ \t]*(?:\/\*.*)?$/gm)) {
  let m;
  if (ENDS.test(name) && value.startsWith('(') && Number.isFinite(end(value))) { ends[name] = end(value); if (!/^RAMS/.test(name)) other[name] = ends[name]; }
  // (_SFR_IO8's argument is the I/O address, in and out's, as avrasm2 names it: its data address is 0x20 more)
  if ((m = /^_SFR_IO(?:8|16)\((0x[0-9A-F]+)\)$/i.exec(value))) regs[name] = num(m[1]);
  else if ((m = /^_SFR_MEM(?:8|16)\((0x[0-9A-F]+)\)$/i.exec(value))) regs[name] = num(m[1]);
  else if ((m = /^_VECTOR\((\d+)\)$/.exec(value)) && name.endsWith('_vect')) vectors[name.slice(0, -5) + 'addr'] = 2 * +m[1];
  else if (num(value) != null && !name.startsWith('_') && !name.endsWith('_vect_num')) (/^(RAMSTART|RAMEND|XRAMEND|E2END|E2PAGESIZE|FLASHEND|SPM_PAGESIZE|SIGNATURE_\d)$/.test(name) ? other : bits)[name] = num(value);
  else if (num(value) == null && /^[A-Z]\w*$/.test(value) && (value in bits || value in other)) (value in bits ? bits : other)[name] = (bits[value] ?? other[value]);
}
// the core's registers and bits avr-libc defines in common.h, for every AVR (SREG, the stack pointer)
Object.assign(regs, { SPL: 0x3d, SPH: 0x3e, SREG: 0x3f });
Object.assign(bits, { SREG_C: 0, SREG_Z: 1, SREG_N: 2, SREG_V: 3, SREG_S: 4, SREG_H: 5, SREG_T: 6, SREG_I: 7 });
// the ports' pins by both their names, whichever the header has (avr-libc's portpins.h: PB5 is PORTB5)
for (const [n, v] of Object.entries(bits)) { const m = /^P(ORT)?([A-L])(\d)$/.exec(n); if (m) bits[`P${m[1] ? '' : 'ORT'}${m[2]}${m[3]}`] ??= v; }
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const lines = (o) => Object.entries(sorted(o)).map(([k, v]) => `${k}:0x${v.toString(16)}`).join(',');
// (the module's exports, written into its text: not this script's own)
const EXPORT = 'export';
const wrap = (s) => s.match(/.{1,116}(,|$)/g).map((l) => `  ${l}`).join('\n');
process.stdout.write(`// Silinx - the ${chip}'s names for the AVR assembler (#5933, core/avr-asm.js): made by scripts/avr-symbols.mjs from
// avr-libc's ${names}; do not edit.${files.length > 1 ? '\n//' : ''} Its registers at their I/O address (in, out, sbi…) when they are in
// the I/O space, else at their data address (lds, sts), as avrasm2's ${def} names them; their bits; the vectors'
// word addresses (INT0addr); the memory's ends. The header's notice:
//
${notices.map((n) => n.split('\n').map((l) => `// ${l.replace(/^\s{0,3}/, '')}`.trimEnd()).join('\n')).join('\n//\n')}

/** The chip's name. */
${EXPORT} const CHIP = '${chip}';

/** The registers' addresses. */
${EXPORT} const REGISTERS = {
${wrap(lines(regs))}
};
/** The registers' bits, the ports' pins (PB5), the status register's flags (SREG_I). */
${EXPORT} const BITS = {
${wrap(lines(bits))}
};
/** The interrupt vectors' word addresses. */
${EXPORT} const VECTORS = {
${wrap(lines(vectors))}
};
/** The memory's ends and sizes. */
${EXPORT} const MEMORY = { ${Object.entries(sorted(other)).map(([k, v]) => `${k}: 0x${v.toString(16)}`).join(', ')} };
`);
