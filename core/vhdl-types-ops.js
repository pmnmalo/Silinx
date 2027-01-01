// The VHDL type pass's types (#9697): what a type is, which types an expression's may be taken as, and the operators
// every type has with no package (IEEE 1076, 7.2 of -1993, 9.2 of -2008: "predefined").
//
// A type (one object each, a subtype its base's): { kind, name } with kind
//   enum { lits }, int, real, phys, array { index: [type], elem }, record { fields: Map }, access { to }, file,
//   any: not known, which every type goes with.
// And, for what has no type of its own until its place gives it one:
//   uint, ureal: a number's (universal); str { chars }: a string literal's; agg: an aggregate's;
//   cat { elem }: any one-dimensional array of elem, as the & of two elements gives.

export const ANY = { kind: 'any', name: '?' };
export const UINT = { kind: 'uint', name: 'integer' };
export const UREAL = { kind: 'ureal', name: 'real' };
export const AGG = { kind: 'agg', name: 'aggregate' };
export const strOf = chars => ({ kind: 'str', name: 'string literal', chars: new Set(chars) });
const catOf = elem => (elem.cat ||= { kind: 'cat', name: `array of ${elem.name}`, elem });

export const isAny = set => set.some(t => t.kind === 'any');
const INT = new Set(['int', 'uint']), REAL = new Set(['real', 'ureal']);
export const isInt = t => INT.has(t.kind);
const isNumber = t => INT.has(t.kind) || REAL.has(t.kind);
export const isDiscrete = t => INT.has(t.kind) || t.kind === 'enum';
const isScalar = t => isNumber(t) || t.kind === 'enum' || t.kind === 'phys';
export const isVector = t => t.kind === 'array' && t.index.length === 1;

// (a std_logic's letters in lower case, "zz", are taken as its own: no literal of the type by the letter of the
// standard, read by Silinx's front end; a matter of the literal, not of the types)
const hasLit = (e, c) => e.lits.has(`'${c}'`) || (e.logic && e.lits.has(`'${c.toUpperCase()}'`));
const fits = (str, elem) => elem.kind === 'any' || (elem.kind === 'enum' && [...str.chars].every(c => hasLit(elem, c)));

/** The type two types are the same as, null when they are not. */
export function unify(a, b) {
  if (a === b) return a;
  if (a.kind === 'any') return b;
  if (b.kind === 'any') return a;
  return special(a, b) || special(b, a);
}
function special(a, b) {
  switch (a.kind) {
    case 'uint': return b.kind === 'int' ? b : null;
    case 'ureal': return b.kind === 'real' ? b : null;
    case 'str': return b.kind === 'str' ? strOf([...a.chars, ...b.chars]) : (isVector(b) || b.kind === 'cat') && fits(a, b.elem) ? b : null;
    case 'agg': return b.kind === 'array' || b.kind === 'record' || b.kind === 'cat' || b.kind === 'str' || b.kind === 'agg' ? b : null;
    case 'cat': return isVector(b) && unify(a.elem, b.elem) ? b : null;
    default: return null;
  }
}
/** Whether an expression of one of the types `set` may be of type t. */
export const goes = (set, t) => t.kind === 'any' || set.some(x => unify(x, t));

const LOGICAL = new Set(['and', 'or', 'xor', 'xnor', 'nand', 'nor']);
const SHIFT = new Set(['sll', 'srl', 'sla', 'sra', 'rol', 'ror']);
const ORDER = new Set(['<', '<=', '>', '>=']);

/**
 * The predefined operators of a standard ('93' or '2008'), of STANDARD's types { bool, bit, bitv }:
 * { binary(o, l, r) -> [type], unary(o, t) -> [type] }: the results the operator has on these types, [] none.
 */
