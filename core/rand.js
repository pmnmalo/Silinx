// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Constrained-random values (#8689, the verification roadmap's phase 2, #8659): a seeded generator and the randomizer
// of a set of variables under constraints, with SystemVerilog's meaning (IEEE 1800 §18: rand and randc variables,
// constraints, dist, solve … before), so that #8664's randomize() and constraint blocks run on it. The constraints
// are an expression tree (core/rand-expr.js), parsed from SystemVerilog's syntax (core/rand-parse.js), solved by
// core/rand-solve.js. The same seed gives the same values: a failure replays.
//
//   const r = randomizer({ vars: [{ name: 'a', width: 8 }, { name: 'b', width: 8 }], constraints: 'b != 0; a < b;', seed: 7 });
//   r.next()   // Map { 'a' => 3n, 'b' => 41n }
import { parseConstraints } from './rand-parse.js';
import { solver } from './rand-solve.js';

// a 32-bit hash of a stream's name (FNV-1a), mixed into the seed
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}

/**
 * A seeded generator, xoshiro128** (its state from splitmix32 of the seed and the stream's name: each stream its own
 * sequence, so that a change to one variable's constraints does not reshuffle the others').
 *   word(): 32 random bits; below(n): a uniform BigInt in [0, n) (n a BigInt > 0); pick(weights): an index, by weight.
 */
export function rng(seed, stream = '') {
  let z = ((seed >>> 0) ^ hash(String(stream))) >>> 0;
  const mix = () => {   // splitmix32
    z = (z + 0x9e3779b9) >>> 0;
    let t = z ^ (z >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); t ^= t >>> 15;
    return t >>> 0;
  };
  const s = [mix(), mix(), mix(), mix()];
  if (!(s[0] | s[1] | s[2] | s[3])) s[0] = 1;
  const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0;
  const word = () => {
    const r = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0, t = (s[1] << 9) >>> 0;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11);
    s[0] >>>= 0; s[1] >>>= 0; s[2] >>>= 0;
    return r;
  };
  // (uniform below n: as many words as n needs, the bits above n's masked, a value at or above n drawn again)
  const below = (n) => {
    if (n <= 1n) return 0n;
    const bits = (n - 1n).toString(2).length, mask = (1n << BigInt(bits)) - 1n;
    for (;;) {
      let v = 0n;
      for (let b = 0; b < bits; b += 32) v = (v << 32n) | BigInt(word());
      v &= mask;
      if (v < n) return v;
    }
  };
  // (an index of `weights` (numbers or BigInts, ≥ 0, one > 0), each as likely as its weight)
  const pick = (weights) => {
    let total = 0n;
    for (const w of weights) total += BigInt(w);
    let r = below(total);
    for (let i = 0; i < weights.length; i++) { r -= BigInt(weights[i]); if (r < 0n) return i; }
    return weights.length - 1;
  };
  return { word, below, pick };
}

/** A variable's values: [min, max] of its width, signed or not (BigInts). */
export function domainOf({ width, signed = false }) {
  const w = BigInt(width);
  return signed ? [-(1n << (w - 1n)), (1n << (w - 1n)) - 1n] : [0n, (1n << w) - 1n];
}

/**
 * The randomizer of `vars` ([{ name, width, signed?, cyclic? }]: cyclic, SystemVerilog's randc: every value once before
 * any repeats) under `constraints` (SystemVerilog's syntax, a string; or the parsed tree), from `seed` (32 bits).
 *   next(): a Map of the variables' values (BigInts), every constraint met; solved: 'exact' (uniform over the solutions)
 *   or 'search' (above the enumeration's size: near uniform). Throws an Error on constraints that cannot be met, its
 *   message naming them.
 */
export function randomizer({ vars, constraints = [], seed = 1 }) {
  const tree = typeof constraints === 'string' ? parseConstraints(constraints) : constraints;
  const s = solver(vars.map(v => ({ ...v, domain: domainOf(v) })), tree, (stream) => rng(seed, stream));
  return { next: () => s.next(), get solved() { return s.solved; } };
}
