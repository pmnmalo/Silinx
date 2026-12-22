// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A truth table's or a Boolean algebra's Try it (#9243): its inputs set by hand, its outputs by the table's own model, as
// its HDL, its schematic and its virtual chip make them (core/logic.js madeColumns: its don't cares the values its forms
// give them). Combinational: a step is the row its inputs give, no clock. The editor's panel (web/js/tt-try.js) steps it.
import { madeColumns, normalizeTable, validateTable } from './logic.js';

/** The table `model` (its JSON's object) made ready to try: { sim } or { errors: [text] }. */
export function prepareTableTry(model) {
  let m;
  try { m = normalizeTable(model); } catch (e) { return { errors: [e.message] }; }
  const errors = validateTable(m).filter((x) => x.severity === 'error').map((x) => x.message);
  if (errors.length) return { errors };
  try { return { sim: { m, cols: madeColumns(m) } }; } catch (e) { return { errors: [e.message] }; }
}

/** The table's step with its inputs' `values` ({ name: 0 | 1 }; one not given: 0): { row (its number, the first input the
 *  most significant bit), outputs: { name: 0 | 1 }, dontCares: [the outputs whose cell in that row is X] }. */
export function tableTryStep({ m, cols }, values = {}) {
  const row = m.inputs.reduce((r, n) => r * 2 + (Number(values[n] ?? 0) ? 1 : 0), 0);
  return { row, outputs: Object.fromEntries(m.outputs.map((o) => [o, Number(cols[o][row])])),
    dontCares: m.outputs.filter((o) => m.table[o][row] === 'X') };
}
