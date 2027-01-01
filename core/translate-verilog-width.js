// Silinx - the width and the sign of an expression written in Verilog, beside the ones VHDL gives it (#9688), for
// core/translate-to-verilog.js. VHDL (numeric_std, IEEE 1076.3): a sum is as long as its longest operand, an integer
// beside a vector takes its length, a product is as long as its operands together, a comparison reads each operand at its
// own length. Verilog (IEEE 1364-2005 5.4, 5.5): an operand takes the width of the whole expression it is in, an integer
// is 32 bits, and one unsigned operand makes the expression unsigned. An operand is cast only where the two differ:
// low_8(a + 1) == 0, but y = a + 1. Isomorphic ES module.
//
// An expression's result: { c: its text, p: its precedence, t: its kind } as core/translate-to-verilog.js makes it, and
//   w, s     its VHDL width ({ n: a number or null, c: its text }) and sign (null: a literal's, the other operand's)
//   V, S     the width and the sign Verilog gives it on its own
//   int, nn  an integer; one that is never negative; min: its least value, when it is a positive
//   low      only its low w bits are VHDL's: its carry is seen in a wider context
//   tight    its value is VHDL's in a context of w bits only
//   short    it needs a context of w bits, more than its own V (a product; two small integers' sum)
//   leaf     short, but its own value is right (a name resized to a generic's width)
//   deep     its low bits come from higher ones (>>, /): never cut before it
//   frag     its value changes with its context's sign (>>>, a signed quotient, an operand extended)
//   wide     (w) => the same expression, its own width w
//   inner    a signed number that may be negative is among the operands of its context's sign, though it is itself unsigned in Verilog, or never
//            negative (an abs): what would extend it has to sign it first (#12233)
//   sign     () => the same operation, every operand signed
// A result with no w (a time, a string, a width not known) is left as it is.
import { isIdent } from './ident.js';
import { cannot } from './translate-util.js';
import { cutTo } from './translate-ver-cut.js';

export const PREC = { '**': 11, '*': 10, '/': 10, '%': 10, '+': 9, '-': 9, '<<': 8, '>>': 8, '<<<': 8, '>>>': 8, '<': 7, '<=': 7, '>': 7, '>=': 7,
  '==': 6, '!=': 6, '&': 5, '^': 4, '~^': 4, '|': 3, '&&': 2, '||': 1 };
export const ATOM = 13, UNARY = 12;
export const wrap = (r, p) => (r.p < p ? `(${r.c})` : r.c);
export const bits = n => ({ n, c: String(n) });
const W32 = bits(32);
// a width's text as a sum, its names' factors and its constant (under '') added up: 'N + 1' and '(N)-(0)+1' are one width (#11217);
// null when it is more than sums, differences and products by a number
function sumOf(c) {
  const at = c.match(/\w+|\S/g) ?? [];
  let i = 0;
  const add = (a, b, k) => { const r = new Map(a); for (const [n, v] of b) r.set(n, (r.get(n) ?? 0) + k * v); return r; };
  const only = m => ([...m].every(([n, v]) => n === '' || !v) ? m.get('') ?? 0 : null);
  const atom = () => {
    const t = at[i++];
    if (t === '(') { const r = sum(); return at[i++] === ')' ? r : null; }
    return /^\d+$/.test(t) ? new Map([['', Number(t)]]) : isIdent(t) ? new Map([[t, 1]]) : null;
  };
  const term = () => {
    let a = atom();
    while (a && at[i] === '*') { i++; const b = atom(), k = b && only(b), j = only(a); a = !b ? null : k != null ? add(new Map(), a, k) : j != null ? add(new Map(), b, j) : null; }
    return a;
  };
  function sum() {
    let a = term();
    while (a && /^[+-]$/.test(at[i] ?? '')) { const k = at[i++] === '+' ? 1 : -1, b = term(); a = b && add(a, b, k); }
    return a;
  }
  const r = sum();
  return i === at.length ? r : null;
}
/** How many bits more than b a has: { least, most }, null where the generics decide (a generic of a width: a positive). */
function more(a, b) {
  const x = a?.c != null && sumOf(a.c), y = b?.c != null && sumOf(b.c);
  if (!x || !y) return { least: null, most: null };
  const d = new Map(x);
  for (const [n, v] of y) d.set(n, (d.get(n) ?? 0) - v);
  const k = d.get('') ?? 0, of = [...d].filter(([n, v]) => n !== '' && v).map(([, v]) => v);
  return { least: of.every(v => v > 0) ? k : null, most: of.every(v => v < 0) ? k : null };
}
const same = (a, b) => !!a && !!b && (a.n != null && b.n != null ? a.n === b.n : a.c != null && (a.c === b.c || more(a, b).least === 0 && more(a, b).most === 0));
const atLeast = (a, b) => same(a, b) || (a?.n != null && b?.n != null ? a.n > b.n : more(a, b).least >= 0 && more(a, b).least != null);
// (two widths that the generics order: the larger of them, `of` both)
const larger = ws => ws.reduce((a, b) => (atLeast(a, b) ? a : atLeast(b, a) ? b : { n: null, c: null, of: [a, b].flatMap(x => x?.of ?? [x]) }));
const holds = (V, w) => atLeast(V, w) || !!V?.of?.some(x => atLeast(x, w));
const own = rs => larger(rs.map(r => r.V));
const hasSign = r => r.inner || r.S && !r.nn;
// #12233's correction, on for a module whose every width is a number: one of a generic's would lose the carry of what is signed. `unsure`: such a
// width was met, and the source is translated again with it off (core/translate-source.js), its text as it was.
let mixed = false, unsure = false;
export const mixSigns = on => { mixed = on; unsure = false; };
export const wasUnsure = () => unsure;
const sure = (...ws) => { if (ws.some(w => w?.n == null)) unsure = true; };

