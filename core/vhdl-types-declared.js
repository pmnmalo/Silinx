// VHDL's operators that a design declares (#10469): the front end does not call them, so an expression that uses one is an
// error, not VHDL's own operator in its place with no message. An operator declared and never used is none, and IEEE's
// packages' and Silinx's are not the design's. Part of the type pass (core/vhdl-types-values.js).
import { goes } from './vhdl-types-ops.js';

// (what is of no declared type: literals alone, 1 + 2, take the language's operator)
const LITERAL = new Set(['uint', 'ureal', 'str', 'agg', 'cat']);

/** The design's declaration of an operator that operands of these types use (`sets`: the types each may be of; `fns`: the
 *  operator's declarations seen there), or null: none fits, or a standard package's of other types fits too. */
export function declaredOperator(sets, fns) {
  if (!fns.some(f => f.file) || sets.every(s => s.every(t => LITERAL.has(t.kind) || t.kind === 'any'))) return null;
  const fit = fns.filter(f => sets.every((s, k) => goes(s, f.params[k].t))), own = fit.filter(f => f.file);
  if (!own.length) return null;
  const same = f => own.some(o => o.params.every((p, k) => p.t === f.params[k].t));
  return fit.every(f => f.file || same(f)) ? own[0] : null;
}

/** The same of an operator whose result is wanted as a t, `made` the types that the language's own gives: what its operands do not say, an
 *  aggregate and a literal, its result does (#12080). */
export function operatorFor(sets, fns, t, made) {
  if (made.some(x => goes([x], t))) return null;
  const fit = fns.filter(f => goes([f.ret], t) && sets.every((s, k) => goes(s, f.params[k].t)));
  return fit.length && fit.every(f => f.file) ? fit[0] : null;
}
