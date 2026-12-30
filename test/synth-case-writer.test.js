// The writer of a case statement alone (#11917, out of synth-stmts.js): its three forms, with a statement's and an expression's writers of
// its own; what Yosys makes of them is in synth-case-complete.test.js and synth-full-case.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../packages/silinx-hdl/src/values.js';
import { mountCase } from '../packages/silinx-hdl/src/synth-case.js';

const e = n => (n.k === 'c' ? { x: `${n.val.w}'h${n.val.v.toString(16)}`, w: n.val.w, s: false } : { x: n.x, w: n.t.w, s: false });
const caseOf = mountCase({ S: x => `$signed(${x})`, e, fit: x => x, stmt: (s, ctx, ind) => (s ? `${ind}${s}\n` : '') });
const num = v => ({ k: 'c', val: V.fromInt(v, 2, false) });
const sel = { k: 'sig', x: 's', t: { kind: 'logic', w: 2 } };
const written = s => caseOf({ k: 'case', sel, ...s }, {}, '', 'proc').split('\n').map(l => l.trim()).filter(Boolean);

test('#11917 a case of constants, with its default', () => {
  assert.deepEqual(written({ items: [{ choices: [num(0), num(1)], body: 'a;' }], def: 'b;' }),
    ['case (s)', "2'h0, 2'h1: begin", 'a;', 'end', 'default: begin', 'b;', 'end', 'endcase']);
});

test('#11917 a casez keeps its name and its attributes', () => {
  assert.deepEqual(written({ variant: 'casez', q: 'unique', ss: false, cw: 2, items: [{ choices: [num(2)], body: 'a;' }] }),
    ['(* full_case, parallel_case *) casez (s)', "2'h2: begin", 'a;', 'end', 'default: begin', 'end', 'endcase']);
});

test('#11917 a case of ranges is a chain of ifs', () => {
  assert.deepEqual(written({ items: [{ choices: [{ range: { lo: num(0), hi: num(1) } }], body: 'a;' }], def: 'b;' }),
    ["if (((s >= 2'h0 && s <= 2'h1) || (s >= 2'h1 && s <= 2'h0))) begin", 'a;', 'end', 'else begin', 'b;', 'end']);
});
