// silinx-pic24/pic16-cc - the functions that the compiler's headers have (#10325): <xc.h>'s for the data EEPROM, each
// in C, compiled with the program that calls it and only then. What they do is the data sheets'
// (DS39582C examples 3-1 and 3-2, DS40044G section 13) and the C guide's (DS50002737, 9.2.4 and 9.2.5): both wait for a write that is
// not done yet, and eeprom_write returns while its own goes on.

import { preprocess } from './pre.js';
import { Parser } from './parse.js';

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
const HEADER = Object.fromEntries(Object.keys(EEPROM).map((n) => [n, 'xc.h']));

/** The header that has the function `name`, or null. */
export const headerOf = (name) => (Object.hasOwn(HEADER, name) ? HEADER[name] : null);

/** The functions of the headers that a program calls, each made at its first call: get(name) → a function, as parse.js's. */
export class Library {
  constructor(names) { this.names = names; this.made = new Map(); }
  get(name) {
    if (!this.made.has(name)) {
      const text = EEPROM[name](this.names.bits.EECON1.EEPGD ? 'EEPGD = 0;' : '');
      const report = { error: (at, said) => { throw new Error(`pic16-cc: ${name}: ${said}`); }, warning: () => {} };
      const file = `<${HEADER[name]}>`, pre = preprocess({ [file]: `#include <stddef.h>\n#include <xc.h>\n${text}` }, file, report);
      const [f] = new Parser(pre, { names: this.names, shared: { names: new Map(), structs: new Map(), strings: new Map(), library: this }, report, file, own: true }).read();
      this.made.set(name, Object.assign(f, { header: HEADER[name], at: null }));
    }
    return this.made.get(name);
  }
}
