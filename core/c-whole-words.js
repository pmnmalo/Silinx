// Silinx HLS (#2454): a vector of floating point numbers on an AXI master read and written whole, one wide word, as a vector of
// integers is; and any vector a DATAFLOW process reads or writes there (#2455, core/c-processes.js). By its elements, each is a state of a memory of two ports, though the bus brings them all in one beat. The design is
// made both ways and the one of whole words is kept where it takes a tenth fewer cycles. An argument written in part (one element of
// a vector) stays by its elements: the word would be read first to be written back, one more access on the bus. So does a design
// with a longer path in a cycle: a loop over a word's elements is not cut in stages (core/c-pipe-sched.js), a sum of float in one.
// Isomorphic ES module: no DOM and no Node APIs.
//
//   withWords(plain, make, clock) -> { gen, words }: the design to keep, and its arguments (their members' names) whole, or null

import { DEFAULT_CLOCK } from './c-timing.js';

/** The cycles it must save: a tenth (one of twenty is not worth a wide register). */
const GAIN = 0.9;
/** The cycles more its shortest run may take, one that accesses nothing: a pipeline's first stage (#2455). */
const ENTER = 1;

const known = (r) => r && r.min !== null && r.max !== null;
const latency = (g) => g.report?.latency;
const portsOf = (g) => JSON.stringify(g.ports.map((p) => [p.name, p.dir, p.w]));
const errors = (g) => !g.ok || g.diagnostics.some((d) => d.severity === 'error');

/** Whether a vector of w bits may be one word: as many bytes as a power of 2, so that it is where its elements are in the
 *  caller's memory (one of 3 float, 12 bytes, would take 16), and no wider than the widest bus. */
export const wholeWord = (w) => w >= 8 && w <= 1024 && (w & (w - 1)) === 0;

// (the longest of the paths over the clock its report says, of its modules too: a loop's iteration, the multipliers' multiplexers)
const slowest = (g) => Math.max(0, ...[g, ...(g.modules || [])].flatMap((m) => [m.report?.unitsNs || 0, ...(m.report?.slowLoops || []).map((l) => l.ns)]));

/** Whether the design of whole words (now) is the same outside and takes a tenth fewer cycles than by the elements (was), no
 *  path longer than the clock's and its. */
function fewerCycles(now, was, clock) {
  if (errors(now) || portsOf(now) !== portsOf(was)) return false;
  const a = latency(now), b = latency(was);
  return known(a) && known(b) && a.min <= b.min + ENTER && a.max <= b.max * GAIN && slowest(now) <= Math.max(clock, slowest(was));
}

/** The design to keep: plain, by the vectors' elements, or make(words)'s, the arguments of the set `words` whole. */
export function withWords(plain, make, clock = DEFAULT_CLOCK) {
  const none = { gen: plain, words: null };
  if (errors(plain) || !plain.wholes?.length || !known(latency(plain))) return none;
  const reads = (g, x) => !!g.memories?.find((m) => m.param === x.param || m.name === x.param || m.name === x.name)?.read;
  let words = new Set(plain.wholes.map((x) => x.param)), gen = make(words);
  if (errors(gen)) return none;
  // (read only to be written back: by its elements)
  const part = plain.wholes.filter((x) => reads(gen, x) && !reads(plain, x));
  if (part.length) {
    words = new Set([...words].filter((p) => !part.some((x) => x.param === p)));
    if (!words.size) return none;
    gen = make(words);
  }
  return fewerCycles(gen, plain, clock) ? { gen, words } : none;
}
