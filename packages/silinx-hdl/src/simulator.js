// Event-driven behavioural simulator with delta cycles.
// Time is in picoseconds (JS numbers). Verilog blocking assignments update immediately;
// Verilog non-blocking and VHDL signal assignments are applied at the end of the delta (NBA).
// VHDL `after` transactions mature at the start of their time step (before any process of that
// step runs), and follow the driver rules: a new assignment deletes the driver's later
// transactions, and inertial delay also rejects pulses shorter than the reject limit.
import * as V from './values.js';
import { walk } from './bound-walk.js';
import { exec, evalE, applyWrite, applyElem, formatDisplay, SimError, formatTime, partAt, sameDeep, samePart, locFrame, newBudget } from './interp.js';
import { directOf, interpretAll } from './sim-direct.js';
import { commitAll, replaceTransactions } from './sim-drivers.js';
import { elementDrivers, firstDrivers, givenSignals, holdWrites, openPorts, portOrder, rootsOf, settlePorts, targetBits } from './sim-vhdl-drivers.js';
import { driveElements, elementsExcept } from './sim-elements.js';
import { fastOf } from './sim-fast.js';

class Heap {
  constructor() { this.a = []; this.seq = 0; }
  get size() { return this.a.length; }
  push(t, item) {
    const n = { t, s: this.seq++, item };
    const a = this.a; a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(a[i], a[p])) { [a[i], a[p]] = [a[p], a[i]]; i = p; } else break;
    }
  }
  peek() { return this.a[0]; }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && less(a[l], a[m])) m = l;
        if (r < a.length && less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}
// Driver identity of a process: a Verilog module's procedural code shares one driver per signal.
const driverKey = p => (p.lang === 'verilog' && p.kind === 'process' ? 'vproc' : p.id);

// Verilog wand / wor (and triand / trior), tri0 / tri1 resolution: per bit, a known 0 (wand) / 1
// (wor) wins, then x, then the other value; z only when every driver is z (tri0 / tri1: 0 / 1).
function resolveWired(sig) {
  const w = sig.t.w, M = V.mask(w), kind = sig.wired;
  let k0 = 0n, k1 = 0n, kx = 0n, w0 = 0n, w1 = 0n, wx = 0n;
  const tri = kind === 'tri0' || kind === 'tri1';   // (a pull itself: a strong driver overrides a weak one there, #11221)
  if (tri) for (const { val: { v, x, h = 0n }, m } of sig.res.values()) { const k = m & h; w0 |= k & ~x & ~v; w1 |= k & ~x & v; wx |= k & x & ~v; }
  for (const { val: { v, x, h = 0n }, m: all } of sig.res.values()) {
    const m = tri ? all & ~h : all;
    k0 |= m & ~x & ~v; k1 |= m & ~x & v; kx |= m & x & ~v;
  }
  let v, x;
  if (kind === 'and') { v = k1 & ~k0 & ~kx; x = kx & ~k0; }
  else if (kind === 'or') { v = k1; x = kx & ~k1; }
  else { const bad = kx | (k0 & k1); v = k1 & ~bad; x = bad; }
  const none = M & ~(k0 | k1 | kx);   // only z drivers
  if (tri) {
    x |= none & (wx | (kind === 'tri0' ? w1 : w0));   // (a pull the other way)
    return V.mk(w, kind === 'tri0' ? v : v | (none & ~x), x, sig.t.s);
  }
  return V.mk(w, v | none, x | none, sig.t.s);
}

// The value of sig without the driver of process id (a glue of an inout connected to a part of a signal, #4360): the
// other drivers' resolved value; a forced signal's own value
// (path: of the element of a record or an array that is read, #11176)
export const resolveExcept = (sig, id, path = null) => (!sig.forced && sig.parts ? elementsExcept(sig, path ?? [], id)
  : path ? path.reduce((v, k) => v?.[k], sig.val) : sig.forced || !sig.res ? sig.val : resolve(sig, id));

// std_logic / Verilog wire resolution of the drivers of sig, per bit as IEEE 1164's resolution table (#3926): an X or
// a strong 0 and 1 make X, else a strong value wins; with none, a W or a weak L and H make W, else the weak value
// (L, H) wins; Z when every driver is Z (the 'U' of std_logic is X here, and a '-' too but its only driver's, which stays, #9708). Verilog's drivers are all strong.
// Bits no driver has assigned yet keep the signal's current value. except: a driver left out, whose bits no other
// driver has assigned are Z (an inout's value seen from one side of its connection, #4360).
export const resolve = (sig, except) => (sig.supply ? supplied(sig, driven(sig, except)) : driven(sig, except));
// (a supply's strength, pullup (supply1): over a strong driver's, #11221; both, unknown)
function supplied({ t, supply: { up, down } }, { v, x, h = 0n, d = 0n }) {
  const none = ~(up | down);
  return V.weak(V.mk(t.w, (v & none) | (up & ~down), (x & none) | (up & down), t.s), h & none, d & none);
}
function driven(sig, except) {
  if (sig.wired && except === undefined) return resolveWired(sig);
  const w = sig.t.w, M = V.mask(w);
  let s0 = 0n, s1 = 0n, sx = 0n, w0 = 0n, w1 = 0n, wx = 0n, dash = 0n, D = except === undefined ? 0n : M;
  for (const [key, { val: { v, x, h = 0n, d = 0n }, m }] of sig.res) {
    if (key === except) continue;
    dash = (dash & ~m) | (d & m & ~D);
    D |= m;
    const st = m & ~h, wk = m & h;
    s0 |= st & ~x & ~v; s1 |= st & ~x & v; sx |= st & x & ~v;
    w0 |= wk & ~x & ~v; w1 |= wk & ~x & v; wx |= wk & x & ~v;
  }
  const bad = sx | (s0 & s1), strong = s0 | s1 | bad;
  const W = ~strong & (wx | (w0 & w1)), H = ~strong & ~W & w1, L = ~strong & ~W & w0;
  const zb = D & ~(strong | w0 | w1 | wx);
  const cur = sig.val, und = M & ~D;
  const v = (((s1 & ~bad) | H | zb) & D) | (cur.v & und);
  const x = ((bad | W | zb) & D) | (cur.x & und);
  return V.weak(V.mk(w, v, x, sig.t.s), ((W | H | L) & D) | ((cur.h || 0n) & und), dash | ((cur.d || 0n) & und));
}

// The bits of a net that a process may drive (#10896): a continuous assignment's or a connection's target, its place a constant; all of them
// when its place is not, or when it is another kind of process (a native model)
const mayDrive = (p, sig) => (p.body?.k === 'asg' ? targetBits(p.body.target, sig) : V.mask(sig.t.w));

