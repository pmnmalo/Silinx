// Silinx - a System's co-simulation scheduler (#4696, docs/SPECIFICATION.md): the nodes of a System (FPGA
// modules, microcontrollers, circuits, peripheral models), each engine behind an adapter, simulated together on one
// global time in ps, their links exchanged pin by pin.
//
// An adapter (core/bench-sim-compiled.js: Silinx's compiled engine; core/bench-sim-event.js: the event-driven
// simulator; the AVR's comes with #4698) has:
//   now                    its time (ps)
//   inputs, outputs        its pins' names ('rx', 'led[3]': a bit of a port)
//   advanceTo(t)           runs up to t (ps, from now): its output pins' changes since the last call, in time order,
//                          each at its own time, [{ pin, t, value }] (a value: a number, null when unknown)
//   setPin(name, value)    an input pin's value from now on
//   value(name)            a pin's value now
//   nextEventTime()        the time of its next event of its own (at), Infinity when none
//   at(t, fn)              fn() at time t, inside its run
//   messages()             its log since the last call: [{ kind ('error', 'warning', 'info'…), text, time }]
//   finished               falsy while it runs; why it stopped
//
// The synchronisation is conservative, in windows: every node runs to the window's end, which is the quantum's end,
// or the next known event (a change to deliver, an event of the system's or of a node's own), whichever comes first.
// The pins that changed are exchanged at the windows' edges: a link's change at t, seen at the end T of its window,
// reaches the other ends at t + lag, the link's lag set by its first change after an idle time (T - t, at least
// the fine quantum) and kept while it is active, so that the waveform keeps its shape (a UART's bits their length,
// whatever the window it was seen in) and is only delayed. The quantum is adaptive: fine while a link is active
// (a sixteenth of a UART bit), wide while all the links are idle (a change within `hold` of the last one: active).
// A burst's first change is seen at the end of the window it fell in, so its lag (and a reply's time) depends on the
// quantum: a UART's bytes are the same, a protocol that depends on the time of a reply may not be. A link with a fixed
// latency is exact instead: every change reaches the other ends at t + latency, and no window is longer than the
// latency, so that the run is the same at every quantum (at the cost of narrow windows while the links are idle).
// The run is deterministic: the nodes in their order, the changes in time order, a delivery a window's edge. It is
// isomorphic (browser, Node) and synchronous (runAsync: an ESP32 node's run under JSPI): the whole system runs in one
// Web Worker (core/bench-host.js); no SharedArrayBuffer but an ESP32 node's Worker + Atomics back end
// (core/esp32-engine.js).
//
// A node with nothing to do sleeps (#10395: a circuit settled, a terminal nobody types at): the windows go on at the same
// edges for the others alone, up to the one in which one of them does something, or to what comes next (a change to
// deliver, an event, the sleeping node's own time); then it catches up. Every node is given the same at the same times, in
// the same order: the run is the same, only its cost is not. An engine takes part by two optional methods:
//   quietUntil()   the time (ps) before which, given nothing, it does nothing (no change of a pin, no message) and is the
//                  same whether its windows were many or one; its `now` when it cannot say
//   pinsStamp()    a number, the same as long as none of its pins began or ceased to be only pulled: a weak level, which a
//                  circuit reads itself (weakWhile, core/bench-sim-circuit.js); an engine with neither: no node sleeps
//
// The node contract (core/bench-contract.js, #5485) is these adapters' run(t1, inputEvents): ContractNode puts one
// behind it; a node of the contract only is put behind an adapter here (NodeEngine), and its lookahead bounds the
// windows as a link's latency does (the links' lookahead by their protocols: core/bench-links.js).
import { NodeEngine, engineOf } from './bench-contract.js';

/** The wide quantum by default (ps): 100 µs. */
export const WIDE = 100e6;
/** A wire's fine quantum by default (ps): 1 µs. */
export const FINE = 1e6;
// the longest window while a processor has breakpoints (ps: 1 µs, #6565): how far past a stop the system's time goes
const BREAK_WINDOW = 1e6;
// a step or a breakpoint by instruction (#4690) of a processor that has none
const BY_INSTRUCTION = (id) => `${id}: only a Zynq's compiled PS program is stepped by instruction`;
/** A UART link's fine quantum: a sixteenth of its bit. */
export const UART_DIV = 16;

