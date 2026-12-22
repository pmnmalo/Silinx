// The PIC16F877A's USART (#5506, packages/silinx-pic24/src/pic16/usart.js; DS39582C section 10), asynchronous: the baud
// rates of tables 10-3 and 10-4, the frames on RC6 decoded from their edges alone, TXIF and TRMT, 9 bits, the
// receiver's FIFO, its framing and overrun errors, the address detect, Sleep; the exact warnings. 4 MHz: a cycle is 1 us.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a } from '../packages/silinx-pic24/src/pic16/index.js';
import { op, words, texts, R } from './pic24-pic16-lib.mjs';

const HS = 0x3f3a, RC = 0x3f3b, US = 1e6;
const TXIF = 0x10, RCIF = 0x20, TRMT = 0x02, FERR = 0x04, OERR = 0x02;
const mcuWith = (lines = [], options = {}) => {
  const program = words(lines);
  while (program.length < 0x2000) program.push(op('NOP'));
  return new Pic16f877a({ program, config: HS, ...options });
};
const write = (mcu, name, v) => mcu.cpu.wr(R[name], v);
const read = (mcu, name) => mcu.cpu.rd(R[name]);
const pir1 = (mcu) => mcu.get('PIR1') & (TXIF | RCIF);

/** The USART on at 9615 baud (BRGH, SPBRG 25: 104 cycles a bit), and RC6's changes [value, us] from then on. */
const BIT = 104;
function serial({ txsta = 0x24, rcsta = 0x90, spbrg = 25, lines, ...options } = {}) {
  const mcu = mcuWith(lines, options), tx = [];
  mcu.ports.onChange((pin, v, t) => { if (pin === 'RC6') tx.push([v, t / mcu.cyclePs]); });
  mcu.ports.setInput('RC7', 1);
  write(mcu, 'SPBRG', spbrg);
  write(mcu, 'TXSTA', txsta);
  write(mcu, 'RCSTA', rcsta);
  return { mcu, tx };
}
/** The words in a line's changes: [word, its start bit's time], each bit read at its middle; its stop bit checked. */
function decode(changes, bit, data = 8) {
  const at = (t) => { let v = 1; for (const [x, c] of changes) if (c <= t) v = x; return v; };
  const out = [];
  let from = 0;
  for (;;) {
    const start = changes.find(([v, t]) => v === 0 && t >= from)?.[1];
    if (start === undefined) return out;
    let word = 0;
    for (let i = 0; i < data; i++) word |= at(start + (i + 1.5) * bit) << i;
    assert.equal(at(start + (data + 1.5) * bit), 1, 'the stop bit');
    out.push([word, start]);
    from = start + (data + 1.5) * bit;
  }
}
/** A frame to RC7 from the cycle `at`. */
function send(mcu, word, at, { bit = BIT, data = 8, stop = 1 } = {}) {
  const bits = [0, ...Array.from({ length: data }, (_, i) => (word >> i) & 1), stop, 1];
  bits.forEach((v, i) => mcu.schedule(Math.round(at + i * bit), () => mcu.ports.setInput('RC7', v)));
}

test('#5506 the USART\'s baud rates, tables 10-3 and 10-4: a bit\'s time on the pin', () => {
  // [Fosc, BRGH, SPBRG, the table's kbaud]
  const TABLE = [[20e6, 0, 129, 2.404], [16e6, 0, 25, 9.615], [10e6, 0, 7, 19.531], [4e6, 0, 0, 62.5], [3.6864e6, 0, 47, 1.2],
    [20e6, 1, 129, 9.615], [16e6, 1, 16, 58.824], [10e6, 1, 10, 56.818], [4e6, 1, 25, 9.615], [20e6, 1, 0, 1250]];
  for (const [fosc, brgh, spbrg, kbaud] of TABLE) {
    const { mcu, tx } = serial({ fosc, spbrg, txsta: 0x20 | (brgh << 2) });
    write(mcu, 'TXREG', 0x55);   // (a change each bit)
    mcu.runTo(12e9 / kbaud);
    const times = tx.slice(1).map(([, c]) => c * mcu.cyclePs);
    assert.equal(times.length, 10, `${fosc} ${brgh} ${spbrg}`);
    for (let i = 1; i < 10; i++) assert.ok(Math.abs(1e9 / (times[i] - times[i - 1]) - kbaud) < 0.001, `${1e9 / (times[i] - times[i - 1])} kbaud, not ${kbaud}`);
  }
});

