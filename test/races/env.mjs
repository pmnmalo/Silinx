// The random search of live sharing's races (#11945): the process it runs in. The clock, the timers, the random numbers and
// the page's crypto are the search's own, so that a seed replays the same sequence: Date.now and setTimeout tell a virtual
// time (test/races/world.mjs moves it), Math.random and crypto's random values come from the seed, and the crypto's answers
// come one at a time, in the order they were asked. Imported before anything else (Yjs and lib0 keep Date.now and the random
// source they find when they load).
import { webcrypto } from 'node:crypto';

const real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, now: Date.now, random: Math.random };
export { real };

/** A small generator of random numbers (mulberry32) from a number or a text: () -> [0, 1). */
export function rng(seed) {
  let a = 0x9e3779b9;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const T0 = 1_800_000_000_000;
let on = false, now = 0, seq = 0, random = real.random, heap = [];
/** What went on since the last look (a crypto's answer, a module loaded): the world waits until nothing does. */
export const busy = { crypto: 0, seen: 0 };

// a binary heap of the events to come, the soonest first, those of one moment in the order they were asked
const before = (a, b) => a.t < b.t || (a.t === b.t && a.n < b.n);
function push(e) {
  heap.push(e);
  for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!before(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; }
}
function pop() {
  const top = heap[0], last = heap.pop();
  if (heap.length) {
    heap[0] = last;
    for (let i = 0; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && before(heap[k + 1], heap[k])) k++; if (!before(heap[k], heap[i])) break; [heap[i], heap[k]] = [heap[k], heap[i]]; i = k; }
  }
  return top;
}

/** `fn` at the virtual time `ms` from now: the event, taken back by its `off`. */
export function later(ms, fn, what = null) { const e = { t: now + Math.max(0, ms || 0), n: seq++, fn, off: false, what }; push(e); return e; }
/** The virtual time since the world began, ms. */
export const clock = () => now;
/** The next event, its time not past `limit`: the clock moved to it (null: none). */
export function next(limit = Infinity) {
  while (heap.length) {
    if (heap[0].off) { pop(); continue; }
    if (heap[0].t > limit) return null;
    const e = pop();
    now = e.t;
    return e;
  }
  return null;
}

class Timer {
  constructor(e) { this.e = e; }
  ref() { return this; }
  unref() { return this; }
  hasRef() { return true; }
}
const off = t => { if (t instanceof Timer) { t.e.off = true; t.stopped = true; } else real.clearTimeout(t); };
/** The world's clock, timers and random numbers put in the process's place (`seed`), from its start; end() puts the process's back. */
export function begin(seed) {
  on = true; now = 0; seq = 0; heap = [];
  random = rng(`${seed}/process`);
  globalThis.setTimeout = (fn, ms, ...a) => new Timer(later(ms, () => fn(...a), 'timer'));
  globalThis.clearTimeout = globalThis.clearInterval = off;
  globalThis.setInterval = (fn, ms, ...a) => {
    const t = new Timer(null);
    const again = () => { if (t.stopped) return; t.e = later(Math.max(1, ms), () => { again(); fn(...a); }, 'interval'); };
    again();
    return t;
  };
}
export function end() {
  on = false; heap = [];
  Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
}

Date.now = () => (on ? T0 + Math.floor(now) : real.now());
Math.random = () => (on ? random() : real.random());
const values = webcrypto.getRandomValues.bind(webcrypto);
Object.defineProperty(webcrypto, 'getRandomValues', { configurable: true, writable: true, value: a => {
  if (!on) return values(a);
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i++) b[i] = Math.floor(random() * 256);
  return a;
} });
// the crypto's operations one after the other, each answered before the next begins
let tail = Promise.resolve();
for (const k of ['encrypt', 'decrypt', 'sign', 'verify', 'digest', 'importKey', 'exportKey', 'generateKey', 'deriveKey', 'deriveBits']) {
  const f = webcrypto.subtle[k]?.bind(webcrypto.subtle);
  if (!f) continue;
  Object.defineProperty(webcrypto.subtle, k, { configurable: true, writable: true, value: (...a) => {
    if (!on) return f(...a);
    busy.crypto++;
    const r = tail.then(() => f(...a));
    tail = r.catch(() => {});
    const done = () => { busy.crypto--; busy.seen++; };
    r.then(done, done);
    return r;
  } });
}

const turn = () => new Promise(r => real.setImmediate(r));
/** Everything asked so far done: the promises, the crypto, the modules being loaded. */
export async function quiet() {
  for (let idle = 0, seen = -1; idle < 2;) {
    await turn();
    if (busy.crypto || busy.seen !== seen) { idle = 0; seen = busy.seen; } else idle++;
  }
}
