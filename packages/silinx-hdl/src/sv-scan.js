// Silinx - $sscanf(str, format, var, …) (IEEE 1800-2017 21.3, #8665: UVM reads numbers from its strings with it):
// the format's conversions, %d (a decimal, its sign too), %b, %o, %h / %x, %s (a word, up to white space) and %c (a
// character), each into the next variable; white space in the format skips any; another character must be the next
// of the string. Its value: the number of variables assigned, or -1 when the string ends before the first conversion.
// $test$plusargs(s) and $value$plusargs(format, var) (IEEE 1800-2017 21.6, #9118) read the run's plusargs (the
// simulator's option `plusargs`, Simulate's Simulation Properties: ['UVM_TESTNAME=t', …], each without its +): the first
// that begins with s, or with the format's text before its %, its rest read as $sscanf reads (%s: all of it).
// Loaded with the classes (svClasses: off the start-up); its nodes { k: 'svc', op: 'sscanf' | 'plusargs' } evaluated
// by evalScan and evalPlusargs (evalSvc's).
import { ElabError, bindLvalue, vecT } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { doAssign, evalE } from './interp.js';
import { strToVal, vecText } from './interp-format.js';
import * as V from './values.js';

const INT = vecT(32, true);
const DIGITS = { __proto__: null, d: /^[+-]?[0-9_]+/, b: /^[01xzXZ_]+/, o: /^[0-7xzXZ_]+/, h: /^[0-9a-fA-FxzXZ_]+/, x: /^[0-9a-fA-FxzXZ_]+/ };
const BASE = { __proto__: null, d: 10, b: 2, o: 8, h: 16, x: 16 };

/** $sscanf's call (its arguments: expressions), bound: a node of type int. */
export function bindScan(E, args, loc) {
  if (args.length < 2) throw new ElabError('$sscanf takes a string, a format and the variables it assigns', loc);
  const [str, fmt] = args.slice(0, 2).map(a => bindExpr(E, a, null, loc));
  const outs = args.slice(2).map(a => bindLvalue(E, a, loc));
  return { k: 'svc', op: 'sscanf', str, fmt, outs, t: INT };
}

/** $test$plusargs's or $value$plusargs's call, bound: a node of type int (name: which). */
export function bindPlusargs(E, name, args, loc) {
  const value = name === '$value$plusargs';
  if (args.length !== (value ? 2 : 1)) throw new ElabError(value ? '$value$plusargs takes a format and the variable it assigns' : '$test$plusargs takes a string', loc);
  return { k: 'svc', op: 'plusargs', fmt: bindExpr(E, args[0], null, loc), outs: value ? [bindLvalue(E, args[1], loc)] : null, t: INT };
}

/** Its value when it runs: 1 when a plusarg begins with its string (its format's text before its %), the variable
 *  assigned from its rest; else 0, the variable as it was. */
export function evalPlusargs(n, ctx) {
  const f = text(evalE(n.fmt, ctx)), at = n.outs ? f.indexOf('%') : -1;
  const prefix = at < 0 ? f : f.slice(0, at);
  const arg = (ctx.sim?.opts?.plusargs || []).find(a => a.startsWith(prefix));
  if (arg == null) return V.fromInt(0, 32);
  if (n.outs && at >= 0) scan(arg.slice(prefix.length), f.slice(at), n.outs, ctx, true);
  return V.fromInt(1, 32);
}

const text = v => v.str ?? vecText(v);

/** Its value when it runs: the variables assigned, their count. */
export function evalScan(n, ctx) {
  return scan(text(evalE(n.str, ctx)), text(evalE(n.fmt, ctx)), n.outs, ctx);
}

// the string s read by the format f into the variables outs (whole: %s reads the rest, a plusarg's): their count
function scan(s, f, outs, ctx, whole = false) {
  const n = { outs };
  let i = 0, got = 0, k = 0;
  const put = (L, v) => doAssign({ target: L, value: { k: 'c', val: v, t: L.t }, nb: false }, ctx);
  const skip = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  for (let j = 0; j < f.length; j++) {
    const c = f[j];
    if (/\s/.test(c)) { skip(); continue; }
    if (c !== '%' || f[j + 1] === '%') {
      if (c === '%') j++;
      if (s[i] !== c) break;
      i++; continue;
    }
    let conv = f[++j];
    while (/[0-9]/.test(conv)) conv = f[++j];   // (a width: ignored)
    conv = conv?.toLowerCase();
    if (conv !== 'c') skip();
    if (i >= s.length) return V.fromInt(got || k ? got : -1, 32);
    const L = n.outs[k++];
    if (conv === 'c') { if (L) put(L, L.t.kind === 'str' ? { str: s[i] } : V.mk(L.t.w, BigInt(s.charCodeAt(i)))); i++; got++; continue; }
    if (conv === 's') {
      const m = whole ? s.slice(i) : /^\S+/.exec(s.slice(i))[0];
      i += m.length;
      if (L) put(L, L.t.kind === 'str' ? { str: m } : V.resize(strToVal(m), L.t.w, false));
      got++; continue;
    }
    const re = DIGITS[conv];
    if (!re) break;
    const m = re.exec(s.slice(i))?.[0];
    if (!m || !/[0-9a-fA-FxzXZ]/.test(m)) break;
    i += m.length;
    if (L) put(L, number(m.replace(/_/g, ''), BASE[conv], L.t.w ?? 32, !!L.t.s));
    got++;
  }
  return V.fromInt(got, 32);
}

// a number's digits read in base b, at w bits: an x or a z digit unknown (all its bits)
function number(d, b, w, s) {
  const neg = d[0] === '-';
  if (d[0] === '-' || d[0] === '+') d = d.slice(1);
  if (b !== 10 && /[xz]/i.test(d)) {
    const per = { 2: 1, 8: 3, 16: 4 }[b];
    let v = 0n, x = 0n;
    for (const ch of d) {
      v <<= BigInt(per); x <<= BigInt(per);
      if (/[xz]/i.test(ch)) x |= (1n << BigInt(per)) - 1n; else v |= BigInt(parseInt(ch, b));
    }
    return V.mk(w, v, x, s);
  }
  let v = [...d].reduce((a, ch) => a * BigInt(b) + BigInt(parseInt(ch, b)), 0n);
  if (neg) v = -v;
  return V.mk(w, BigInt.asUintN(w, v), 0n, s);
}