/** What a value of its own (a name, a literal, one cut) is: its VHDL width and sign, and Verilog's when they differ. */
export function leaf(r, w, s, more = {}) {
  if (!w) return r;
  sure(w, more.V ?? w);
  return { ...r, w, s, V: w, S: !!s, low: false, tight: false, short: false, leaf: false, deep: false, frag: false, inner: false, int: false, nn: false, wide: null, sign: null, ...more };
}
export const intLeaf = (r, more = {}) => leaf(r, W32, true, { int: true, ...more });
const boolLeaf = (c, p) => leaf({ c, p, t: 'bool' }, bits(1), false);

const parens = c => (/^\w+$/.test(c) ? c : `(${c})`);
// at w bits: its low bits, by a function of the module's or a part-select (#11675); of a generic's width, a concatenation or a mask of w ones
function castTo(r, w) {
  if (w.n != null) return leaf({ c: cutTo(r, w.n), p: ATOM, t: r.t }, w, r.s, { S: r.S, int: r.int, nn: r.nn });
  if (same(r.V, w)) return leaf(r.s ? { c: `$signed(${r.c})`, p: ATOM, t: r.t } : { c: `{${r.c}}`, p: ATOM, t: r.t }, w, r.s, { int: r.int, nn: r.nn });
  // (the ones of the mask are unsigned: what they would extend by its sign would get zeros, #11217)
  if (!w.c || r.S && !holds(r.V, w)) return cannot('a signed operation of a width that is a generic\'s, read at another width,');
  const low = `${r.S ? `$unsigned(${r.c})` : wrap(r, PREC['&'])} & {${w.c}{1'b1}}`, V = { n: null, c: null, of: [w] };
  if (!r.s) return leaf({ c: `(${low})`, p: ATOM, t: r.t }, w, false, { V, int: r.int, nn: r.nn });
  // (its low bits read as signed: their left one, turned and taken away, is their sign)
  return leaf({ c: `$signed((${low} ^ ${leastBits(w)}) - ${leastBits(w)})`, p: ATOM, t: r.t }, w, true, { V, int: r.int, nn: r.nn });
}
// the least value of a signed vector of the width w, 1000…: its bits; signed, `least`
const zerosOf = w => {
  const m = w.c && sumOf(w.c), k = m && (m.get('') ?? 0) - 1, of = m && [...m].filter(([n, v]) => n !== '' && v);
  if (!m || !of.length || of.some(([, v]) => v < 0)) return `{${w.c} - 1{1'b0}}`;
  return `{${of.map(([n, v]) => (v === 1 ? n : `${v}*${n}`)).join(' + ')}${k ? ` ${k < 0 ? '-' : '+'} ${Math.abs(k)}` : ''}{1'b0}}`;
};
const leastBits = w => (w.n != null ? `${w.n}'b1${'0'.repeat(w.n - 1)}` : `{1'b1, ${zerosOf(w)}}`);
const least = w => (w.n != null ? `${w.n}'sb1${'0'.repeat(w.n - 1)}` : `$signed(${leastBits(w)})`);
/** The signed value r given w bits as numeric_std's resize does, whether it is made wider or narrower: its sign and its low bits. */
function signAndLow(r, w) {
  const c = r.nn ? `${wrap(r, PREC['&'])} & ~${least(w)}` : `${wrap(r, PREC['<'])} < 0 ? ${wrap(r, PREC['|'])} | ${least(w)} : ${wrap(r, PREC['&'])} & ~${least(w)}`;
  return leaf({ c: w.n != null ? cutTo({ c }, w.n, true) : `$signed(${c})`, p: ATOM, t: 'vec' }, w, true, w.n != null ? {} : { V: { n: null, c: null, of: [w] } });
}
// the same expression, its own width w (its first operand extended)
function widen(r, w) {
  if (!r.wide && r.S && r.s === false && r.short && !r.leaf) return cannot('a signed operation of a width that is a generic\'s, read at another width,');
  if (r.wide) return { ...r.wide(w), w: r.w, s: r.s, int: r.int, nn: r.nn, ...(w.n == null ? { short: false } : {}) };
  // (an unsigned resized, then read as signed: zeros up to its own width, never signed() nor unsigned(), which come back here, #11217)
  if (r.short && !r.leaf && r.s && !r.S) {
    if (!same(w, r.w) || !r.V.c || r.w.n == null && !r.w.c) return cannot('a signed operation of a width that is a generic\'s, read at another width,');
    const x = widen({ ...r, s: false, int: false }, w);
    if (!same(x.V, w)) return castTo({ ...x, s: true, int: r.int, nn: r.nn }, w);
    return leaf({ c: `$signed(${x.c})`, p: ATOM, t: r.t }, r.w, true, { int: r.int, nn: r.nn });
  }
  const x = r.s && !r.S ? signed(r) : r.s === false ? unsigned(r) : r;
  if (w.n != null) return { ...castTo(x, w), w: r.w };
  if (!w.c) return cannot('a signed operation of a width that is a generic\'s');
  if (x.S) return leaf({ c: `$signed(${wrap(x, PREC['|'])} | $signed({${w.c}{1'b0}}))`, p: ATOM, t: r.t }, r.w, r.s, { S: true, V: larger([w, x.V]), low: x.low, int: r.int, nn: r.nn });
  // (one that may be longer than w already: no zeros less than none, #11217)
  if (!x.V.c || !atLeast(w, x.V)) return leaf({ c: `({${w.c}{1'b0}} | ${wrap(x, PREC['|'] + 1)})`, p: ATOM, t: r.t }, r.w, r.s, { V: larger([w, x.V]), low: x.low, int: r.int, nn: r.nn });
  return leaf({ c: `{{${parens(w.c)}-${parens(x.V.c)}{1'b0}}, ${x.c}}`, p: ATOM, t: r.t }, r.w, r.s, { V: w, int: r.int, nn: r.nn });
}
/** Its value in any wider context. */
export function alone(r) {
  if (r.short && !r.leaf) r = widen(r, r.w);
  return r.low || r.tight ? castTo(r, r.w) : r;
}
/** The same bits read as signed or unsigned (signed(x), unsigned(x), std_logic_vector(x)). */
export const readAs = (r, s) => (!r.w ? r : { ...r, int: false, s, ...(!!r.s !== s && !same(r.V, r.w) ? { low: true, leaf: false } : {}) });
/** Its text right where Verilog evaluates it on its own (an index, a case's selector, an argument of $signed). */
export function selfOf(r) {
  if (!r.w) return r;
  if (r.short && !r.leaf) r = widen(r, r.w);
  return r.low && !same(r.V, r.w) ? castTo(r, r.w) : r;
}
/** As selfOf, and exactly w bits (a part of a concatenation). */
export function sizedOf(r) {
  const x = selfOf(r);
  return !x.w || same(x.V, x.w) ? x : x.short ? widen(x, x.w) : castTo(x, x.w);
}
/** Signed, in Verilog too; an integer that Verilog has unsigned given its 0 sign bit. */
export function signed(r) {
  if (r.S) return r;
  if (r.int && r.inner && r.sign && (r.short || r.frag)) return { ...r.sign(), nn: r.nn };
  if (r.int && r.nn && !(r.V.n >= 32) && !(r.w.n >= 32 && r.short)) {
    const x = alone(r);
    return { ...x, c: `$signed({1'b0, ${x.c}})`, p: ATOM, S: true, V: x.V.n != null ? bits(x.V.n + 1) : { n: null, c: x.V.c && `${parens(x.V.c)}+1` }, wide: null, frag: false };
  }
  const x = selfOf(r);
  if (x.S && same(x.V, r.w)) return x;
  return leaf({ c: `$signed(${x.c})`, p: ATOM, t: r.t }, r.w, true, { V: x.V, int: r.int, nn: r.nn });
}
/** An unsigned read as the signed number of its value: one bit more, a 0 on its left (std_logic_arith's, beside a signed). */
export function signedMore(r) {
  const x = sizedOf(readAs(r, false));
  return leaf({ c: `$signed({1'b0, ${x.c}})`, p: ATOM, t: 'vec' }, oneMore(r.w), true);
}
const oneMore = w => (w.n != null ? bits(w.n + 1) : { n: null, c: w.c && `${parens(w.c)}+1` });
function unsigned(r) {
  if (!r.S) return r;
  const x = selfOf(r);
  return leaf({ c: `$unsigned(${x.c})`, p: ATOM, t: r.t }, r.w, false, { V: x.V, int: r.int, nn: r.nn });
}
// operands whose sign counts: signed ones all signed in Verilog, unsigned ones not all signed
function signs(rs) {
  const vec = rs.filter(r => !r.int);
  const neg = vec.length ? vec.some(r => r.s === true) : rs.some(r => !r.nn || r.inner);
  if (neg) return rs.map(signed);
  if (!vec.length) return rs;
  const k = rs.every(r => r.S) ? rs.findIndex(r => !r.int) : -1;
  return rs.map((r, i) => (i === k || r.frag && !r.int ? unsigned(r) : r));
}
// operands read together at the widest one's width and no more (a comparison, a quotient): each value VHDL's there
function level(rs, wide = false) {
  for (let i = 0; i < 3; i++) {
    const V = own(rs);
    rs = rs.map(r => ((r.low || r.tight) && (wide || !same(V, r.w)) ? alone(r) : r.short && !r.leaf && !atLeast(V, r.w) ? widen(r, r.w) : r));
  }
  return rs;
}
const vecWidth = rs => { const v = rs.filter(r => !r.int); return v.length ? larger(v.map(r => r.w)) : W32; };
const text = (o, a, b) => ({ c: `${wrap(a, PREC[o])} ${o} ${wrap(b, PREC[o] + 1)}`, p: PREC[o] });

