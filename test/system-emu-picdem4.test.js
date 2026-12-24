// The PICDEM 4 on the bench (#10068, core/bench-emu-picdem4.js through core/bench-emu.js): its LEDs, S1 to S3 and its four
// potentiometers in a bench's run; the parts and values refused; its node's interfaces (no I²C: the device has none); its
// memory, its starter program and its part's pins where its drawing has them. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { interfaceAdds } from '../core/bench-node.js';
import { adcPins } from '../core/bench-analog.js';
import { partFidelity, systemFidelity } from '../core/bench-kinds.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { partDef } from '../core/circuit-parts.js';
import { processorProject } from '../core/processor-board.js';
import { picdem4Hex } from './pic24-pic16-lib.mjs';

const MS = 1e9;
const one = () => normalizeSystem({ name: 's', nodes: [{ id: 'p4', kind: 'mcu', board: 'picdem4', firmware: 'p4/a.hex', interfaces: [] }], links: [] });
function emulate(sys) {
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: Object.fromEntries(sys.nodes.map((n) => [n.id, { name: n.firmware, data: picdem4Hex() }])) };
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  let from = 0;
  return { sim: r.sim, boards, to: (t) => { r.sim.run(t); const s = boardStates(r.sim, boards, from, t).p4; from = t; return s; } };
}
const lit = (s) => Object.keys(s.leds).filter((d) => s.leds[d] > 0.9).sort();