// a SystemVerilog program's initial procedure (its threads share it): reactive, and the simulation's end when all have ended
const isProgram = p => p.mode === 'initial' && !p.init && !!p.inst?.mod?.program;
// an item left in the heap that will do nothing: a transaction its driver deleted, the timeout of a wait another event
// ended, the delay of a thread that was ended (`disable fork`, kill()): no event, its time never the simulation's (#9492)
const isDead = it => !!it.cancelled || (it.timeout !== undefined && it.timeout.fired) || (it.wake !== undefined && it.wake.done);
const less = (x, y) => x.t < y.t || (x.t === y.t && x.s < y.s);

// whether a process's statements have one that waits or ends the run, which a later turn of them may reach (#12089)
const WAITS = new Set(['delay', 'event', 'wait', 'task', 'fork', 'waitfork', 'svtask']);
function endsTurns(body) {
  let found = false;
  walk(body, x => {
    if (WAITS.has(x.k) || x.intra || (x.k === 'sys' && /^\$(finish|stop|fatal)$/.test(x.name))) found = true;
    return !found;
  });
  return found;
}

const sameBit = (a, b, pos) => !['v', 'x', 'h', 'd'].some(k => (((a[k] || 0n) ^ (b[k] || 0n)) >> BigInt(pos)) & 1n);
function bitOf(v, pos) {
  const P = BigInt(pos);
  if ((v.x >> P) & 1n) return 2;
  return Number((v.v >> P) & 1n);
}

export class Simulator {
  constructor(design, opts = {}) {
    this.design = design;
    this.opts = opts;
    this.files = opts.files || new Map();
    this.maxWaveEvents = opts.maxWaveEvents ?? 5_000_000;
    // (waveTail(sig): the changes of a signal's waveform kept, its last ones (its wave.dropped: those let go before),
    // none of the recording's limit then: a run that shows only its end, the MCP's simulate, in memory bounded by its
    // signals however long it runs, #3503)
    this.waveTail = opts.waveTail || null;
    this.maxDeltas = opts.maxDeltas ?? 10_000;
    // (the rounds of processes woken in one delta: a Verilog loop's blocking writes take effect at once and start no other
    // delta. Far more than a chain of gates or the messages between a test bench's processes at one time need, #9586)
    this.maxRounds = opts.maxRounds ?? 100 * this.maxDeltas;
    this.onLog = opts.onLog || null;
    this.reset();
  }

  reset() {
    this.opts.dpi?.reset?.();   // (the DPI's C, its globals as they start, #8852)
    this.now = 0;
    this.stamp = 0;
    this.settled = -1;   // the stamp of the last delta when it settled (force)
    this.heap = new Heap();
    this.active = [];
    this.nbaQ = [];
    this.several = false;       // (a VHDL signal has several writes in nbaQ: made as one, sim-drivers.js, #11131)
    this.idleDelta = false;     // (assignments that change nothing were made: their delta cycle counts, sim-fast.js)
    this.disabled = this.design.disables ? new Set([...this.design.disables.values()].flatMap(d => d.to)) : null;
    this.runs = new Map();      // of each block a disable may name: its runs (entered)
    this.born = 0;
    this.inside = new Map();    // of each block a disable may name: the threads forked in its runs, ended or not (#11168)
    this.inactive = [];         // Verilog `#0`: resume once no active event is left
    this.nextDelta = [];        // VHDL `wait for 0 ns`: resume in the next delta
    this.reactiveQ = [];        // SystemVerilog programs' processes, run once the time step's design has settled (#8814)
    this.drvTx = new Map();     // VHDL drivers: proc -> Map(target key -> pending heap items)
    this.log = [];
    this.finished = null;
    this.waveEvents = 0;
    this.waveTruncated = false;
    this.monitors = [];
    this.strobes = [];
    this.deferred = [];   // (a qualified if's or case's violations, #8034: { rt, entry }, reported at the time step's end)
    this.rngState = (this.opts.seed >>> 0) || 0x12345678;   // ($random / $urandom with no seed variable: the run's seed, opts.seed, #8689)
    this.writeBuf = '';
    this.timeFormat = null;   // ($timeformat's, interp-format.js, #11111)
    this.started = false;
    this.delta = 0;        // (the delta of the time step, a debugger's stop's, #6650)
    this.stopped = null;   // (where a debugger stopped the run: sim-debug.js's where(), its process `rt`)
    this.curRt = null;
    if (this.dbg) { this.dbg.mode = null; this.dbg.update(); }   // (a restart: its breakpoints kept, no step going on)
    this.stats = { deltas: 0, events: 0, procRuns: 0 };
    this.cov?.clear();   // (its coverage counted again, #8661)
    this.statics = new Map();   // the variables of the static Verilog tasks and functions (interp.js calleeFrame)
    for (const s of this.design.signals) {
      s.val = Array.isArray(s.init) ? s.init.map(x => x) : s.init;
      s.prev = null;
      for (const w of s.watches ?? []) Object.assign(w, { prev: null, lastT: undefined, evStamp: -1 });
      s.evStamp = -1;
      s.queued = null;   // (the nbaQ that has a VHDL write of it, nba)
      s.lastT = undefined;   // time of the last event (VHDL 'last_event / 'stable(T))
      s.waiters = new Set();
      s.forced = null;
      s.parts = null;
      // (a fixed array's none; a test bench's strings, queues and associative arrays recorded too, #8782)
      s.wave = Array.isArray(s.init) && !V.isSvType(s.t) ? null : { t: [0], v: [s.val] };
    }
    this.rts = this.design.procs.map(p => ({ p, gen: null, native: null, done: false, rec: null, ctx: null, fork: null, parent: null, kids: null, waitKids: false, evWaits: 0 }));
    // Resolved signals: a logic signal with several drivers (VHDL processes / concurrent
    // statements, Verilog continuous assignments and port connections; all the procedural code of
    // a Verilog module counts as one driver) keeps one value per driver and resolves them.
    const drivers = new Map(), nets = new Map();   // (nets: the bits of each Verilog net that a driver may write)
    for (const p of this.design.procs) {
      for (const sig of [...(p.writes || []), ...givenSignals(p)]) {
        if (sig.kind === 'var' && p.lang === 'vhdl') continue;   // (a shared variable has no drivers: the last value written stays, #11513)
        if (sig.netZ) nets.set(sig, (nets.get(sig) ?? 0n) | mayDrive(p, sig));
        if (!drivers.has(sig)) drivers.set(sig, new Set());
        drivers.get(sig).add(driverKey(p));
      }
    }
    for (const s of this.design.signals) {
      // a Verilog net starts at x (its drivers' initial value) on the bits that something drives, at z on the others
      if (s.netZ && drivers.has(s)) { const z = V.mask(s.t.w) & ~nets.get(s); s.val = V.mk(s.t.w, z, V.mask(s.t.w), s.t.s); if (s.wave) s.wave.v[0] = s.val; }
      // (a Verilog reg's initializer is its procedural driver's value, #4360: `reg c = 1` on an inout port)
      if (s.net === 'reg' && s.hasInit && drivers.has(s)) drivers.get(s).add('vproc');
      s.res = !Array.isArray(s.init) && s.t.kind === 'logic' && (drivers.get(s)?.size > 1 || s.bidir || (s.wired && drivers.get(s)?.size)) ? new Map() : null;
      if (s.res && s.net === 'reg' && s.hasInit) s.res.set('vproc', { val: s.init, m: V.mask(s.t.w) });
    }
    // (a netlist's flip-flop drives its INIT from the start, on a net of several drivers too, #11193)
    for (const p of this.design.procs) for (const [sig, val] of p.nativeInit ?? []) sig.res?.set(driverKey(p), { val, m: V.mask(sig.t.w) });
    for (const p of this.design.procs) if (p.supply) for (const sig of rootsOf(p.body.target)) {
      const s = sig.supply ??= { up: 0n, down: 0n };
      s[p.pull === 'pullup' ? 'up' : 'down'] |= targetBits(p.body.target, sig);
    }
    elementDrivers(this.design.procs, drivers, driverKey);
    openPorts(this.design);
    this.driversStart = firstDrivers(this.design, driverKey);
    this.ports = portOrder(this.design.procs);
    this.held = new Map();   // (a VHDL design's writes of this delta to the signals that ports' parts drive: settlePorts)
  }

