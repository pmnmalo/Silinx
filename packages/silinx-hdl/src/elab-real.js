// A Verilog real given to what holds bits (#11973): rounded to an integer, halves away from zero, which is then cut to the width of what
// takes it (IEEE 1364-2005, 4.8.2); and $realtobits and $bitstoreal, a real's own 64 bits (17.8).
import { REAL, ctxSize, fold, vecT } from './elaborate.js';

const holdsBits = t => t?.kind === 'logic' || t?.kind === 'int' || t?.kind === 'enum';

/** The Verilog value n as what has the type t takes it. */
const realGiven = (n, t) => (n?.t?.kind === 'real' && holdsBits(t) && t.w > 0
  ? fold({ k: 'conv', a: n, ext: true, rtoi: true, round: true, t: t.kind === 'int' ? t : vecT(t.w, !!t.s) }) : n);

/** The same, sized by t (ctxSize) when it is none. */
export function sizedFor(n, t, w = t.w) {
  const r = realGiven(n, t);
  if (r === n) ctxSize(n, w);
  return r;
}

/** $realtobits(a) and $bitstoreal(a). */
export const realBits = (name, a) => (name === '$realtobits'
  ? fold({ k: 'conv', a: a.t.kind === 'real' ? a : fold({ k: 'conv', a, ext: !!a.t.s, t: REAL }), ext: false, raw: true, t: vecT(64) })
  : fold({ k: 'conv', a: realGiven(a, vecT(64)), ext: false, raw: true, t: REAL }));