/** A pin's name: { port, bit } ('led[3]': bit 3 of led; 'tx': bit null, the whole port). */
export function parsePin(name) {
  const m = /^([^[\]]+)\[(\d+)\]$/.exec(String(name));
  return m ? { port: m[1], bit: Number(m[2]) } : { port: String(name), bit: null };
}

/** How long the two ends of a cable's wire drive it to 0 and 1 at once, in all, before it is a short (ps: 1 ms, #10305): well
 *  over the time a line changes hands in, when one end takes it while the other's program still lets it go (a level's delay over a
 *  cable, 1 µs for a GPIO, a sixteenth of a UART's bit, and the program's own few instructions, some hundreds of
 *  microseconds in MicroPython), and nothing beside a real short, which lasts as long as the programs do. */
export const SHORT = 1e9;

const endOf = (s) => {
  const i = s.lastIndexOf('.');
  if (i <= 0 || i === s.length - 1) throw new Error(`'${s}' is not a node's pin (node.pin)`);
  return { node: s.slice(0, i), pin: s.slice(i + 1) };
};

// a queue in time order, those of the same time in the order they came
function insert(q, item) {
  let lo = 0, hi = q.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (q[m].t <= item.t) lo = m + 1; else hi = m; }
  q.splice(lo, 0, item);
}

/** The most changes of a processor's registers a Simulate run records for its waves (#6651), a node's (about 160 ms of an
 *  Arduino's busy loop): then no more, its registers unknown from that time. */
export const REG_CHANGES = 500000;

// an engine's pins' stamp now: 0, always, one that sleeps and says none (a circuit); NaN, one that says neither
const stampOf = (e) => (e.pinsStamp ? e.pinsStamp() : e.quietUntil ? 0 : NaN);

export class SystemSim {
  /**
   * wide: the quantum while the links are idle (ps); fine: every link's fine quantum (ps; null: each link's own: a
   * sixteenth of a UART's bit, FINE for a wire); adaptive: false, the fine quantum always (the smallest of the links').
   */
  constructor({ wide = WIDE, fine = null, adaptive = true } = {}) {
    if (!(wide > 0) || (fine != null && !(fine > 0))) throw new Error('the quanta are times above 0 (ps)');
    this.wide = wide;
    this.fine = fine;
    this.adaptive = adaptive;
    this.nodes = new Map();
    this.links = new Map();
    this.drivenBy = new Map();   // 'node.pin' (an input) -> its link
    this.outLinks = new Map();   // 'node.pin' (an output) -> its links (a bench's probe on a cable's pin, #8806)
    this.cables = [];            // the cables' wires not said to be shorted: { cable, src, dst, the levels they drive,
                                 // their changes since the engines were asked, when to ask them again, the end that drove
                                 // nothing then, since when they differ, since when and how long in all } (shorts(), #10305)
    this.watched = new Map();   // 'node.pin' (an output no link reads, watched: a board's LED) -> [t, value, …] (#5212)
    this.recorded = new Map();   // 'node.pin' (a recorded node's output, #6550) -> [t, value, weak, …] (weak: a pull-up)
    this.vars = new Map();   // 'node.name' (a recorded processor's variable, #6558) -> { size (bytes), changes: [t, value, …] }
    this.regs = new Map();   // 'node.reg' (a recorded processor's register, #6651) -> { width (bits), changes: [t, value, …] }
    this.regsCut = new Map();   // a node whose registers' changes passed the most recorded (#6651) -> the time they end
    this.held = new Map();   // 'node.pin' (a recorded node's input set from outside: a header pin, a button, #6550) -> [t, value, …]
    this.now = 0;
    this.pending = [];           // the changes to deliver: { t, link, value }
    this.events = [];            // the system's own: { t, fn }
    this.log = [];
    this.finished = null;
    this.stopped = null;   // (a processor stopped at a breakpoint or a step, #6565: { node, pc, t, file, line }; at a trigger, #5497: { trigger, saw, t })
    this.stops = [];       // (the stops of a window not taken yet, #5497: two processors' may fall in one; each `stopped` in turn)
    this.behind = null;    // (the processor that stopped before its window's end, #5497: its node, to catch up first)
    this.triggers = null;  // (what stops the run on a signal, #5497: core/bench-trigger.js setTriggers; none: nothing read)
    this.started = false;
    this.stats = { windows: 0, changes: 0, late: 0 };
  }