  // ---------------------------------------------------------- logging
  emit(entry) {
    entry.time = this.now;
    if (this.curProc) { entry.file ??= this.curProc.file; entry.line ??= this.curProc.loc?.line; entry.scope ??= this.curProc.inst?.path; }
    this.log.push(entry);
    if (this.log.length > 20000) this.log.splice(0, 1000);
    this.onLog?.(entry);
  }
  print(text, newline = true) {
    if (!newline) { this.writeBuf += text; return; }
    const full = this.writeBuf + text;
    this.writeBuf = '';
    for (const line of full.split('\n')) this.emit({ kind: 'print', text: line });
  }
  report(sev, msg, loc) {
    this.emit({ kind: sev, text: msg, line: loc?.line, file: this.curProc?.file, proc: this.curProc?.name });
  }
  // a deferred report (#8034): its process's, dropped if the process runs again in this time step, else reported at its end
  defer(sev, msg, loc) {
    const p = this.curProc;
    this.deferred.push({ rt: this.curRt, entry: { kind: sev, text: msg, line: loc?.line, file: p?.file, proc: p?.name, scope: p?.inst?.path } });
  }
  flushDeferred() { if (this.deferred.length) { const d = this.deferred; this.deferred = []; for (const { entry } of d) this.emit(entry); } }
  strobe(fn) { this.strobes.push(fn); }
  monitor(args, ctx) {
    this.monitors = [{ args, ctx: { ...ctx }, last: null }];
  }
  finish(reason = 'finish') {
    if (!this.finished) {
      this.flushDeferred();   // (the time step's violations, before it ends, #8034)
      this.finished = reason;
      const why = reason === 'program' ? 'its program blocks ended' : `$${reason}`;   // (a program's implicit $finish, #8814)
      this.emit({ kind: 'note', text: `simulation ${reason === 'stop' ? 'stopped' : 'finished'} (${why}) at ${formatTime(this.now)}` });
    }
  }
  random() {
    // xorshift32
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x >>> 0;
    return x | 0;
  }

