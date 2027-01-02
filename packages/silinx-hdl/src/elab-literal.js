// VHDL's enumeration literals that more than one type has (#11944): `idle` of two state machines' types is overloaded, and the type that its
// context asks for says which one it is (IEEE 1076-1993, 3.1.1 and 10.5). A scope's entry of a literal has every one visible there (lits,
// its own first); bindExpr takes the one of the type expected, and here is what that type is where another operand says it: the other side
// of a comparison, the other bound of a range, an array's index type, a formal's type. (ctx.sharedLits: some literal has more than one
// type; a design with none, which is nearly every one, takes none of these ways.)
import * as V from './values.js';
import { mapBits } from './vhdl/nodes.js';

/** What is the elaborator's here, handed in by elaborate.js as it loads: this module imports none of the elaborator's, which import each other. */
let ElabError, Scope, elabType, packageScope, usesScope, bindExpr, pickOverload, BOOL, INT;
export const literalsUse = x => { ({ ElabError, Scope, elabType, packageScope, usesScope, bindExpr, pickOverload, BOOL, INT } = x); };

const same = (a, b) => a.names === b.names;   // (a type and its subtypes have the one list of names of its declaration)
/** The type that t is, or is a subtype of (IEEE 1076-1993, 4.2, #12084): an enumeration's list of names; an array's or a record's name. */
export const baseOf = t => (t.kind === 'enum' ? t.names : t.root ?? t.name);
/** The enumeration that values of type t are of: t itself, or that of a loop's parameter over one (an integer, as it is kept); or null. */
export const enumOf = t => (t?.kind === 'enum' ? t : t?.en) ?? null;
/** What the values of type t are as an index or a loop's bounds (#12070): CHARACTER's its own; a bit's and a std_ulogic's their positions
 *  (positions, of: the type), whose loop's parameter is a value of `of`; null for any other type. */
export const indexOf = t => (t?.char || t?.kind === 'positions' ? t : t?.kind === 'logic' && t.scalar && !t.s ? { kind: 'positions', of: t } : null);
/** The type of std_logic_1164's subtypes x01, x01z, ux01 and ux01z of std_ulogic: from the first of their letters to the last (#12090). */
export function stateSubtype(name) {
  const [left, right] = [name[0], name.at(-1)].map(c => ({ op: 'lit', bits: mapBits(c.toUpperCase()), signed: false, sized: true, scalar: true, ch: c.toUpperCase() }));
  return { kind: 'logic', range: null, signed: false, sub: { left, right, dir: 'to' } };
}
const ENDS = ['left', 'right', 'low', 'high'];
// the type of the scalar that a range's bounds are of: by its type mark, or by a bound such as bit'left
const scalarType = (E, x) => { const t = E.sc.lookup(x.name); return t ? t.kind === 'type' && indexOf(t.t) : /^(bit|std_u?logic|character)$/.test(x.name) && indexOf(elabType(E, { kind: 'named', name: x.name })); };
const scalarBound = (E, x) => (x?.op === 'attr' && ENDS.includes(x.attr) && x.prefix.op === 'ref' && !x.prefix.pkg && scalarType(E, x.prefix)) || null;

/** The type of a loop's parameter whose bounds are of type t: int, with its enumeration where a literal may need it. */
export const loopType = (E, t, int) => ((E.ctx.sharedLits || t?.char) && enumOf(t) ? { ...int, en: enumOf(t) } : int);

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

// (an aggregate's choices, the parser's, with a range's bounds)
const placesOf = choices => choices.flatMap(c => (!c || c === 'others' ? [] : c.range ? [c.range.left, c.range.right] : [c]));
/** Whether an aggregate's choices may be of an array indexed by type ix: each literal is one of ix's, and a number is of no enumeration (#12067, #12050). */
export function indexedBy(E, choices, ix) {
  const as = enumOf(ix), lits = x => (x?.op === 'ref' && !x.pkg && E.sc.lookup(x.name)?.lits) || null;
  return placesOf(choices).every((x) => {
    if (lits(x)) return !!as && lits(x).some(l => same(l.t, as));
    const t = x?.op === 'int' ? INT : x?.op === 'ref' && !x.pkg ? E.sc.lookup(x.name)?.t : null, own = enumOf(t);   // (a number; a constant's name, #12050)
    return as ? !t || (!!own && same(own, as)) : !own || !!ix;
  });
}
/** Whether an aggregate has such a literal among its choices: it may be of two arrays. */
export const sharedChoice = (E, items) => placesOf(items.flatMap(i => i.choices ?? [])).some(x => sharedLiteral(E, x));

/** Whether e (the parser's) is a call of an overloaded function with such a literal: the type its context asks for may say which one it is (#12047). */
export function sharedCall(E, e) {
  if (!E.ctx.sharedLits || E.lang !== 'vhdl' || e?.op !== 'apply' || e.pkg) return false;
  return !!E.sc.lookup(e.name)?.alts && e.args.some((a) => { const x = a?.named !== undefined ? a.value : a; return !!sharedLiteral(E, x) || sharedCall(E, x); });
}

/** The one that is called of the subprograms of a name (fit) that a call with a literal of several types fits: the one that gives the type
 *  expected (#12047); an error when nothing says which. Undefined when none fits. */