  /** A node: its name and its engine's adapter, or a node of the contract only (core/bench-contract.js: run(t1,
   *  inputEvents); a stimulus, the PIC24's), put behind an adapter (NodeEngine). */
  addNode(name, adapter) {
    if (typeof adapter?.advanceTo !== 'function' && typeof adapter?.run === 'function') adapter = new NodeEngine(adapter);
    if (this.started) throw new Error('the nodes are added before the run');
    if (!name || /[.\s]/.test(name)) throw new Error(`'${name}' is not a node's name`);
    if (this.nodes.has(name)) throw new Error(`a node '${name}' already`);
    this.nodes.set(name, adapter);
    return adapter;
  }

  /**
   * A link from an output pin to input pins: { from: 'node.pin', to: 'node.pin' or [them], name, kind: 'wire' or
   * 'uart' (baud: its bit's time sets the fine quantum and the hold), fine, hold (ps: active for hold after a change),
   * latency (ps: a fixed one, exact; null: the lag of each burst), pull (the level a floating source gives: an SPI's
   * SS pulled up, #5214; null: floating), cable (the cable it is a wire of, whose shorts are said, #10305; null: none) }.
   */
  link({ from, to, name = null, kind = 'wire', baud = 9600, fine = null, hold = null, latency = null, pull = null, cable = null }) {
    if (this.started) throw new Error('the links are added before the run');
    if (kind !== 'wire' && kind !== 'uart') throw new Error(`no link of kind '${kind}'`);
    const src = this.pinOf(from, 'outputs');
    const dsts = (Array.isArray(to) ? to : [to]).map((p) => this.pinOf(p, 'inputs'));
    if (!dsts.length) throw new Error(`the link from '${from}' goes nowhere`);
    for (const d of dsts) if (this.drivenBy.has(d.key)) throw new Error(`'${d.key}' is driven by two links`);
    if (kind === 'uart' && !(baud > 0)) throw new Error('a UART link needs its baud rate');
    if (latency != null && !(latency >= 1)) throw new Error('a link\'s latency: 1 ps or more');
    const bit = kind === 'uart' ? 1e12 / baud : null;
    name ??= `${from}>${dsts.map((d) => d.key).join(',')}`;
    if (this.links.has(name)) throw new Error(`a link '${name}' already`);
    const link = {
      name, kind, baud: bit && baud, bit, src, dsts, latency: latency == null ? null : Math.round(latency), pull,
      fine: Math.max(1, Math.round(this.fine ?? fine ?? (bit ? bit / UART_DIV : FINE))),
      hold: hold ?? (bit ? 20 * bit : 16 * (this.fine ?? fine ?? FINE)),
      level: undefined, lag: null, last: -Infinity, delivered: 0, activeUntil: -Infinity,
      sent: [], trace: [],   // the changes at the source's times, and at the other ends': [t, value, t, value…]
      dropped: 0,            // (the oldest of `sent` no longer kept, in entries: forget(), #10577)
    };
    this.links.set(name, link);
    this.bounds = null;
    this.outLinks.set(src.key, [...(this.outLinks.get(src.key) ?? []), link]);
    for (const d of dsts) this.drivenBy.set(d.key, link);
    // (a cable's wire, its other way the same one: an I²C's SDA)
    if (cable != null) for (const d of dsts) {
      if (!this.cables.some(c => c.src.key === d.key && c.dst.key === src.key)) this.cables.push({ cable, src, dst: d, levels: null, changes: [], ask: 0, quiet: null, from: null, since: null, for: 0 });
    }
    return link;
  }

