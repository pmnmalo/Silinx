// Which declaration a VHDL expression's operator or call is, and its one type, from the sets of types the pass gives it
// (#9759, core/vhdl-types-of.js; in the pass itself since #10242: the bounds of core/vhdl-types-width.js ask it). Isomorphic.
import { goes, unify } from './vhdl-types-ops.js';
import { before } from './vhdl-types-width.js';

const SPECIAL = new Set(['uint', 'ureal', 'str', 'agg', 'cat', 'any', 'incomplete']);
const uniq = list => [...new Set(list)];

/** What an expression is, from the types the pass gives it and the one its place wants: { t, overload, of } (of: what its
 *  operands or its arguments are wanted as, the overload's parameters). */
export class Resolver {
  constructor(pass) { this.pass = pass; }

  /** The one type of e (wanted: a type, or null), null when there is none, or more. */
  type(e, scope, wanted = null) {
    const set = this.pass.value(e, scope), S = this.pass.standard;
    if (set.some(t => t.kind === 'any')) return null;
    if (wanted && wanted.kind !== 'any') {
      const got = uniq(set.map(t => unify(t, wanted)).filter(Boolean));
      return got.length === 1 && !SPECIAL.has(got[0].kind) ? got[0] : got.length ? wanted : null;
    }
    if (set.length !== 1) return null;
    const [t] = set;
    if (t.kind === 'uint') return S.integer;
    if (t.kind === 'ureal') return S.scope.names.get('real')[0].t;
    return SPECIAL.has(t.kind) ? null : t;
  }

  /** The declaration an operator or a call is, t the type of its value; { predefined }, or null. */
  overload(e, scope, t) {
    if (e.k === 'paren') return this.overload(e.e, scope, t);
    if (e.k === 'un') {
      const set = this.pass.value(e.e, scope);
      return this.operator(e.o, [set], t, scope, () => set.filter(a => this.pass.predefined.unary(e.o, a).some(r => unify(r, t))).map(a => [a]));
    }
    if (e.k === 'chain') {
      const op = e.ops.at(-1), l = this.pass.value(before(e), scope), r = this.pass.value(op.e, scope);
      return this.operator(op.o, [l, r], t, scope, () => l.flatMap(a => r.filter(b => this.pass.predefined.binary(op.o, a, b).some(x => unify(x, t))).map(b => [a, b])));
    }
    if (e.k !== 'call' && e.k !== 'id' && e.k !== 'sel') return null;
    const args = e.k === 'call' ? e.args : [];
    const { fns } = this.pass.den(e.k === 'call' ? e.p : e, scope);
    const fit = (fns || []).filter(f => f.d === 'fn' && f.ret && unify(f.ret, t) && this.pass.matches(f, args, scope));
    return this.one(fit, () => (args.length ? this.pass.associate(fit[0], args) : []));
  }
  operator(o, sets, t, scope, predefined) {
    const fit = this.pass.operatorsOf(o, sets.length, scope).filter(f => unify(f.ret, t) && sets.every((s, k) => goes(s, f.params[k].t)));
    // (a declared operator before the one its type has: std_logic_unsigned's = of two std_logic_vector, as the tools take it)
    if (fit.length) return this.one(fit);
    const pairs = predefined();
    if (pairs.length !== 1) return null;
    let [a, b] = pairs[0];
    // (an array's logical and relational operators, its two operands of one type; a shift's amount an integer)
    const u = b && o !== '&' && unify(a, b);
    if (u) a = b = u;
    return { name: o, predefined: true, params: b ? [a, b] : [a], pkg: null };
  }
  one(fit, pairs = null) {
    // (one declaration used twice, through two clauses, is one; two are two)
    const all = uniq(fit);
    if (all.length !== 1) return null;
    const [f] = all;
    return { name: f.name.replace(/"/g, ''), pkg: f.at?.pkg ?? null, params: f.params.map(p => p.t), names: f.params.map(p => p.name), ret: f.ret, node: f.node, at: f.at, ...(pairs ? { pairs: pairs() } : {}) };
  }
}