  readmem(file, L, radix, ctx) {
    let text = this.files.get(file);
    if (text === undefined) {
      const base = file.split('/').pop();
      for (const [k, v] of this.files) if (k.split('/').pop() === base) { text = v; break; }
    }
    if (text === undefined) { this.report('error', `$readmem: file '${file}' not found in project`); return; }
    let root = L; while (root.base) root = root.base;
    const t = root.t;
    if (t.kind !== 'array') { this.report('error', '$readmem target must be a memory'); return; }
    let arr = root.k === 'sig' ? root.sig.val.slice() : locFrame(root, ctx)[root.i].slice();
    let idx = t.left;
    const step = t.left <= t.right ? 1 : -1;
    const clean = text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const tok of clean.split(/\s+/).filter(Boolean)) {
      if (tok[0] === '@') { idx = parseInt(tok.slice(1), 16); continue; }
      const k = idx - t.lo;
      if (k < 0 || k >= arr.length) break;
      const digits = tok.replace(/_/g, '').toLowerCase();
      let bits = '';
      for (const d of digits) {
        if (d === 'x' || d === 'z') bits += d.repeat(radix === 16 ? 4 : 1);
        else bits += parseInt(d, radix).toString(2).padStart(radix === 16 ? 4 : 1, '0');
      }
      arr[k] = V.resize(V.fromBits(bits), t.elem.w);
      idx += step;
    }
    if (root.k === 'sig') this.setSignal(root.sig, arr);
    else locFrame(root, ctx)[root.i] = arr;
  }

  // ---------------------------------------------------------- signal updates
  write(wr, val, drv = this.curProc) {
    const sig = wr.sig;
    if (sig.res || sig.parts) { this.writeResolved(sig, wr, val, drv); return; }
    if (wr.elem != null && !wr.path && Array.isArray(sig.val) && !V.isSvType(sig.t) && !sig.split) {
      // memory element: compare and update that element only (the array is the signal's own; a queue's or a dynamic
      // array's, its waveform's values, a new one, #8782; so one with a process that waits for a part of it, whose old value is read, #11318)
      const arr = sig.val;
      if (sig.forced || wr.elem < 0 || wr.elem >= arr.length) return;
      const old = arr[wr.elem], nv = applyElem(old, wr, val);
      if (sameDeep(old, nv)) return;   // (a string element too: SystemVerilog's, #8782)
      arr[wr.elem] = nv;
      this.changed(sig, arr, arr);
      return;
    }
    this.setSignal(sig, applyWrite(sig.val, wr, val));
  }
  writeResolved(sig, wr, val, drv) { this.driveAll(sig, [{ wr, val, drv }]); }
  // the drivers of sig given the writes q ({ wr, val, drv }), then its resolved value: one change (#11131)
  driveAll(sig, q) { if (!this.ports || !holdWrites(this, sig, q)) this.driveNow(sig, q); }
  driveNow(sig, q) {
    const before = sig.val;
    let moved = new Set();
    if (sig.parts) { const to = driveElements(sig, q, driverKey); moved = to.moved; this.setSignal(sig, to.val); }
    else {
      for (const { wr, val, drv } of q) if (this.drive(sig, wr, val, drv)) moved.add(drv);
      this.setSignal(sig, resolve(sig));
    }
    // (the drivers changed and their resolved value did not: an inout's glues read it without their own, #10880)
    if (sig.bidir && sig.val === before && moved.size) for (const rec of [...sig.waiters]) if (rec.rt.p.part && (moved.size > 1 || !moved.has(rec.rt.p))) this.fire(rec, 'event');
  }
  // one driver of sig given a write: whether it changed
  drive(sig, wr, val, drv) {
    const key = drv ? driverKey(drv) : 'ext', w = sig.t.w;
    let d = sig.res.get(key);
    if (!d) { d = { val: V.allX(w, sig.t.s), m: 0n }; sig.res.set(key, d); }
    const was = d.val, m = d.m;
    d.val = applyWrite(d.val, wr, val);
    d.m |= (wr.whole ? V.mask(w) : (V.mask(Math.min(wr.lo + wr.w, w)) & ~V.mask(Math.max(wr.lo, 0)))) & ~(drv?.open?.of(sig, []) ?? 0n);
    return d.m !== m || !V.same(was, d.val);
  }
  // vhdl: a VHDL signal assignment's (its driver's transactions, sim-drivers.js); several: a signal has two in this delta
  nba(wr, val, vhdl = false) {
    if (vhdl) { if (wr.sig.queued === this.nbaQ) this.several = true; else wr.sig.queued = this.nbaQ; }
    this.nbaQ.push({ wr, val, drv: this.curProc, vhdl });
  }
  // mech: { mech: 'inertial' | 'transport', reject: ps | null, cont: waveform element > 1, vhdl: a VHDL assignment's }
  after(wr, val, delay, nb, mech = null) {
    const t = this.now + delay;
    const item = { upd: true, wr, val, nb, vh: !!mech, vhdl: !!mech?.vhdl, t, drv: this.curProc };
    if (mech) this.preempt(wr, val, t, mech, item);
    this.heap.push(t, item);
  }
  // The current process's driver of `wr` given a new transaction (val at time t): its pending ones replaced as sim-drivers.js
  // says; item: the transaction, null for one of this delta (nba's).
  preempt(wr, val, t, mech, item) {
    const p = this.curProc;
    if (!p) return;
    let m = this.drvTx.get(p);
    if (!m) { if (!item) return; m = new Map(); this.drvTx.set(p, m); }
    const { sig } = wr, old = (m.get(sig) || []).filter(it => !it.cancelled && it.t > this.now);
    // (those of this delta: the queue's last ones, the process's own)
    const own = [];
    if (item && mech.vhdl) for (let k = this.nbaQ.length - 1; k >= 0 && this.nbaQ[k].drv === p; k--) if (this.nbaQ[k].wr.sig === sig) { this.nbaQ[k].t = this.now; own.unshift(this.nbaQ[k]); }
    if (own.length) this.several = true;   // (what is left of them is commitAll's)
    replaceTransactions(own.length ? [...own, ...old] : old, wr, val, t, mech, this.now);
    const live = old.filter(it => !it.cancelled);
    if (item) live.push(item);
    if (live.length) m.set(sig, live); else m.delete(sig);
  }

  /** The register sig of the processes procs given the value val, as a power-up does: their drivers hold it too, and the bits that
   *  another process drives (a constant's) keep theirs. */
  deposit(sig, val, procs) {
    const keys = new Set(procs.map(driverKey)), mix = (a, m) => V.weak(V.mk(sig.t.w, (a.v & m) | (val.v & ~m), (a.x & m) | (val.x & ~m), sig.t.s), (a.h ?? 0n) & m, (a.d ?? 0n) & m);
    let others = 0n;
    for (const [key, d] of sig.res ?? []) if (keys.has(key)) d.val = mix(d.val, ~d.m); else others |= d.m;
    this.setSignal(sig, others ? mix(sig.val, others) : val);
  }

  setSignal(sig, nv) {
    if (sig.forced) return;
    const old = sig.val;
    if (Array.isArray(nv) || nv instanceof Map) {
      // (strings' and associative arrays' elements too: sameDeep, #8782)
      if (sameDeep(nv, old)) return;
    } else if (V.isObj(old) || V.isObj(nv)) {
      if (old === nv) return;   // (a class handle: the same object, #8804)
    } else if (old?.str !== undefined || nv?.str !== undefined) {
      if (old?.str === nv?.str) return;   // (a string signal: its text; V.same took any two strings as equal)
    } else if (!Array.isArray(old) && V.same(old, nv) && old.w === nv.w) return;
    this.changed(sig, old, nv);
  }

  // the parts of sig whose own events its process reads (S'last_value of a record's field, #11310)
  watchParts(sig, old, nv) {
    for (const w of sig.watches) if (!samePart(w.part, sig, old, nv)) Object.assign(w, { prev: partAt(w.part, sig, old, { probe: true }), lastT: this.now, evStamp: this.stamp });
  }

  // sig changed from old to nv (already compared): record it and wake the waiting processes
  changed(sig, old, nv) {
    if (sig.watches) this.watchParts(sig, old, nv);
    sig.prev = old;
    sig.val = nv;
    sig.evStamp = this.stamp;
    sig.lastT = this.now;
    this.stats.events++;
    sig.cov?.(old, nv);   // (a signal its coverage watches, #8661: sim-coverage.js)
    if (sig.wave && !this.waveTruncated) {
      const w = sig.wave, n = w.t.length;
      if (w.t[n - 1] === this.now) {
        w.v[n - 1] = nv;
        if (n >= 2 && (V.isSvType(sig.t) ? sameDeep(w.v[n - 2], nv) : V.same(w.v[n - 2], nv))) { w.t.pop(); w.v.pop(); }
      } else { w.t.push(this.now); w.v.push(nv); }
      if (this.waveTail) {
        // (one more than asked: the one before, which a glitch of this time step back to it pops)
        const keep = this.waveTail(sig) + 1, n2 = w.t.length;
        if (n2 > 2 * keep) { w.t.splice(0, n2 - keep); w.v.splice(0, n2 - keep); w.dropped = (w.dropped || 0) + n2 - keep; }
      } else if (++this.waveEvents > this.maxWaveEvents) {
        this.waveTruncated = true;
        this.emit({ kind: 'warning', text: 'waveform recording limit reached; further changes are not recorded' });
      }
    }
    // (a clocking block's event: its inputs sampled before any process wakes, #8836)
    if (sig.clocking) for (const f of sig.clocking) f(old, nv, this);
    if (sig.waiters.size) this.wake(sig, old, nv);
  }

  // The processes waiting on sig (a signal, or a block's or a task's local variable's watch, #8895) whose event its
  // change from old to nv is: woken.
  wake(sig, old, nv) {
    for (const rec of [...sig.waiters]) {
      if (rec.fired) continue;
      for (const tr of rec.triggers) {
        if (tr.sig !== sig || (tr.of && samePart(tr.of, sig, old, nv))) continue;   // (another part of it changed, #11318)
        if (tr.edge !== 'any' || tr.pos != null) {   // pos null: whole signal (an edge is on its LSB)
          if (Array.isArray(nv)) { if (tr.edge !== 'any') continue; }
          else {
            const pos = tr.pos ?? 0;
            const o = old && !Array.isArray(old) ? bitOf(old, pos) : 2, n = bitOf(nv, pos);
            if (o === n && (tr.edge !== 'any' || sameBit(old, nv, pos))) continue;   // (x to z, 1 to H: a change too, #11190)
            if (tr.edge === 'pos' && !((o === 0) || (o === 2 && n === 1))) continue;
            if (tr.edge === 'neg' && !((o === 1) || (o === 2 && n === 0))) continue;
          }
        }
        this.fire(rec, 'event');
        break;
      }
    }
  }

  // Force a signal from the UI / stimulus (overrides drivers until released).
  force(sig, val) {
    // (the first force after a settled delta starts a new one: a process it wakes must not take the last
    // edge of a clock, in that delta, for a new one; the forces before the next run share that delta, #431)
    if (this.settled === this.stamp) this.stamp++;
    sig.forced = null;
    this.setSignal(sig, Array.isArray(val) ? val : V.withSign(V.resize(val, sig.t.w), sig.t.s));
    sig.forced = sig.val;
  }
  release(sig) {
    sig.forced = null;
    // let drivers re-evaluate: wake every process that drives this signal
    for (const rt of this.rts) if (!rt.done && rt.rec && rt.p.writes?.has(sig)) this.fire(rt.rec, 'event');
  }

  // Schedule stimulus: list of { t(ps), val } writes; optional repeating clock.
  addStimulus(sig, events) {
    for (const ev of events) this.heap.push(ev.t, { stim: true, sig, val: ev.val });
  }
  addClock(sig, { period, duty = 0.5, offset = 0, startHigh = false, until = Infinity }) {
    const hi = Math.round(period * duty), lo = period - hi;
    const first = startHigh ? V.ONE : V.ZERO;
    this.heap.push(offset, { clock: true, sig, val: first, hi, lo, until });
  }

  // ---------------------------------------------------------- processes
  fire(rec, why) {
    if (rec.fired) return;
    rec.fired = true;
    // (a native primitive's waiter stays in its triggers' sets, #695)
    if (!rec.fixed) for (const tr of rec.triggers) tr.sig.waiters.delete(rec);
    this.active.push({ rt: rec.rt, val: why });
  }

  /** The frame (variables) of a design process, once it has started; null before. */
  frameOf(p) { const rt = this.rts[p.id]; rt?.fast?.settle(rt); return rt?.ctx?.frame || null; }

  makeGen(rt) {
    const p = rt.p;
    const ctx = { frame: p.frameInit ? p.frameInit() : [], sim: this, depth: 0, timeUnit: p.timeUnit, scopeName: p.inst.path, budget: newBudget() };
    rt.ctx = ctx;
    const body = p.body, triggers = p.triggers;
    const sim = this;
    switch (p.mode) {
      case 'initial': return (function* () { yield* exec(body, ctx); })();
      case 'loop': return (function* () {
        let turns = 0, most = 0;   // (those in a row with no wait: some, where there is one to reach, #12089; a delay of 0 each time: none)
        for (;;) {
          // (a wait on an event counts though it ends in the same delta: a Verilog blocking assignment wakes its
          // waiters at once, a VHDL port aliased to a Verilog reg too, #5465)
          const t0 = sim.now, s0 = sim.stamp, e0 = rt.evWaits, r0 = sim.stats.procRuns;
          yield* exec(body, ctx);
          if (sim.now !== t0 || sim.stamp !== s0 || rt.evWaits !== e0) { turns = 0; continue; }
          most ||= endsTurns(body) ? 10 * sim.maxDeltas : 1;
          if (sim.deadline && (turns & 1023) === 1023 && Date.now() > sim.deadline) { sim.timedOut = true; throw new SimError('the simulation\'s time limit was reached in a process that does not wait', p.loc); }
          if (++turns >= most || sim.stats.procRuns !== r0) throw new SimError(`process '${p.name}' loops forever without waiting (missing wait/delay?)`, p.loc);
        }
      })();
      case 'wait-first': return (function* () {
        for (;;) { yield { triggers }; yield* exec(body, ctx); }
      })();
      default: // comb / sens / assign / glue: run once then wait on triggers
        return (function* () {
          for (;;) {
            yield* exec(body, ctx);
            if (!triggers.length) { yield { forever: true }; }
            yield { triggers };
          }
        })();
    }
  }

  // A netlist primitive evaluated in JavaScript (core/native.js) has a fixed sensitivity: no generator, and one
  // waiter record, put once in its triggers' sets, that stays there (#695: allocating a record and adding it to
  // and removing it from the sets at each wake were a third of a gate-level model's time)
  startNative(rt) {
    const triggers = rt.p.triggers;
    rt.p.nativeReset?.();   // (its state of a run before: a reset, the emulator's power cycle, #698)
    rt.native = rt.p.native;
    if (!triggers.length) return;
    rt.rec = { rt, triggers, fired: true, fixed: true };   // (fired: its first run is queued)
    for (const tr of triggers) tr.sig.waiters.add(rt.rec);
  }
  processError(rt, e) {
    rt.done = true;
    const msg = e instanceof SimError ? e.message : `internal error: ${e.message}`;
    this.emit({ kind: 'error', text: `${msg} (in ${rt.p.inst.path}/${rt.p.name})`, file: e.loc?.file || rt.p.file, line: e.loc?.line || rt.ctx?.loc?.line || rt.p.loc?.line });
    if (!(e instanceof SimError)) console.error(e);
    this.finish('error');
  }

  resume(rt, val) {
    if (rt.done) return;
    this.curProc = rt.p;
    this.curRt = rt;
    this.stats.procRuns++;
    if (rt.native) {
      try { rt.native(this); } catch (e) { this.processError(rt, e); return; }
      if (rt.rec) rt.rec.fired = false;
      else rt.done = true;   // (no input: it waits forever)
      return;
    }
    if (this.deferred.length) this.deferred = this.deferred.filter(d => d.rt !== rt);
    if (rt.ctx?.budget) rt.ctx.budget.n = 0;   // (a run's budget of iterations, #3525)
    if (rt.direct && rt.waits && !this.dbg?.on) { this.runDirect(rt); return; }
    if (rt.fast && rt.waits) {
      if (!this.dbg?.on && !this.cov && rt.fast.run(this, rt)) { this.waitAgain(rt); return; }
      rt.fast.settle(rt);
    }
    for (;;) {
      let r;
      try {
        r = rt.gen.next(val);
      } catch (e) {
        this.processError(rt, e);
        return;
      }
      if (r.done) {
        rt.done = true;
        if (rt.proc) this.procEnded(rt);   // (its process's await(), #8665)
        if (rt.fork) this.threadDone(rt);
        else if (this.programProcs && isProgram(rt.p) && !--this.programProcs) this.finish('program');
        return;
      }
      const req = r.value;
      // (a debugger's stop, #6650: the run ends here, the process goes on from its statement when it is resumed; its
      // debugger, sim.dbg, sim-debug.js's simDebugger(sim), loaded by those who debug, not at the app's start-up)
      if (req.stop) { this.stopped = { ...req.stop, rt }; rt.waits = false; return; }
      this.dbg?.yielded(rt);
      if (req.delay !== undefined) {
        // VHDL `wait for 0 ns` resumes after the pending signal updates (next delta);
        // Verilog `#0` stays in the current one, after every active event (its inactive region, IEEE 1800-2017 4.4.2, #11135)
        if (req.delay <= 0) (rt.p.lang === 'vhdl' ? this.nextDelta : this.inactive).push({ rt, val: 'delay' });
        else this.heap.push(this.now + req.delay, rt.parked = { wake: rt });
      } else if (req.triggers) {
        const rec = { rt, triggers: req.triggers, fired: false };
        for (const tr of req.triggers) tr.sig.waiters.add(rec);
        if (req.deadline != null) this.heap.push(req.deadline, { timeout: rec });
        rt.rec = rt.parked = rec;
        rt.waits = true;   // (its generator at its wait: a plain connection's next run may be direct, runDirect)
        for (let t = rt; t; t = t.parent) t.evWaits++;   // (a fork's thread: its process's too)
      } else if (req.forever) {
        rt.done = true;   // (a thread blocked forever never completes its fork)
        rt.parked = 'ever';
      } else if (req.fork) {
        if (this.spawn(rt, req.fork, req.ctx)) { val = undefined; continue; }
      } else if (req.waitFork) {
        if (!rt.kids?.size) { val = undefined; continue; }
        rt.waitKids = true;
        rt.parked = 'kids';
      } else if (req.disableFork) {
        this.killKids(rt);
        val = undefined; continue;
      } else if (req.disable) {   // (blocks and tasks another thread may run, and this one, #11134)
        this.disable(req.disable, req.mine);
        if (rt.done) return;
        val = undefined; continue;
      } else if (req.kill) {   // (a process's kill(): its thread, maybe this one or one it runs in, #8665)
        this.killProcess(req.kill);
        if (rt.done) return;
        val = undefined; continue;
      }
      return;
    }
  }

  // A plain connection's run (sim-direct.js, #9262) in place of its generator's turn from its wait to its wait: what exec
  // does of its assignment, then its waiter put back, the last of its signals' (the order the processes wake in)
  runDirect(rt) {
    const { s, wr, value } = rt.direct;
    try {
      this.cov?.st(s);
      rt.ctx.loc = s.loc;
      this.write(wr, value());
    } catch (e) { this.processError(rt, e); return; }
    this.waitAgain(rt);
  }
  // process rt, run without its generator, waits on its signals again, the last of each one's waiters
  waitAgain(rt) {
    const { rec } = rt;
    rec.fired = false;
    for (const tr of rec.triggers) tr.sig.waiters.add(rec);
    rt.evWaits++;
  }

  // ---------------------------------------------------------- fork / join threads
  // Start one child thread per branch of fork statement s (run by thread rt, in context ctx). The
  // children share the process (driver identity, frame) and start in the current delta, after the
  // running thread. Returns true when rt goes on at once (join_none).
  spawn(rt, s, ctx) {
    const F = { parent: rt, mode: s.join, left: s.branches.length, woke: s.join === 'none' };
    rt.parked = F;
    if (!rt.kids) rt.kids = new Set();
    for (const b of s.branches) {
      const cctx = { ...ctx };
      const kid = { p: rt.p, gen: exec(b, cctx), done: false, rec: null, ctx: cctx, fork: F, parent: rt, kids: null, waitKids: false, evWaits: 0, born: ++this.born };
      rt.kids.add(kid);
      if (this.disabled) this.forkedIn(rt, kid);
      this.active.push({ rt: kid, val: undefined });
    }
    return F.woke;
  }
  // child thread kid finished: wake the thread waiting on its fork / on `wait fork`
  threadDone(kid) {
    const F = kid.fork, par = kid.parent;
    par.kids.delete(kid);
    this.leftBy(kid, par);
    F.left--;
    if (!F.woke && (F.mode === 'any' || F.left === 0)) { F.woke = true; this.active.push({ rt: par, val: 'fork' }); }
    else if (par.waitKids && !par.kids.size) { par.waitKids = false; this.active.push({ rt: par, val: 'fork' }); }
  }
  // `disable name` (IEEE 1800-2017 9.6.2, #11134): the runs of the blocks, forks and tasks `to` end, whichever threads they are
  // in, with the threads forked in them; each goes on after its block, now (guarded, interp.js), this one's too.
  entered(t) {
    const act = { t, rt: this.curRt, since: this.born, off: false };
    if (!this.runs.has(t)) this.runs.set(t, new Set());
    this.runs.get(t).add(act);
    (act.rt.in ??= []).push(act);
    return act;
  }
  left(t, act) { if (this.runs.get(t)?.delete(act)) act.rt.in.splice(act.rt.in.lastIndexOf(act), 1); }
  // Thread kid is of every run of such a block that its parent rt is in, or was forked in: `disable` of one ends it, its run over or
  // not (join_any and join_none leave it running, #11168)
  forkedIn(rt, kid) {
    const of = new Set([...(rt.from || []), ...(rt.in || [])]);
    if (!of.size) return;
    kid.from = of;
    for (const { t } of of) { if (!this.inside.has(t)) this.inside.set(t, new Set()); this.inside.get(t).add(kid); }
  }
  // Thread kid ended: the threads it leaves running are of its parent's, which a `disable fork` of it ends too
  leftBy(kid, par) {
    for (const { t } of kid.from || []) this.inside.get(t).delete(kid);
    kid.strayOf?.delete(kid);
    if (!kid.kids?.size && !kid.strays?.size) return;
    const into = kid.strayOf ?? (par.strays ??= new Set());   // (its parent ended before it: where it was itself)
    for (const k of [...kid.kids, ...(kid.strays || [])]) { into.add(k); k.strayOf = into; }
  }
  // mine: a block that the thread itself is in: its run there and what its runs left running; another thread's runs stay
  disable(to, mine = false) {
    const own = mine ? this.curRt.in?.findLast(a => to.includes(a.t)) : null;
    for (const t of to) for (const act of this.runs.get(t) || []) {
      if (own && act !== own) continue;
      const { rt } = act;
      if (rt.killed) { this.left(t, act); continue; }
      act.off = true;
      for (const kid of rt.kids || []) if (kid.born > act.since) { this.killThread(kid); rt.kids.delete(kid); }
      if (rt !== this.curRt) this.unpark(rt);
    }
    for (const t of to) for (const kid of [...(this.inside.get(t) || [])]) if (!kid.killed && (!own || [...kid.from].some(a => a.t === t && a.rt === own.rt))) this.killProcess(kid);
  }
  // Thread rt resumed now, whatever it waits for (nothing: it is to run already)
  unpark(rt) {
    const p = rt.parked;
    rt.parked = null;
    if (!p) return;
    if (p === 'ever') rt.done = false;
    else if (p === 'kids') { if (!rt.waitKids) return; rt.waitKids = false; }
    else if (p.triggers) { this.fire(p, 'disable'); return; }
    else if (p.wake) p.cancelled = true;
    else { if (p.woke) return; p.woke = true; }
    this.active.push({ rt, val: 'disable' });
  }
  // `disable fork`: terminate every child thread of rt (and their descendants)
  killKids(rt) {
    for (const kid of rt.strays || []) this.killThread(kid);
    rt.strays?.clear();
    if (!rt.kids) return;
    for (const kid of rt.kids) this.killThread(kid);
    rt.kids.clear();
  }
  killThread(kid) {
    kid.done = kid.killed = true;
    for (const { t } of kid.from || []) this.inside.get(t).delete(kid);
    if (kid.proc) this.procEnded(kid);
    const rec = kid.rec;
    if (rec && !rec.fired) { rec.fired = true; for (const tr of rec.triggers) tr.sig.waiters.delete(rec); }
    this.killKids(kid);
  }

  // a process's kill() (sv-process.js, #8665): thread rt and its forks' threads end; a fork's branch counts as done
  killProcess(rt) {
    this.killThread(rt);
    if (rt.fork && rt.parent.kids?.has(rt)) this.threadDone(rt);
  }
  // thread rt ended: those waiting on its process's await() look again
  procEnded(rt) {
    const s = rt.proc.sig;
    this.changed(s, s.val, s.val === V.ZERO ? V.ONE : V.ZERO);
  }

  start() {
    if (this.started) return;
    this.started = true;
    for (const mod of this.design.pathDelays ?? []) this.emit({ kind: 'warning', text: `module ${mod.name}: the path delays of its specify block are not simulated`, file: mod.file, line: mod.pathDelay.line });
    this.driversStart();   // (the values that the signals start from, #11148)
    // (variable initializers evaluated at time 0 first: integer b = a + 1; IEEE 1800-2017 10.5)
    // (a SystemVerilog program's initial procedures: when they have all ended, the simulation ends, IEEE 1800 24.7, #8814)
    this.programProcs = this.rts.filter(r => isProgram(r.p)).length;
    this.hasPrograms = this.programProcs > 0;
    const direct = this.opts.direct !== false && !interpretAll();   // (the plain connections: sim-direct.js, #9262)
    const numbers = direct && this.opts.numbers !== false;   // (the VHDL processes on plain numbers: sim-fast.js, #10578)
    // (an always_comb's and an always_latch's first run: after every initial and always has started, IEEE 1800-2017 9.2.2.2.1, #11908)
    const turn = r => (r.p.declInit ? 0 : r.p.comb ? 2 : 1);
    for (const rt of [0, 1, 2].flatMap(k => this.rts.filter(r => turn(r) === k))) {
      if (rt.p.mode === 'native') this.startNative(rt);
      else { rt.gen = this.makeGen(rt); if (direct) rt.direct = directOf(rt.p); if (numbers && !rt.direct) rt.fast = fastOf(rt.p); }
      this.active.push({ rt, val: undefined });
    }
  }

  // Process one simulation time step (all deltas at this.now).
  deltaLoop() {
    let deltas = 0, rounds = 0;
    const loops = (limit) => {
      this.emit({ kind: 'error', text: `delta cycle limit (${limit}) exceeded at ${formatTime(this.now)}: combinational loop?` });
      this.finish('error');
    };
    for (;;) {
      while (this.active.length || this.held.size) {
        if (++rounds > this.maxRounds) { loops(this.maxRounds); return; }
        if (this.ports && settlePorts(this)) { if (this.finished) return; continue; }
        const q = this.active;
        this.active = [];
        for (let i = 0; i < q.length; i++) {
          const { rt } = q[i];
          // (a program's process: in the reactive region, once the design's time step has settled, IEEE 1800 24.3, #8814)
          if (this.hasPrograms && !q[i].reactive && isProgram(rt.p)) { this.reactiveQ.push({ ...q[i], reactive: true }); continue; }
          this.resume(rt, q[i].val);
          if (this.finished) return;     // $finish / error / failure: nothing else runs
          // (a debugger's stop: the rest of the delta kept, its process first, run when the run goes on, #6650)
          if (this.stopped) { this.active = [{ rt, val: undefined }, ...q.slice(i + 1), ...this.active]; return; }
        }
      }
      if (this.inactive.length) { this.active = this.inactive; this.inactive = []; continue; }
      if (!this.nbaQ.length && !this.nextDelta.length && !this.idleDelta) {
        if (this.reactiveQ.length) { this.active = this.reactiveQ; this.reactiveQ = []; continue; }
        this.settled = this.stamp;
        break;
      }
      const q = this.nbaQ;
      this.nbaQ = [];
      this.idleDelta = false;
      this.stamp++;
      this.delta++;
      this.stats.deltas++;
      const one = ({ wr, val, drv }) => { if (wr.locw) wr.locw(val); else this.write(wr, val, drv); };   // (a variable's, #8665)
      if (this.several) { this.several = false; commitAll(this, q, one); } else for (const tx of q) one(tx);
      if (this.nextDelta.length) { this.active.push(...this.nextDelta); this.nextDelta = []; }
      if (++deltas > this.maxDeltas) { loops(this.maxDeltas); return; }
      rounds = 0;
    }
    // end of time step: strobes / monitors
    this.flushDeferred();
    if (this.strobes.length) { const s = this.strobes; this.strobes = []; for (const f of s) this.print(f()); }
    for (const m of this.monitors) {
      // ($time / $stime / $realtime arguments do not trigger a $monitor)
      const vals = m.args.map(a => (a.k === 'str' || (a.k === 'sys' && /^\$(s|real)?time$/.test(a.name)) ? '' : JSON.stringify(evalE(a, m.ctx), (k, v) => (typeof v === 'bigint' ? v.toString() : v))));
      const key = vals.join('|');
      if (key !== m.last) { m.last = key; this.print(formatDisplay(m.args, m.ctx)); }
    }
  }

  // Run until absolute time `until` (ps) or $finish. Returns a status object. stall: with nothing left to run the time
  // stays the last event's, instead of going on to `until` (Run All, whose chunks' ends are no event's, #9338).
  run(until = Infinity, { maxSteps = Infinity, stall = false } = {}) {
    this.stopped = null;   // (a run after a debugger's stop goes on from it: its debugger's step, if one was asked, #6650)
    this.start();
    let steps = 0, brokeEarly = false;
    try {
      this.runLoop(until, maxSteps, () => { brokeEarly = true; });
    } catch (e) {
      // an error outside a process (a scheduled write that does not fit its target: a string
      // character out of range): reported, the simulation stops, as for an error in a process
      if (!(e instanceof SimError)) throw e;
      this.emit({ kind: 'error', text: e.message, file: e.file, line: e.loc?.line });
      this.finish('error');
    }
    if (!this.finished && !this.stopped && !brokeEarly && until !== Infinity && until > this.now && !(stall && !this.nextItem())) this.now = until;
    if (this.writeBuf) this.print('');
    return { now: this.now, finished: this.finished, pending: !!this.nextItem() || !!this.stopped, stats: this.stats, ...(this.stopped ? { stopped: this.stopped } : {}) };
  }

  runLoop(until, maxSteps, onBreak) {
    let steps = 0;
    if (this.active.length || this.nbaQ.length || this.nextDelta.length || this.idleDelta) this.deltaLoop();
    while (!this.finished && !this.stopped) {
      const top = this.nextItem();
      if (!top || top.t > until) break;
      if (++steps > maxSteps) { onBreak(); break; }
      this.now = top.t;
      this.stamp++;
      this.delta = 0;
      while (this.heap.size && this.heap.peek().t === this.now) {
        const due = [];
        while (this.heap.size && this.heap.peek().t === this.now) due.push(this.heap.pop().item);
        if (due.length === 1 && !due[0].parts) { if (!due[0].cancelled) this.mature(due[0]); } else commitAll(this, due, (item) => this.mature(item));
      }
      this.deltaLoop();
    }
  }

  // An item of the heap whose time has come
  mature(item) {
    if (item.wake) { item.wake.parked = null; this.active.push({ rt: item.wake, val: 'delay' }); }
    else if (item.timeout) { if (!item.timeout.fired) this.fire(item.timeout, 'timeout'); }
    else if (item.upd) {
      // Verilog `<= #d`: NBA region of that step; VHDL `after`: updated before the step's processes run
      if (item.nb && !item.vh) this.nbaQ.push({ wr: item.wr, val: item.val, drv: item.drv });
      else this.write(item.wr, item.val, item.drv);
    }
    else if (item.stim) this.forceOrSet(item.sig, item.val);
    else if (item.fn) item.fn(this);
    else if (item.clock) {
      this.forceOrSet(item.sig, item.val);
      const nxt = item.val.v ? V.ZERO : V.ONE;
      const t = this.now + (item.val.v ? item.hi : item.lo);
      if (t <= item.until) this.heap.push(t, { ...item, val: nxt });
    }
  }

  // Run fn(sim) at absolute time t (ps), inside that time step (before its delta cycles).
  at(t, fn) { this.heap.push(Math.max(t, this.now), { fn }); }
  // the heap's first item that will do something (those before it that will not are taken out, #9492); undefined: none
  nextItem() {
    let top = this.heap.peek();
    while (top && isDead(top.item)) { this.heap.pop(); top = this.heap.peek(); }
    return top;
  }
  /** The time (ps) of the next event scheduled; null when there is none. */
  nextEventTime() { return this.nextItem()?.t ?? null; }

  forceOrSet(sig, val) {
    this.setSignal(sig, V.withSign(V.resize(val, sig.t.w), sig.t.s));
  }

  // value of a signal at time t (from the recorded waveform)
  valueAt(sig, t) {
    const w = sig.wave;
    if (!w) return sig.val;
    let lo = 0, hi = w.t.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (w.t[m] <= t) lo = m; else hi = m - 1; }
    return w.v[lo];
  }
}

