// A C program for a PIC16 from its source to its board (#10325): the starter main.c of the PICDEM 2 Plus and of the PICDEM 4, as
// New Project writes it, compiled by silinx-pic24/pic16-cc and its .hex run as Try it runs one (core/bench-emu.js): the LED
// blinks at the time __delay_ms gives; a button read in C. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { processorProject } from '../core/processor-board.js';
import { pic16Contract } from '../core/bench-sim-pic16.js';
import { built } from './pic24-pic16-cc-lib.mjs';

const MS = 1e9, US = 1e6;
const starter = (board) => processorProject({ name: 'P' }, board).writes.find((w) => w.path.endsWith('main.c')).text;

function emulate(board, hex) {
  const sys = normalizeSystem({ name: 's', nodes: [{ id: 'p', kind: 'mcu', board, firmware: 'p/a.hex', interfaces: [] }], links: [] });
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p: { name: 'p/a.hex', data: hex } } };
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  let from = 0;
  return { sim: r.sim, board: boards[0], to: (t) => { r.sim.run(t); const s = boardStates(r.sim, boards, from, t).p; from = t; return s; } };
}
const lit = (s) => Object.keys(s.leds).filter((d) => s.leds[d] > 0.99);

for (const [board, chip, pin, led] of [['picdem2plus', 'PIC16F877A', 'RB1', 'D3'], ['picdem4', 'PIC16F628A', 'RB5', 'D10']]) {
  test(`#10325 the ${board}'s starter main.c compiled as it is: its LED ${led} on and off in Try it, half a second each, to the cycle`, () => {
    const r = built(starter(board), { chip }), e = emulate(board, r.hex);
    // (between two of its changes, 500 ms apart: the first within the oscillator's start)
    const seen = [];
    for (let t = 0; t < 4; t++) { e.to((500 * t + 100) * MS); seen.push(lit(e.to((500 * t + 400) * MS))); }
    assert.deepEqual(seen, [[led], [], [led], []]);
    const node = pic16Contract({ firmware: { name: 'a.hex', data: r.hex }, board }), { outputs } = node.run(2600 * MS);
    const at = outputs.filter((o) => o.pin === pin && o.t > 0).map((o) => o.t), apart = at.slice(1).map((t, i) => t - at[i]).slice(1);
    assert.ok(apart.length >= 3);
    // (500 000 cycles of 1 us, and the loop's own five: MOVLW, its bank, XORWF, GOTO)
    for (const t of apart) assert.equal(Math.round(t), 500005 * US);
    assert.deepEqual(node.messages(), []);
  });
}

test('#10325 a button read in C on the PICDEM 2 Plus: D4 lit while S3 is held, D5 the other way', () => {
  const { hex } = built('#include <xc.h>\n#pragma config FOSC = XT, WDTE = OFF, LVP = OFF\nvoid main(void) {\n  TRISB = 0xF1;\n  for (;;) { PORTBbits.RB2 = !PORTBbits.RB0; RB3 = RB0; }\n}\n');
  const { sim, board, to } = emulate('picdem2plus', hex), s3 = (v) => setBoardInput(sim, board, 'S3', v);
  to(100 * MS);
  assert.deepEqual(lit(to(120 * MS)), ['D5']);
  s3(1); to(121 * MS);
  assert.deepEqual(lit(to(140 * MS)), ['D4']);
  s3(0); to(141 * MS);
  assert.deepEqual(lit(to(160 * MS)), ['D5']);
});
