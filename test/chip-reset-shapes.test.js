// The shapes of a reset a student writes (#12265, #12271, test/chip-shapes-lib.mjs), in VHDL and in Verilog, of either level, with initial
// values and without: what cannot be shown of a reset's level is never refused and never stated. Each design is exported to Tiny
// Tapeout; a level is connected in silence, or asked for, only when it is right; else it is the one Silinx took before (the
// check's, or the name's), said to be a guess. Each project is simulated out of its reset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipRun } from '../core/chip-export.js';
import { defaultPins, projectOf } from '../core/tiny-tapeout.js';
import { designs, leavesReset, SHAPES } from './chip-shapes-lib.mjs';

const WHO = { title: 'A', author: 'B', description: 'C' }, PIN = high => (high ? '!rst_n' : 'rst_n');
const named = x => x.name !== 'btn', nameSays = x => /_n$/.test(x.name) !== x.high;
const LATE = /filter|debouncing/, RESTS = /timer|saturating/;
/** Whether the level proposed is the right one: known to be so where the design shows it, and no worse than before where it does not. */
function right(x) {
  if (!LATE.test(x.what) && !RESTS.test(x.what)) return true;
  if (/debouncing/.test(x.what)) return true;                     // (its counter needs the reset: the check looks for it)
  if (/filter/.test(x.what)) return x.init || nameSays(x);
  // (the timer's done is not set while its reset is held: with an initial value, the check takes the level that sets it. null: either)
  if (/timer/.test(x.what)) return !x.init && (nameSays(x) || null);
  return nameSays(x);
}
for (const what of Object.keys(SHAPES)) test(`#12265 a reset ${what}: exported in each language and level, its level right, asked for, or said to be a guess; the project leaves its reset`, () => {
  for (const x of designs().filter(d => d.what === what)) {
    const label = `${x.lang}, ${x.name || 'no reset'} active ${x.high ? 'high' : 'low'}, ${x.init ? 'with' : 'no'} initial values\n${x.source.text}`;
    const r = chipRun([x.source], 'm', { export: { kind: 'tinytapeout', period: 20 } });
    assert.deepEqual([r.ok, r.diags.filter(d => d.severity === 'error')], [true, []], label);
    const first = defaultPins(r.plan), ports = [x.name, x.second].filter(Boolean);
    for (const a of first.ask) assert.deepEqual([ports.includes(a.name), a.high, nameSays({ ...x, name: a.name })], [true, x.high, false], label);
    const made = projectOf(r.plan, { ...WHO, pins: Object.fromEntries(first.ask.map(a => [a.name, PIN(a.high)])) });
    assert.deepEqual(made.errors, [], label);
    assert.deepEqual(made.warnings.map(w => /^Port <(.*?)> is taken as a reset active (?:high|low), which the design does not show\./.exec(w)?.[1]), first.guessed, label);
    const at = first.pins[x.name] ?? PIN(x.high), onReset = /rst_n/.test(at), ok = at === PIN(x.high);
    if (!x.name) { assert.deepEqual([first.ask, first.guessed], [[], []], label); continue; }
    if (named(x)) assert.ok(onReset, label);
    if (!onReset) continue;   // (an input not named as a reset, of a design that needs none: on a pin of its own)
    if (!ok) assert.ok(first.guessed.includes(x.name), label);
    if (right(x) != null) assert.equal(ok, right(x), label);
    // (the second reset off the reset pin is held at the other level)
    const other = /^ui\[(\d)\]$/.exec(first.pins[x.second] ?? ''), ui = other && x.high ? 255 & ~(1 << other[1]) : 255;
    // (the timer's done stays as it is while its reset is held, so that q does not tell)
    if (ok || !/timer/.test(what)) assert.equal(leavesReset(made.files.find(f => f.path === 'src/project.v').text, ui) === 1, ok, label);
  }
});
