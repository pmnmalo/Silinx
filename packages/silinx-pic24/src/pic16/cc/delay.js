// silinx-pic24/pic16-cc - a delay of a number of cycles, exact (#10325): one, two or three counters of a byte, each around the
// one before it, and what is left in NOPs and GOTOs to the next instruction.

// (DECFSZ 1 cycle and 2 when it skips, GOTO 2: a counter of n alone takes 3n - 1; one around it, from full, 256 times that)
const ONE = (a) => 3 * a - 1, FULL1 = ONE(256) + 3;
const TWO = (a, b) => ONE(a) + (b - 1) * FULL1 + 2, FULL2 = TWO(256, 256) + 3;
/** The cycles of a loop with counters a, b, c (those there are), their loading too. */
const cycles = ([a, b, c]) => (c ? 6 + TWO(a, b) + (c - 1) * FULL2 + 2 : b ? 4 + TWO(a, b) : 2 + ONE(a));

/** The counters of the longest loop that takes n cycles at most, or null. */
export function counters(n) {
  const best = (fixed, of) => {   // (the greatest of 1 to 256 that keeps to n)
    let lo = 0, hi = 256;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cycles(of(m)) <= n) lo = m; else hi = m - 1; }
    return lo || null;
  };
  if (n < cycles([1])) return null;
  if (n < cycles([1, 1]) || n <= cycles([256]) + 2) return [best(n, (a) => [a])];
  if (n < cycles([1, 1, 1]) || n <= cycles([256, 256]) + 2) { const b = best(n, (m) => [1, m]); return [best(n, (a) => [a, b]), b]; }
  const c = best(n, (m) => [1, 1, m]), b = best(n, (m) => [1, m, c]);
  return [best(n, (a) => [a, b, c]), b, c];
}

/** The delay's instructions, given to gen (gen.js). */
export function delayCode(gen, n, bytes) {
  const count = counters(n);
  let left = n;
  if (count) {
    left -= cycles(count);
    count.forEach((v, i) => { gen.ins('MOVLW', { k: v & 0xff }); gen.ins('MOVWF', { f: bytes[i] }); });
    const top = gen.local();
    gen.label(top);
    count.forEach((_, i) => { gen.ins('DECFSZ', { f: bytes[i], d: 'F' }); gen.ins('GOTO', { l: top }); });
  }
  for (; left >= 2; left -= 2) gen.ins('GOTO', { next: true });
  if (left) gen.ins('NOP');
}