  /** The cables' shorts (#10305): a wire both ends drive themselves (their engines' strong() at the windows' ends: no input,
   *  pull, open drain or level heard), to 0 and 1 at once for SHORT in all without either letting it go, by their changes' own
   *  times (a difference of less than FINE, two outputs as they change, not counted): a warning, once a wire, on the end that
   *  should listen, at the time it began. The engines are asked when an end has changed (but one whose other end drove nothing when
   *  asked, and has not changed since: route()), else ten times in SHORT: asked at every window's end, a microsecond with a
   *  GPIO or an SPI, they cost a sixth of the run. */
  shorts() {
    let said = false;
    for (const c of this.cables) {
      if (!c.changes.length && this.now < c.ask) continue;
      c.ask = this.now + SHORT / 10;
      const b = engineOf(c.dst.a).strong?.(c.dst.pin) ?? null, a = b == null ? null : engineOf(c.src.a).strong?.(c.src.pin) ?? null;
      c.quiet = b == null ? 1 : a == null ? 0 : null;
      const changes = c.changes.splice(0).sort((x, y) => x.t - y.t);
      if (a == null || changes.some(x => x.v == null)) { c.levels = c.from = c.since = null; c.for = 0; if (a == null) continue; }
      if (c.levels) for (const { t, end, v } of changes) this.differ(c, t, end ? [c.levels[0], v] : [v, c.levels[1]]);
      this.differ(c, this.now, [a, b]);
      const open = c.from == null ? 0 : this.now - c.from;
      if (c.for + open < SHORT) continue;
      const [x, y] = c.differ;
      this.log.push({ node: c.dst.node, kind: 'warning', time: c.since ?? c.from, text: `${c.dst.pin} driven to ${y} while ${c.src.node}'s ${c.src.pin} drives it to ${x} over the cable ${c.cable}: a short circuit` });
      c.said = said = true;
    }
    if (said) this.cables = this.cables.filter(c => !c.said);
  }

  // the levels a cable's ends drive from t on: a stretch they differ begun, or ended and counted
  differ(c, t, levels) {
    c.levels = levels;
    if (levels[0] !== levels[1]) { c.from ??= t; c.differ = levels; return; }
    if (c.from != null && t - c.from >= FINE) { c.for += t - c.from; c.since ??= c.from; }
    c.from = null;
  }

  pinOf(spec, dir) {
    const { node, pin } = endOf(spec);
    const a = this.nodes.get(node);
    if (!a) throw new Error(`no node '${node}'`);
    if (!a[dir].includes(pin)) throw new Error(`'${pin}' is not ${dir === 'inputs' ? 'an input' : 'an output'} of the node '${node}'`);
    return { node, pin, a, key: `${node}.${pin}` };
  }

  /** fn() at time t (ps), at the start of the window that starts there. */
  at(t, fn) {
    if (!(t >= this.now)) throw new Error(`a time from now on (${this.now} ps), not ${t}`);
    insert(this.events, { t, fn });
  }

  /** The quantum now: the fine one of the active links (the smallest), else the wide one; at most a link's latency
   *  (a link with a latency: its latency only, whether it is active or not). */
  quantum() {
    // (asked at each window: the links' least latency found once, #10520: a board's wires to its bench, a dozen or more)
    this.bounds ??= { lat: Math.min(Infinity, ...[...this.links.values()].map(l => l.latency ?? Infinity)), lagged: [...this.links.values()].filter(l => l.latency == null) };
    const { lat, lagged } = this.bounds;
    let q = Infinity;
    for (const l of lagged) if (!this.adaptive || l.activeUntil > this.now) q = Math.min(q, l.fine);
    return Math.min(q === Infinity ? this.wide : q, lat);
  }

  // the links' levels at the start: each other end set from its source's value at 0; each link active for its hold,
  // so that the first windows are fine ones: a node's start-up (an AVR's D1 floating until its USART is on, #5130) is
  // seen within the fine quantum, not at the end of a wide window (a floating line read as a start bit for 100 µs)
  start() {
    this.started = true;
    for (const l of this.links.values()) {
      l.activeUntil = this.now + l.hold;
      l.level = l.src.a.value(l.src.pin) ?? l.pull;
      l.sent.push(this.now, l.level);
      for (const d of l.dsts) d.a.setPin(d.pin, l.level);
      l.trace.push(this.now, l.level);
    }
  }