// operands of a result of w bits of which only the low ones count (+, -, a logical operator, a ?:'s two values)
function ring(rs, w) {
  const narrow = r => !atLeast(r.w, w);
  for (let i = 0; i < 2; i++) {
    const V = own(rs);
    rs = rs.map(r => (r.low && narrow(r) || r.tight && !(same(V, w) && same(r.w, w)) ? alone(r) : r));
  }
  const V = own(rs);
  // the operands Verilog extends, or that hold one: of the context's sign
  const ext = r => r.frag || !atLeast(r.V, r.int ? V : w) && (!r.short || mixed && r.int && hasSign(r));
  const S = rs.every(r => r.S);
  if (rs.some(r => ext(r) && (r.int ? hasSign(r) && !S : r.s === true && !S))) rs = rs.map(signed);
  else if (rs.some(r => ext(r) && !r.int && r.s === false && r.S)) rs = rs.map(r => (r.int ? r : unsigned(r)));
  return rs;
}
const ringInfo = (rs, w, more) => {
  const V = own(rs), vec = rs.filter(r => !r.int), int = !vec.length, S = rs.every(r => r.S);
  const known = V.n != null && w.n != null;
  const short = known ? V.n < w.n : !same(V, w) && rs.some(r => r.short);
  return { w, V, S, s: int ? !rs.every(r => r.nn) : vec.some(r => r.s === true) ? true : vec.some(r => r.s === false) ? false : null, int, nn: int && rs.every(r => r.nn),
    tight: rs.some(r => r.tight), short, leaf: false, deep: rs.some(r => r.deep), frag: rs.some(r => r.frag) || S && rs.some(r => !atLeast(r.V, w)), inner: mixed && rs.some(hasSign), ...more };
};

