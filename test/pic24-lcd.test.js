// The PIC24FJ1024GB610's EPMP (#5481, packages/silinx-pic24/src/pmp.js) and the Explorer 16/32's character LCD on it
// (lcd.js, HD44780-compatible): the LCD's instructions (function set, display control, entry mode, clear, home, shifts,
// the DDRAM's and CGRAM's addresses), its busy flag and its instructions' times, a write while busy ignored and said,
// its 4-bit mode; the EPMP's chip selects in the EDS, RS on PMA0, a word as two cycles, its interrupt; a program
// printing two lines through it, polling the busy flag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceWith, runUntil } from './pic24-lib.mjs';
import { CharacterLcd, Explorer1632 } from '../packages/silinx-pic24/src/index.js';

const FWDT_OFF = { FWDT: 0xffff9f };

function lcdAt() {
  const clock = { t: 0 }, said = [];
  const lcd = new CharacterLcd({ now: () => clock.t, say: (s) => said.push(s) });
  const cmd = (v, wait = 2e9) => { lcd.write(0, v); clock.t += wait; };
  const text = (s) => { for (const c of s) { lcd.write(1, c.charCodeAt(0)); clock.t += 50e6; } };
  return { lcd, clock, said, cmd, text };
}

test('#5481 the LCD: off at power-on; function set, display on, entry mode, then text on its two lines', () => {
  const { lcd, cmd, text } = lcdAt();
  assert.deepEqual(lcd.lines(), [' '.repeat(16), ' '.repeat(16)]);
  cmd(0x38); cmd(0x0c); cmd(0x06); cmd(0x01);
  text('Hello, Explorer!');
  cmd(0xc0);
  text('PIC24');
  assert.deepEqual(lcd.lines(), ['Hello, Explorer!', 'PIC24           ']);
  assert.equal(lcd.read(0) & 0x7f, 0x45, 'the address counter: line 2, column 5');
  cmd(0x02);
  assert.equal(lcd.read(0), 0, 'home');
  cmd(0x18);   // the display shifted left
  assert.deepEqual(lcd.lines(), ['ello, Explorer! ', 'IC24            ']);
  cmd(0x01);
  assert.deepEqual(lcd.lines(), [' '.repeat(16), ' '.repeat(16)]);
});

test('#5481 the LCD\'s busy flag: 37 µs an instruction, 1.52 ms a clear; a write while busy ignored, said', () => {
  const { lcd, clock, said } = lcdAt();
  lcd.write(0, 0x38);
  assert.equal(lcd.read(0) & 0x80, 0x80);
  clock.t += 38e6;
  assert.equal(lcd.read(0) & 0x80, 0);
  lcd.write(0, 0x01);
  clock.t += 1000e6;
  lcd.write(0, 0x0c);
  assert.deepEqual(said, ['the LCD was written while busy (its busy flag set): the write is ignored']);
  assert.equal(lcd.on, false);
});

test('#5481 the LCD\'s 4-bit mode: each byte two nibbles on D7-D4, the high one first; the CGRAM\'s characters', () => {
  const { lcd, clock } = lcdAt();
  const nib = (rs, v) => { lcd.write(rs, v & 0xf0); lcd.write(rs, (v << 4) & 0xf0); clock.t += 2e9; };
  lcd.write(0, 0x20); clock.t += 1e8;   // 8-bit mode's function set to 4 bits (one write)
  nib(0, 0x28); nib(0, 0x0c); nib(0, 0x01);
  for (const c of 'OK') nib(1, c.charCodeAt(0));
  assert.equal(lcd.lines()[0], 'OK              ');
  nib(0, 0x40); for (let i = 0; i < 8; i++) nib(1, 0x1f);   // CGRAM character 0
  nib(0, 0x82); nib(1, 0);
  assert.equal(lcd.lines()[0], 'OK␀             ');
});

test('#10684 regression: in 4-bit mode a character read back is one character\'s two nibbles, the address moved once, after the low one', () => {
  const { lcd, clock, said } = lcdAt();
  const nib = (rs, v) => { lcd.write(rs, v & 0xf0); lcd.write(rs, (v << 4) & 0xf0); clock.t += 2e9; };
  const read = (rs) => lcd.read(rs) | (lcd.read(rs) >> 4);
  lcd.write(0, 0x20); clock.t += 1e8;
  nib(0, 0x28); nib(0, 0x0c); nib(0, 0x06); nib(0, 0x01);
  for (const c of 'Hi!') nib(1, c.charCodeAt(0));
  nib(0, 0x80);
  // ("I", 0x49, on the old code: the low nibble the next character's)
  assert.deepEqual([read(1), read(0), read(1), read(0)], [0x48, 0x01, 0x69, 0x02]);
  // (the CGRAM's too, the address going down)
  nib(0, 0x40); nib(1, 0x15); nib(1, 0x0a);
  nib(0, 0x04); nib(0, 0x41);
  assert.deepEqual([read(1), read(1)], [0x0a, 0x15]);
  // (8-bit mode: a character a read, as before)
  nib(0, 0x30); lcd.write(0, 0x06); clock.t += 2e9; lcd.write(0, 0x80); clock.t += 2e9;
  assert.deepEqual([lcd.read(1), lcd.read(1), lcd.read(0)], [0x48, 0x69, 0x02]);
  assert.deepEqual(said, []);
});

