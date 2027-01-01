// Check Syntax's and synthesis's warning of a variable that a combinational block reads before it assigns it, on every path after (#12165):
//   always @* begin q = x; x = a; end
// The simulation reads what the block's run before left in it, as the language says; the circuit, which has nothing to keep it, what is assigned
// after. One that some path leaves unassigned is a latch, with a warning of its own (core/lint.js), and its circuit is right.
import { ownStatics } from '../packages/silinx-hdl/src/synth-static.js';
import { readsBefore } from '../packages/silinx-hdl/src/synth-latch.js';

/** What is said of the early reads of the combinational process p: [{ name, line }] (the text: earlyReadText). What a static task that it calls keeps from one call to the next is its too. */
export function earlyReads(p) {
  if (p.kind !== 'process' || !p.body) return [];
  let own = p;
  // (a static function's call that synthesis refuses: said there)
  try { own = ownStatics([p], () => {}, () => { throw new Error('not followed'); })[0]; } catch { /* its own variables alone */ }
  return readsBefore(own).map(r => ({ name: r.name, line: r.loc?.line ?? p.loc?.line }));
}
