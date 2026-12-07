// A drawing's signal renamed everywhere in it (#7644, core/signal-rename.js): a state diagram's inputs (its conditions),
// outputs (its states' and transitions' assignments), clock and reset; an ASM chart's inputs, outputs and registers (its
// decisions and actions); a Petri net's inputs and outputs (its guards, its places' and transitions' outputs). The
// literals untouched (2'b01, x"0F"), another name containing it untouched; the refusals (no such signal, an empty name, not
// an identifier, a reserved word, another signal's or a generic's in any letter case) leave the drawing as it was. The
// examples' drawings renamed: their HDL, VHDL and Verilog, compiles with the diagnostics it had (no new warnings).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renameSignal, drawingKindOf, drawingSignals, signalNameRefusal } from '../core/signal-rename.js';
import { normalizeFsm, validateFsm } from '../core/fsm.js';
import { generateFsm } from '../core/fsm-hdl.js';
import { normalizeModel, validate as validateAsm } from '../core/asm.js';
import { generate as generateAsm } from '../core/asm-gen.js';
import { normalizePetri, validatePetri, generatePetri } from '../core/petri.js';
import { compile, elaborate } from '../core/compile.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../examples/${f}`, import.meta.url), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

test('#7644 a state diagram: an input renamed in its conditions, an output in its states\' and transitions\' assignments, the clock and the reset', () => {
  const m = normalizeFsm({
    name: 'm', clock: 'clk', reset: { name: 'rst' },
    inputs: [{ name: 'go', width: 1 }, { name: 'sel', width: 2 }, { name: 'gox', width: 1 }],
    outputs: [{ name: 'busy', width: 1 }, { name: 'st', width: 2 }],
    states: [{ id: 's1', name: 'A', outputs: { busy: '0', st: "2'b01" } }, { id: 's2', name: 'B', outputs: { busy: '1' } }],
    transitions: [{ id: 't1', from: 's1', to: 's2', cond: "go && sel == 2'b10 && !gox", outputs: { busy: '1' } }, { id: 't2', from: 's2', to: 's1', cond: 'not go or sel[0]' }],
    initial: 's1',
  });
  assert.equal(drawingKindOf(m), 'fsm');
  assert.deepEqual(drawingSignals(m).map((s) => `${s.role}:${s.name}`), ['input:go', 'input:sel', 'input:gox', 'output:busy', 'output:st', 'clock:clk', 'reset:rst']);
  assert.deepEqual(renameSignal(m, 'go', 'start'), { message: 'Input go renamed start (2 uses renamed)', uses: 2 });
  assert.deepEqual(m.transitions.map((t) => t.cond), ["start && sel == 2'b10 && !gox", 'not start or sel[0]']);
  assert.deepEqual(m.inputs.map((p) => p.name), ['start', 'sel', 'gox']);
  assert.deepEqual(renameSignal(m, 'sel', 'mode'), { message: 'Input sel renamed mode (2 uses renamed)', uses: 2 });
  assert.deepEqual(m.transitions.map((t) => t.cond), ["start && mode == 2'b10 && !gox", 'not start or mode[0]']);
  // (an output: its key in every assignment, the others' order kept)
  assert.deepEqual(renameSignal(m, 'busy', 'working'), { message: 'Output busy renamed working (3 uses renamed)', uses: 3 });
  assert.deepEqual([m.states.map((s) => s.outputs), m.transitions[0].outputs], [[{ working: '0', st: "2'b01" }, { working: '1' }], { working: '1' }]);
  // (the clock and the reset: their declaration)
  assert.equal(renameSignal(m, 'clk', 'clock').message, 'Clock clk renamed clock');
  assert.equal(renameSignal(m, 'rst', 'reset_n').message, 'Reset rst renamed reset_n');
  assert.deepEqual([m.clock, m.reset.name], ['clock', 'reset_n']);
  assert.deepEqual(validateFsm(m).filter((d) => d.severity !== 'info'), []);
});

test('#7644 an ASM chart: an input in its decisions, a register and an output in its actions (both sides)', () => {
  const m = normalizeModel(read('blinky-fpga/src/speed_ctrl.asm.json'));
  const before = clone(m);
  assert.equal(drawingKindOf(m), 'asm');
  assert.ok(drawingSignals(m).some((s) => s.role === 'register' && s.name === 'cnt_f'));
  const r = renameSignal(m, 'cnt_f', 'count_f');
  assert.match(r.message, /^Register cnt_f renamed count_f \(\d+ uses renamed\)$/);
  const text = JSON.stringify(m);
  assert.ok(!/\bcnt_f\b/.test(text), 'no cnt_f left');
  assert.ok(m.nodes.some((x) => (x.actions || []).includes('count_f = count_f + 1')));
  assert.ok(m.nodes.some((x) => (x.actions || []).includes('count_f = 0')));
  // (an input: in a decision and in an action's value; another name containing it untouched)
  renameSignal(m, 'faster', 'up');
  assert.ok(m.nodes.some((x) => (x.actions || []).includes('deb_f = up')));
  assert.ok(m.registers.some((x) => x.name === 'deb_f'));
  // (the same drawing as before but for the names)
  assert.equal(JSON.stringify(m), JSON.stringify(before).replace(/\bcnt_f\b/g, 'count_f').replace(/\bfaster\b/g, 'up'));
  assert.deepEqual(validateAsm(m).filter((d) => d.severity === 'error'), []);
});

