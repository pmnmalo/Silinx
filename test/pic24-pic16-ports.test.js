// The PIC16F877A's ports (#5506, packages/silinx-pic24/src/pic16/ports.js; DS39582C section 4): the pins read, the
// latches written, the read-modify-write, the analog pins, RA4's open drain, PORTB's pull-ups, RB0/INT and the change
// interrupt, the pins the configuration word takes; the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a } from '../packages/silinx-pic24/src/pic16/index.js';
import { op, words, steps, texts, R } from './pic24-pic16-lib.mjs';

// HS, the watchdog, the brown-out reset and low-voltage programming off
const HS = 0x3f3a;
const mcuWith = (lines, options = {}) => new Pic16f877a({ program: words(lines), config: HS, ...options });
const write = (mcu, name, v) => mcu.cpu.wr(R[name], v);
const BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];

test('#5506 an output: TRIS 0 puts the latch on the pin, at its instruction\'s end; an input reads the level outside', () => {
  const mcu = mcuWith([['MOVLW', 0x05], ['MOVWF', 7], BANK1, ['MOVLW', 0xf0], ['MOVWF', 7], BANK0, ['BCF', 7, 0], ['MOVF', 7, 0]]);
  const out = [];
  mcu.ports.onChange((pin, v, t) => out.push([pin, v, t / 1e6]));   // (us: 4 MHz, 1 us a cycle)
  mcu.ports.setInput('RC7', 1);
  mcu.ports.setInput('RC1', 1);   // (an output: what it drives is what it reads)
  steps(mcu.cpu, 8);
  assert.deepEqual(out, [['RC0', 1, 5], ['RC1', 0, 5], ['RC2', 1, 5], ['RC3', 0, 5], ['RC0', 0, 7]]);
  assert.equal(mcu.cpu.w, 0x84);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 a read-modify-write puts the pins\' levels in the latch (section 15.1): the input\'s bit lost', () => {
  const mcu = mcuWith([]);
  write(mcu, 'PORTD', 0xff);
  mcu.ports.setInput('RD3', 0);
  for (let i = 0; i < 8; i++) if (i !== 3) mcu.ports.setInput(`RD${i}`, 1);
  mcu.cpu.prog[0] = op('BSF', 8, 0);
  steps(mcu.cpu);
  assert.equal(mcu.get('PORTD'), 0xf7);
  write(mcu, 'TRISD', 0);
  assert.equal(mcu.ports.level('RD3'), 0);
});

test('#5506 PORTA and PORTE are analog after a reset, read as 0; every PCFG as register 11-2', () => {
  const mcu = mcuWith([]);
  for (const p of ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RE0', 'RE1', 'RE2']) mcu.ports.setInput(p, 1);
  // [AN7 … AN0] as the register's table writes it, a reference's pin analog
  const PCFG = ['AAAAAAAA', 'AAAAVAAA', 'DDDAAAAA', 'DDDAVAAA', 'DDDDADAA', 'DDDDVDAA', 'DDDDDDDD', 'DDDDDDDD', 'AAAAVVAA', 'DDAAAAAA', 'DDAAVAAA', 'DDAAVVAA', 'DDDAVVAA', 'DDDDVVAA', 'DDDDDDDA', 'DDDDVVDA'];
  PCFG.forEach((row, pcfg) => {
    write(mcu, 'ADCON1', pcfg);
    const d = [...row].reverse().map((c) => (c === 'D' ? 1 : 0));
    const a = d[0] | (d[1] << 1) | (d[2] << 2) | (d[3] << 3) | 0x10 | (d[4] << 5), e = d[5] | (d[6] << 1) | (d[7] << 2);
    assert.deepEqual([mcu.cpu.rd(R.PORTA), mcu.cpu.rd(R.PORTE)], [a, e], `PCFG ${pcfg}`);
  });
  mcu.masterClear();
  assert.deepEqual([mcu.cpu.rd(R.PORTA), mcu.cpu.rd(R.PORTE)], [0x10, 0]);
});

test('#5506 RA4 is an open drain; PORTB\'s pull-ups with RBPU 0, on its inputs that nothing drives', () => {
  const mcu = mcuWith([]);
  const out = [];
  mcu.ports.onChange((pin, v) => out.push([pin, v]));
  write(mcu, 'TRISA', 0x2f);
  write(mcu, 'PORTA', 0x10);
  mcu.ports.setInput('RA4', 1);
  assert.deepEqual([out, mcu.cpu.rd(R.PORTA)], [[['RA4', 0], ['RA4', null]], 0x10]);
  assert.equal(mcu.cpu.rd(R.PORTB), 0);
  mcu.ports.setInput('RB1', 0);
  write(mcu, 'TRISB', 0xfb);
  write(mcu, 'OPTION_REG', 0x7f);
  assert.equal(mcu.cpu.rd(R.PORTB), 0xf9);
  mcu.ports.setInput('RB1', null);
  assert.equal(mcu.cpu.rd(R.PORTB), 0xfb);
});

test('#5506 RB0/INT: INTF at the edge INTEDG chooses, only that one', () => {
  const mcu = mcuWith([]);
  const flag = () => { const f = (mcu.get('INTCON') >> 1) & 1; mcu.cpu.mem[R.INTCON] = 0; return f; };
  assert.deepEqual([1, 0, 1].map((v) => { mcu.ports.setInput('RB0', v); return flag(); }), [1, 0, 1]);
  write(mcu, 'OPTION_REG', 0xbf);
  assert.deepEqual([0, 1, 0].map((v) => { mcu.ports.setInput('RB0', v); return flag(); }), [1, 0, 1]);
});

test('#5506 the PORTB change interrupt: RB7 to RB4, inputs alone; RBIF not cleared until PORTB is read', () => {
  const mcu = mcuWith([]);
  const rbif = () => mcu.get('INTCON') & 1;
  mcu.ports.setInput('RB3', 1);
  assert.equal(rbif(), 0);
  mcu.ports.setInput('RB5', 1);
  assert.equal(rbif(), 1);
  write(mcu, 'INTCON', 0);
  assert.equal(rbif(), 1, 'the mismatch is still there');
  assert.equal(mcu.cpu.rd(R.PORTB), 0x28);
  write(mcu, 'INTCON', 0);
  assert.equal(rbif(), 0);
  write(mcu, 'TRISB', 0xef);   // RB4 an output
  write(mcu, 'PORTB', 0x10);
  assert.equal(rbif(), 0);
});

test('#5506 RB3 with low-voltage programming on is not the program\'s, said once; the PSP is not emulated, said', () => {
  const mcu = mcuWith([], { config: HS | 0x80 });
  const out = [];
  mcu.ports.onChange((pin, v) => out.push([pin, v]));
  write(mcu, 'TRISB', 0xf3);
  write(mcu, 'PORTB', 0xff);
  write(mcu, 'TRISE', 0x17);
  assert.deepEqual(out, [['RB2', 0], ['RB2', 1]]);
  assert.deepEqual(texts(mcu.cpu), [
    'warning: RB3 is low-voltage programming (LVP)\'s in the configuration word: the program does not drive it',
    'warning: the Parallel Slave Port (TRISE\'s PSPMODE) is not emulated: PORTD and PORTE stay ports',
  ]);
  assert.throws(() => mcu.ports.setInput('RA6', 1), /the PIC16F877A has no pin 'RA6'/);
  assert.throws(() => mcuWith([], { fosc: 40e6 }), /up to 20 MHz, not 40000000 Hz/);
});
