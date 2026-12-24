// The PICDEM 4 around an 18-pin PIC16 (#10068, packages/silinx-pic24/src/pic16/picdem4.js): its LEDs, buttons,
// potentiometers, jumpers, clocks and chips, from its user's guide (DS51337B). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words } from './pic24-pic16-lib.mjs';
import { Pic16Node, Picdem4, PICDEM_4, device } from '../packages/silinx-pic24/src/pic16/index.js';

const MS = 1e9, INT = 0x3f10, R = device.PIC16F628A.names;
const boardOf = (lines = [], { config = INT, chip = 'PIC16F628A', ...options } = {}) => {
  const node = new Pic16Node({ device: device[chip], config, program: words([...lines, ['GOTO', lines.length]]), fosc: PICDEM_4.fosc });
  return { node, board: new Picdem4(node.mcu, options), wr: (regs) => { for (const [n, v] of Object.entries(regs)) node.mcu.cpu.wr(R[n], v); } };
};
const lit = (board) => Object.entries(board.leds()).filter(([, on]) => on).map(([d]) => d).join(' ');

test('#10068 table A-1: each part\'s pin; the PIC16F628A first of its chips; another chip refused', () => {
  assert.deepEqual([PICDEM_4.buttons, PICDEM_4.analog, PICDEM_4.lcd, PICDEM_4.rs232], [{ S1: 'RA4', S2: 'RA5', S3: 'RB0' }, { R33: 'RA0', R34: 'RA1', R15: 'RA2', R12: 'RA3' }, { clock: 'RB4', data: 'RB1' }, { tx: 'RB5', rx: 'RB2', on: 'RB3' }]);
  assert.deepEqual(PICDEM_4.chips, ['PIC16F628A', 'PIC16F627A', 'PIC16F648A', 'PIC16F88', 'PIC16F819', 'PIC16F818', 'PIC12F675', 'PIC12F629', 'PIC16F676', 'PIC16F630', 'PIC16F684']);
  for (const chip of PICDEM_4.chips) assert.equal(lit(boardOf([], { chip }).board), '');
  assert.throws(() => new Picdem4(new Pic16Node({}).mcu), /^Error: the PICDEM 4 takes no PIC16F877A \(PIC16F628A, PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630, PIC16F684\)$/);
});

test('#10068 the eight LEDs, each by its pin\'s 1; none by a jumper off, a potentiometer or an input', () => {
  const { node, board, wr } = boardOf();
  board.setPotentiometer('R33', 1);
  assert.equal(lit(board), '');
  wr({ CMCON: 7, TRISA: 0xf0, TRISB: 0x0f });
  const of = { PORTA: ['D9', 'D11', 'D13', 'D15'], PORTB: ['', '', '', '', 'D8', 'D10', 'D12', 'D14'] };
  for (const [port, leds] of Object.entries(of)) for (const [bit, d] of leds.entries()) { wr({ PORTA: 0, PORTB: 0, [port]: 1 << bit }); assert.equal(lit(board), d); }
  assert.deepEqual(node.messages(), []);
  const only = (jumpers) => { const b = boardOf([], { jumpers }); b.wr({ CMCON: 7, TRISA: 0xf0, TRISB: 0x0f, PORTA: 0xff, PORTB: 0xff }); return lit(b.board); };
  assert.deepEqual([only(['J22']), only(['J21']), only([])], ['D9 D11 D13 D15', 'D8 D10 D12 D14', '']);
});

test('#10068 S1 and S3 pulled up, 0 while pressed; S2 the reset, or RA5\'s input as the configuration word has it', () => {
  const COUNT = [['MOVLW', 7], ['MOVWF', 0x1f], ['INCF', 0x20, 1]];
  const { node, board } = boardOf(COUNT, { config: INT | 0x20 }), { cpu } = node.mcu;
  const pins = () => { cpu.mem[3] &= 0x9f; return [(cpu.rd(R.PORTA) >> 4) & 1, (cpu.rd(R.PORTA) >> 5) & 1, cpu.rd(R.PORTB) & 1]; };
  node.run(1 * MS);
  assert.deepEqual([pins(), cpu.mem[0x20]], [[1, 0, 1], 1]);
  board.press('S1'); assert.deepEqual(pins(), [0, 0, 1]); board.release('S1');
  board.press('S3'); assert.deepEqual(pins(), [1, 0, 0]); board.release('S3');
  board.press('S2'); node.run(2 * MS); board.press('S2'); node.run(3 * MS); board.release('S2'); node.run(4 * MS);
  assert.deepEqual([pins(), cpu.mem[0x20]], [[1, 0, 1], 2], 'one reset a press');
  const input = boardOf(COUNT);
  input.node.run(1 * MS);
  const ra5 = () => (input.node.mcu.cpu.rd(R.PORTA) >> 5) & 1, before = ra5();
  input.board.press('S2');
  input.node.run(2 * MS);
  assert.deepEqual([before, ra5(), input.node.mcu.cpu.mem[0x20], input.node.messages()], [1, 0, 1, []]);
  assert.throws(() => board.press('S4'), /^Error: the PICDEM 4 has no button 'S4' \(S1, S2, S3\)$/);
});

