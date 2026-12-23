// Silinx (#9888): HDL to C, the values of more than 64 bits (of core/hdl-c-expr.js): the C holds the low 64 bits of
// each, which is enough where no bit from 64 on is read ({4{p}} cut to 26 bits, the low bits of a product); a value one
// of whose bits from 64 on is read is refused, as a signal of more than 64 bits is. Isomorphic ES module.
import { bitpos } from './interp.js';
import * as V from './values.js';

const CMP = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']);
// (the operators whose low bits come from their operands' low bits alone)
const LOW = new Set(['+', '-', '*', '&', '|', '^', '~^', 'xnor', 'nand', 'nor']);

/** reads(n, need): refuses the value `n` when its `need` low bits (all of them by default) cannot be computed on the 64
 *  that the C holds. W: a node's width; psLo: a part select's lowest bit. */
export function wideReads({ W, psLo, fail }) {
  const width = (n) => (n.t || n.sig || n.val || n.k === 'cat' ? W(n) || 0 : 0);
  function reads(n, need = Infinity) {
    if (!n?.k) return;
    const w = width(n), low = Math.min(need, w);
    if (low > 64) fail(`a value of ${w} bits: a C model's values have at most 64`, n);
    /** A part of the base: its low bits from lo. */
    const part = (lo, pw) => reads(n.base, Math.max(0, lo) + Math.min(low, pw));
    switch (n.k) {
      case 'cat': case 'repl': {
        // (a part from bit 64 on is left out; of the one across it, the bits below)
        let off = 0;
        for (const p of n.k === 'repl' ? [n.a] : [...n.parts].reverse()) { if (off < 64) reads(p, 64 - off); off += p.t.w; }
        return;
      }
      case 'bit':
        if (n.index.k === 'c') { const p = bitpos(n.base.t, V.toNum(n.index.val)); if (p >= 0 && p < width(n.base)) reads(n.base, p + 1); return; }
        reads(n.index); reads(n.base);
        return;
      case 'slice': part(n.lo, n.t.w); return;
      case 'dslice':
        if (n.left.k === 'c' && n.right.k === 'c') { part(Math.min(...[n.left, n.right].map((x) => bitpos(n.base.t, V.toNum(x.val)))), n.t.w); return; }
        reads(n.left); reads(n.right); reads(n.base);
        return;
      case 'pslice':
        if (n.start.k === 'c') { part(psLo(n.base.t, V.toNum(n.start.val), n.t.w, n.dir), n.t.w); return; }
        reads(n.start); reads(n.base);
        return;
      case 'elem': reads(n.index); return;
      case 'conv': reads(n.a, n.sres && n.t.w < width(n.a) ? Infinity : low); return;   // (numeric_std's signed resize keeps the sign bit)
      case 'cond': reads(n.c); reads(n.a, low); reads(n.b, low); return;
      case 'un': reads(n.a, n.o === '~' || n.o === '-' ? low : Infinity); return;
      case 'call': (n.args || []).forEach((a, k) => reads(a, n.fn?.params?.[k]?.t.w)); return;
      case 'bin': operator(n, w, low); return;
      default:
    }
  }
  function operator(n, w, low) {
    const { o } = n;
    if (LOW.has(o)) { reads(n.a, low); reads(n.b, low); return; }
    reads(n.b);
    if (CMP.has(o) || !['<<', '<<<', '>>', '>>>', 'rol', 'ror'].includes(o)) { reads(n.a); return; }
    if (o === 'rol' || o === 'ror') { if (w > 64) fail(`a value of ${w} bits: a C model's values have at most 64`, n); reads(n.a); return; }
    // (VHDL: an amount below 0 shifts the other way, one known at run time perhaps)
    const k = n.b.k === 'c' ? V.toNum(n.b.val) : null, left = o[0] === '<';
    if (k === null) { reads(n.a, left && !(n.vs && n.b.t.s) ? low : Infinity); return; }
    const right = n.vs && k < 0 ? (left ? -k : k) : left ? -k : k;   // (how far down its bits come)
    reads(n.a, right > 0 ? right + low : low);
  }
  return reads;
}