// an integer's low w bits, read as signed (s), or not: then one never negative
function lowBits(i, w, s, { lo, hi }) {
  if (lo === hi && w.n != null) {
    const m = 2 ** w.n, u = ((lo % m) + m) % m, k = s && u >= m / 2 ? u - m : u;
    return intLeaf({ c: String(k), p: k < 0 ? UNARY : ATOM, t: 'int' }, { nn: k >= 0 });
  }
  if (w.n != null) return convertOf(i, w, s);
  if (!w.c) return cannot('a vector of a width not known compared with an integer');
  if (!s) return leaf({ c: `(${wrap(alone(i), PREC['&'])} & {${w.c}{1'b1}})`, p: ATOM, t: 'vec' }, w, false, { V: { n: null, c: null } });
  const x = lo === hi ? `${lo < 0 ? '-' : ''}32'd${Math.abs(lo)}` : castTo(alone(i), W32).c;
  const all = `{{${w.c}{${lo >= 0 ? "1'b0" : hi < 0 ? "1'b1" : `(${wrap(signed(i), PREC['<'] + 1)} < 0)`}}}, ${x}} << 32`;
  return leaf({ c: `$signed(${all}) >>> 32`, p: PREC['>>>'], t: 'vec' }, w, true, { V: { n: null, c: null }, frag: true });
}
/**
 * The operands [v, i] of a comparison of a vector with an integer, by std_logic_arith, std_logic_unsigned or std_logic_signed
 * (#11274), as the elaborator's cutInteger has them: the integer cut to the vector's width, one bit more beside an unsigned;
 * of an unsigned, both as signed if the integer may be negative. span: the integer's least and greatest values, { lo, hi };
 * turn: it is a constant, or a loop's variable, whose own value says if it is negative. What fits stays as it is.
 */
