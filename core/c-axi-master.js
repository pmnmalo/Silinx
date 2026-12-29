// Silinx HLS (#1893, #2276): #pragma HLS INTERFACE m_axi, Vitis HLS's AXI4 master (m_axi_<bundle>_*), on core/c-axi-rtl.js.
// The function's memory ports (ap_memory's) are served over the bundle's bus in bursts, as Vitis HLS makes them, the bus's
// reads and writes at the same time (#2613). A read port has a window of consecutive beats (a ring of
// max_read_burst_length, 16 by default): a read in it is served at once, as a memory's; one that misses fetches a burst
// from its element on, within its array and its 4 KB page; when the reads come within half a window of the last beat asked,
// the next half is asked ahead, the beats behind given up. A write port has a ring of its own (max_write_burst_length beats): a
// write that follows is taken at once, half a ring written out as a burst while the next ones come, the rest when a write
// does not follow, when a read needs it and when the function is done (ap_done waits for it).
// What keeps the C's order: a read's burst is not asked while a write of its beats waits or is on its way (its response not
// come); a write is not taken in a beat asked and not come yet, nor while a read misses; one taken updates the windows that
// hold its beat. While an access is not served ap_ce is 0 and the module waits; the value read reaches _q0 as a memory's
// would, the cycle after. A word's bytes on their lanes of the bus. A bus with nothing to do at once: oneAtATime, below. Isomorphic ES module: no DOM and no Node APIs.
//
//   masterPorts(bundle, w) -> the ports, in Vitis HLS's names and widths
//   masterBus(rtl, bundle, w, clients, ceNet, { done, rlen, wlen }) -> { ok: "no access waits", flushed: "no write
//     waits to go out" }; each client { name, w, bytes, off, stride, steps (a struct's member: as C lays it out, core/c-axi.js's layoutOf),
//     n (its elements, or null), base (the node of its address), ce, we, addr, d, read, written }; done: the module's
//     ap_done (its writes then written out, its read buffers emptied), or null (each write out at once)

const P = (b, n, dir, w) => ({ name: `m_axi_${b}_${n}`, dir, w });
const log2 = (n) => Math.log2(n);
export const BURST = 16;   // (Vitis HLS's max_read_burst_length and max_write_burst_length)

export function masterPorts(b, w) {
  const bytes = w / 8;
  const ch = (x) => [P(b, `${x}VALID`, 'out', 1), P(b, `${x}READY`, 'in', 1), P(b, `${x}ADDR`, 'out', 64), P(b, `${x}ID`, 'out', 1), P(b, `${x}LEN`, 'out', 8), P(b, `${x}SIZE`, 'out', 3), P(b, `${x}BURST`, 'out', 2), P(b, `${x}LOCK`, 'out', 2),
    P(b, `${x}CACHE`, 'out', 4), P(b, `${x}PROT`, 'out', 3), P(b, `${x}QOS`, 'out', 4), P(b, `${x}REGION`, 'out', 4), P(b, `${x}USER`, 'out', 1)];
  return [...ch('AW'), P(b, 'WVALID', 'out', 1), P(b, 'WREADY', 'in', 1), P(b, 'WDATA', 'out', w), P(b, 'WSTRB', 'out', bytes), P(b, 'WLAST', 'out', 1), P(b, 'WID', 'out', 1), P(b, 'WUSER', 'out', 1),
    ...ch('AR'), P(b, 'RVALID', 'in', 1), P(b, 'RREADY', 'out', 1), P(b, 'RDATA', 'in', w), P(b, 'RLAST', 'in', 1), P(b, 'RID', 'in', 1), P(b, 'RUSER', 'in', 1), P(b, 'RRESP', 'in', 2),
    P(b, 'BVALID', 'in', 1), P(b, 'BREADY', 'out', 1), P(b, 'BRESP', 'in', 2), P(b, 'BID', 'in', 1), P(b, 'BUSER', 'in', 1)];
}

/** A bus's width: at least 32 bits, a word's rounded up to a power of 2 bytes, or max_widen_bitwidth= if more. */
export const busWidth = (words, widen = 0) => {
  let w = 32;
  while (w < Math.max(...words, 1)) w *= 2;
  return Math.max(w, widen);
};
export const wordBytes = (w) => { let b = 1; while (b * 8 < w) b *= 2; return b; };

const pow2 = (n) => { let k = 1; while (k < n) k *= 2; return k; };
const OUT = 4;   // (the writes' bursts whose response has not come, at most)
const LONG = 448;   // (the beats sent and counted, at most, before their responses are all waited for)

/** The place of an array's element i: its bytes from the array's address. */
const placeOf = (c, i) => { let p = (c.off ?? 0) + i * (c.stride ?? c.bytes), s = c.stride ?? c.bytes, q = i; for (const x of c.steps ?? []) { q = Math.floor(q / x.n); p += q * (x.stride - x.n * s); s = x.stride; } return p; };
const lastByte = (c) => placeOf(c, c.n - 1) + c.bytes - 1;

const times = (r, a, k) => {
  if (k < 0) return r.g.add('sub', [r.const(0, 64), times(r, a, -k)], { w: 64, s: false });
  // (added as a tree: a chain of them was the longest path)
  return sumOf(r, [...k.toString(2)].reverse().flatMap((bit, i) => (bit === '1' ? [r.shl(a, i)] : [])), 64) ?? r.const(0, 64);
};
/** The nodes added, as a tree, to w bits. */
const sumOf = (r, parts, w) => {
  let s = parts;
  while (s.length > 1) s = Array.from({ length: Math.ceil(s.length / 2) }, (_, j) => (2 * j + 1 < s.length ? r.g.add('add', [s[2 * j], s[2 * j + 1]], { w, s: false }) : s[2 * j]));
  return s[0];
};
/** a / n, rounded down, of a signed 64-bit element number: a shift, and, n no power of 2 and a within 31 bits, a multiplication
 *  by the odd part's reciprocal, a made positive before it by a multiple of n. The reciprocal of an odd number repeats its
 *  bits (1/3: 0.010101…): one period is multiplied, then doubled in length by an adder each time, not an adder a bit. */