test('#7644 a Petri net: an input in its guards, an output in its places\' outputs', () => {
  const m = normalizePetri(read('lock-fpga/src/alarm.pn.json'));
  assert.equal(drawingKindOf(m), 'petri');
  assert.equal(renameSignal(m, 'fail', 'failed').message, 'Input fail renamed failed (3 uses renamed)');
  assert.deepEqual(m.transitions.map((t) => t.guard).filter((g) => /fail/.test(g)), ['failed', 'failed', 'failed']);
  const r = renameSignal(m, 'fails', 'count');
  assert.match(r.message, /^Output fails renamed count \(\d+ uses renamed\)$/);
  assert.ok(m.places.some((p) => p.outputs.count === '1') && !JSON.stringify(m.places).includes('"fails"'));
  assert.deepEqual(validatePetri(m).filter((d) => d.severity === 'error'), []);
});

test('#7644 the refusals: no such signal, empty, not an identifier, a reserved word, another signal\'s or a generic\'s name in any case; the drawing unchanged', () => {
  const m = normalizeModel(read('blinky-fpga/src/speed_ctrl.asm.json'));
  const before = JSON.stringify(m);
  const cases = [
    ['nope', 'x', "speed_ctrl has no signal 'nope'"],
    ['faster', '  ', 'faster: a name is needed'],
    ['faster', '2up', "'2up' is not a valid name: letters, digits and _, starting with a letter (no __, no _ at its end)"],
    ['faster', 'up__x', "'up__x' is not a valid name: letters, digits and _, starting with a letter (no __, no _ at its end)"],
    ['faster', 'up_', "'up_' is not a valid name: letters, digits and _, starting with a letter (no __, no _ at its end)"],
    ['faster', 'Signal', "'Signal' is a reserved word of VHDL: choose another name"],
    ['faster', 'wire', "'wire' is a reserved word of Verilog: choose another name"],
    ['faster', 'SLOWER', "'SLOWER' is already a name of speed_ctrl: choose another name"],
    ['faster', 'Cnt_F', "'Cnt_F' is already a name of speed_ctrl: choose another name"],
    ['faster', 'debounce', "'debounce' is already a name of speed_ctrl: choose another name"],
    ['faster', 'CLK', "'CLK' is already a name of speed_ctrl: choose another name"],
  ];
  for (const [from, to, error] of cases) assert.deepEqual(renameSignal(m, from, to), { error }, `${from} -> ${to}`);
  assert.equal(JSON.stringify(m), before);
  // (its own name in another letter case: a rename; its own name: nothing to do)
  assert.equal(signalNameRefusal(m, 'faster', 'Faster'), null);
  assert.deepEqual(renameSignal(m, 'slower', 'slower'), { message: 'slower: already its name', uses: 0 });
  assert.deepEqual(renameSignal({ name: 'x' }, 'a', 'b'), { error: 'not a state diagram, an ASM chart or a Petri net' });
});

test('#7644 literals and longer names untouched: 2\'b01, x"0F", 4\'hF, a name containing the signal\'s', () => {
  const m = normalizeFsm({ name: 'm', inputs: [{ name: 'b', width: 2 }, { name: 'x', width: 8 }, { name: 'hb', width: 1 }], outputs: [{ name: 'y', width: 1 }],
    states: [{ id: 's1', name: 'A' }], transitions: [{ id: 't1', from: 's1', to: 's1', cond: "b == 2'b01 && hb" }, { id: 't2', from: 's1', to: 's1', cond: 'x == x"0F" || x == 8\'hFF' }], initial: 's1' });
  renameSignal(m, 'b', 'bb');
  renameSignal(m, 'x', 'data');
  assert.deepEqual(m.transitions.map((t) => t.cond), ["bb == 2'b01 && hb", 'data == x"0F" || data == 8\'hFF']);
});

// the HDL of a drawing in `lang`, compiled and elaborated: its diagnostics, each as text
function hdlDiags(code, lang, top) {
  const lib = compile([{ path: `${top}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: code }]);
  return [...lib.errors, ...elaborate(lib, top).diags].map((d) => `${d.severity}: ${d.message}`);
}
const GEN = {
  fsm: [normalizeFsm, (m, l) => generateFsm(m, l)],
  asm: [normalizeModel, (m, l) => generateAsm(m, l).code],
  petri: [normalizePetri, (m, l) => generatePetri(m, l)],
};
const codeOf = (g) => (typeof g === 'string' ? g : g.code);

test('#7644 the examples\' drawings, every signal renamed: their HDL in VHDL and in Verilog compiles with the diagnostics it had (no new warnings)', () => {
  for (const f of ['lock-fpga/src/lock.fsm.json', 'traffic-fpga/src/traffic.fsm.json', 'lock-fpga/src/timer.asm.json', 'blinky-fpga/src/speed_ctrl.asm.json', 'lock-fpga/src/alarm.pn.json']) {
    const d = read(f), kind = drawingKindOf(d), [norm, gen] = GEN[kind];
    const m = norm(clone(d)), before = clone(m);
    const names = drawingSignals(m).map((s) => s.name);
    for (const n of names) assert.equal(renameSignal(m, n, `${n}_r`).error, undefined, `${f}: ${n}`);
    for (const lang of ['vhdl', 'verilog']) {
      const was = hdlDiags(codeOf(gen(before, lang)), lang, m.name), now = hdlDiags(codeOf(gen(m, lang)), lang, m.name);
      const renamed = was.map((t) => names.reduce((s, n) => s.replace(new RegExp(`\\b${n}\\b`, 'g'), `${n}_r`), t));
      assert.deepEqual(now, renamed, `${f} ${lang}`);
      for (const n of names) assert.ok(new RegExp(`\\b${n}_r\\b`).test(codeOf(gen(m, lang))), `${f} ${lang}: ${n}_r in the HDL`);
    }
  }
});