export function predefined({ bool, bit, bitv }, std) {
  const v2008 = std === '2008';
  const logic = t => t === bool || t === bit;
  const logicVector = t => isVector(t) && logic(t.elem);
  // (two string literals: bit_vector's operator is there for them)
  const known = t => (t.kind === 'str' ? (unify(t, bitv) || t) : t);

  const cat = (l, r) => {
    const out = [];
    const vector = t => isVector(t) || t.kind === 'cat' || t.kind === 'str';
    const u = vector(l) && vector(r) && unify(l, r);
    if (u) out.push(u);
    // (an element with an array of its type, on either side)
    for (const [a, e] of [[l, r], [r, l]]) {
      if ((isVector(a) || a.kind === 'cat') && unify(e, a.elem)) out.push(a);
      else if (a.kind === 'str' && e.kind === 'enum' && fits(a, e)) out.push(catOf(e));
    }
    if (l === r && l.kind !== 'cat' && !['str', 'agg', 'uint', 'ureal'].includes(l.kind)) out.push(catOf(l));
    else if (u && (u.kind === 'str' || (isVector(u) && (l.kind === 'str' || r.kind === 'str')))) out.push(catOf(u));   // (two elements, "10" & v, #12027)
    else if (!out.length && ((l.kind === 'uint' && r.kind === 'int') || (r.kind === 'uint' && l.kind === 'int'))) out.push(catOf(l.kind === 'int' ? l : r));
    else if (!out.length && ((l.kind === 'uint' && r.kind === 'uint') || (l.kind === 'agg' || r.kind === 'agg'))) out.push(ANY);
    return out;
  };
  const product = (o, l, r, u) => {
    if (u && isNumber(u)) return [u];
    if (l.kind === 'phys') return isNumber(r) ? [l] : o === '/' && u ? [UINT] : [];
    if (r.kind === 'phys') return o === '*' && isNumber(l) ? [r] : [];
    if (l.kind === 'ureal' && r.kind === 'uint') return [l];
    return o === '*' && l.kind === 'uint' && r.kind === 'ureal' ? [r] : [];
  };
  const binary = (o, l, r) => {
    if (o === '&') return cat(l, r);
    if (o === '**') return isNumber(l) && isInt(r) ? [l] : [];
    if (SHIFT.has(o)) return logicVector(known(l)) && isInt(r) ? [known(l)] : [];
    const u = unify(l, r);
    if (o === '*' || o === '/') return product(o, l, r, u);
    if (LOGICAL.has(o)) {
      if (u) return logic(u) || logicVector(known(u)) ? [known(u)] : [];
      if (!v2008) return [];
      return logicVector(l) && unify(r, l.elem) ? [l] : logicVector(r) && unify(l, r.elem) ? [r] : [];
    }
    if (!u) return [];
    if (o === '=' || o === '/=') return u.kind === 'file' ? [] : [bool];
    if (ORDER.has(o)) return isScalar(u) || u.kind === 'str' || ((isVector(u) || u.kind === 'cat') && isDiscrete(u.elem)) ? [bool] : [];
    if (o === '+' || o === '-') return isNumber(u) || u.kind === 'phys' ? [u] : [];
    if (o === 'mod' || o === 'rem') return isInt(u) || (v2008 && u.kind === 'phys') ? [u] : [];
    if (o[0] === '?' && v2008) {   // (?=, ?/=, ?< …: a bit's and a std_ulogic's, and their arrays')
      const k = known(u), e = isVector(k) || k.kind === 'cat' ? k.elem : k;
      return e === bit || e.logic ? [e, bool] : [];
    }
    return [];
  };
  const unary = (o, t) => {
    if (o === '+' || o === '-' || o === 'abs') return isNumber(t) || t.kind === 'phys' ? [t] : [];
    if (o === 'not') return logic(t) || logicVector(known(t)) ? [known(t)] : [];
    if (!v2008) return [];
    if (o === '??') return t === bit ? [bool] : [];
    return LOGICAL.has(o) && logicVector(known(t)) ? [known(t).elem] : [];
  };
  return { binary, unary };
}

/** Whether a value of type `from` converts to `to` (to(x), 7.3.5 of -1993, 9.3.6 of -2008: closely related types). */
export function converts(from, to) {
  if (unify(from, to)) return true;
  if (isNumber(from) && isNumber(to)) return true;
  if (from.kind === 'cat') return to.kind === 'array' && converts(from.elem, to.elem) && !isScalarApart(from.elem, to.elem);
  if (from.kind !== 'array' || to.kind !== 'array' || from.index.length !== to.index.length) return false;
  return !!unify(from.elem, to.elem) || (from.elem.kind === 'array' && converts(from.elem, to.elem));
}
const isScalarApart = (a, b) => a.kind !== 'array' && !unify(a, b);