export function quotient(r, a, n) {
  const g = r.g, U = (w) => ({ w, s: false });
  if (pow2(n) === n) { const lg = Math.log2(n); return r.cat(r.mux(r.slice(a, 63, 63), r.const((1n << BigInt(lg)) - 1n, lg), r.const(0, lg)), r.slice(a, 63, lg)); }
  const more = 2 ** (32 - Math.floor(Math.log2(n)));   // (n * more: from 2^32 to 2^33)
  let t = 0, odd = n, period = 1;
  while (odd % 2 === 0) { odd /= 2; t++; }
  for (let x = 2 % odd; x !== 1; x = (2 * x) % odd) period++;
  const p = r.slice(g.add('add', [a, r.const(BigInt(n) * BigInt(more), 64)], U(64)), 33, t), pw = 34 - t;
  // (2^K / odd rounded up, K at least the bits of p and of odd: exact for every p)
  const need = pw + Math.ceil(Math.log2(odd)), times = Math.ceil(need / period), K = times * period, W = pw + K, x = r.ext(p, W);
  const mul = (k) => sumOf(r, [...k.toString(2)].reverse().flatMap((bit, i) => (bit === '1' ? [r.shl(x, i)] : [])), W);
  let run = mul(((1n << BigInt(period)) - 1n) / BigInt(odd)), have = 1, all = null, done = 0;
  for (let k = times; k; k >>= 1) {
    if (k & 1) { all = all === null ? run : g.add('add', [all, r.shl(run, done * period)], U(W)); done += have; }
    if (k > 1) { run = g.add('add', [run, r.shl(run, have * period)], U(W)); have *= 2; }
  }
  return g.add('sub', [r.ext(r.slice(g.add('add', [all, x], U(W)), W - 1, K), 64), r.const(more, 64)], U(64));
}
/** The address of a client's access. */
function addressOf(r, c) {
  const add = (a, b) => r.g.add('add', [a, b], { w: 64, s: false });
  let q = r.ext(c.addr, 64), s = c.stride ?? c.bytes, at = add(add(c.base, r.const(c.off ?? 0, 64)), times(r, q, s));
  for (const x of c.steps ?? []) { q = quotient(r, q, x.n); if (x.stride !== x.n * s) at = add(at, times(r, q, x.stride - x.n * s)); s = x.stride; }
  return at;
}

/** The beats an array may take: one more than its bytes', as it may start within a beat. */
const beatsOf = (c, w) => (c.n ? Math.ceil(((lastByte(c) - (c.off ?? 0) + 1) * 8) / w) + (c.n > 1 ? 1 : 0) : Infinity);

/** Whether a bus's reads and writes have nothing to do at once: single elements, or arrays only read, or only written, that
 *  one burst (half a write buffer) holds. */
export const nothingAtOnce = (clients, w, { rlen = BURST, wlen = BURST } = {}) => {
  const within = (n) => clients.every((c) => beatsOf(c, w) <= n);
  return clients.every((c) => c.n === 1) || (!clients.some((c) => c.written) && within(rlen)) || (!clients.some((c) => c.read) && within(wlen / 2));
};

// ------------------------------------------------------------------ the bursts' buffers
// (#10129: a buffer of 4 beats or more in distributed memory, one write a cycle and its reads at once, as registers' are;
// a smaller one in registers)
const FEW = 4;
// (one of a list by its place: a tree, a level a bit of it; as a chain of one a place, a window of 256 beats was a path of
// 89 ns on the Artix-7, #10350)
const pick = (r, list, sl) => {
  for (let k = 0; list.length > 1; k++) {
    const bit = r.slice(sl, k, k);
    list = Array.from({ length: Math.ceil(list.length / 2) }, (_, j) => (2 * j + 1 < list.length ? r.mux(bit, list[2 * j + 1], list[2 * j]) : list[2 * j]));
  }
  return list[0];
};
const inSlot = (r, sl, j) => (sl === null ? r.const(1, 1) : r.is(sl, j));
const merge = (r, old, x) => {
  const g = r.g, T = { w: g.get(old).w, s: false };
  return g.add('or', [g.add('and', [old, g.add('not', [x.bm], T)], T), g.add('and', [x.dsh, x.bm], T)], T);
};
const bitwise = (r, op, ...a) => a.reduce((x, y) => r.g.add(op, [x, y], { w: r.g.get(x).w, s: false }));
const joined = (r, parts) => parts.reduce((lo, hi) => r.cat(hi, lo));
/** A memory of n beats of w bits written by units of `unit` bytes, its mask m of a bit a byte: one memory a unit (a byte's
 *  apart would leave a quarter of the distributed memory of 4 byte elements unused, #2454). */
const byUnits = (r, name, w, n, unit) => {
  const B = 8 * unit, lanes = Array.from({ length: w / B }, (_, k) => r.mem(`${name}_b${k}`, B, n));
  return { read: (at) => joined(r, lanes.map((m) => m.read(at))), write: (on, at, d, m) => lanes.forEach((q, k) => q.write(r.and(on, r.slice(m, unit * k, unit * k)), at, r.slice(d, B * (k + 1) - 1, B * k))) };
};
/** The bytes the arrays written over a bus are written by: its narrowest element's. */
const unitOf = (clients) => Math.min(...clients.filter((c) => c.written).map((c) => c.unit ?? c.bytes));

// (an element in its beat: at a multiple of its size, as C aligns it, so its place is one of a few, not any byte: no shifter,
// whose LUTs grew with the bus, #2454)
const places = (r, c, lane, w) => { const n = w / 8 / c.bytes; return { n, at: n > 1 ? r.slice(lane, log2(w / 8) - 1, log2(c.bytes)) : null }; };
/** A struct whose size is no power of 2 bytes (#10828), in units of its alignment: in one beat, or its end in the next; `second` 1:
 *  the access of that one. { crosses, dsh, bm, sm (laid's), of(beat, per): elementOf's, its units turned to their places }. */
