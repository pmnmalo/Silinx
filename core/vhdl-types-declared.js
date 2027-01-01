// VHDL's operators that a design declares (#10469): the front end does not call them, so an expression that uses one is an
// error, not VHDL's own operator in its place with no message. An operator declared and never used is none, and IEEE's
// packages' and Silinx's are not the design's. Part of the type pass (core/vhdl-types-values.js).
import { goes } from './vhdl-types-ops.js';

// (what is of no declared type: of literals alone, 1 + 2, the type wanted says which operator it is, operatorFor)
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

/** The same of an operator whose result is wanted as a t, `made` the types that the language's own gives: what its operands do not say, literals
 *  alone or an aggregate and a literal, its result does (#12080). One declared in the design hides another of the same types (#12114): a package's,
 *  "011" xor "001", and the language's own, whose operands are of the result's type. */
export function operatorFor(sets, fns, t, made) {
  const fit = fns.filter(f => goes([f.ret], t) && sets.every((s, k) => goes(s, f.params[k].t))), own = fit.filter(f => f.file);
  const hidden = f => own.some(o => o.ret === f.ret && o.params.every((p, k) => p.t === f.params[k].t));
  if (!own.length || !fit.every(f => f.file || hidden(f))) return null;
  return made.some(x => goes([x], t)) && !own.some(o => [o.ret, ...o.params.map(p => p.t)].every(x => x === t)) ? null : own[0];
}