  // what is due now: the changes to deliver, then the system's events; whether there was any
  due() {
    let any = false;
    while (this.pending.length && this.pending[0].t <= this.now) {
      const { link, value } = this.pending.shift();
      any = true;
      for (const d of link.dsts) d.a.setPin(d.pin, value);
      link.trace.push(this.now, value);
    }
    while (this.events.length && this.events[0].t <= this.now) { any = true; this.events.shift().fn(this); }
    return any;
  }

  /** Watch outputs of a node that no link reads (a board's LEDs, the System Emulator's, #5212): their changes kept
   *  in `watched` ('node.pin' -> [t, value, …], from their value at the start). */
  watch(node, pins) {
    const a = this.nodes.get(node);
    if (!a) throw new Error(`no node '${node}'`);
    for (const p of pins) {
      if (!a.outputs.includes(p)) throw new Error(`'${p}' is not an output of the node '${node}'`);
      this.watched.set(`${node}.${p}`, [this.now, a.value(p)]);
    }
  }

  /** Record every output of the node `node` (a Simulate run's processor, its pins in the waves, #6550: core/bench-waves.js):
   *  each change kept in `recorded` ('node.pin' -> [t, value, weak, …], from the value at the start), whole (a run that
   *  ends: an Emulate run's, which has none, records nothing); weak: the node only pulls the pin up (its pulled()). Its
   *  variables (#6558) and its registers (#6651: at most `regChanges` changes, then unknown) too. */
  record(node, { regChanges = REG_CHANGES } = {}) {
    const a = this.nodes.get(node);
    if (!a) throw new Error(`no node '${node}'`);
    const e = engineOf(a);
    for (const p of a.outputs) this.recorded.set(`${node}.${p}`, [this.now, a.value(p), !!e.pulled?.(p)]);
    // (its program's variables too, each change at its time, #6558: an assembly program's, core/program-vars.js)
    if (e.vars?.length && e.watchVars) {
      for (const v of e.vars) this.vars.set(`${node}.${v.name}`, { size: v.size, ...(v.bits ? { bits: v.bits } : {}), changes: [] });
      e.watchVars((name, t, x) => this.vars.get(`${node}.${name}`)?.changes.push(t, x));
    }
    // (its registers too, #6651: at most regChanges changes a node, its waves then unknown from there, `regsCut`)
    if (e.regNames && e.watchRegs) {
      for (const [name, width] of e.regNames()) this.regs.set(`${node}.${name}`, { width, changes: [] });
      let left = regChanges;
      e.watchRegs((name, t, x) => {
        if (left-- > 0) { this.regs.get(`${node}.${name}`)?.changes.push(t, x); return; }
        // (then unknown, x in the waves, from that time: no more recorded, nothing to warn of)
        e.watchRegs(null);
        for (const [name] of e.regNames()) this.regs.get(`${node}.${name}`)?.changes.push(t, null);
        this.regsCut.set(node, t);
      });
    }
  }

  /** A recorded node's input `pin` set from outside now (a board's header pin or button held, #6550: not through a link),
   *  kept for its pin's wave; nothing for a node not recorded. */
  hold(node, pin, value) {
    if (!this.recorded.has(`${node}.${pin}`)) return;
    const h = this.held.get(`${node}.${pin}`) ?? [];
    h.push(this.now, value);
    this.held.set(`${node}.${pin}`, h);
  }

  // a node's output changes seen at the window's end T, to deliver at their time plus their link's lag (a watched
  // pin's kept at its time)
  route(name, changes, T) {
    if (changes.length) for (const c of this.cables) {
      for (let end = 0; end < 2; end++) {
        const x = end ? c.dst : c.src;
        if (x.node === name && c.quiet !== 1 - end) for (const { pin, t, value: v } of changes) if (pin === x.pin) c.changes.push({ t, end, v });
      }
    }
    for (const { pin, t, value: v } of changes) {
      const ls = this.outLinks.get(`${name}.${pin}`) ?? [], value = v ?? ls[0]?.pull ?? null;
      const w = this.watched.get(`${name}.${pin}`);
      if (w && w.at(-1) !== value) w.push(t, value);
      const r = this.recorded.get(`${name}.${pin}`);
      if (r) r.push(t, v ?? null, !!engineOf(this.nodes.get(name)).pulled?.(pin));
      for (const l of ls) this.send(l, t, v ?? l.pull ?? null, T);
    }
  }