function cutUp(r, c, lane, w, second) {
  const B = w / 8 / c.unit, n = c.bytes / c.unit, at = r.slice(lane, log2(w / 8) - 1, log2(c.unit)), all = (f) => Array.from({ length: B }, (_, k) => f(k));
  const one = (on) => r.const(on ? 1 : 0, 1), units = (x, size, k) => r.slice(x, size * (k + 1) - 1, size * k), U = 8 * c.unit;
  // (the unit l of a beat, the struct at the unit p of the first)
  const crosses = pick(r, all((p) => one(p + n > B)), at);
  const on = all((l) => r.mux(second, pick(r, all((p) => one(l < p + n - B)), at), pick(r, all((p) => one(l >= p && l < p + n)), at)));
  const spread = (bits) => joined(r, on.map((x) => r.mux(x, r.const((1n << BigInt(bits)) - 1n, bits), r.const(0, bits))));
  return { crosses, low: Array.from({ length: n }, (_, j) => pick(r, all((p) => one(p + j < B)), at)),
    ...(c.written ? { dsh: joined(r, all((l) => pick(r, all((p) => units(c.d, U, ((l - p + B) % B) % n)), at))), bm: spread(U), sm: spread(c.unit) } : {}),
    of: (beat, per = 8) => joined(r, Array.from({ length: n }, (_, j) => pick(r, all((p) => units(beat, per * c.unit, (p + j) % B)), at))) };
}
/** A client's data at every place of the beat, and the masks, a bit a bit and a bit a byte, of the one written. */
const laid = (r, c, lane, w) => {
  const { n, at } = places(r, c, lane, w), here = Array.from({ length: n }, (_, k) => inSlot(r, at, k));
  const mask = (bits) => joined(r, here.map((on) => r.mux(on, r.const((1n << BigInt(bits)) - 1n, bits), r.const(0, bits))));
  return { dsh: joined(r, here.map(() => r.ext(c.d, 8 * c.bytes))), bm: mask(8 * c.bytes), sm: mask(c.bytes) };
};
/** A client's element in a beat read, or in a beat's mask of a bit a byte (per 1). */
const elementOf = (r, c, lane, w) => (beat, per = 8) => {
  const { n, at } = places(r, c, lane, w), size = per * c.bytes;
  return n > 1 ? pick(r, Array.from({ length: n }, (_, k) => r.slice(beat, size * (k + 1) - 1, size * k)), at) : beat;
};

/** The beats read: { at(slot), wire(fill, into, data, puts) }: a beat of the bus put in the slot into, and the writes of the
 *  module that a slot holds, puts [{ on, sl, x }] (writers of them a cycle at most), the last one's bytes the ones kept. In
 *  memory, each writer has a bank of its own, and a bit a byte says that its bank has the byte's last value. */
export function readBuffer(r, name, w, n, writers, unit = 1) {
  if (n < FEW) {
    const q = Array.from({ length: n }, (_, j) => r.reg(`${name}_${j}`, w));
    return { at: (sl, part = (x) => x) => part(pick(r, q, sl)), wire: (fill, into, data, puts) => q.forEach((x, j) => {
      const v = puts.reduce((acc, p) => r.mux(r.and(p.on, inSlot(r, p.sl, j)), merge(r, acc, p.x), acc), x);
      r.next(x, r.mux(r.and(fill, inSlot(r, into, j)), data, v));
    }) };
  }
  const BY = w / 8, bus = r.mem(name, w, n);
  const banks = Array.from({ length: writers }, (_, i) => ({ mem: byUnits(r, `${name}_p${i}`, w, n, unit), last: Array.from({ length: n }, (_, j) => r.reg(`${name}_l${i}_${j}`, BY)) }));
  const wide = (bits) => joined(r, Array.from({ length: r.g.get(bits).w }, (_, k) => r.mux(r.slice(bits, k, k), r.const(255, 8), r.const(0, 8))));
  return {
    // (the element taken of each memory first, then its bytes chosen: a beat's are many more, #2454)
    at: (sl, part = (x) => x) => banks.reduce((acc, b) => merge(r, acc, { dsh: part(b.mem.read(sl)), bm: wide(part(pick(r, b.last, sl), 1)) }), part(bus.read(sl))),
    wire: (fill, into, data, puts) => {
      bus.write(fill, into, data);
      const none = r.const(0, BY);
      banks.forEach((b, i) => {
        b.mem.write(puts[i].on, puts[i].sl, puts[i].x.dsh, puts[i].x.sm);
        b.last.forEach((q, j) => {
          const set = puts.map((p) => r.mux(r.and(p.on, r.is(p.sl, j)), p.x.sm, none));
          // (both in one cycle: the later one's bank is read)
          const kept = set.reduce((acc, x, k) => (k === i ? acc : bitwise(r, 'and', acc, r.g.add('not', [x], { w: BY, s: false }))), q);
          r.next(q, r.mux(r.and(fill, r.is(into, j)), none, bitwise(r, 'or', kept, set[i])));
        });
      });
    },
  };
}

/** The beats to write, each with its strobes: { data(slot), strobes(slot), wire(take, slot, joins, x) }: a write put in a slot,
 *  into its last beat when it joins it. (In memory, a byte with no strobe has any value.) */
function writeBuffer(r, name, stName, w, n, unit) {
  const BY = w / 8;
  if (n < FEW) {
    const q = Array.from({ length: n }, (_, j) => r.reg(`${name}_${j}`, w)), st = Array.from({ length: n }, (_, j) => r.reg(`${stName}_${j}`, BY));
    return { data: (sl) => pick(r, q, sl), strobes: (sl) => pick(r, st, sl), wire: (take, sl, joins, x) => q.forEach((v, j) => {
      const here = r.and(take, inSlot(r, sl, j));
      r.next(v, r.mux(here, r.mux(joins, merge(r, v, x), bitwise(r, 'and', x.dsh, x.bm)), v));
      r.next(st[j], r.mux(here, r.mux(joins, bitwise(r, 'or', st[j], x.sm), x.sm), st[j]));
    }) };
  }
  const mem = byUnits(r, name, w, n, unit), st = r.mem(stName, BY / unit, n), last = r.reg(`${stName}_last`, BY);
  return { data: (sl) => mem.read(sl), strobes: (sl) => { const q = st.read(sl); return joined(r, Array.from({ length: BY }, (_, k) => r.slice(q, Math.floor(k / unit), Math.floor(k / unit)))); }, wire: (take, sl, joins, x) => {
    const now = r.mux(joins, bitwise(r, 'or', last, x.sm), x.sm);
    mem.write(take, sl, x.dsh, x.sm);
    st.write(take, sl, joined(r, Array.from({ length: BY / unit }, (_, k) => r.slice(now, unit * k, unit * k))));
    r.next(last, r.mux(take, now, last));
  } };
}