test('#10068 a PICDEM 4 to emulate: its buttons, its potentiometers and its free pins; its LEDs\' pins watched', () => {
  const { boards: [b] } = emulate(one());
  assert.deepEqual([b.kind, b.arch, b.board.id], ['mcu', 'pic16', 'picdem4']);
  assert.deepEqual(b.inputs.filter((i) => i.kind !== 'pin').map((i) => [i.pin, i.kind, i.nodePin]), [['S1', 'button', 'RA4'], ['S2', 'button', 'RA5'], ['S3', 'button', 'RB0'], ['R33', 'pot', '~R33'], ['R34', 'pot', '~R34'], ['R15', 'pot', '~R15'], ['R12', 'pot', '~R12']]);
  assert.deepEqual(b.inputs.filter((i) => i.kind === 'pin').map((i) => i.pin), ['RA6', 'RA7', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7']);
  assert.deepEqual([[...b.outputs].sort(), b.held, b.analog], [['RA0', 'RA1', 'RA2', 'RA3', 'RB4', 'RB5', 'RB6', 'RB7'], {}, { R33: 0.5, R34: 0.5, R15: 0.5, R12: 0.5 }]);
});

test('#10068 what it shows: D10 lit, D8 following S3, D12 a potentiometer above another by a comparator', () => {
  const { sim, boards: [b], to } = emulate(one());
  setBoardInput(sim, b, 'R12', 0.2);
  setBoardInput(sim, b, 'R15', 0.2);
  to(MS);
  let s = to(3 * MS);
  assert.deepEqual([lit(s), s.held, s.analog, Object.keys(s)], [['D10', 'D8'], {}, { R33: 0.5, R34: 0.5, R15: 0.2, R12: 0.2 }, ['leds', 'held', 'analog']]);
  // (RA0 to RA3, its pins no program drives: dark, whatever their potentiometers)
  assert.deepEqual(['D9', 'D11', 'D13', 'D15'].map((d) => s.leds[d]), [0, 0, 0, 0]);
  setBoardInput(sim, b, 'S3', 1);
  setBoardInput(sim, b, 'R12', 5);
  to(4 * MS);
  s = to(6 * MS);
  assert.deepEqual([lit(s), s.held, s.analog.R12], [['D10', 'D12'], { S3: true }, 1]);
  setBoardInput(sim, b, 'S3', 0);
  to(7 * MS);
  assert.deepEqual([lit(to(9 * MS)), sim.log], [['D10', 'D12', 'D8'], []]);
});

test('#10068 its parts and values refused; one its pin\'s link drives no input', () => {
  const { sim, boards: [b] } = emulate(one());
  assert.throws(() => setBoardInput(sim, b, 'R16', 1), { message: '\'R16\' is not a button nor a potentiometer of p4\'s PICDEM 4 (S1, S2, S3, R33, R34, R15, R12)' });
  assert.throws(() => setBoardInput(sim, b, 'R33', 'x'), { message: 'R33\'s value: a number from 0 to 1' });
  const sys = normalizeSystem({ name: 'g', nodes: [
    { id: 'a', kind: 'mcu', board: 'picdem4', firmware: 'a/a.hex', interfaces: [{ name: 'o', kind: 'gpio', pins: ['RB1'], dir: 'out' }] },
    { id: 'p4', kind: 'mcu', board: 'picdem4', firmware: 'p4/a.hex', interfaces: [{ name: 'i', kind: 'gpio', pins: ['RB0'], dir: 'in' }] }],
  links: [{ id: 'w', kind: 'gpio', a: 'a.o', b: 'p4.i' }] });
  assert.deepEqual(emulate(sys).boards[1].inputs.filter((i) => i.kind === 'button').map((i) => i.pin), ['S1', 'S2']);
});

test('#10068 its node: no I²C bus to add, the PICDEM 2 Plus\'s kept; its analog pins its comparators\'; its own fidelity', () => {
  const adds = (type) => interfaceAdds({ id: 'x', type }, partDef(type)).map((a) => a.kind);
  assert.deepEqual([adds('picdem4'), adds('picdem2plus')], [['gpio'], ['gpio', 'i2c']]);
  assert.deepEqual([adcPins({ board: 'picdem4' }), adcPins({ board: 'picdem2plus' })], [['RA0', 'RA1', 'RA2', 'RA3'], ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2']]);
  // (each its own notes alone, as Check Bench says them and in its Part Info)
  const checked = systemFidelity({ nodes: ['picdem4', 'picdem2plus'].map((board) => ({ id: board, kind: 'mcu', board, interfaces: [] })) });
  const notes = (board) => {
    assert.deepEqual(partFidelity(partDef(board)), [{ name: null, notes: checked[board] }], board);
    return checked[board].map((x) => x.text).join('\n');
  };
  assert.match(notes('picdem4'), /^the PIC16F628A [\s\S]*the PICDEM 4 around it[\s\S]*the LCD and the RS-232 port/);
  assert.match(notes('picdem2plus'), /the PICDEM 2 Plus around it/);
  assert.doesNotMatch(notes('picdem4'), /PICDEM 2 Plus|PIC16F877A/);
  assert.doesNotMatch(notes('picdem2plus'), /PICDEM 4|PIC16F628A/);
});

test('#10068 its project: its C, D10 (RB5) blinked on the device\'s own oscillator, its .hex its Build\'s', () => {
  const r = processorProject({ name: 'p' }, 'picdem4');
  assert.deepEqual([r.node, r.firmware, r.writes.map((w) => w.path)], ['picdem4', 'picdem4/build/picdem4.hex', ['bench.circ.json', 'picdem4/main.c']]);
  assert.match(r.writes[1].text, /PICDEM 4 project \(its PIC16F628A\)[\s\S]*LED D10 \(RB5\)[\s\S]*\n\/\* INTOSCIO: its own oscillator's name in XC8's programs \*\/\n#pragma config FOSC = INTOSCIO[\s\S]*RB4 free for the LED D8[\s\S]*TRISBbits\.TRISB5 = 0;[\s\S]*PORTBbits\.RB5 \^= 1;/);
  assert.doesNotMatch(r.writes[1].text, /undefined|RB1|D3/);
});

test('#10068 its part: the device\'s 16 pins at 5 V, +5V and GND its supply, each where its drawing has its hole', async () => {
  globalThis.document ??= { createElementNS: () => ({ setAttribute() {} }) };
  const { PICDEM4_ART, PICDEM4_HOLES } = await import('../web/js/emulator-picdem4.js');
  const d = partDef('picdem4');
  assert.deepEqual([d.kind, d.title, d.vio, d.pins.length, d.shield], ['board', 'PICDEM 4', 5, 18, false]);
  assert.deepEqual(Object.fromEntries(d.pins.map((p) => [p.name, [p.dx, p.dy]])), PICDEM4_HOLES);
  assert.ok(d.pins.slice(0, 16).every((p) => p.dir === 'board' && p.volts === 5));
  assert.deepEqual(d.pins.slice(16).map((p) => [p.name, p.dir, p.supply, p.volts]), [['5V', 'vcc', true, 5], ['GND', 'gnd', true, undefined]]);
  assert.deepEqual(BOARD_ART.picdem4, PICDEM4_ART);
});
