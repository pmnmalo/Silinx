// The translators against the simulator (#9760): a random Verilog module and its VHDL, a random VHDL entity and its
// Verilog (core/translate-*.js), both on the event-driven simulator, the same input vectors, the output compared after
// each. Bits the original has as x or z are not compared.
import { translateSource } from '../../core/translate.js';
import { differ } from './writers-lib.mjs';
import { verilogDesign, FAMILIES } from './writers-verilog-gen.mjs';
import { vhdlDesign } from './writers-vhdl-gen.mjs';
import { elaborated, simulated, stimulus, shown } from './writers-sim.mjs';
import { KNOWN_TRANSLATE } from './writers-known.mjs';

/** check(design, { alter }): design.reference: the text to simulate, when it is not the one translated; alter(text) -> text changes the translation (the tests: a fault put in on purpose). */
export function checkTranslation(design, { alter = null } = {}) {
  let elab;
  try { elab = elaborated(design.path, design.lang, design.reference ?? design.text, design.top); } catch (e) { return { status: 'invalid', kind: 'design', reason: e.message }; }
  const to = design.lang === 'vhdl' ? 'verilog' : 'vhdl', path = to === 'vhdl' ? 't.vhd' : 't.v';
  let made;
  try { made = translateSource(design.text, { path: design.path, to }); } catch (e) { return { status: 'fault', kind: 'exception', reason: `the translator stopped: ${e.message}`, report: e.stack }; }
  if (!made.ok) return { status: 'refused', reason: `to ${to}: ${made.errors.map((e) => e.message).join('; ')}` };
  const text = alter ? alter(made.text) : made.text;
  let other;
  try { other = elaborated(path, to, text, design.top.toLowerCase()); } catch (e) { return { status: 'fault', kind: 'compile', reason: `the ${to} does not compile: ${e.message}`, report: text }; }
  const vecs = stimulus(design, elab);
  const want = simulated(elab, design.clock, vecs);
  let got;
  try { got = simulated(other, design.clock, vecs); } catch (e) { return { status: 'fault', kind: 'run', reason: `the ${to} does not run: ${e.message}`, report: text }; }
  for (const [port, rows] of Object.entries(want)) {
    const k = rows.findIndex((x, i) => differ(x, got[port][i]));
    if (k >= 0) return { status: 'fault', kind: 'value', reason: `vector ${k}, ${port}: ${rows[k]} in the ${design.lang === 'vhdl' ? 'VHDL' : 'Verilog'}, ${got[port][k]} in its translation`, report: `${shown(vecs[k])}\n${text}` };
  }
  return { status: 'pass' };
}

export const translate = {
  name: 'translate', title: 'VHDL to Verilog and Verilog to VHDL', known: KNOWN_TRANSLATE,
  // (not VlogHammer's part selects: the translator to VHDL refuses every indexed one)
  design: (seed) => (seed % 2 ? vhdlDesign(seed) : verilogDesign(seed / 2, FAMILIES.filter((f) => f !== 'partsel'))),
  check: checkTranslation,
};