export function masterBus(r, b, w, clients, ceNet, { done = null, rlen = BURST, wlen = BURST } = {}) {
  if (!clients.some((c) => c.unit) && nothingAtOnce(clients, w, { rlen, wlen })) return oneAtATime(r, b, w, clients, ceNet, { done, rlen, wlen });
  const M = (n) => `m_axi_${b}_${n}`, reg = (n, wd) => r.reg(`m_${b}_${n}`, wd), g = r.g;
  const U = (x) => ({ w: x, s: false }), BY = w / 8, lg = log2(BY), AB = 64 - lg;
  const add = (a, x) => g.add('add', [a, x], U(g.get(a).w)), sub = (a, x) => g.add('sub', [a, x], U(g.get(a).w));
  const lt = (a, x) => g.add('lt', [a, x], U(1)), eq = (a, x) => g.add('eq', [a, x], U(1));
  const min = (a, x) => r.mux(lt(a, x), a, x);
  const any = (a) => (a.length ? r.or(...a) : r.const(0, 1));
  const RL = Math.max(1, Math.min(256, rlen)), WL = done ? Math.max(1, Math.min(256, wlen)) : 1;
  const RS = pow2(RL), WS = pow2(WL), WHALF = Math.max(1, WS / 2), AHEAD = done && RL > 3 ? Math.min(RL, RS / 2) : 0;
  const CW = 10, cn = (k) => r.const(k, CW);   // (a count of beats, 0 to 512)
  const cw = Math.max(1, clients.length.toString(2).length);
  const RVALID = r.in(M('RVALID'), 1), RDATA = r.in(M('RDATA'), w), ARREADY = r.in(M('ARREADY'), 1), AWREADY = r.in(M('AWREADY'), 1), WREADY = r.in(M('WREADY'), 1), BVALID = r.in(M('BVALID'), 1);
  const slotOf = (a, n) => (n > 1 ? r.slice(a, log2(n) - 1, 0) : null);
  const to4K = (a) => sub(r.const(4096 / BY, 13), r.ext(r.slice(a, 11 - lg, 0), 13));
  const first = (list, f, cond, other) => list.reduceRight((acc, x) => r.mux(cond(x), f(x), acc), other);
  /** Two bursts at most, the first served: { n, who, len, room, push(go, who, len), pop(when) }. */
  const queue = (nm) => {
    const n = reg(`${nm}n`, 2), who = [0, 1].map((k) => reg(`${nm}who${k}`, cw)), len = [0, 1].map((k) => reg(`${nm}len${k}`, 8)), beat = reg(`${nm}beat`, 8);
    const has = r.not(r.is(n, 0));
    return { has, who: who[0], beat, last: eq(beat, len[0]), room: r.not(r.is(n, 2)),
      wire: (go, w0, l0, step) => {
        const pop = r.and(step, eq(beat, len[0])), at = r.mux(pop, sub(n, r.const(1, 2)), n);
        r.next(n, r.mux(go, add(at, r.const(1, 2)), at));
        r.next(beat, r.mux(pop, r.const(0, 8), r.mux(step, add(beat, r.const(1, 8)), beat)));
        r.next(who[0], r.mux(r.and(go, r.is(at, 0)), w0, r.mux(pop, who[1], who[0])));
        r.next(len[0], r.mux(r.and(go, r.is(at, 0)), l0, r.mux(pop, len[1], len[0])));
        r.next(who[1], r.mux(r.and(go, r.is(at, 1)), w0, who[1]));
        r.next(len[1], r.mux(r.and(go, r.is(at, 1)), l0, len[1]));
      } };
  };
  // each client's access: its beat, its lane, its data and byte mask on the bus
  const xs = clients.map((c, k) => {
    const A = addressOf(r, c), beat = r.slice(A, 63, lg), lane = r.slice(A, lg - 1, 0), second = c.unit ? reg(`second${k}`, 1) : null;
    const ba = second === null ? beat : add(beat, r.ext(second, AB));
    const isW = c.we ?? r.const(0, 1);
    const x = { c, k, ba, lane, second, rd: r.and(c.ce, r.not(isW)), wr: r.and(c.ce, isW), served: reg(`served${k}`, 1) };
    if (second !== null) { x.cut = cutUp(r, c, lane, w, second); x.last = r.or(second, r.not(x.cut.crosses)); }
    if (c.written) Object.assign(x, x.cut ?? laid(r, c, lane, w));
    return x;
  });
  const W_ = xs.filter((y) => y.c.written), R_ = xs.filter((y) => y.c.read);
  // (a bus only read, or only written: nothing of the other's)
  const some = (list) => (n, wd) => (list.length ? reg(n, wd) : r.const(0, wd)), rreg = some(R_), wreg = some(W_);
  const next = (q, v) => { if (r.regs.has(q)) r.next(q, v); };
  const NO = r.const(0, 1), idleQueue = { has: NO, last: NO, room: NO, wire: () => {} };
  const rq = R_.length ? queue('r') : idleQueue, wq = W_.length ? queue('w') : idleQueue;

  // the read windows: rn beats from the beat rb on, rl more asked and not come
  for (const x of R_) {
    const c = x.c;
    x.rb = reg(`rb${x.k}`, AB); x.rn = reg(`rn${x.k}`, CW); x.rl = reg(`rl${x.k}`, CW);
    x.rbuf = readBuffer(r, `m_${b}_rbuf${x.k}`, w, RS, W_.length, unitOf(clients));
    x.off = sub(x.ba, x.rb);
    const held = lt(x.off, r.ext(x.rn, AB)), coming = lt(x.off, r.ext(add(x.rn, x.rl), AB));
    x.hit = r.and(x.rd, held);
    const got = x.rbuf.at(slotOf(x.ba, RS), x.cut?.of ?? elementOf(r, c, x.lane, w));
    if (x.cut) {
      // (its first beat's units kept while its second is read)
      const U8 = 8 * c.unit, first = reg(`first${x.k}`, c.w);
      r.next(first, r.mux(r.and(x.hit, r.not(x.second)), got, first));
      x.data = joined(r, x.cut.low.map((low, j) => { const at = (v) => r.slice(v, U8 * (j + 1) - 1, U8 * j); return r.mux(r.and(x.second, low), at(first), at(got)); }));
    } else x.data = r.slice(got, c.w - 1, 0);
    x.miss = r.and(x.rd, r.not(held), r.not(x.served));
    x.idle = r.is(x.rl, 0);
    x.ask = r.and(x.miss, r.not(coming), x.idle);
    x.after = add(x.rb, r.ext(x.rn, AB));
    x.beyond = add(x.after, r.ext(x.rl, AB));   // (the beat after those asked)
    x.end = c.n ? r.slice(add(c.base, r.const(lastByte(c), 64)), 63, lg) : null;
    // (the reads within half a window of the last beat asked: the next ones asked ahead, those that come before them or not;
    // only beats behind the read are given up for them)
    if (AHEAD && c.n) {
      x.want2 = reg(`ahead${x.k}`, 1);
      x.near = r.and(x.hit, r.not(lt(add(r.slice(r.ext(x.off, AB), CW - 1, 0), cn(AHEAD)), add(x.rn, x.rl))), r.not(lt(x.end, x.beyond)));
    }
  }
  const missing = any(R_.map((x) => x.miss));

  // the write rings: wn beats from the beat wb on, each with its strobes, the first wc of them in a burst asked; the
  // uc beats before it sent, their response maybe not come: ub the first of them
  const bo = wreg('bo', 3), none = r.is(bo, 0);
  for (const x of W_) {
    x.wn = reg(`wn${x.k}`, CW); x.wc = reg(`wc${x.k}`, CW); x.wb = reg(`wb${x.k}`, AB); x.uc = reg(`uc${x.k}`, CW);
    x.ub = sub(x.wb, r.ext(x.uc, AB));
    x.wbuf = writeBuffer(r, `m_${b}_wbuf${x.k}`, `m_${b}_wst${x.k}`, w, WS, x.c.unit ?? x.c.bytes);
    x.empty = r.is(x.wn, 0);
    x.live = r.or(r.not(x.empty), r.not(none));
    x.tail = add(x.wb, r.ext(x.wn, AB));
    x.onLast = r.and(lt(x.wc, x.wn), eq(add(x.ba, r.const(1, AB)), x.tail));
    x.fresh = r.not(x.live);
    x.fits = r.or(x.fresh, x.onLast, r.and(eq(x.ba, x.tail), lt(x.wn, cn(WS))));
    x.want = r.and(x.wr, r.not(x.served));
    // (a beat asked of the bus and not come: the write waits for it)
    x.crossed = any(R_.map((y) => { const off = sub(x.ba, y.rb); return r.and(r.not(lt(off, r.ext(y.rn, AB))), lt(off, r.ext(add(y.rn, y.rl), AB))); }));
    x.take = r.and(x.want, x.fits, r.not(missing), r.not(x.crossed));
  }

  // a read's burst: chosen (a miss first), then asked the cycle after, unless a write of its beats waits or is on its way
  const cv = rreg('cv', 1), cmiss = rreg('cmiss', 1), cwho = rreg('cwho', cw), caddr = rreg('araddr', AB);
  const arv = rreg('arv', 1), arlen = rreg('arlen', 8);   // (its address the chosen one's, kept until the bus takes it)
  const aheads = R_.filter((x) => x.want2);
  const asks = any(R_.map((x) => x.ask)), ahead = r.and(any(aheads.map((x) => x.want2)), r.not(missing), ...(done ? [r.not(done)] : []));
  const reach = add(caddr, r.const(RL, AB));
  const over = (x) => r.and(x.live, lt(caddr, x.tail), lt(x.ub, reach));
  const clash = any(W_.map((x) => r.or(over(x), r.and(x.want, r.not(lt(x.ba, caddr)), lt(x.ba, reach)))));
  const held = any(W_.map(over));
  const goR = r.and(cv, rq.room, r.not(r.mux(cmiss, held, clash)));
  const drop = r.and(cv, r.not(cmiss), clash);
  const cend = first(R_, (x) => x.end ?? x.ba, (x) => r.is(cwho, x.k), caddr);
  // (less one, as past the array's end the difference is a large number: the C may go past a depth= too small)
  const most = r.mux(cmiss, r.const(RL - 1, AB), r.const((AHEAD || 1) - 1, AB));
  const room = add(r.slice(min(sub(cend, caddr), most), CW - 1, 0), cn(1));
  const clen = r.slice(min(r.ext(room, 13), to4K(caddr)), CW - 1, 0);
  const choose = r.and(r.not(cv), r.not(arv), r.or(asks, ahead));
  next(cv, r.mux(r.or(goR, drop), r.const(0, 1), r.mux(choose, r.const(1, 1), cv)));
  next(cmiss, r.mux(choose, asks, cmiss));
  next(cwho, r.mux(choose, r.mux(asks, first(R_, (x) => r.const(x.k, cw), (x) => x.ask, r.const(0, cw)), first(aheads, (x) => r.const(x.k, cw), (x) => x.want2, r.const(0, cw))), cwho));
  next(caddr, r.mux(choose, r.mux(asks, first(R_, (x) => x.ba, (x) => x.ask, r.const(0, AB)), first(aheads, (x) => x.beyond, (x) => x.want2, r.const(0, AB))), caddr));
  const clen1 = r.slice(sub(clen, cn(1)), 7, 0);
  next(arv, r.mux(goR, r.const(1, 1), r.mux(ARREADY, r.const(0, 1), arv)));
  next(arlen, r.mux(goR, clen1, arlen));
  const fill = r.and(rq.has, RVALID);
  rq.wire(goR, cwho, clen1, fill);

  // a write's burst: half a ring while the writes follow, all of it when it must go out
  const awv = wreg('awv', 1), awaddr = wreg('awaddr', AB), awlen = wreg('awlen', 8);
  const canWrite = r.and(wq.room, r.or(r.not(awv), AWREADY), lt(bo, r.const(OUT, 3)));
  for (const x of W_) {
    x.long = r.not(lt(x.uc, cn(LONG)));   // (the beats counted since a time with none on its way: that time waited for)
    x.un = sub(x.wn, x.wc);
    x.force = r.or(r.and(x.want, r.not(x.fits)), r.is(x.wn, WS), r.and(cv, cmiss, over(x)), done ?? r.const(1, 1));
    // (its last beat kept while a narrower write may still go into it)
    const whole = x.c.bytes === BY, ready = whole ? x.un : r.mux(r.is(x.un, 0), x.un, sub(x.un, cn(1)));
    x.count = r.mux(x.force, x.un, ready);
    x.goes = r.and(r.not(x.long), r.mux(x.force, r.not(r.is(x.un, 0)), r.not(lt(ready, cn(WHALF)))));
    x.from = add(x.wb, r.ext(x.wc, AB));
  }
  const goW = r.and(canWrite, any(W_.map((x) => x.goes)));
  const wwho = first(W_, (x) => r.const(x.k, cw), (x) => x.goes, r.const(0, cw));
  const waddr = first(W_, (x) => x.from, (x) => x.goes, r.const(0, AB));
  const wcount = r.slice(min(r.ext(min(first(W_, (x) => x.count, (x) => x.goes, cn(1)), cn(WL)), 13), to4K(waddr)), CW - 1, 0);
  const wlen1 = r.slice(sub(wcount, cn(1)), 7, 0);
  next(awv, r.mux(goW, r.const(1, 1), r.mux(AWREADY, r.const(0, 1), awv)));
  next(awaddr, r.mux(goW, waddr, awaddr));
  next(awlen, r.mux(goW, wlen1, awlen));
  const sent = r.and(wq.has, WREADY), answered = r.and(BVALID, r.not(none));
  wq.wire(goW, wwho, wlen1, sent);
  next(bo, r.mux(r.and(goW, r.not(answered)), add(bo, r.const(1, 3)), r.mux(r.and(answered, r.not(goW)), sub(bo, r.const(1, 3)), bo)));
  for (const x of W_) {
    const mine = r.and(sent, r.is(wq.who, x.k)), asked = r.and(goW, r.is(wwho, x.k)), start = r.and(x.take, x.fresh), more = r.and(x.take, r.or(x.fresh, r.not(x.onLast)));
    x.wbuf.wire(x.take, slotOf(x.ba, WS), r.and(x.onLast, r.not(x.fresh)), x);
    const by = (c, v, up, n, down) => { const a = r.mux(up, add(v, n), v); r.next(c, r.mux(down, sub(a, cn(1)), a)); };
    by(x.wn, x.wn, more, cn(1), mine);
    by(x.wc, x.wc, asked, wcount, mine);
    r.next(x.wb, r.mux(start, x.ba, r.mux(mine, add(x.wb, r.const(1, AB)), x.wb)));
    r.next(x.uc, r.mux(none, cn(0), r.mux(mine, add(x.uc, cn(1)), x.uc)));
  }

  // done: every write out and answered, no read on its way; the windows then emptied (the memory may change between calls)
  const flushed = r.and(none, ...W_.flatMap((x) => [x.empty, r.not(x.want)]), r.not(cv), r.not(arv), r.not(rq.has));
  const clear = done ? r.and(done, flushed) : r.const(0, 1);
  for (const x of R_) {
    const start = r.and(goR, cmiss, r.is(cwho, x.k)), more = r.and(goR, r.not(cmiss), r.is(cwho, x.k)), filling = r.and(fill, r.is(rq.who, x.k));
    const full = r.is(x.rn, RS), into = slotOf(x.after, RS);
    x.rbuf.wire(filling, into, RDATA, W_.map((y) => ({ on: r.and(y.take, lt(sub(y.ba, x.rb), r.ext(x.rn, AB))), sl: slotOf(y.ba, RS), x: y })));
    const come = r.mux(filling, sub(x.rl, cn(1)), x.rl);
    r.next(x.rn, r.mux(r.or(clear, start), cn(0), r.mux(r.and(filling, r.not(full)), add(x.rn, cn(1)), x.rn)));
    r.next(x.rl, r.mux(start, clen, r.mux(more, add(come, clen), come)));
    r.next(x.rb, r.mux(start, caddr, r.mux(r.and(filling, full), add(x.rb, r.const(1, AB)), x.rb)));
    if (x.want2) r.next(x.want2, r.mux(r.or(clear, start, more), r.const(0, 1), r.or(x.want2, x.near)));
  }

  // each client served: a read when its window holds it, a write when its ring takes it; kept until the module goes on
  let ok = r.const(1, 1);
  for (const x of xs) {
    const steps = [...(x.c.read ? [x.hit] : []), ...(x.c.written ? [x.take] : [])], step = x.cut ? any(steps) : null;
    const now = r.or(x.served, ...(x.cut ? [r.and(step, x.last)] : steps));
    r.next(x.served, r.mux(ceNet, r.const(0, 1), now));
    if (x.cut) r.next(x.second, r.mux(ceNet, r.const(0, 1), r.or(x.second, r.and(step, r.not(x.served), x.cut.crosses))));
    if (x.c.read) {
      const kept = reg(`next${x.k}`, x.c.w), q = reg(`q${x.k}`, x.c.w);
      r.next(kept, r.mux(r.and(x.hit, r.not(x.served), ...(x.cut ? [x.last] : [])), x.data, kept));
      r.next(q, r.mux(r.and(ceNet, x.c.ce), r.mux(x.served, kept, x.data), q));
      x.c.q = q;
    }
    ok = r.and(ok, r.or(r.not(x.c.ce), now));
  }
  // the bus's channels
  for (const [x, valid, addr, len] of [['AR', arv, caddr, arlen], ['AW', awv, awaddr, awlen]]) {
    r.out(M(`${x}VALID`), 1, valid);
    r.out(M(`${x}ADDR`), 64, r.cat(addr, r.const(0, lg)));
    r.out(M(`${x}LEN`), 8, len);
    r.out(M(`${x}SIZE`), 3, r.const(lg, 3));
    r.out(M(`${x}BURST`), 2, r.const(1, 2));   // (INCR)
    r.out(M(`${x}CACHE`), 4, r.const(3, 4));
    for (const [n, wd] of [['ID', 1], ['LOCK', 2], ['PROT', 3], ['QOS', 4], ['REGION', 4], ['USER', 1]]) r.out(M(`${x}${n}`), wd, r.const(0, wd));
  }
  // (the last array's when no other is asked: with WVALID 0 they are not read, and one array has no multiplexer, #2454)
  const head = (f, other) => W_.map((x) => ({ x, v: f(x, slotOf(x.wb, WS)) })).reduceRight((acc, { x, v }) => (acc === null ? v : r.mux(r.is(wq.who, x.k), v, acc)), null) ?? other;
  r.out(M('RREADY'), 1, rq.has);
  r.out(M('WVALID'), 1, wq.has);
  r.out(M('WDATA'), w, head((x, sl) => x.wbuf.data(sl), r.const(0, w)));
  r.out(M('WSTRB'), BY, head((x, sl) => x.wbuf.strobes(sl), r.const(0, BY)));
  r.out(M('WLAST'), 1, wq.last);
  r.out(M('WID'), 1, r.const(0, 1));
  r.out(M('WUSER'), 1, r.const(0, 1));
  r.out(M('BREADY'), 1, r.not(none));
  return { ok, flushed };
}

