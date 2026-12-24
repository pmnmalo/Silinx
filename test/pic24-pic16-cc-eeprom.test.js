// The PIC16 C compiler's functions for the data EEPROM (#10325, cc/library.js): eeprom_read, eeprom_write and __EEPROM_DATA of <xc.h>,
// run on the simulated chips, whose EEPROM takes a write by the data sheet's sequence alone. The exact errors and warnings.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { Pic16Node, device } from '../packages/silinx-pic24/src/pic16/index.js';
import { built, errorsOf, said } from './pic24-pic16-cc-lib.mjs';

const CHIPS = ['PIC16F877A', 'PIC16F628A', 'PIC16F627A', 'PIC16F648A', 'PIC16F88', 'PIC12F629', 'PIC12F675', 'PIC16F630', 'PIC16F676', 'PIC16F818', 'PIC16F819', 'PIC16F684'], MS = 1e9;
const CONFIG = '#include <xc.h>\n#pragma config WDTE = OFF, LVP = OFF\n';
// (where there is no low-voltage programming)
const configOf = (chip) => (!device[chip].lvpPin ? CONFIG.replace(', LVP = OFF', '') : CONFIG);
const started = (source, chip = 'PIC16F877A') => {
  const r = built(configOf(chip) + source, { chip }), node = new Pic16Node({ hex: r.hex, device: device[chip], fosc: 4e6 }), { cpu } = node.mcu;
  return { r, node, cpu, get: (name) => cpu.mem[r.variables[name].addr], bytes: node.mcu.eeprom.bytes, log: () => node.messages().map((m) => m.text) };
};
const until = (x, ms) => { x.node.run(ms * MS); return x; };

test('#10325 __EEPROM_DATA: 8 bytes each, from address 0, of every source, in the .hex; the simulated chip starts with them, the others erased', () => {
  const files = (chip) => ({ 'a.c': `${configOf(chip)}#define K 7\n__EEPROM_DATA(1, 2, 3, 'a', K + 1, 0xFF, -1, 0);\nvoid main(void) { for (;;); }`, 'b.c': '#include <xc.h>\n__EEPROM_DATA(9, 0, 0, 0, 0, 0, 0, 8);\n' });
  for (const chip of CHIPS) {
    const r = built(files(chip), { chip }), node = new Pic16Node({ hex: r.hex, device: device[chip], fosc: 4e6 });
    const all = [1, 2, 3, 97, 8, 255, 255, 0, 9, 0, 0, 0, 0, 0, 0, 8];
    assert.deepEqual([r.eeprom, [...node.mcu.eeprom.bytes.slice(0, 17)], node.messages()], [all, [...all, 0xff], []], chip);
  }
  assert.deepEqual(built(`${CONFIG}void main(void) { }`).eeprom, []);
  const r = compile({ files: { 'main.c': `${CONFIG}__EEPROM_DATA(300, 0, 0, 0, 0, 0, 0, 0);\nvoid main(void) { }` } });
  assert.deepEqual([r.eeprom[0], said(r.warnings)], [44, ['3: 300 does not fit in unsigned char: it becomes 44']]);
});

test('#10325 eeprom_read and eeprom_write on each chip: a byte written is read back; a write waits for the one in progress, a read too', () => {
  for (const chip of CHIPS) {
    const last = device[chip].eepromBytes - 1;
    const x = started(`__EEPROM_DATA(5, 6, 7, 0, 0, 0, 0, 0);
unsigned char a, b, c, n;
void main(void) {
  unsigned char i;
  a = eeprom_read(2);
  for (i = 0; i < 4; i++) { eeprom_write(0x10 + i, a + i); n++; }
  eeprom_write(${last}, 0x5A); n++;
  b = eeprom_read(0x13); c = eeprom_read(${last});
  n = 99;
  for (;;);
}`, chip);
    until(x, 1);
    assert.deepEqual([x.get('n'), x.cpu.mem[x.node.mcu.regs.EECON1] & 2], [1, 2], `${chip}: eeprom_write returns with its write going on`);
    until(x, 18);
    assert.equal(x.get('n'), 5);
    until(x, 22);
    assert.deepEqual([x.get('n'), x.get('a'), x.get('b'), x.get('c'), [...x.bytes.slice(0x10, 0x15)], x.bytes[last], x.log()], [99, 7, 10, 0x5a, [7, 8, 9, 10, 0xff], 0x5a, []], chip);
    assert.equal(x.cpu.mem[x.node.mcu.regs.EECON1], 0, 'WREN 0 again');
  }
});

test('#10325 eeprom_write gives GIE back as it was, and the interrupts are off in its sequence alone', () => {
  for (const on of [0, 1]) {
    const x = started(`volatile unsigned char go;\nvoid main(void) { ${on ? 'ei();' : 'di();'} eeprom_write(1, 2); eeprom_write(1, 3); go = 1; for (;;); }`), INTCON = 0x0b;
    let off = 0, most = 0;
    while (x.get('go') !== 1 || x.cpu.cycles < 50) { x.cpu.step(); off = x.cpu.mem[INTCON] & 0x80 ? 0 : off + 1; if (x.cpu.cycles > 20) most = Math.max(most, off); }
    assert.equal(x.cpu.mem[INTCON] >> 7, on);
    if (on) assert.ok(most > 5 && most < 15, `off for ${most} instructions, in 4 ms of waiting`);
    until(x, 10);
    assert.deepEqual([x.bytes[1], x.log()], [3, []]);
  }
  // (an interrupt every 256 cycles at each place of the sequence, one after another: no write is lost)
  const x = started(`volatile unsigned char t; unsigned char i;
void __interrupt() isr(void) { TMR0IF = 0; TMR0 += 37; t++; }
void main(void) {
  OPTION_REG = 0xD8; TMR0IE = 1; ei();
  for (i = 0; i < 60; i++) eeprom_write(i, i ^ 0x5A);
  for (;;);
}`);
  until(x, 260);
  assert.deepEqual([[...x.bytes.slice(0, 61)], x.log()], [[...Array.from({ length: 60 }, (_, i) => i ^ 0x5a), 0xff], []]);
  assert.ok(x.cpu.cycles > 0 && x.get('i') === 60);
});