export function oneResult(fit, expect, loc) {
  if (fit.length < 2) return fit[0];
  const giving = expect => fit.filter((a) => {
    const t = elabType(a.E, a.decl.returnType, true);
    if (t.kind !== expect.kind) return false;
    if (t.kind === 'enum') return same(t, expect);
    return t.kind === 'logic' ? !!t.scalar === !!expect.scalar && !!t.s === !!expect.s && (t.mark || '') === (expect.mark || '') : baseOf(t) === baseOf(expect);
  });
  let it = expect && fit[0].decl.returnType ? giving(expect) : [];
  if (!it.length && expect?.kind === 'logic' && !expect.scalar && !expect.orSigned && fit[0].decl.returnType) it = giving(INT);   // (u + code(idle): an integer beside a vector)
  if (!it.length && expect?.orSigned) it = giving({ ...expect, s: true });
  if (it.length === 1) return it[0];
  // (whichCall: an error of its own of a call that has this one as an argument, which takes no function by its place)
  throw Object.assign(new ElabError(`the call of '${fit[0].decl.name}' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'(literal)`, loc), { whichCall: true });
}

/** The type t that a place wants of e, where a call with such a literal is e or an operand of its operators (#12047); else null, as before. */
export function wantedOf(E, e, t) {
  if (!E.ctx.sharedLits || !e) return null;
  if (e.op === 'unary') return wantedOf(E, e.a, t);
  if (e.op === 'binary') return wantedOf(E, e.a, t) ?? wantedOf(E, e.b, t);
  return sharedCall(E, e) ? t : null;
}
/** A condition's: a boolean. A count's, an index's, a bound's: an integer. */
export const conditionType = (E, e) => wantedOf(E, e, BOOL);
export const wholeType = (E, e) => wantedOf(E, e, INT);
/** The one wanted of the argument i, e, of numeric_std's function name, whose result is wanted as expect: a count is an integer, what is
 *  shifted is of the result's type, what to_integer takes is a vector, unsigned or signed. */
export function argumentType(E, name, i, e, expect) {
  if (i || /^to_(un)?signed$/.test(name)) return wholeType(E, e);
  if (/^(resize|shift_|rotate_)/.test(name)) return expect?.kind === 'logic' ? wantedOf(E, e, expect) : null;
  return name === 'to_integer' ? wantedOf(E, e, { kind: 'logic', s: false, orSigned: true }) : null;
}
/** The type that e takes from t, the other operand's (of the operator o): its enumeration, or t itself for a call with such a literal; a time is multiplied by an integer. */
export const besideType = (E, t, e, o) => enumOf(t) ?? wantedOf(E, e, t.kind === 'time' && (o === '*' || o === '/') ? INT : t);

const OPERATED = new Set(['logic', 'int', 'bool', 'real', 'time']);
/** The type t wanted of an arithmetic or a logical operator's result, for its operand e: none for a call with such a literal where t has no
 *  such operator of VHDL's own (an enumeration, a record, an array): the design's may be of any other type. */
export const operandType = (E, t, e) => (t && !OPERATED.has(t.kind) && wantedOf(E, e, t) ? null : t);

/** What e may be, a literal of several types or a call with one: [{ t }]; null for any other. */
const mayBe = (E, e, loc) => sharedLiteral(E, e) ?? (sharedCall(E, e)
  ? pickOverload(E, E.sc.lookup(e.name), e.args, loc, 'all').map(f => ({ t: elabType(f.E, f.decl.returnType, true) })).filter((x, k, all) => all.findIndex(y => same(x.t, y.t)) === k) : null);

/** The type that a, a literal of several types or a call with one, takes from b, the other side of a comparison or of a range: b's, or the
 *  one that both may be of, when b is such a one too (#12047). Null when a is not one, or nothing says. */
export function pairType(E, a, b, loc, o) {
  const A = mayBe(E, a, loc);
  if (!A) return null;
  const B = mayBe(E, b, loc), both = B && A.filter(x => enumOf(x.t) && B.some(y => same(x.t, y.t)));
  return B ? (both.length === 1 ? both[0].t : null) : besideType(E, bindExpr(E, b, null, loc).t, a, o);
}

/** The type of a range's bounds: the one its place asks for (an array's index type, a type mark), or what one bound says of the other. */
export function boundType(E, left, right, t, loc) {
  if (E.lang !== 'vhdl') return null;
  const own = indexOf(t) ?? enumOf(t) ?? scalarBound(E, left) ?? scalarBound(E, right);
  if (own || !E.ctx.sharedLits) return own;
  return pairType(E, left, right, loc) ?? pairType(E, right, left, loc) ?? wholeType(E, left) ?? wholeType(E, right);
}

/** The enumeration named by a range's type mark (`state range idle to run`: the parser's), or what bit, std_logic and character are (indexOf); or null. */
export const markType = (E, r) => (!r.mark ? null : (!r.mark.pkg && scalarType(E, r.mark))
  || enumOf((r.mark.pkg ? packageScope(E.ctx, r.mark.pkg, E.file, r.mark.loc, null) : E.sc)?.lookup(r.mark.name)?.t));

/** The type that the & of e gives its literals: its array's elements', by the type expected or by another operand. */
export function elementType(E, e, expect, loc) {
  if (!E.ctx.sharedLits || !e.parts.some(p => sharedLiteral(E, p))) return null;
  if (expect?.kind === 'array') return enumOf(expect.elem);
  const p = e.parts.find(x => !sharedLiteral(E, x)), t = p && bindExpr(E, p, null, loc).t;
  return enumOf(t?.kind === 'array' ? t.elem : t);
}

/** The type of a formal (a port's, a generic's) of the module mod, whose actual is the literal e, a character one ('A', '0', #12088) too: read where mod's names are. */
export function formalType(E, mod, formal, e) {
  const char = E.lang === 'vhdl' && ((e?.op === 'str' && e.char) || (e?.op === 'lit' && e.scalar && e.ch));
  if (!formal?.type || (!char && !sharedLiteral(E, e))) return null;
  try { return enumOf(elabType({ ...E, sc: new Scope(usesScope(E.ctx, mod, 'vhdl')), file: mod.file }, formal.type, true)); } catch (x) { if (!(x instanceof ElabError)) throw x; return null; }
}