// ---------------------------------------------------------- VCD export
export function toVCD(design, sim, { signals = design.signals, timescale = '1ps' } = {}) {
  const ids = new Map();
  let n = 0;
  const idOf = () => { let k = n++, s = ''; do { s += String.fromCharCode(33 + (k % 94)); k = Math.floor(k / 94); } while (k); return s; };
  const lines = [`$date ${new Date().toISOString()} $end`, '$version Silinx $end', `$timescale ${timescale} $end`];
  const emitScope = inst => {
    lines.push(`$scope module ${inst.name} $end`);
    const seen = new Set();
    for (const p of inst.ports) { if (signals.includes(p.sig) && p.sig.wave) { decl(p.name, p.sig); seen.add(p.sig); } }
    for (const s of inst.signals) if (!seen.has(s) && signals.includes(s) && s.wave) decl(s.name, s);
    for (const c of inst.children) emitScope(c);
    lines.push('$upscope $end');
  };
  const decl = (name, s) => {
    if (!ids.has(s)) ids.set(s, idOf());
    // (a test bench's string, queue or associative array: a VCD string, its text svText's, #8782)
    const ty = V.isSvType(s.t) ? 'string' : s.t.kind === 'int' ? 'integer' : s.kind === 'var' || s.net === 'reg' ? 'reg' : 'wire';
    lines.push(`$var ${ty} ${V.isSvType(s.t) ? 1 : s.t.w} ${ids.get(s)} ${name.replace(/\s/g, '_')} $end`);
  };
  emitScope(design.top);
  lines.push('$enddefinitions $end');
  const evs = [];
  for (const [s, id] of ids) s.wave.t.forEach((t, i) => evs.push([t, id, s.wave.v[i], V.isSvType(s.t) ? s.t : s.t.w]));
  evs.sort((a, b) => a[0] - b[0]);
  let cur = -1;
  for (const [t, id, v, w] of evs) {
    if (t !== cur) { lines.push(`#${t}`); cur = t; }
    // (a string's value: its text, a backslash and white space escaped as \xNN)
    if (typeof w === 'object') lines.push(`s${V.svText(v, w).replace(/[\\\s]/g, c => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`)} ${id}`);
    // (its leading zeros left out, but the last one before an x or a z: a reader extends those on the left, #11110)
    else lines.push(w === 1 ? `${V.toBin(v)}${id}` : `b${V.toBin(v).replace(/^0+(?=[01])/, '')} ${id}`);
  }
  return lines.join('\n') + '\n';
}