test('#10325 linked when they are called, once; the program goes on naming its own where it does not include <xc.h>', () => {
  const names = (r) => r.debug.routines.map((x) => x.name).sort();
  assert.deepEqual(names(built(`${CONFIG}unsigned char a; void main(void) { a = 1; }`)), ['main']);
  assert.deepEqual(names(built(`${CONFIG}unsigned char a; void main(void) { a = eeprom_read(1); a += eeprom_read(2); }`)), ['eeprom_read', 'main']);
  assert.deepEqual(names(built('unsigned char a; unsigned char eeprom_read(int x) { return x; } void main(void) { a = eeprom_read(1); }')), ['eeprom_read', 'main']);
});

test('#10325 the EEPROM\'s errors and warnings, each on its line', () => {
  const top = (text, chip = 'PIC16F628A') => { const r = compile({ files: { 'main.c': `#include <xc.h>\n${text}` }, chip }); return said([...r.errors, ...r.warnings]); };
  const main = (line, chip) => top(`unsigned char x;\nvoid main(void) {\n${line}\n}`, chip);
  assert.deepEqual(main('x = eeprom_read(127); eeprom_write(127, x);'), []);
  assert.deepEqual(main('x = eeprom_read(128);'), ['4: 128 is outside the PIC16F628A\'s EEPROM: it has 128 bytes, 0 to 127']);
  assert.deepEqual(main('eeprom_write(0xFF, x);'), ['4: 255 is outside the PIC16F628A\'s EEPROM: it has 128 bytes, 0 to 127']);
  assert.deepEqual(main('eeprom_write(0xFF, x);', 'PIC16F877A'), []);
  assert.deepEqual(main('eeprom_write(256, x);', 'PIC16F877A'), ['4: 256 does not fit in unsigned char: it becomes 0']);
  assert.deepEqual(main('eeprom_write(1);'), ['4: eeprom_write takes 2 argument(s), not 1']);
  assert.deepEqual(main('__EEPROM_DATA(0, 0, 0, 0, 0, 0, 0, 0);'), ['4: __EEPROM_DATA goes outside the functions']);
  assert.deepEqual(errorsOf('unsigned char x;\nvoid main(void) { x = eeprom_read(1); }'), ['2: eeprom_read needs #include <xc.h>']);
  assert.deepEqual(errorsOf('__EEPROM_DATA(0, 0, 0, 0, 0, 0, 0, 0);\nvoid main(void) { }'), ['1: __EEPROM_DATA needs #include <xc.h>']);
  assert.deepEqual(top('__EEPROM_DATA(1, 2, 3);\nvoid main(void) { }'), ['2: __EEPROM_DATA takes 8 values, not 3']);
  assert.deepEqual(top('int a;\n__EEPROM_DATA(a, 0, 0, 0, 0, 0, 0, 0);\nvoid main(void) { }'), ['3: __EEPROM_DATA: its values are constants']);
  const rows = (n) => `${'__EEPROM_DATA(0, 0, 0, 0, 0, 0, 0, 0);\n'.repeat(n)}void main(void) { }`;
  assert.deepEqual([top(rows(16)), top(rows(17)), top(rows(32), 'PIC16F877A')], [[], ['18: __EEPROM_DATA: the PIC16F628A\'s EEPROM is full, it has 128 bytes'], []]);
  assert.deepEqual(top('unsigned char eeprom_read(unsigned char a) { return a; }\nvoid main(void) { }'), ['2: eeprom_read is a function of <xc.h>: this one needs another name']);
  assert.deepEqual(errorsOf({ 'a.c': '#include <xc.h>\nunsigned char x;\nvoid main(void) { x = eeprom_read(1); }', 'b.c': '\nunsigned char eeprom_read(unsigned char a) { return a; }' }),
    ['b.c:2: eeprom_read is a function of <xc.h>, and a.c calls that one: this one needs another name']);
  // (the interrupt and the program share one address register)
  const both = (inIsr, inMain) => top(`unsigned char x;\nvoid __interrupt() isr(void) {\n${inIsr}\n}\nvoid main(void) { ${inMain} }`);
  assert.deepEqual(both('eeprom_write(1, 2);', 'x = eeprom_read(1);'), ['4: eeprom_write is called in the interrupt, and the program uses the EEPROM too: the interrupt may change the address between the program\'s giving it and its use: di() before the program\'s, ei() after']);
  assert.deepEqual([both('eeprom_write(1, 2);', 'di(); x = eeprom_read(1); eeprom_write(2, x); ei();'), both('di(); eeprom_write(1, 2);', 'x = eeprom_read(1);').length, both('eeprom_write(1, 2);', 'di(); ei(); x = eeprom_read(1);').length, both('eeprom_write(1, 2);', 'di(); if (x) ei(); x = eeprom_read(1);').length], [[], 1, 1, 1]);
  assert.deepEqual([both('eeprom_write(1, 2);', 'x = 1;'), both('INTF = 0;', 'x = eeprom_read(1);')], [[], []]);
});
