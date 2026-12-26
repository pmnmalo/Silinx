// Silinx HLS (#2454): a vector of floating point numbers on an AXI master read and written whole, one wide word, as a vector of
// integers is; and any vector a DATAFLOW process reads or writes there (#2455, core/c-processes.js). By its elements, each is a state of a memory of two ports, though the bus brings them all in one beat. The design is
// made both ways and the one of whole words is kept where it takes a tenth fewer cycles. An argument written in part (one element of
// a vector) stays by its elements: the word would be read first to be written back, one more access on the bus. So does a design
// with a longer path in a cycle than by its elements.
// A local array of vectors, a memory, is one of whole vectors in the same way (core/c-reshape.js's vectorWords): all of them, with
// the arguments, or none; its loops unrolled past the LUTs they would be otherwise, up to those of the design by the elements, and
// no more than half as many LUTs again in all.
// Isomorphic ES module: no DOM and no Node APIs.
//
//   withWords(plain, make, clock, limits) -> { gen, words, most, free, why }: the design to keep, its arguments (their members' names)
//                                          whole, or null, and why its local arrays are not, for want of room, if so

import { overRoom } from './c-room.js';
import { DEFAULT_CLOCK } from './c-timing.js';

/** The cycles it must save: a tenth (one of twenty is not worth a wide register). */
const GAIN = 0.9;
/** The cycles more its shortest run may take, one that accesses nothing: a pipeline's first stage (#2455). */
const ENTER = 1;
/** The LUTs it may take, of those by the elements: half as many again. */
const LARGER = 1.5;
/** In a set of words: the local arrays of vectors whole (each of them, core/c-reshape.js). */
export const LOCALS = '(locals)';

const known = (r) => r && r.min !== null && r.max !== null;
const latency = (g) => g.report?.latency;
const portsOf = (g) => JSON.stringify(g.ports.map((p) => [p.name, p.dir, p.w]));
const errors = (g) => !g.ok || g.diagnostics.some((d) => d.severity === 'error');

/** The widest word (bits): the widest bus's. */
export const WIDEST = 1024;

/** Whether a vector of w bits may be one word: as many bytes as a power of 2, so that it is where its elements are in the
 *  caller's memory (one of 3 float, 12 bytes, would take 16), and no wider than the widest bus. */
export const wholeWord = (w) => w >= 8 && w <= WIDEST && (w & (w - 1)) === 0;

// (the longest of the paths over the clock its report says, of its modules too: a loop's iteration, the multipliers' multiplexers)
const slowest = (g) => Math.max(0, ...[g, ...(g.modules || [])].flatMap((m) => [m.report?.unitsNs || 0, ...(m.report?.slowLoops || []).map((l) => l.ns)]));
const lutsOf = (g) => g.logic?.luts ?? 0;

/** Whether the loops of a design whose latency is not known (one's count is not) take a tenth fewer cycles: those of a known
 *  count together, and an iteration of one of an unknown count, none of these longer (#2454). */
function fewerInLoops(now, was) {
  const sum = (g) => (g.report?.loops || []).reduce((s, l) => {
    if (l.cycles !== null) s.known += l.cycles;
    else s.each.set(l.line, (s.each.get(l.line) || 0) + l.ii);
    return s;
  }, { known: 0, each: new Map() });
  const a = sum(now), b = sum(was), all = (s) => s.known + [...s.each.values()].reduce((x, y) => x + y, 0);
  return a.each.size === b.each.size && [...a.each].every(([k, ii]) => ii <= (b.each.get(k) ?? -1)) && all(a) <= all(b) * GAIN;
}

/** Whether the design of whole words (now) is the same outside and takes a tenth fewer cycles than by the elements (was), no
 *  path longer than the clock's and its. */
function fewerCycles(now, was, clock) {
  if (errors(now) || portsOf(now) !== portsOf(was) || slowest(now) > Math.max(clock, slowest(was))) return false;
  const a = latency(now), b = latency(was);
  if (!known(b)) return !known(a) && fewerInLoops(now, was);
  return known(a) && a.min <= b.min + ENTER && a.max <= b.max * GAIN;
}

/** The design to keep: plain, by the vectors' elements, or make(words, most)'s, the arguments of the set `words` whole, and
 *  the local arrays if LOCALS is in it; most: the LUTs up to which its loops may be unrolled however many they were (plain's).
 *  free: the options it was made with beside the caller's. limits: the device's (core/c-room.js's overRoom), over half of which local arrays stay by the elements: why, the report's. */
export function withWords(plain, make, clock = DEFAULT_CLOCK, limits = {}) {
  const none = { gen: plain, words: null, most: 0, free: {} };
  if (errors(plain) || !(plain.wholes?.length || plain.vectorLocals)) return none;
  const reads = (g, x) => !!g.memories?.find((m) => m.param === x.param || m.name === x.param || m.name === x.name)?.read;
  const args = plain.wholes || [];
  const tried = (extra, most, free = {}) => {
    let words = new Set([...args.map((x) => x.param), ...extra]), gen = make(words, most, free);
    if (errors(gen)) return none;
    // (read only to be written back: by its elements)
    const part = args.filter((x) => reads(gen, x) && !reads(plain, x));
    if (part.length) {
      words = new Set([...words].filter((p) => !part.some((x) => x.param === p)));
      if (!words.size) return none;
      gen = make(words, most, free);
    }
    return fewerCycles(gen, plain, clock) ? { gen, words, most, free } : none;
  };
  let why = null;
  if (plain.vectorLocals) {
    // (with a device, again when its loops, not unrolled past half its LUTs, take as long: unrolled, for the limits here to
    // say why not, or to take a design no larger than plain)
    const most = lutsOf(plain), has = (limits.luts ?? null) !== null, first = tried([LOCALS], most), r = first.words || !has ? first : tried([LOCALS], most, { luts: Infinity });
    if (r.words && lutsOf(r.gen) <= most * LARGER) {
      why = overRoom(r.gen, plain, limits);
      if (!why) return r;
    }
  }
  const kept = args.length && known(latency(plain)) ? tried([], 0) : none;
  return why ? { ...kept, why } : kept;
}
