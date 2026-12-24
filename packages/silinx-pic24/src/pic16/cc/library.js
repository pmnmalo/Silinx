// silinx-pic24/pic16-cc - the functions that the compiler's headers have (#10325): <xc.h>'s for the data EEPROM and <string.h>'s, each
// in C, compiled with the program that calls it and only then. What they do is the C standard's (C11 7.24) and, for the EEPROM, the data sheets'
// (DS39582C examples 3-1 and 3-2, DS40044G section 13) and the C guide's (DS50002737, 9.2.4 and 9.2.5): both wait for a write that is
// not done yet, and eeprom_write returns while its own goes on.
//
// A source is a const pointer's, which goes to either memory; what is written is in the data memory. strchr gives a pointer of the kind
// it is given (as C23's 7.26.5 does), so that one into the program memory is never taken for the data memory's.

import { preprocess } from './pre.js';
import { Parser } from './parse.js';
import { PRINT_FUNCTIONS, Prints } from './print.js';

const STRING = {
  strlen: 'size_t strlen(const char *s) { size_t n = 0; while (*s) { s++; n++; } return n; }',
  strcpy: 'char *strcpy(char *to, const char *from) { char *p = to; while (*p = *from) { p++; from++; } return to; }',
  strncpy: 'char *strncpy(char *to, const char *from, size_t n) { char *p = to; while (n) { n--; if (*p = *from) from++; p++; } return to; }',
  strcat: 'char *strcat(char *to, const char *from) { char *p = to; while (*p) p++; while (*p = *from) { p++; from++; } return to; }',
  strcmp: 'int strcmp(const char *a, const char *b) { char x, y; do { x = *a; y = *b; a++; b++; } while (x && x == y); return x - y; }',
  strncmp: 'int strncmp(const char *a, const char *b, size_t n) { char x, y; while (n) { x = *a; y = *b; if (!x || x != y) return x - y; a++; b++; n--; } return 0; }',
  strchr: 'const char *strchr(const char *s, int c) { char k = c, x; for (;;) { x = *s; if (x == k) return s; if (!x) return 0; s++; } }',
  memcpy: 'void *memcpy(void *to, const void *from, size_t n) { char *p = to; const char *q = from; while (n) { *p = *q; p++; q++; n--; } return to; }',
  memset: 'void *memset(void *to, int c, size_t n) { char *p = to, k = c; while (n) { *p = k; p++; n--; } return to; }',
  memcmp: 'int memcmp(const void *a, const void *b, size_t n) { const char *p = a, *q = b; char x, y; while (n) { x = *p; y = *q; if (x != y) return x - y; p++; q++; n--; } return 0; }',
};
// (strchr's for what is not const: the same, in the data memory alone)
const OF_DATA = { strchr: STRING.strchr.replace('const char *strchr(const', 'char *strchr(') };
// (EEPGD, where the chip has one, chooses between the EEPROM and the program memory)
const EEPROM = {
  eeprom_read: (data) => `unsigned char eeprom_read(unsigned char address) { while (WR) continue; EEADR = address; ${data} RD = 1; return EEDATA; }`,
  eeprom_write: (data) => `void eeprom_write(unsigned char address, unsigned char value) {
  unsigned char on;
  while (WR) continue;
  EEADR = address; EEDATA = value; ${data} WREN = 1;
  on = INTCON & 0x80;
  di(); EECON2 = 0x55; EECON2 = 0xAA; WR = 1;
  if (on) ei();
  WREN = 0; }`,
};
const HEADER = { ...Object.fromEntries(Object.keys(STRING).map((n) => [n, 'string.h'])), ...Object.fromEntries(Object.keys(EEPROM).map((n) => [n, 'xc.h'])), ...Object.fromEntries(PRINT_FUNCTIONS.map((n) => [n, 'stdio.h'])) };

/** The header that has the function `name`, or null. */
export const headerOf = (name) => (Object.hasOwn(HEADER, name) ? HEADER[name] : null);
export const STRING_FUNCTIONS = Object.keys(STRING);

/** The functions of the headers that a program calls, each made at its first call: get(name) → a function, as parse.js's; data: strchr's in the data memory; prints: <stdio.h>'s (print.js). */
export class Library {
  constructor(names) { this.names = names; this.made = new Map(); this.prints = new Prints(names); }
  /** Every one the program calls; putch: the program's, for printf. */
  all(putch) { return [...this.made.values(), ...this.prints.finish(putch)]; }
  get(name, data = false) {
    const key = data && OF_DATA[name] ? `${name}, of the data memory` : name;
    if (!this.made.has(key)) {
      const text = STRING[name] ? (key === name ? STRING : OF_DATA)[name] : EEPROM[name](this.names.bits.EECON1.EEPGD ? 'EEPGD = 0;' : '');
      const report = { error: (at, said) => { throw new Error(`pic16-cc: ${key}: ${said}`); }, warning: () => {} };
      const file = `<${HEADER[name]}>`, pre = preprocess({ [file]: `#include <stddef.h>\n#include <xc.h>\n${text}` }, file, report);
      const [f] = new Parser(pre, { names: this.names, shared: { names: new Map(), structs: new Map(), strings: new Map(), library: this }, report, file, own: true }).read();
      this.made.set(key, Object.assign(f, { name: key, header: HEADER[name], at: null }));
    }
    return this.made.get(key);
  }
}
