// VHDL's enumeration literals that more than one type has (#11944): `idle` of two state machines' types is overloaded, and the type that its
// context asks for says which one it is (IEEE 1076-1993, 3.1.1 and 10.5). A scope's entry of a literal has every one visible there (lits,
// its own first); bindExpr takes the one of the type expected, and here is what that type is where another operand says it: the other side
// of a comparison, the other bound of a range, an array's index type, a formal's type. (ctx.sharedLits: some literal has more than one
// type; a design with none, which is nearly every one, takes none of these ways.)
import * as V from './values.js';

/** What is the elaborator's here, handed in by elaborate.js as it loads: this module imports none of the elaborator's, which import each other. */
let ElabError, Scope, elabType, packageScope, usesScope, bindExpr;
export const literalsUse = x => { ({ ElabError, Scope, elabType, packageScope, usesScope, bindExpr } = x); };

const same = (a, b) => a.names === b.names;   // (a type and its subtypes have the one list of names of its declaration)
/** The enumeration that values of type t are of: t itself, or that of a loop's parameter over one (an integer, as it is kept); or null. */
export const enumOf = t => (t?.kind === 'enum' ? t : t?.en) ?? null;
/** The type of a loop's parameter whose bounds are of type t: int, with its enumeration where a literal may need it. */
export const loopType = (E, t, int) => (E.ctx.sharedLits && enumOf(t) ? { ...int, en: enumOf(t) } : int);

/** The literals of the enumeration type t, declared in E's scope: beside those of the same name of other types visible there. */
export function defLiterals(E, t) {
  t.names.forEach((name, i) => {
    const own = { val: V.fromInt(i, t.w, false), t, sc: E.sc }, others = (E.sc.lookup(name)?.lits ?? []).filter(l => !same(l.t, t));
    if (others.length) E.ctx.sharedLits = true;
    E.sc.def(name, { kind: 'const', val: own.val, t, lits: [own, ...others] });
  });
}

// (a package's own: not those that it sees by a use clause of its own)
const declaredIn = entry => entry.lits.filter(l => l.sc === entry.lits[0].sc);
/** What two use clauses make visible by one name, prev then v: both, when they are literals of two types; the last one otherwise. */
export function usedBoth(ctx, prev, v) {
  if (!v.lits) return v;
  const own = declaredIn(v), others = (prev?.lits ?? []).filter(l => !own.some(o => same(o.t, l.t)));
  if (others.length) ctx.sharedLits = true;
  return { ...v, lits: [...own, ...others] };
}

/** The literals that the expression e (the parser's) may be, when they are of more than one type; or null. */
export function sharedLiteral(E, e) {
  if (!E.ctx.sharedLits || E.lang !== 'vhdl' || e?.op !== 'ref' || e.pkg) return null;
  const { lits } = E.sc.lookup(e.name) ?? {};
  return lits?.length > 1 ? lits : null;
}

/** The node of a literal (entry: its scope's) of the type expected; an error when it has more than one and none is that. */
export function literalNode(entry, name, expect, pkg, loc) {
  const lits = pkg ? declaredIn(entry) : entry.lits, as = enumOf(expect);
  const it = lits.length < 2 ? lits[0] : as && lits.find(l => same(l.t, as));
  if (it) return { k: 'c', val: it.val, t: it.t, name };
  const types = lits.map(l => l.t.name).join(', ');
  throw new ElabError(as ? `'${name}' is a value of the types ${types}, and not of ${as.name}` : `'${name}' is a value of more than one type (${types}), and nothing here says of which: write ${lits[0].t.name}'(${name})`, loc);
}

/** The entry of an alias of a literal (`alias rest is idle [return state]`): the one of the type result. */
export function literalAlias(E, entry, result) {
  const t = result && E.sc.lookup(result)?.t, lits = t ? entry.lits.filter(l => same(l.t, t)) : entry.lits;
  return lits.length ? { kind: 'const', val: lits[0].val, t: lits[0].t, lits } : entry;
}

/** An error when a call with a literal of several types fits several subprograms of the name (fit) that give the same type: nothing says which. */
export function oneResult(fit, loc) {
  const name = x => x?.name ?? x?.kind, one = new Map(fit.map(a => [a.decl.params.map(p => name(p.type)).join(), name(a.decl.returnType)])), gives = [...one.values()];
  if (new Set(gives).size < gives.length) throw new ElabError(`the call of '${fit[0].decl.name}' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'(literal)`, loc);
}

/** The type that the literal a takes from b, the other side of a comparison or of a range: b's, or the one that both may be of, when b is
 *  such a literal too. Null when a is not one, or nothing says. */
export function pairType(E, a, b, loc) {
  const A = sharedLiteral(E, a);
  if (!A) return null;
  const B = sharedLiteral(E, b), both = B && A.filter(x => B.some(y => same(x.t, y.t)));
  return B ? (both.length === 1 ? both[0].t : null) : enumOf(bindExpr(E, b, null, loc).t);
}

/** The type of a range's bounds: the one its place asks for (an array's index type, a type mark), or what one bound says of the other. */
export function boundType(E, left, right, t, loc) {
  if (E.lang !== 'vhdl') return null;
  if (enumOf(t) || !E.ctx.sharedLits) return enumOf(t);
  return pairType(E, left, right, loc) ?? pairType(E, right, left, loc);
}

/** The enumeration named by a range's type mark (`state range idle to run`: the parser's), or null. */
export const markType = (E, r) => (r.mark ? enumOf((r.mark.pkg ? packageScope(E.ctx, r.mark.pkg, E.file, r.mark.loc, null) : E.sc)?.lookup(r.mark.name)?.t) : null);

/** The type that the & of e gives its literals: its array's elements', by the type expected or by another operand. */
export function elementType(E, e, expect, loc) {
  if (!E.ctx.sharedLits || !e.parts.some(p => sharedLiteral(E, p))) return null;
  if (expect?.kind === 'array') return enumOf(expect.elem);
  const p = e.parts.find(x => !sharedLiteral(E, x)), t = p && bindExpr(E, p, null, loc).t;
  return enumOf(t?.kind === 'array' ? t.elem : t);
}

/** The type of a formal (a port's, a generic's) of the module mod, whose actual is the literal e: read where mod's names are. */
export function formalType(E, mod, formal, e) {
  if (!formal?.type || !sharedLiteral(E, e)) return null;
  try { return enumOf(elabType({ ...E, sc: new Scope(usesScope(E.ctx, mod, 'vhdl')), file: mod.file }, formal.type, true)); } catch (x) { if (!(x instanceof ElabError)) throw x; return null; }
}
