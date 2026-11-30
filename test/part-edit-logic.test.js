// A part package's state machine, module of HDL and drawing edited (#6394 phase 4c, core/part-edit-logic.js): a state
// machine and a module to start from, made of the part's pins, that pass the check and run (the import's trial); a
// state renamed (its transitions and the initial state following), removed (its transitions too); transitions set; a
// toggle's state machine built by these edits, its steps run; a module in VHDL; the drawing set and removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fsmOf, hdlOf, setBehaviour, setState, setTransition, setDrawing } from '../core/part-edit-logic.js';
import { newDraft, setPin, setBehaviourKind, draftProblems } from '../core/part-edit.js';
import { checkPart } from '../core/part-check.js';
import { partProblem, partStepper } from '../core/part-package.js';
import { SVG_NS } from '../core/skin-svg.js';

// an 8-pin chip: CLK, RST, T in; Q out
const chip = () => {
  let d = newDraft('tg');
  d = setPin(d, 1, { name: 'CLK', dir: 'in' });
  d = setPin(d, 2, { name: 'RST', dir: 'in' });
  d = setPin(d, 3, { name: 'T', dir: 'in' });
  d = setPin(d, 5, { name: 'Q', dir: 'out' });
  return d;
};

test('#6394 a state machine to start from: its clock and reset by their names, passes and runs', () => {
  const d = setBehaviourKind(chip(), 'fsm');
  assert.deepEqual(d.behaviour, { kind: 'fsm', delay: 10, clock: 'CLK', reset: { pin: 'RST', active: 'high', sync: true }, initial: 'S0',
    states: [{ name: 'S0', outputs: { Q: '0' } }, { name: 'S1', outputs: { Q: '0' } }], transitions: [] });
  assert.deepEqual(draftProblems(d), []);
  assert.equal(partProblem(checkPart(d)), null);
  assert.equal(fsmOf({ pins: [{ n: 1, name: 'A', dir: 'in' }, { n: 2, name: 'B', dir: 'in' }] }).clock, 'A', 'none named so: the first inputs');
});

test('#6394 a toggle built by the edits: states set and renamed, transitions; its steps run as Try it runs them', () => {
  let d = setBehaviourKind(chip(), 'fsm');
  d = setState(d, 1, { name: 'ON1', outputs: { Q: '1' } });
  d = setState(d, 0, { name: 'OFF', outputs: { Q: '0' } });
  assert.equal(d.behaviour.initial, 'OFF', 'renamed: the initial state follows');
  d = setTransition(d, 0, { from: 'OFF', to: 'ON1', cond: 'T' });
  d = setTransition(d, 9, { from: 'ON1', to: 'OFF', cond: 'T', outputs: {} });
  assert.deepEqual(d.behaviour.transitions, [{ from: 'OFF', to: 'ON1', cond: 'T' }, { from: 'ON1', to: 'OFF', cond: 'T' }]);
  d = setState(d, 1, { name: 'LIT', outputs: { Q: '1' } });
  assert.deepEqual(d.behaviour.transitions.map((t) => [t.from, t.to]), [['OFF', 'LIT'], ['LIT', 'OFF']], 'renamed: its transitions follow');
  assert.deepEqual(draftProblems(d), []);
  const step = partStepper(checkPart(d));
  const run = (lv) => step(lv).Q;
  run({ RST: '1', CLK: '0', T: '0' });
  assert.equal(run({ RST: '1', CLK: '1', T: '0' }), '0');
  run({ RST: '0', CLK: '0', T: '1' });
  assert.equal(run({ RST: '0', CLK: '1', T: '1' }), '1', 'toggled');
  // a state removed: its transitions too
  const gone = setState(d, 1, null);
  assert.deepEqual([gone.behaviour.states.map((s) => s.name), gone.behaviour.transitions], [['OFF'], []]);
  assert.deepEqual(setTransition(d, 0, null).behaviour.transitions.length, 1);
  assert.deepEqual(setBehaviour(d, { encoding: 'gray' }).behaviour.encoding, 'gray');
  assert.equal('encoding' in setBehaviour(setBehaviour(d, { encoding: 'gray' }), { encoding: undefined }).behaviour, false);
});

test('#6394 a module to start from, in Verilog and in VHDL: its ports the pins, its outputs 0; it passes and runs', () => {
  for (const language of ['verilog', 'vhdl']) {
    const c = chip();
    const d = { ...c, family: 'ttl', behaviour: hdlOf(c, language) };
    assert.equal(d.behaviour.module, 'tg');
    assert.deepEqual(draftProblems(d), [], language);
    assert.equal(partProblem(checkPart(d)), null, language);
    assert.equal(partStepper(checkPart(d))({ CLK: '1', RST: '0', T: '1' }).Q, '0', language);
  }
  assert.match(hdlOf(chip()).source, /^module tg\(input clk, input rst, input t, output q\);$/m);
  const d = setBehaviourKind(chip(), 'hdl');
  assert.equal(setBehaviour(d, { source: 'module tg(); endmodule' }).behaviour.source, 'module tg(); endmodule');
});

test('#6394 the drawing set (rebuilt by the check) and removed', () => {
  const svg = `<svg xmlns="${SVG_NS}" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>`;
  const d = setDrawing(newDraft('dd'), svg);
  assert.equal(checkPart(d).drawing, svg);
  assert.deepEqual(draftProblems(setDrawing(d, `<svg xmlns="${SVG_NS}" onload="x"/>`)), [{ severity: 'error', message: '"drawing": <svg> has an attribute onload, which a part\'s drawing may not have' }]);
  assert.equal('drawing' in setDrawing(d, null), false);
});