// the EPMP in master mode with CS1 at EDS 0x020000 (PMCS1BS 0x0200): EA 0x8000 with DSxPAG 4 is RS 0, 0x8001 RS 1
// its three pins the port's (PMCON3 0xC000, PMCON4 1), a direction and an enable, active high (PMCS1CF 0x0700)
const PMP_ON = ['mov #0x0200, w0', 'mov w0, 0x0132', 'mov #0x0700, w0', 'mov w0, 0x0130', 'mov #0xc000, w0', 'mov w0, 0x012c', 'mov #1, w0', 'mov w0, 0x012e', 'mov #0x8300, w0', 'mov w0, 0x0128', 'mov #4, w0', 'mov w0, 0x0032', 'mov w0, 0x0034', 'mov #0x8000, w1'];
const SEND = (v, rs) => [`mov #${v}, w0`, 'call busy', `mov.b w0, [w1+${rs}]`];

test('#5481 a program printing two lines on the Explorer 16/32\'s LCD through the EPMP, polling its busy flag', async () => {
  const msg = (s) => [...s].flatMap((c) => SEND(c.charCodeAt(0), 1));
  const { dev, cpu, labels } = await deviceWith([
    'mov #0x0900, w15', ...PMP_ON,
    ...SEND(0x38, 0), ...SEND(0x0c, 0), ...SEND(0x06, 0), ...SEND(0x01, 0),
    ...msg('Silinx PIC24'), ...SEND(0xc0, 0), ...msg('Explorer 16/32'),
    'done: bra done',
    'busy: mov.b [w1], w2', 'btsc w2, #7', 'bra busy', 'return',
  ], { config: FWDT_OFF, fcy: 16e6 });
  const board = new Explorer1632(dev);
  assert.ok(runUntil(cpu, labels.done, 2e6));
  assert.deepEqual(board.lcd.lines(), ['Silinx PIC24    ', 'Explorer 16/32  ']);
  assert.deepEqual(cpu.log, []);
});

test('#11228 the LCD takes nothing where a pin of its is not the port\'s, or its R/W and its E are not driven as its own; said once', async () => {
  const said = "the LCD takes nothing from the parallel port: its RS is on PMA0, its R/W on PMRD and its E on PMWR, all enabled (PMCON4's PTEN0; PMCON3's PTRDEN and PTWREN), a direction and an enable, active high (PMCSxCF's SM, RDSP and WRSP)";
  const lcdWith = async (con3, con4, cf) => {
    const { dev, cpu } = await deviceWith(['bra $'], { config: FWDT_OFF }), board = new Explorer1632(dev);
    for (const [a, v] of [[0x0132, 0x0200], [0x0130, cf], [0x012c, con3], [0x012e, con4], [0x0128, 0x8300], [0x0032, 4], [0x0034, 4]]) cpu.wr(a, v, 0);
    cpu.wr(0x8000, 0x0c, 1); cpu.wr(0x8001, 0x41, 1); cpu.rd(0x8000, 1);
    return [board.lcd.on, cpu.log.map((l) => l.text)];
  };
  assert.deepEqual(await lcdWith(0xc000, 1, 0x0700), [true, ['the LCD was written while busy (its busy flag set): the write is ignored']]);
  for (const [what, con3, con4, cf] of [
    ['the examples\' before: nothing but the port on', 0, 0, 0], ['no pin', 0, 0, 0x0700], ['no R/W', 0x8000, 1, 0x0700], ['no E', 0x4000, 1, 0x0700], ['no RS', 0xc000, 0, 0x0700],
    ['two strobes', 0xc000, 1, 0x0600], ['its E active low', 0xc000, 1, 0x0300], ['its R/W the other way', 0xc000, 1, 0x0500],
  ]) assert.deepEqual(await lcdWith(con3, con4, cf), [false, [said]], what);
});

test('#5481 the EPMP: off, an EDS access is nothing (said); a word is two byte cycles, the low first; IRQM 01\'s interrupt', async () => {
  const { dev, mcu, cpu } = await deviceWith(['bra $'], { config: FWDT_OFF });
  const seen = [];
  dev.pmp.attach(1, { write: (a, v) => seen.push([a, v]), read: (a) => 0x40 + a });
  cpu.wr(0x0034, 4, 0); cpu.wr(0x0032, 4, 0);
  cpu.wr(0x8000, 0x12, 1);
  assert.match(cpu.log[0].text, /an EDS access at 0x020000 with the EPMP off \(PMCON1's PMPEN, MODE 11\): nothing there/);
  cpu.wr(0x0132, 0x0200, 0); cpu.wr(0x0128, 0x8301, 0);
  cpu.wr(0x8004, 0xbeef, 0);
  assert.deepEqual(seen, [[4, 0xef], [5, 0xbe]]);
  assert.equal(cpu.rd(0x8002, 0), 0x4342);
  assert.equal((mcu.get(0x008c) >> 13) & 1, 1, 'PMPIF');
});