test('#10068 the potentiometers on the comparators: each its own pin, held within its travel, off without its jumper', () => {
  const { node, board, wr } = boardOf(), { cpu, ports } = node.mcu;
  wr({ CMCON: 4 });                                              // (C1: RA3 above RA0; C2: RA2 above RA1)
  const outs = (R33, R34, R15, R12) => { for (const [n, v] of Object.entries({ R33, R34, R15, R12 })) board.setPotentiometer(n, v); return cpu.rd(R.CMCON) >> 6; };
  assert.deepEqual([outs(0.2, 0.2, 0.8, 0.8), outs(0.2, 0.8, 0.2, 0.8), outs(0.8, 0.2, 0.8, 0.2), outs(0.8, 0.8, 0.2, 0.2)], [3, 1, 2, 0]);
  board.setPotentiometer('R33', 3); board.setPotentiometer('R34', -1);
  assert.deepEqual([ports.voltage('RA0'), ports.voltage('RA1')], [5, 0]);
  const off = boardOf([], { jumpers: ['J24'] });
  for (const n of Object.keys(PICDEM_4.analog)) off.board.setPotentiometer(n, 1);
  assert.deepEqual(['RA0', 'RA1', 'RA2', 'RA3'].map((p) => off.node.mcu.ports.voltage(p)), [5, 0, 0, 0]);
  assert.throws(() => board.setPotentiometer('R16', 0), /^Error: the PICDEM 4 has no potentiometer 'R16' \(R33, R34, R15, R12\)$/);
  assert.throws(() => boardOf([], { jumpers: ['J23'] }), /^Error: the PICDEM 4's model has no jumper 'J23' \(J7, J9, J14, J21, J22, J24, J25, J26, J27\)$/);
});

test('#10068 Timer1\'s crystal by J7 and J9 both; said without them', () => {
  const run = (jumpers) => {
    const { node, wr } = boardOf([], { jumpers });
    wr({ T1CON: 0x0b });
    node.run(500 * MS);
    return [node.mcu.cpu.rd(R.TMR1L) | (node.mcu.cpu.rd(R.TMR1H) << 8), node.messages().map((m) => m.text)];
  };
  const [n, said] = run(['J7', 'J9']);
  assert.ok(Math.abs(n - 16384) <= 1, `${n}`);
  assert.deepEqual(said, []);
  assert.deepEqual(run(['J7']), [0, ['Timer1\'s own crystal (T1CON\'s T1OSCEN) is not emulated: its clock is RB7\'s level, given from outside']]);
});

test('#10068 its clocks: the RC at 2 MHz, the internal oscillator; one the board has not is said', () => {
  const said = (f, options) => { const { node } = boardOf([], { config: (INT & ~0x13) | ((f & 4) << 2) | (f & 3), ...options }); return [node.mcu.fosc, node.messages().map((m) => m.text)]; };
  const text = (osc, needs) => `the configuration word's oscillator is ${osc}, which needs ${needs}: the PICDEM 4 has none as it comes, and the real one would not run`;
  assert.deepEqual([said(6), said(4)], [[2e6, []], [4e6, []]]);
  assert.deepEqual([said(0), said(1), said(2), said(3)].map(([, s]) => s), [[text('LP', 'a crystal (Y3)')], [text('XT', 'a crystal (Y3)')], [text('HS', 'a crystal (Y3)')], [text('EC', 'an oscillator (Y1)')]]);
  assert.deepEqual([said(1, { clock: true }), said(4, { jumpers: [] })], [[2e6, []], [4e6, []]]);
  assert.deepEqual(said(6, { jumpers: [] })[1], ['the configuration word\'s oscillator is RC, which needs the jumper J14 on: the real PICDEM 4 would not run']);
});
