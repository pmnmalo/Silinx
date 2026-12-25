// The Explorer 16/32 around the PIC32MX360F512L (#5506, packages/silinx-pic24/src/pic32/explorer1632.js): its LEDs and buttons, its
// LCD moved by the program's own pins, its EEPROM on SPI2 in bytes and in words, its potentiometer and thermometer converted, its
// USB-UART. The parallel port's LCD is in test/system-sim-pic32-board.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic32Node, Pic32Explorer1632, EXPLORER_1632_MX360 } from '../packages/silinx-pic24/src/pic32/index.js';
import { put, get, texts } from './pic24-pic32-lib.mjs';
import { fw, BACK, NOP, ECHO } from './pic24-pic32-node-lib.mjs';

const US = 1e6, MS = 1e9;
/** A board whose program only loops: the test is the program. */
function board(lines = [BACK(1), NOP]) {
  const node = new Pic32Node({ hex: fw(lines).data }), b = new Pic32Explorer1632(node), pic = node.mcu;
  const wait = (ps) => node.run(node.time + ps);
  return { node, b, pic, wait };
}

test('#5506 the LEDs, lit by a 1, D3, D4, D7 and D8 once the JTAG port is off; the buttons, a press a 0', () => {
  const { b, pic } = board(), lit = () => Object.keys(b.leds()).filter((d) => b.leds()[d]);
  assert.equal(b.pins, EXPLORER_1632_MX360);
  put(pic, 'LATA', 0xff); put(pic, 'TRISA', 0);
  assert.deepEqual(lit(), ['D5', 'D6', 'D9', 'D10']);
  put(pic, 'DDPCONCLR', 8);
  assert.deepEqual(lit(), ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10']);
  assert.deepEqual(texts(pic.cpu), [['RA0', 'TMS'], ['RA1', 'TCK'], ['RA4', 'TDI'], ['RA5', 'TDO']].map(([p, j]) => `warning: ${p} is the JTAG port's ${j} until DDPCON's JTAGEN is cleared: the port does not drive it`));
  put(pic, 'TRISASET', 0x80);
  const buttons = () => [(get(pic, 'PORTD') >> 6) & 1, (get(pic, 'PORTD') >> 13) & 1, (get(pic, 'PORTA') >> 7) & 1, (get(pic, 'PORTD') >> 7) & 1];
  assert.deepEqual(buttons(), [1, 1, 1, 1]);
  ['S3', 'S4', 'S5', 'S6'].forEach((s, i) => { b.press(s); assert.deepEqual(buttons(), [0, 1, 2, 3].map((k) => (k === i ? 0 : 1)), s); b.release(s); });
  assert.throws(() => b.press('S1'), /no button 'S1'/);
});

test('#5506 the LCD by the program\'s own pins, in 4 bits: written as E falls, its address read while E is up', () => {
  const { b, pic, wait } = board();
  put(pic, 'AD1PCFG', 0xffff); put(pic, 'TRISDCLR', 0x30); put(pic, 'TRISBCLR', 0x8000); put(pic, 'TRISECLR', 0xff);
  const E = 0x10, RW = 0x20, RS = 0x8000;
  const nibble = (rs, v) => { put(pic, rs ? 'LATBSET' : 'LATBCLR', RS); put(pic, 'LATE', v & 0xf0); put(pic, 'LATDSET', E); wait(US); put(pic, 'LATDCLR', E); };
  const send = (rs, v, us = 60) => { nibble(rs, v); nibble(rs, v << 4); wait(us * US); };
  nibble(0, 0x20); wait(60 * US);
  for (const c of [0x28, 0x0c, 0x06]) send(0, c);
  send(0, 0x01, 2000);
  for (const c of 'Hi') send(1, c.charCodeAt(0));
  assert.deepEqual(b.lcd.lines(), ['Hi'.padEnd(16), ' '.repeat(16)]);
  // read: the pins the program's inputs, driven by the LCD only while E is up
  const read = (rs) => {
    const half = () => { put(pic, 'LATDSET', E); const v = get(pic, 'PORTE') & 0xf0; put(pic, 'LATDCLR', E); return v; };
    put(pic, rs ? 'LATBSET' : 'LATBCLR', RS); put(pic, 'TRISESET', 0xff); put(pic, 'LATDSET', RW);
    const v = half() | (half() >> 4);
    assert.equal(pic.ports.level('RE7'), null, 'released');
    put(pic, 'LATDCLR', RW); put(pic, 'TRISECLR', 0xff);
    return v;
  };
  assert.equal(read(0), 0x02);
  send(0, 0xc5);
  assert.equal(read(0), 0x45);
  send(0, 0x80);
  // (a write with it busy: lost, said)
  nibble(0, 0xc0); nibble(0, 0); nibble(1, 0x40); nibble(1, 0x10);
  assert.deepEqual(texts(pic.cpu), ['warning: the LCD was written while busy (its busy flag set): the write is ignored']);
});

test('#5506 the EEPROM on SPI2 with its CS on RD12: a page written, read back in bytes and in words of 32 bits, the highest byte first; not heard with its CS high', () => {
  const { b, pic, wait } = board();
  const word = (v) => { put(pic, 'SPI2BUF', v); wait(40 * US); return get(pic, 'SPI2BUF') >>> 0; };
  const chosen = (f) => { put(pic, 'LATDCLR', 0x1000); const r = f(); put(pic, 'LATDSET', 0x1000); return r; };
  put(pic, 'LATDSET', 0x1000); put(pic, 'TRISDCLR', 0x1000); put(pic, 'SPI2BRG', 1); put(pic, 'SPI2CON', 0x8120);
  chosen(() => word(0x06));
  chosen(() => [0x02, 0x01, 0x00, 0xde, 0xad, 0xbe, 0xef].forEach(word));
  const status = () => chosen(() => { word(0x05); return word(0); });
  assert.equal(status() & 1, 1, 'writing');
  wait(6 * MS);
  assert.equal(status(), 0);
  assert.deepEqual(chosen(() => { [0x03, 0x01, 0x00].forEach(word); return [word(0), word(0)]; }), [0xde, 0xad]);
  put(pic, 'SPI2CON', 0); put(pic, 'SPI2CON', 0x8920);
  // (its first word the instruction, the address and the first byte's answer)
  assert.deepEqual(chosen(() => [word(0x03010000) & 0xff, word(0)]), [0xde, 0xadbeefff]);
  assert.equal(word(0), 0xffffffff, 'its CS high: SDI idle');
  assert.deepEqual([[...b.eeprom.mem.slice(0x100, 0x105)], texts(pic.cpu)], [[0xde, 0xad, 0xbe, 0xef, 0xff], []]);
});

test('#5506 the potentiometer on AN5 and the thermometer on AN4, as the converter reads them', () => {
  const { b, pic, wait } = board();
  const convert = (an) => {
    put(pic, 'AD1PCFG', 0xffff & ~(1 << an)); put(pic, 'AD1CHS', an << 16); put(pic, 'AD1CON3', 0x0f02); put(pic, 'AD1CON1', 0x80e0); put(pic, 'AD1CON1SET', 2);
    wait(100 * US);
    return get(pic, 'ADC1BUF0');
  };
  const near = (v, want) => assert.ok(Math.abs(v - want) <= 1, `${v}, not ${want}`);
  near(convert(5), 512); near(convert(4), 1024 * 0.75 / 3.3);
  b.setPotentiometer(0.25); b.setTemperature(80);
  near(convert(5), 256); near(convert(4), 1024 * 1.3 / 3.3);
});

test('#5506 the USB-UART on RF5 and RF4: a program echoes what is typed', () => {
  const { b, node } = board(ECHO), term = b.usbUart(9600);
  node.run(MS);
  term.type('Ola');
  node.run(8 * MS);
  assert.deepEqual([term.text, node.messages()], ['Ola', []]);
});