export function cutInteger(v, i, { lo, hi, turn = false }) {
  if (!v.w || !i.w || v.int) return [v, i];
  const own = v.s === true, w = own ? v.w : oneMore(v.w), s = own || lo < 0;
  const top = 2 ** ((w.n ?? (own ? 1 : 2)) - (s ? 1 : 0)), fits = lo >= (s ? -top : 0) && hi < top;
  if (fits) return [s && !own ? signedMore(v) : v, i];
  if (!own && lo < 0 && hi >= top && turn) {
    // (32'(i): in a concatenation, which takes no unsized parameter)
    const [a, b] = [lowBits(w.n != null && w.n !== 32 ? i : castTo(alone(i), W32), w, false, { lo: 0, hi }), lowBits(i, w, true, { lo, hi: -1 })];
    return [signedMore(v), leaf({ c: `(${wrap(signed(i), PREC['>='] + 1)} >= 0 ? $signed({1'b0, ${a.c}}) : ${b.c})`, p: ATOM, t: 'vec' }, oneMore(w), true, { V: w.n != null ? oneMore(w) : { n: null, c: null } })];
  }
  return [s && !own ? signedMore(v) : v, lowBits(i, w, s, { lo, hi })];
}
/** The integer i of a product with the vector v, as numeric_std's * takes it: cut to v's width where it may not fit it (#11313). */
export function factorOf(v, i, { lo, hi }) {
  if (!v.w || !i.w || v.int || !i.int) return i;
  const s = v.s === true, top = 2 ** ((v.w.n ?? Math.max(1, more(v.w, bits(0)).least ?? 1)) - (s ? 1 : 0));
  if (!s || i.nn) lo = Math.max(lo, 0);
  return lo >= (s ? -top : 0) && hi < top ? i : lowBits(i, v.w, s, { lo, hi });
}
/** a o b, of numbers, their logical operators and shifts included; t: the result's kind. */
export function binaryOf(o, a, b, t) {
  if (a.inner || b.inner) sure(a.w, b.w);
  if (!a.w || !b.w) return { ...text(o, a, b), t };
  if (['==', '!=', '<', '<=', '>', '>='].includes(o)) {
    let rs = level([a, b]);
    const eq = /^[!=]=$/.test(o);
    // (equal or not: integers' signs count only where Verilog extends one that may be negative)
    if (eq && rs.every(r => r.int) && rs.every(r => r.nn && !r.inner || r.V.n >= 32 && !r.frag)) { const r = text(o, ...rs); return boolLeaf(r.c, r.p); }
    // (-1 and 3 of 2 bits are both 11, #12233)
    if (!eq || !same(rs[0].V, rs[1].V) || rs.some(r => r.frag) || mixed && rs.some(hasSign) && !rs.every(r => r.S)) rs = level(signs(rs));
    const r = text(o, ...rs);
    return boolLeaf(r.c, r.p);
  }
  if (o === '&&' || o === '||') { const r = text(o, a, b); return boolLeaf(r.c, r.p); }
  if (['<<', '>>', '<<<', '>>>'].includes(o)) return shift(o, a, b, t);
  if (o === '/' || o === '%') return quotient(o, a, b, t);
  if (o === '*') return product(a, b, t);
  if (o === '**') return { ...text(o, selfOf(a), selfOf(b)), t, ...ringInfo([a, b], vecWidth([a, b]), { nn: a.nn }) };
  const w = vecWidth([a, b]);
  const rs = ring([a, b], w), info = ringInfo(rs, w);
  const logic = o === '&' || o === '|' || o === '^';
  return { ...text(o, ...rs), t, ...info, low: logic ? (o === '&' && info.s !== true && !info.S ? rs.every(r => r.low || r.S) : rs.some(r => r.low)) : !info.int, nn: info.nn && (o !== '-' || lessThan(b, a)), min: o === '-' && lessThan(b, a) ? a.min - Number(b.c) : null, s: info.int && o === '-' ? !(info.nn && lessThan(b, a)) : info.s,
    wide: n => binaryOf(o, widen(rs[0], n), rs[1], t), sign: () => binaryOf(o, signed(rs[0]), signed(rs[1]), t) };
}
// an integer literal no more than what the other is at least (N - 1, N a positive)
const lessThan = (k, x) => k.t === 'int' && /^\d+$/.test(k.c) && x.min >= Number(k.c);
function product(a, b, t) {
  const int = a.int && b.int;
  // (an integer beside a vector: of the vector's length)
  const len = (x, y) => (x.int && !int ? y.w : x.w);
  const [wa, wb] = [len(a, b), len(b, a)];
  const w = int ? W32 : wa.n != null && wb.n != null ? bits(wa.n + wb.n) : { n: null, c: wa.c && wb.c ? `${parens(wa.c)}+${parens(wb.c)}` : null };
  let rs = [a, b].map(alone);
  if (!int || rs.some(r => !r.S) && rs.some(hasSign)) rs = signs(rs);
  const V = own(rs), info = ringInfo(rs, w);
  return { ...text('*', ...rs), t, ...info, low: false, tight: false, short: !atLeast(V, w), frag: int ? info.frag : info.S, wide: n => product(widen(rs[0], n), rs[1], t), sign: () => product(signed(rs[0]), signed(rs[1]), t) };
}
function quotient(o, a, b, t) {
  const int = a.int && b.int, w = int ? W32 : o === '%' && !b.int ? b.w : a.int ? b.w : a.w;
  let rs = level(signs(level([a, b])));
  // (the least number by -1, -32 / -1 of 6 bits: one bit more, #12233)
  const n = own(rs).n;
  if (mixed && int && o === '/' && n < 32 && hasSign(rs[0]) && !/^-?\d+$/.test(a.c) && !b.nn && (!/^-\d+$/.test(b.c) || b.c === '-1')) rs = level([widen(rs[0], bits(n + 1)), rs[1]]);
  let V = own(rs);
  // (a carry left in an operand: right in this width only, which then has to be the result's)
  if (rs.some(r => r.low || r.tight) && !same(V, w)) rs = level(rs, true);
  V = own(rs);
  const info = ringInfo(rs, w), neg = info.S && !info.nn;
  return { ...text(o, ...rs), t, ...info, low: !int && neg && o === '/' && !b.nn, tight: rs.some(r => r.low || r.tight), short: rs.some(r => r.short && !atLeast(V, r.w)), deep: true, frag: mixed && int ? info.S && info.inner : neg,
    ...(int ? { w: atLeast(V, W32) ? W32 : V } : {}), wide: n => quotient(o, widen(rs[0], n), rs[1], t), sign: null };
}
/** VHDL's mod: of the divisor's sign (Verilog's % is rem, of the dividend's); by: the divisor when it is a constant. */
export function modOf(a, b, t, by) {
  const r = binaryOf('%', a, b, t);
  if (!a.w || !b.w || (a.int && b.int ? a.nn && b.nn : ![a, b].some(x => !x.int && x.s === true))) return r;
  const zero = intLeaf({ c: '0', p: ATOM, t: 'int' }, { nn: true });
  // (r + by fits an integer's 32 bits)
  if (by > 0 && by <= 2 ** 30) return { ...binaryOf('%', { ...binaryOf('+', r, b, t), low: false, tight: false, short: false, w: W32 }, b, t), w: r.w };
  const other = binaryOf('!=', { ...binaryOf('<', a, zero), p: 0 }, { ...binaryOf('<', b, zero), p: 0 }, 'bool');
  const x = condOf(binaryOf('&&', binaryOf('!=', r, zero, 'bool'), other, 'bool'), binaryOf('+', r, b, t), r);
  return x;
}
/**
 * r, VHDL's / or mod (o) of a and b, a vector and an integer that may not fit it (#11206): numeric_std divides at the wider
 * width and resizes the result to the vector's, a signed one's sign kept; k: the integer when it is a constant. A quotient
 * of the integer and a signed vector's mod are the ones that may not fit; a vector divided by an integer that does not
 * fit it is 0, in 4 bits -8 / 8 too, and -8 / -1, -16 / -1 and the further powers are -8 (the package's).
 */