test('#5506 a word sent: TXIF 0 for a cycle, the start bit at the next shift clock, TRMT 1 at the stop bit\'s end', () => {
  const { mcu, tx } = serial();
  assert.deepEqual([pir1(mcu), read(mcu, 'TXSTA') & TRMT, mcu.ports.value('RC6')], [TXIF, TRMT, 1]);
  write(mcu, 'TXREG', 0x41);
  assert.deepEqual([pir1(mcu), read(mcu, 'TXSTA') & TRMT], [0, TRMT]);
  mcu.runTo(1 * US);
  assert.deepEqual([pir1(mcu), read(mcu, 'TXSTA') & TRMT], [TXIF, 0]);
  mcu.runTo(1143 * US);
  assert.equal(read(mcu, 'TXSTA') & TRMT, 0);
  mcu.runTo(1144 * US);
  assert.equal(read(mcu, 'TXSTA') & TRMT, TRMT);
  assert.deepEqual(tx, [[1, 0], [0, 104], [1, 208], [0, 312], [1, 832], [0, 936], [1, 1040]]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 two words back to back, a third over the second said; TXREG loaded before TXEN', () => {
  let { mcu, tx } = serial();
  write(mcu, 'TXREG', 0x48);
  mcu.runTo(10 * US);
  write(mcu, 'TXREG', 0x69);
  assert.equal(pir1(mcu), 0);
  mcu.runTo(3000 * US);
  assert.deepEqual(decode(tx, BIT), [[0x48, 104], [0x69, 104 + 10 * BIT]]);
  assert.equal(pir1(mcu), TXIF);
  write(mcu, 'TXREG', 1);
  mcu.runTo(3010 * US);
  write(mcu, 'TXREG', 2);
  write(mcu, 'TXREG', 3);
  mcu.runTo(6000 * US);
  assert.deepEqual(decode(tx, BIT).slice(2).map(([w]) => w), [1, 3]);
  assert.deepEqual(texts(mcu.cpu), ['warning: TXREG written before the USART took its last word (TXIF 0): that word is lost']);
  ({ mcu, tx } = serial({ txsta: 0x04 }));
  write(mcu, 'TXREG', 0x5a);
  mcu.runTo(500 * US);
  assert.deepEqual([tx, pir1(mcu)], [[], 0], 'high impedance, nothing sent');
  write(mcu, 'TXSTA', 0x24);
  mcu.runTo(2000 * US);
  assert.deepEqual(decode(tx, BIT).map(([w]) => w), [0x5a]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 nine bits sent, TX9D the ninth; TXEN cleared aborts, the pin released; SPEN cleared gives it to the port', () => {
  const { mcu, tx } = serial({ txsta: 0x65 });
  write(mcu, 'TXREG', 0x12);
  mcu.runTo(1300 * US);
  assert.deepEqual(decode(tx, BIT, 9), [[0x112, 104]]);
  write(mcu, 'TXREG', 0);
  mcu.runTo(1600 * US);
  assert.equal(mcu.ports.value('RC6'), 0);
  write(mcu, 'TXSTA', 0x04);
  assert.deepEqual([mcu.ports.value('RC6'), read(mcu, 'TXSTA') & TRMT, pir1(mcu)], [null, TRMT, 0]);
  write(mcu, 'PORTC', 0x40);
  write(mcu, 'TRISC', 0xbf);
  assert.equal(mcu.ports.value('RC6'), null);
  write(mcu, 'RCSTA', 0);
  assert.equal(mcu.ports.value('RC6'), 1);
});

test('#5506 a word received: RCIF at its stop bit\'s middle, cleared when RCREG is read; RCIF raises its interrupt', () => {
  const { mcu } = serial();
  send(mcu, 0xa7, 100);
  mcu.runTo(1087 * US);
  assert.equal(pir1(mcu), TXIF);
  mcu.runTo(1088 * US);
  assert.equal(pir1(mcu), TXIF | RCIF);
  assert.equal(mcu.cpu.requested, false);
  write(mcu, 'PIE1', RCIF);
  write(mcu, 'INTCON', 0x40);
  assert.equal(mcu.cpu.requested, true);
  write(mcu, 'PIR1', 0);
  assert.equal(pir1(mcu), TXIF | RCIF, 'read-only');
  assert.deepEqual([read(mcu, 'RCREG'), pir1(mcu), read(mcu, 'RCREG')], [0xa7, TXIF, 0xa7]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 a glitch is no start bit; a baud 3 % off is received, 7 % off is not (a framing error)', () => {
  const { mcu } = serial();
  mcu.schedule(100, () => mcu.ports.setInput('RC7', 0));
  mcu.schedule(140, () => mcu.ports.setInput('RC7', 1));
  mcu.runTo(1500 * US);
  assert.equal(pir1(mcu), TXIF);
  send(mcu, 0x35, 1600, { bit: BIT * 1.03 });
  mcu.runTo(2900 * US);
  assert.deepEqual([read(mcu, 'RCSTA') & FERR, read(mcu, 'RCREG')], [0, 0x35]);
  send(mcu, 0x35, 3000, { bit: BIT * 1.07 });   // (its 8th data bit, 0, still on the line at the stop bit's middle)
  mcu.runTo(4300 * US);
  assert.equal(read(mcu, 'RCSTA') & FERR, FERR);
});

test('#5506 the two-word FIFO: FERR and RX9D the oldest word\'s; a third word overruns it, said; CREN cleared and set receives again', () => {
  const { mcu } = serial({ rcsta: 0xd0 });
  send(mcu, 0x1c3, 100, { data: 9 });
  send(mcu, 0x03c, 1500, { data: 9, stop: 0 });
  send(mcu, 0x055, 3000, { data: 9 });
  mcu.runTo(4500 * US);
  assert.equal(read(mcu, 'RCSTA'), 0xd0 | OERR | 1);
  assert.equal(read(mcu, 'RCREG'), 0xc3);
  assert.deepEqual([read(mcu, 'RCSTA'), pir1(mcu)], [0xd0 | OERR | FERR, TXIF | RCIF]);
  assert.deepEqual([read(mcu, 'RCREG'), pir1(mcu)], [0x3c, TXIF]);
  send(mcu, 0x066, 4600, { data: 9 });
  mcu.runTo(6000 * US);
  assert.equal(pir1(mcu), TXIF, 'OERR: nothing received');
  write(mcu, 'RCSTA', 0xc0);
  write(mcu, 'RCSTA', 0xd0);
  assert.equal(read(mcu, 'RCSTA') & OERR, 0);
  send(mcu, 0x077, 6100, { data: 9 });
  mcu.runTo(7500 * US);
  assert.deepEqual([read(mcu, 'RCSTA'), read(mcu, 'RCREG')], [0xd0, 0x77]);
  assert.deepEqual(texts(mcu.cpu), ['warning: the USART received a third word with two unread in RCREG: it is lost, and nothing more is received until CREN is cleared (OERR)']);
});

test('#5506 the address detect: with ADDEN a word whose ninth bit is 0 is not received', () => {
  const { mcu } = serial({ rcsta: 0xd8 });
  send(mcu, 0x022, 100, { data: 9 });
  send(mcu, 0x1a5, 1400, { data: 9 });
  mcu.runTo(2700 * US);
  assert.deepEqual([read(mcu, 'RCSTA') & 1, read(mcu, 'RCREG'), pir1(mcu)], [1, 0xa5, TXIF]);
});

test('#5506 Sleep stops the frame being sent where it is; it goes on after the wake-up', () => {
  const { mcu, tx } = serial({ lines: [['SLEEP']], config: RC });
  write(mcu, 'TXREG', 0x41);
  write(mcu, 'INTCON', 0x10);
  mcu.schedule(1000, () => mcu.ports.setInput('RB0', 1));
  mcu.runTo(3000 * US);
  // (asleep from cycle 1 to 1000: its start bit, due at 104, 999 cycles later)
  assert.deepEqual(decode(tx, BIT), [[0x41, 1103]]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 a synchronous mode is not emulated, said once: the pins stay the port\'s; a reset stops the USART', () => {
  const { mcu } = serial({ txsta: 0xb0 });
  write(mcu, 'TXSTA', 0x20);
  write(mcu, 'TXSTA', 0xb0);
  write(mcu, 'TRISC', 0xbf);
  assert.equal(mcu.ports.value('RC6'), 0);
  assert.deepEqual(texts(mcu.cpu), ['warning: the USART\'s synchronous modes (TXSTA\'s SYNC) are not emulated: RC6 and RC7 stay ports']);
  const { mcu: b, tx } = serial();
  write(b, 'TXREG', 0);
  b.runTo(200 * US);
  b.masterClear();
  assert.deepEqual([b.ports.value('RC6'), read(b, 'TXSTA'), read(b, 'RCSTA'), pir1(b)], [null, TRMT, 0, 0]);
  const n = tx.length;
  b.runTo(3000 * US);
  assert.equal(tx.length, n);
});