  // a change of a link's source at t, seen at the window's end T: delivered at t plus the link's lag
  send(l, t, value, T) {
    if (value === l.level) return;
    l.level = value;
    l.sent.push(t, value);
    this.stats.changes++;
    if (l.latency != null) l.lag = l.latency;
    else if (l.lag == null || t - l.last > l.hold) l.lag = Math.max(T - t, l.fine);
    let d = t + l.lag;
    if (d < T) { this.stats.late++; d = T; }
    d = Math.max(d, l.delivered);
    l.delivered = d;
    l.last = t;
    l.activeUntil = Math.max(l.activeUntil, t + l.hold, d);
    insert(this.pending, { t: d, link: l, value });
  }

  // the windows' step (ps) when some nodes may sleep (#10395): every link of a fixed latency, every engine's pins' stamp
  // told, one at least that sleeps; else null
  stepAlone() {
    if (![...this.nodes.values()].some(a => engineOf(a).quietUntil)) return null;
    let step = Infinity;
    for (const l of this.links.values()) step = l.latency == null ? NaN : Math.min(step, l.latency);
    for (const a of this.nodes.values()) if (a.lookahead >= 1) step = Math.min(step, a.lookahead);
    return step < Infinity && !Number.isNaN(this.pinsStamps()) ? Math.min(step, this.wide) : null;
  }

  // the engines' pins' stamps, their sum
  pinsStamps() { let n = 0; for (const a of this.nodes.values()) n += stampOf(engineOf(a)); return n; }

  // the windows from now with the nodes that have nothing to do asleep (#10395), at the edges windowEnd would give: whether
  // it ran any, up to `now`. Up to `wide` in all, the cables' levels asked (shorts()) when they are due.
  *windowsAlone(step, until) {
    const nodes = [...this.nodes], awake = [], asleep = [];
    let bound = until, wake = Infinity, last = this.now + this.wide, n = 0;
    nodes.forEach(([name, a], i) => {
      const e = engineOf(a), quiet = e.quietUntil?.() ?? this.now;
      if (quiet > this.now + step) { asleep.push(i); wake = Math.min(wake, quiet); } else awake.push({ i, name, a, e, stamp: stampOf(e) });
    });
    if (!asleep.length) return false;
    if (this.pending.length) bound = Math.min(bound, this.pending[0].t);
    if (this.events.length) bound = Math.min(bound, this.events[0].t);
    for (const c of this.cables) last = Math.min(last, c.ask);
    while (this.now < last && this.now < bound) {
      let end = Math.min(this.now + step, bound);
      for (const { a } of awake) { const e = a.nextEventTime(); if (e > this.now) end = Math.min(end, e); }
      if (end >= wake) break;
      for (const { i, name, a, e, stamp } of awake) {
        const r = a.advanceTo(end), out = typeof r?.then === 'function' ? yield r : r;
        if (!out.length && !a.finished && stampOf(e) === stamp) continue;
        // (it did something: the sleeping ones up to this window's start, then the window ended as any other, in the nodes'
        // order; those before it read its pins as they were)
        for (const k of asleep) this.route(nodes[k][0], yield nodes[k][1].advanceTo(this.now, true), this.now);
        for (const k of asleep) if (k < i) this.route(nodes[k][0], yield nodes[k][1].advanceTo(end, true), end);
        this.route(name, out, end);
        for (const [id, b] of nodes.slice(i + 1)) this.route(id, yield b.advanceTo(end), end);
        this.now = end;
        this.stats.windows += n + 1;
        return true;
      }
      this.now = end;
      n++;
      if (awake.length > 1) for (const { name, a } of awake) this.took(name, a);   // (what several say, in the windows' order)
    }
    if (n) for (const k of asleep) this.route(nodes[k][0], yield nodes[k][1].advanceTo(this.now, true), this.now);
    this.stats.windows += n;
    return n > 0;
  }

  // whether nodes may sleep now: no trigger to look for, no processor debugged (its windows narrow, #6565)
  mayRest() { return !this.triggers && ![...this.nodes.values()].some(a => engineOf(a)?.debugging?.()); }

