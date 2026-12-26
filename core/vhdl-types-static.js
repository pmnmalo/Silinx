// The values of VHDL's choices (#10242), beside their types (core/vhdl-types.js): a case's choice is a constant (IEEE
// 1076-1993, 8.8), and an aggregate's, one with others, is in the index range of what it is given to (7.3.2, array aggregates).
//
//   varying(pass, choice, scope)        -> { e, what: 'signal' | 'variable' | 'loop' }: the name in the choice whose value
//                                          changes as the design runs, or null
//   losesInXst(pass, choice, scope, select) -> { rule, e }: the choice that Silinx takes and XST builds wrong (measured, on the issue), or null
//   choiceOutside(pass, c, scope, b)    -> the choice's bounds { left, dir, right } or its value { at }, when it is not all in
//                                          the range b; null when it is, or when one of the two is not a known number
//   boundsOfElement(pass, t), boundsOfField(pass, t, name) -> the range of an array type's elements, of a record's field; or null
//
// Said of what is clear only: a generic, a constant whose value is not a literal, a generate's or a function's parameter
// are not locally static either, and nothing is said of them (the maintainer's decision, #10242), but of the two that XST builds
// wrong: a computed one in a with … select, and a package's deferred constant in a case's. Isomorphic.
import { boundsOf, declaration, elementOf, fieldOf, subtypeBounds, valueOf } from './vhdl-types-width.js';

/** What changes an object's value as the design runs: 'signal' (a port too), 'variable', 'loop' (its parameter), or null. */
function kindOf(d) {
  if (d?.d !== 'obj') return null;
  if (d.loop) return 'loop';
  if (d.port || d.node?.cls === 'signal') return 'signal';
  return d.node?.cls === 'variable' || d.node?.cls === 'shared' ? 'variable' : null;
}
// (an attribute of a signal's value or of its past; the others are of its declaration, v'length)
const OF_VALUE = new Set(['last_value', 'delayed', 'driving_value', 'event', 'active', 'stable', 'quiet', 'last_event', 'last_active', 'driving', 'transaction']);

export function varying(pass, e, scope) {
  if (!e) return null;
  const any = list => { for (const x of list) { const r = varying(pass, x, scope); if (r) return r; } return null; };
  switch (e.k) {
    case 'id': case 'sel': {
      const what = kindOf(declaration(pass, e, scope));
      if (what) return { e, what };
      return e.k === 'sel' && !pass.den(e.p, scope).pkg ? varying(pass, e.p, scope) : null;
    }
    case 'paren': case 'un': return varying(pass, e.e, scope);
    case 'qual': return varying(pass, e.e, scope);
    case 'chain': return any([e.first, ...e.ops.map(o => o.e)]);
    case 'range': return any([e.l, e.r]);
    case 'sub': return any([e.r, ...e.con.map(a => a.e)]);
    case 'agg': return any(e.items.map(i => i.e));
    case 'call': return any([...(pass.den(e.p, scope).value ? [e.p] : []), ...e.args.map(a => a.e)]);
    case 'attr': return any([...(OF_VALUE.has(e.a) ? [e.p] : []), ...e.args.map(a => a.e)]);
    default: return null;
  }
}

/** What XST builds wrong in a choice (`select`: a with … select's): { rule, e: the name or call it is of }, or null. A
 *  with … select's assignment is lost, with no error, by any value that is not a literal's: a generic, a function call, an array's
 *  element, a deferred constant, a constant whose value is one of them. A case's stops it with a deferred constant in the choice. */
export function losesInXst(pass, choice, scope, select) {
  const computed = (e, at, depth) => {
    if (!e || depth > 50) return null;
    const any = list => { for (const x of list) { const r = computed(x, at, depth); if (r) return r; } return null; };
    switch (e.k) {
      case 'id': case 'sel': {
        const d = declaration(pass, e, at);
        if (d?.deferred) return e;
        if (!select) return null;
        return d?.generic || d?.d === 'fn' || (d?.node?.cls === 'constant' && d.node.init && computed(d.node.init, d.at, depth + 1)) ? e : null;
      }
      case 'paren': case 'un': case 'qual': return computed(e.e, at, depth);
      case 'chain': return any([e.first, ...e.ops.map(o => o.e)]);
      case 'range': return any([e.l, e.r]);
      case 'sub': return any([e.r, ...e.con.map(a => a.e)]);
      case 'agg': return any(e.items.map(i => i.e));
      case 'call': {
        // (a type's conversion computes nothing of its own; a slice of a constant with a literal was not measured)
        const { fns, value } = pass.den(e.p, at);
        return (value && computed(e.p, at, depth)) || any(e.args.map(a => a.e)) || (select && (fns?.some(x => x.d === 'fn') || (value && !e.args.some(a => a.e && pass.isRange(a.e, at)))) ? e : null);
      }
      default: return null;
    }
  };
  const e = computed(choice, scope, 0);
  return e && { rule: select ? 'choice-select' : 'choice-deferred', e };
}

const ends = b => (b && b.left.n != null && b.right.n != null ? (b.dir === 'to' ? [b.left.n, b.right.n] : [b.right.n, b.left.n]) : null);

export function choiceOutside(pass, c, scope, b) {
  const target = ends(b);
  if (!target || target[0] > target[1]) return null;
  const own = pass.isRange(c, scope) ? boundsOf(pass, c, scope) : null, v = own ? null : valueOf(pass, c, scope);
  const [lo, hi] = own ? ends(own) || [] : [v.n, v.n];
  // (a null range chooses nothing)
  if (lo == null || hi == null || lo > hi || (lo >= target[0] && hi <= target[1])) return null;
  return own ? { left: own.left.n, dir: own.dir, right: own.right.n } : { at: v.n };
}

export function boundsOfElement(pass, t) {
  const x = elementOf(t);
  return x && subtypeBounds(pass, x.sub, x.at);
}
export function boundsOfField(pass, t, name) {
  const x = fieldOf(t, name);
  return x && subtypeBounds(pass, x.sub, x.at);
}