export function byInteger(o, r, a, b, k) {
  const v = a.int ? b : a, i = a.int ? a : b, w = v.w?.n, s = v.s === true;
  if (v.int || !i.int || !v.w || !i.w || o === 'rem') return r;
  if (w == null) return byIntegerGeneric(o, r, a, b, k);
  const least = 2 ** (w - 1), fits = k == null ? atLeast(v.w, i.V) && (s || i.nn) && !(s && i.nn && !i.S && i.V.n === w) : s ? k >= -least && k < least : k < 2 ** w;
  if (fits || (o === 'mod' && (!s || a.int))) return r;
  if (!s) return a.int ? { ...r, low: true } : r;
  const num = x => intLeaf({ c: `${x}`, p: x < 0 ? UNARY : ATOM, t: 'int' }, { nn: x >= 0 }), lit = x => leaf({ c: x ? `-${w}'sd${-x}` : `${w}'sd0`, p: x ? UNARY : ATOM, t: 'vec' }, v.w, true);
  if (o === '/' && v === a) return k != null ? lit(0) : i.V.n > w || i.nn ? condOf(binaryOf('==', i, num(least), 'bool'), lit(0), r) : r;
  const cut = resizeOf({ ...r, w: bits(Math.max(w, i.V.n ?? 32)), int: false, s: true, low: false, short: false }, v.w, false);
  if (o !== '/' || i.nn || (k != null && !(k < 0 && Number.isInteger(Math.log2(-k))))) return cut;
  const and = (x, y) => binaryOf('&&', x, y, 'bool'), neg = unaryOf('-', i), ends = binaryOf('==', v, num(-1), 'bool');
  return condOf(k != null ? ends : and(and(ends, binaryOf('<=', i, num(-least), 'bool')), binaryOf('==', binaryOf('&', i, neg, 'int'), neg, 'bool')), lit(-least), cut);
}
// byInteger where the vector's width is a generic's (#11223): whether the integer fits is not known here, so the text says it for
// every width.
function byIntegerGeneric(o, r, a, b, k) {
  const v = a.int ? b : a, i = a.int ? a : b, W = v.w.c, vecFirst = v === a;
  if (v.s !== true) return !vecFirst && o === '/' ? { ...r, low: true } : r;
  // (what always fits: an integer mod the vector, which is less than it; 0 and -1, which one bit holds)
  if (o === 'mod' ? !vecFirst : vecFirst && k <= 0 && k != null) return r;
  // (a power of two is the one constant that a vector of some width, -8 of 4 bits, holds only the opposite of)
  const power = x => Number.isInteger(Math.log2(x));
  if (o === '/' && vecFirst && k != null && (!power(k) || more(v.w, bits(Math.log2(k) + 1)).least > 0)) return r;
  if (!W) return cannot('a vector of a width not known divided by an integer, or an integer by it,');
  const V = { n: null, c: null, of: [v.w] }, value = c => leaf({ c, p: ATOM, t: 'vec' }, v.w, true, { V }), num = x => intLeaf({ c: `${x}`, p: x < 0 ? UNARY : ATOM, t: 'int' }, { nn: x >= 0 });
  const width = intLeaf({ c: W.replace(/^\((\w+)\)$/, '$1'), p: /^\(?\w+\)?$/.test(W) ? ATOM : 0, t: 'int' }, { nn: true });
  const choose = (c, x, y) => value(`$signed(${condOf(c, x, y).c})`);
  if (o === '/' && vecFirst) {
    const fit = k != null ? binaryOf('==', width, num(Math.log2(k) + 1), 'bool') : binaryOf('==', i, intLeaf({ c: `$signed({2'b01, ${zerosOf(v.w)}})`, p: ATOM, t: 'int' }, { V }), 'bool');
    return i.nn || k == null || k > 0 ? { ...condOf(fit, value('0'), r), t: 'vec' } : r;
  }
  const cut = signAndLow({ ...r, nn: o === 'mod' && i.nn }, v.w);
  // (-8 / -1 of 4 bits or fewer: the least value again, not 8 cut)
  if (o !== '/' || i.nn || (k != null && !(k < 0 && power(-k)))) return cut;
  const and = (x, y) => binaryOf('&&', x, y, 'bool'), neg = unaryOf('-', i), ends = binaryOf('==', v, num(-1), 'bool');
  const past = k != null ? binaryOf('<=', width, num(Math.log2(-k) + 1), 'bool') : and(binaryOf('<=', i, intLeaf({ c: least(v.w), p: ATOM, t: 'int' }, { V }), 'bool'), binaryOf('==', binaryOf('&', i, neg, 'int'), neg, 'bool'));
  return choose(and(ends, past), value(least(v.w)), cut);
}
function shift(o, x, k, t) {
  const by = selfOf(k), right = o[0] === '>';
  if (o === '>>>') x = signed(x);
  if (right) {
    // (zeros shifted into a signed value: at its own width only)
    const tight = o === '>>' && (x.S || x.s === true);
    if (!same(x.V, x.w) && (tight || x.low)) {
      x = x.short && !x.leaf ? widen(x, x.w) : alone(x);
      if (!same(x.V, x.w) && (tight || x.low)) x = castTo(x, x.w);   // (a generic's width: widened past it, #11217)
    }
    return { ...text(o, x, by), t, w: x.w, V: x.V, s: x.s, S: x.S, int: x.int, nn: x.nn, low: false, tight: tight || x.low || x.tight, short: x.short, leaf: false, deep: true,
      frag: x.S || x.frag, inner: mixed && hasSign(x), wide: n => shift(o, alone(widen(x, n)), k, t) };
  }
  return { ...text(o, x, by), t, w: x.w, V: x.V, s: x.s, S: x.S, int: x.int, nn: x.nn, low: true, tight: x.tight, short: x.short, leaf: false, deep: x.deep, frag: x.frag, inner: mixed && hasSign(x), wide: n => shift(o, widen(x, n), k, t), sign: () => shift(o, signed(x), k, t) };
}
/** ~a or -a. */
export function unaryOf(o, a) {
  // (-(-a), ~(~a): the operand is a primary, IEEE 1364-2005 A.8.3, #11198)
  const r = { c: `${o}${wrap(a, ATOM)}`, p: UNARY, t: a.t };
  return a.w ? { ...a, ...r, low: !a.int, nn: false, min: null, ...(a.int ? { w: W32, short: !atLeast(a.V, W32) } : {}), s: a.int ? true : a.s, leaf: false, wide: n => unaryOf(o, widen(a, n)), sign: () => unaryOf(o, signed(a)) } : r;
}
/** c ? a : b */
export function condOf(c, a, b) {
  const join = (x, y) => ({ c: `${wrap(c, 1)} ? ${wrap(x, 1)} : ${wrap(y, 0)}`, p: 0, t: x.t });
  if (a.inner || b.inner) sure(a.w, b.w);
  if (!a.w || !b.w) return join(a, b);
  const w = a.int !== b.int || !a.int ? vecWidth([a, b]) : W32;
  const rs = ring([a, b], w);
  return { ...join(...rs), ...ringInfo(rs, w), low: rs.some(r => r.low), wide: n => condOf(c, widen(rs[0], n), rs[1]), sign: () => condOf(c, signed(rs[0]), signed(rs[1])) };
}
export const absOf = a => {
  const zero = intLeaf({ c: '0', p: ATOM, t: 'int' }, { nn: true });
  const x = a.w ? signed(a) : a;
  const r = condOf(binaryOf('<', x, zero, 'bool'), unaryOf('-', x), x);
  return { ...r, t: a.t, ...(r.w ? { nn: a.int, low: !a.int } : {}) };   // (nn, and inner: a's sign is read in it)
};
/** Given to a target of the width T (null: not known): its value there. */
export function givenTo(r, T, int = false) {
  if (r.inner) sure(T);
  if (!r.w || !T) return r;
  if ((r.low || r.tight) && !atLeast(r.w, T)) r = alone(r);
  else if (r.short && !r.leaf && !atLeast(T, r.w) && (r.deep || !r.int)) r = widen(r, r.w);
  // (a signed number in it, which the target would extend with zeros, #12233)
  if (r.int && r.inner && !r.S && !atLeast(r.V, T)) r = signed(r);
  // extended to the target: by its own sign
  if ((r.int || int) && !atLeast(r.V, T) && !r.short && r.s != null && r.s !== r.S) r = r.s ? signed(r) : r.int && r.nn && !r.frag && !r.S ? r : unsigned(r);
  return r;
}
/**
 * numeric_std's resize of x to the width w: narrower, its low bits (a signed one's sign kept); wider, zeros or its sign
 * on its left. name: x is a name, that can be sliced.
 */