  // the window from now: its end
  windowEnd(until) {
    let end = Math.min(this.now + this.quantum(), until);
    if (this.pending.length) end = Math.min(end, this.pending[0].t);
    if (this.events.length) end = Math.min(end, this.events[0].t);
    for (const a of this.nodes.values()) {
      const e = a.nextEventTime();
      if (e > this.now) end = Math.min(end, e);
      if (a.lookahead >= 1) end = Math.min(end, this.now + a.lookahead);   // (a node's own lookahead, the contract's)
      // (a processor with breakpoints, or a step to take, #6565: narrow windows, so that a stop ends the run soon after it)
      const g = engineOf(a);
      if (g?.debugging?.()) end = Math.min(end, this.now + BREAK_WINDOW);
    }
    return end;
  }

  /** Run up to `until` (ps), or until a node stops (finished: { node, why }). A system with a node whose advanceTo is
   *  asynchronous (an ESP32's JSPI back end, #5658: `async` true) runs with runAsync. `deadline` (ms, `clock()`'s, the
   *  page's Try it's budget of engine time, #8523): the run over at the first window's end past it, short of `until` (its
   *  windows the same: WIDE at most). */
  run(until, { deadline = null, clock = () => performance.now() } = {}) {
    const steps = this.windows(until, deadline == null ? null : { deadline, clock });
    for (let r = steps.next(); ; r = steps.next(r.value)) {
      if (r.done) return r.value;
      if (typeof r.value?.then === 'function') throw new Error('this system has a node that runs asynchronously: runAsync');
    }
  }

  /** run(until), each node's advanceTo awaited (the same windows, the same order: the same run). */
  async runAsync(until, { deadline = null, clock = () => performance.now() } = {}) {
    const steps = this.windows(until, deadline == null ? null : { deadline, clock });
    for (let r = steps.next(); ; r = steps.next(await r.value)) if (r.done) return r.value;
  }

  /** The oldest changes of each link dropped once it keeps more than twice `keep`, its last `keep` left (#10577: Try it's
   *  run, which has no end; a Simulate run keeps them all, its waves'); not those of `except` (names). */
  forget(keep, except = new Set()) {
    for (const l of this.links.values()) {
      if (except.has(l.name)) continue;
      if (l.sent.length > 4 * keep) { const n = l.sent.length - 2 * keep; l.sent.splice(0, n); l.dropped += n; }
      if (l.trace.length > 4 * keep) l.trace.splice(0, l.trace.length - 2 * keep);
    }
  }

  /** Whether a node runs asynchronously (runAsync then). */
  get async() { return [...this.nodes.values()].some(a => a.async); }

  // the run's windows: a node's advanceTo(end) that is asynchronous yielded, its changes given back
  *windows(until, budget = null) {
    if (typeof until !== 'number' || Number.isNaN(until)) throw new Error('run(until): a time in ps');
    if (!this.started) this.start();
    let ran = false;   // (the budget ends a run after a window, never before its first: the start may take it all, #10576)
    const nodes = [...this.nodes];   // (all added before the run)
    // (the windows some nodes sleep through, #10395: after one of all of them in which nothing changed, nothing given since)
    const step = this.stepAlone();
    let calm = false, stamp = NaN;
    while (!this.finished && !this.stopped) {
      // (a processor that stopped, resumed, #5497: it runs to the system's time first, its window ended as with no stop,
      // before anything is delivered to it or any other node goes on; stopped again on the way, no time has passed)
      if (this.behind != null) {
        const name = this.behind, a = this.nodes.get(name);
        this.behind = null;
        const r = a.advanceTo(this.now);
        this.route(name, typeof r?.then === 'function' ? yield r : r, this.now);
        this.took(name, a);
        this.trigger();
      }
      if (this.nextStop()) break;
      if (this.due()) calm = false;
      if (this.now >= until || (ran && budget && budget.clock() >= budget.deadline)) break;
      if (!(calm && this.mayRest() && (yield* this.windowsAlone(step, until)))) {
        const end = this.windowEnd(until), { changes } = this.stats;
        // (yielded only when it is to be awaited: a yield makes an object, #10520, a million and more a simulated second)
        for (let i = 0; i < nodes.length; i++) {
          const r = nodes[i][1].advanceTo(end);
          this.route(nodes[i][0], typeof r?.then === 'function' ? yield r : r, end);
        }
        this.now = end;
        this.stats.windows++;
        const was = stamp;
        calm = step != null && (stamp = this.pinsStamps()) === was && this.stats.changes === changes;
      } else calm = false;
      ran = true;
      for (let i = 0; i < nodes.length; i++) this.took(nodes[i][0], nodes[i][1]);
      // (not while a processor stopped before the window's end, its changes up to there still to come: at the next window's)
      if (this.cables.length && !this.stops.length) this.shorts();
      this.trigger();
      this.nextStop();
    }
    // (stopped: a device outside the simulation holds its wall clock, the stop's time no lag of the bench, #9248)
    if (this.stopped) for (const a of this.nodes.values()) engineOf(a).hold?.();
    return { now: this.now, finished: this.finished, ...(this.stopped ? { stopped: this.stopped } : {}) };
  }