// ------------------------------------------------------------------ one burst at a time
const [IDLE, AR, R, AW, W, B] = [0, 1, 2, 3, 4, 5];

/** The master (#2276) of a bus whose reads and writes have nothing to do at once (nothingAtOnce, #2613): single elements
 *  (*p), or an array only read, or only written, that one burst holds. One burst at a time, a read's or a write's, in fewer
 *  registers. A read that misses fetches a burst from its element on into its port's buffer, the next reads served from it;
 *  the consecutive writes are gathered into a burst, written out when the buffer is full, when a write does not follow, when a
 *  read misses and when the function is done. A write updates the read buffers that hold its beat. As masterBus returns. */
function oneAtATime(r, b, w, clients, ceNet, { done = null, rlen, wlen } = {}) {
  const M = (n) => `m_axi_${b}_${n}`, reg = (n, wd) => r.reg(`m_${b}_${n}`, wd), g = r.g;
  const U = (x) => ({ w: x, s: false }), BY = w / 8, lg = log2(BY), AB = 64 - lg;
  const add = (a, x) => g.add('add', [a, x], U(g.get(a).w)), sub = (a, x) => g.add('sub', [a, x], U(g.get(a).w));
  const lt = (a, x) => g.add('lt', [a, x], U(1)), eq = (a, x) => g.add('eq', [a, x], U(1));
  const min = (a, x) => r.mux(lt(a, x), a, x);
  const RL = Math.max(1, Math.min(256, rlen)), WL = done ? Math.max(1, Math.min(256, wlen)) : 1;
  const CW = 9;   // (a count of beats, 0 to 256)
  const slotOf = (a, n) => (n > 1 ? r.slice(a, log2(n) - 1, 0) : null);
  // (a buffer no longer than its array, and a burst no longer than the buffer: the C may go past a depth= too small)
  const slots = (c, most) => pow2(Math.min(most, beatsOf(c, w)));
  const st = reg('state', 3), cw = Math.max(1, clients.length.toString(2).length);
  const who = reg('who', cw), baddr = reg('addr', AB), blen = reg('len', 8), beat = reg('beat', 8);
  const RVALID = r.in(M('RVALID'), 1), RDATA = r.in(M('RDATA'), w), ARREADY = r.in(M('ARREADY'), 1), AWREADY = r.in(M('AWREADY'), 1), WREADY = r.in(M('WREADY'), 1), BVALID = r.in(M('BVALID'), 1);
  const at = (k) => r.is(st, k), to = (k) => r.const(k, 3);
  const lastBeat = r.and(at(R), RVALID, eq(beat, blen)), lastW = r.and(at(W), WREADY, eq(beat, blen));
  const fill = r.and(at(R), RVALID), bdone = r.and(at(B), BVALID);
  // each client's access: its beat, its lane, its data and byte mask on the bus
  const xs = clients.map((c, k) => {
    const A = addressOf(r, c), ba = r.slice(A, 63, lg), lane = r.slice(A, lg - 1, 0);
    const isW = c.we ?? r.const(0, 1);
    const x = { c, k, A, ba, lane, rd: r.and(c.ce, r.not(isW)), wr: r.and(c.ce, isW), served: reg(`served${k}`, 1), mine: r.is(who, k) };
    if (c.written) Object.assign(x, laid(r, c, lane, w));
    return x;
  });
  // the read buffers: a burst's beats from the beat rb on, rn of them in so far
  for (const x of xs.filter((y) => y.c.read)) {
    x.rv = reg(`rv${x.k}`, 1); x.rb = reg(`rb${x.k}`, AB); x.rn = reg(`rn${x.k}`, CW);
    x.rs = slots(x.c, RL);
    x.rbuf = readBuffer(r, `m_${b}_rbuf${x.k}`, w, x.rs, clients.filter((c) => c.written).length, unitOf(clients));
    const off = sub(x.ba, x.rb);
    x.hit = r.and(x.rd, x.rv, lt(off, r.ext(x.rn, AB)));
    x.data = r.slice(x.rbuf.at(slotOf(off, x.rs), elementOf(r, x.c, x.lane, w)), x.c.w - 1, 0);
    x.miss = r.and(x.rd, r.not(x.hit), r.not(x.served));
    // (the burst's length: to the array's end, at most RL beats, not across a 4 KB page)
    const c = x.c;
    const toEnd = c.n ? sub(r.slice(add(c.base, r.const(lastByte(c), 64)), 63, lg), x.ba) : r.const(0, AB);   // (less one, as masterBus's)
    const to4K = sub(r.const(4096 / BY, 13), r.ext(r.slice(x.ba, 11 - lg, 0), 13));
    x.n = r.slice(min(r.ext(add(r.slice(min(toEnd, r.const(Math.min(RL, x.rs) - 1, AB)), CW - 1, 0), r.const(1, CW)), 13), to4K), CW - 1, 0);
  }
  // the write buffers: consecutive beats from wb on, wn of them, each with its byte strobes
  for (const x of xs.filter((y) => y.c.written)) {
    x.wn = reg(`wn${x.k}`, CW); x.wb = reg(`wb${x.k}`, AB);
    x.ws = slots(x.c, WL);
    x.wbuf = writeBuffer(r, `m_${b}_wbuf${x.k}`, `m_${b}_wst${x.k}`, w, x.ws, x.c.bytes);
    const empty = r.is(x.wn, 0), end = add(x.wb, r.ext(x.wn, AB));
    x.onLast = r.and(r.not(empty), eq(add(x.ba, r.const(1, AB)), end));
    const page = AB > 12 - lg ? r.is(r.slice(x.ba, 11 - lg, 0), 0) : r.const(0, 1);
    x.fits = r.or(empty, x.onLast, r.and(eq(x.ba, end), lt(x.wn, r.const(Math.min(WL, x.ws), CW)), r.not(page)));
    x.want = r.and(x.wr, r.not(x.served));
    x.full = r.is(x.wn, WL);   // (a shorter one goes out when the next write does not fit)
  }
  const W_ = xs.filter((y) => y.c.written), R_ = xs.filter((y) => y.c.read);
  const any = (a) => (a.length ? r.or(...a) : r.const(0, 1));
  const pend = any(W_.map((x) => r.not(r.is(x.wn, 0))));
  const missing = any(R_.map((x) => x.miss));
  const flushNow = r.and(pend, r.or(missing, any(W_.map((x) => r.and(x.want, r.not(x.fits)))), any(W_.map((x) => x.full)), done ?? r.const(1, 1)));
  const readNow = r.and(r.not(pend), missing);
  const go = r.and(at(IDLE), r.or(flushNow, readNow));
  // (the first that waits)
  const first = (list, f, cond, other) => list.reduceRight((acc, x) => r.mux(cond(x), f(x), acc), other);
  const flushOf = (x) => r.not(r.is(x.wn, 0));
  const target = r.mux(flushNow, first(W_, (x) => r.const(x.k, cw), flushOf, r.const(0, cw)), first(R_, (x) => r.const(x.k, cw), (x) => x.miss, r.const(0, cw)));
  const tAddr = r.mux(flushNow, first(W_, (x) => x.wb, flushOf, r.const(0, AB)), first(R_, (x) => x.ba, (x) => x.miss, r.const(0, AB)));
  const tLen = r.mux(flushNow, first(W_, (x) => r.slice(sub(x.wn, r.const(1, CW)), 7, 0), flushOf, r.const(0, 8)), first(R_, (x) => r.slice(sub(x.n, r.const(1, CW)), 7, 0), (x) => x.miss, r.const(0, 8)));
  r.next(who, r.mux(go, target, who));
  r.next(baddr, r.mux(go, tAddr, baddr));
  r.next(blen, r.mux(go, tLen, blen));
  r.next(beat, r.mux(r.or(fill, r.and(at(W), WREADY)), add(beat, r.const(1, 8)), r.mux(go, r.const(0, 8), beat)));
  r.next(st, r.mux(at(IDLE), r.mux(flushNow, to(AW), r.mux(readNow, to(AR), to(IDLE))),
    r.mux(at(AR), r.mux(ARREADY, to(R), to(AR)), r.mux(at(R), r.mux(lastBeat, to(IDLE), to(R)),
      r.mux(at(AW), r.mux(AWREADY, to(W), to(AW)), r.mux(at(W), r.mux(lastW, to(B), to(W)), r.mux(BVALID, to(IDLE), to(B))))))));
  // a write taken into its buffer: one a cycle, when the bus is idle and starts nothing
  let taken = r.const(0, 1);
  for (const x of W_) {
    x.take = r.and(x.want, x.fits, at(IDLE), r.not(go), r.not(taken));
    taken = r.or(taken, r.and(x.want, x.fits));
    const empty = r.is(x.wn, 0);
    const idx = r.mux(empty, r.const(0, CW), r.mux(x.onLast, sub(x.wn, r.const(1, CW)), x.wn));
    x.wbuf.wire(x.take, slotOf(idx, x.ws), x.onLast, x);
    r.next(x.wb, r.mux(r.and(x.take, empty), x.ba, x.wb));
    r.next(x.wn, r.mux(r.and(bdone, x.mine), r.const(0, CW), r.mux(r.and(x.take, r.not(x.onLast)), add(x.wn, r.const(1, CW)), x.wn)));
  }
  // the read buffers: a burst started, its beats in; a write taken updates the beat it holds; emptied when done
  // (a write asked this cycle not out either: the module done with it, its ap_done waits)
  const flushed = r.and(at(IDLE), r.not(pend), r.not(any(W_.map((x) => x.want))));
  const clear = done ? r.and(done, flushed) : r.const(0, 1);
  for (const x of R_) {
    const start = r.and(go, r.not(flushNow), r.is(target, x.k));
    const filling = r.and(fill, x.mine);
    x.rbuf.wire(filling, slotOf(x.rn, x.rs), RDATA, W_.map((y) => {
      const off = sub(y.ba, x.rb);
      return { on: r.and(y.take, x.rv, lt(off, r.ext(x.rn, AB))), sl: slotOf(off, x.rs), x: y };
    }));
    r.next(x.rn, r.mux(start, r.const(0, CW), r.mux(filling, add(x.rn, r.const(1, CW)), x.rn)));
    r.next(x.rb, r.mux(start, x.ba, x.rb));
    r.next(x.rv, r.mux(clear, r.const(0, 1), r.mux(start, r.const(1, 1), x.rv)));
  }
  // each client served: a read when its buffer holds it, a write when its buffer takes it; kept until the module goes on
  let ok = r.const(1, 1);
  for (const x of xs) {
    const now = r.or(x.served, ...(x.c.read ? [x.hit] : []), ...(x.c.written ? [x.take] : []));
    r.next(x.served, r.mux(ceNet, r.const(0, 1), now));
    if (x.c.read) {
      const next = reg(`next${x.k}`, x.c.w), q = reg(`q${x.k}`, x.c.w);
      r.next(next, r.mux(r.and(x.hit, r.not(x.served)), x.data, next));
      r.next(q, r.mux(r.and(ceNet, x.c.ce), r.mux(x.served, next, x.data), q));
      x.c.q = q;
    }
    ok = r.and(ok, r.or(r.not(x.c.ce), now));
  }
  // the bus's channels
  const ofWho = (list, f, other) => list.reduceRight((acc, x) => r.mux(x.mine, f(x), acc), other);
  const addr = r.cat(baddr, r.const(0, lg));
  for (const [x, valid] of [['AR', at(AR)], ['AW', at(AW)]]) {
    r.out(M(`${x}VALID`), 1, valid);
    r.out(M(`${x}ADDR`), 64, addr);
    r.out(M(`${x}LEN`), 8, blen);
    r.out(M(`${x}SIZE`), 3, r.const(lg, 3));
    r.out(M(`${x}BURST`), 2, r.const(1, 2));   // (INCR)
    r.out(M(`${x}CACHE`), 4, r.const(3, 4));
    for (const [n, wd] of [['ID', 1], ['LOCK', 2], ['PROT', 3], ['QOS', 4], ['REGION', 4], ['USER', 1]]) r.out(M(`${x}${n}`), wd, r.const(0, wd));
  }
  r.out(M('RREADY'), 1, at(R));
  r.out(M('WVALID'), 1, at(W));
  r.out(M('WDATA'), w, ofWho(W_, (x) => x.wbuf.data(slotOf(beat, x.ws)), r.const(0, w)));
  r.out(M('WSTRB'), BY, ofWho(W_, (x) => x.wbuf.strobes(slotOf(beat, x.ws)), r.const(0, BY)));
  r.out(M('WLAST'), 1, eq(beat, blen));
  r.out(M('WID'), 1, r.const(0, 1));
  r.out(M('WUSER'), 1, r.const(0, 1));
  r.out(M('BREADY'), 1, at(B));
  return { ok, flushed };
}