export function resizeOf(x, w, name) {
  sure(w);
  if (same(x.w, w)) return x;
  const from = x.w, s = x.s === true, vec = (c, S) => leaf({ c, p: ATOM, t: 'vec' }, w, x.s, { S });
  if (from.n == null || w.n == null) {
    // (a signed one that may be made narrower: the sign is not in the low bits, #11217)
    if (s && !atLeast(w, from)) return w.n != null || w.c ? signAndLow(signed(alone(x)), w) : cannot('a signed operation of a width that is a generic\'s, read at another width,');
    const y = s ? signed(alone(x)) : x.s === false ? unsigned(alone(x)) : alone(x), up = atLeast(w, from);
    return { ...y, w, s: x.s, tight: false, leaf: up, low: !up, short: up, frag: y.S, wide: null };
  }
  if (w.n < from.n) {
    const cut = n => (name ? `${x.c}[${n - 1}:0]` : cutTo(x.short && x.deep ? widen(x, x.w) : x.short && x.V.n < n ? widen(x, bits(n)) : x, n, x.S));
    if (!s) return vec(cut(w.n), !name && x.S);
    const sign = name ? `${x.c}[${from.n - 1}]` : binaryOf('<', x, intLeaf({ c: '0', p: ATOM, t: 'int' }, { nn: true }), 'bool').c;
    return vec(w.n === 1 ? sign : `{${sign}, ${cut(w.n - 1)}}`, false);
  }
  const k = w.n - from.n, y = sizedOf(x), fill = b => (k === 1 ? b : `{${k}{${b}}}`);
  if (!s) return vec(`{${fill("1'b0")}, ${y.c}}`, false);
  if (name) return vec(`{${fill(`${x.c}[${from.n - 1}]`)}, ${x.c}}`, false);
  // (an operation computed at its own width first: at the wider one its carry would be kept, #11197)
  return vec(cutTo(signed(y), w.n, true), true);
}
/** An integer x given w bits (to_unsigned, to_signed: s), its low bits or its value extended. */
export function convertOf(x, w, s) {
  sure(w);
  const as = r => ({ ...r, t: 'vec', int: false, nn: false, min: null, s });
  if (x.int && x.inner && !x.S && !atLeast(x.V, w)) x = signed(x);
  if (x.w.n != null && x.w.n < w.n) x = alone(x);
  else if (x.short) x = x.deep ? widen(x, x.w) : x.V.n < w.n ? widen(x, w) : x;
  if (!same(x.V, w)) {
    // (extended: by its own sign)
    if (!atLeast(x.V, w) && !!x.s !== x.S && !(x.nn && !x.S)) x = x.s ? signed(x) : unsigned(x);
    x = castTo(x, w);
  }
  const y = as({ ...x, w, V: w, low: false, tight: false, short: false, leaf: false });
  return s ? leaf({ c: `$signed(${x.c})`, p: ATOM, t: 'vec' }, w, true) : y.p === ATOM ? y : { ...y, tight: true };
}