  // what a node said in the window it ran: its messages, its end, its stop (a processor's at a breakpoint or after a step,
  // #6565: the run ends with this window)
  took(name, a) {
    for (const m of a.messages()) this.log.push({ node: name, ...m });
    if (a.finished && !this.finished) this.finished = { node: name, why: a.finished };
    const hit = engineOf(a).takeBreak?.();
    if (hit) this.stops.push({ node: name, ...hit });
  }

  // the triggers' stops in what the nodes did up to now (#5497); not while a processor stopped before now, whose changes up
  // to now are still to come: once it has caught up
  trigger() {
    if (this.triggers && this.behind == null && !this.stops.length) this.stops.push(...this.triggers.check(this.now));
  }

  // the earliest stop not taken yet the run's (`stopped`): whether there is one
  nextStop() {
    if (!this.stops.length) return false;
    this.stopped = this.stops.sort((a, b) => a.t - b.t).shift();
    this.behind = this.stopped.node ?? null;   // (a trigger's: no processor stopped)
    return true;
  }

  /** Whether the run has a stop to take or a stopped processor to catch up before anything else is done to it (#5497). */
  get waiting() { return this.behind != null || this.stops.length > 0; }

  /** The run on again after a stop (#6565, #6609): the stopped processor on (`mode` 'continue'), or a step of it ('into',
   *  'over', 'out'; `step` true: 'into'), or to its source's `line` ('cursor'), then stopped again. Null, or { error } (no
   *  such line, a step at a trigger's stop, which stopped no processor: still stopped). */
  resume(o = {}) {
    const s = this.stopped;
    if (!s) return null;
    if (s.trigger) {
      if (o.step || (o.mode ?? 'continue') !== 'continue') return { error: 'the run stopped at a trigger, no processor with it: it goes on, no step' };
      this.stopped = null;
      return null;
    }
    const e = engineOf(this.nodes.get(s.node));
    if (o.mode === 'instruction' && !e?.breakAt) return { error: BY_INSTRUCTION(s.node) };
    const r = e?.resume?.(o) ?? null;
    if (!r?.error) this.stopped = null;
    return r;
  }

  /** A breakpoint at an instruction's address of the processor `node` set (`on`) or cleared, for this run alone (#4690: a
   *  Zynq's compiled PS program's): null, or { error }. */
  breakAt(node, addr, on = true) {
    const e = engineOf(this.nodes.get(node));
    return e?.breakAt ? e.breakAt(addr, on) : { error: BY_INSTRUCTION(node) };
  }

  /** Pause (#6609): the processor `node` (else the first one with a source to debug) stopped before its next instruction,
   *  in the run's next window. Its id, or null when none can be. */
  pause(node = null) {
    const ids = node ? [node] : [...this.nodes.keys()];
    const id = ids.find(n => engineOf(this.nodes.get(n))?.debuggable?.());
    if (id == null || this.stopped) return this.stopped?.node ?? null;
    engineOf(this.nodes.get(id)).pause();
    return id;
  }

  /** The messages of a kind (warning, error…) the nodes said, as 'node: text'. */
  messages(kind) { return this.log.filter((m) => m.kind === kind).map((m) => `${m.node}: ${m.text}`); }
}
