// Silinx - the Spartan-6's critical paths made faster after nextpnr's routing (#10332): a LUT's inputs are interchangeable, and
// some of its pins are reached sooner than others, but Silinx's Map gives them in order (A1, A2 …) and nextpnr routes to the
// pins it is given. Here, with every site where it is, the connections of each clock's slowest path take the pin of their
// LUT and the route, on the switches no other net has, that make the path the fastest by Silinx's timing analysis; a net on the pin
// taken goes to the one left. The LUT's equations are rewritten for its pins. (Silinx's own router did it as it routed, #1152.)
//
//   fasterPinsS6(design, device, { allow, blind }) -> { design, moved, pins, before, after, delays, visited }
//     design: a routed design (routedDesignS6's, parseXdl's); allow(tile, pip): the PIPs that may be used (bitgen.js knownPipS6)
//     blind: the routes searched by the delay alone, not towards their pin (#11467): the same result, five to ten times as long (the tests')
//     visited: the nodes the searches went on from
//     moved: the connections routed again, pins: those of them on another pin; before, after: Map clock -> its period (ns)
//     delays: () -> Map 'instance.pin' -> the delay of each routed connection of that design as the search counts it (ns): the
//       timing analysis's (null when nothing moved)
//
// Kept only what makes no clock slower, no path at a pad longer and no hold time shorter than none; the design given is not changed.
import { PIP_ROUTETHRU } from '../device.js';
import { netTree } from '../timing.js';
import { CLASSES6, PIN_KINDS, nodeType, nodeWire, pinKind, speedModelS6, timedS6, analyzeTimingS6, wireClass6 } from './timing.js';
import { routingResources } from './route-nets.js';
import { routeBound } from './route-bound.js';
import { columnDelay } from './wire-columns.js';

const LUT_PIN = /^([A-D])([1-6])$/, EPS = 1e-9, NEAR = 1e-9;
// at most this many changes tried (each a route or two and an analysis): the examples measured take 85 to 317 (#10332)
const MAX_TRIES = 1000;

/** A queue of nodes by delay: push(delay, node), pop() -> [delay, node]. */
function queue() {
  const h = [];
  return {
    get length() { return h.length; },
    push(k, v) {
      let i = h.length;
      h.push(null);
      while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= k) break; h[i] = h[p]; i = p; }
      h[i] = [k, v];
    },
    pop() {
      const top = h[0], x = h.pop(), n = h.length;
      if (!n) return top;
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && h[c + 1][0] < h[c][0]) c++; if (h[c][0] >= x[0]) break; h[i] = h[c]; i = c; }
      h[i] = x;
      return top;
    },
  };
}

/** The pins of an instance's LUT position that may be interchanged (Set; empty: none): not a RAM's, a shift register's or a
 *  route-through's, not A6 when it is tied high (under an O5). */
function swappablePins(inst, letter) {
  const cfg = inst?.placed && /^SLICE[XLM]$/.test(inst.type) ? inst.cfg || [] : [];
  const value = a => { const v = cfg.find(c => c.attr === a)?.value; return v && v !== '#OFF' ? v : null; };
  const o6 = value(`${letter}6LUT`), o5 = value(`${letter}5LUT`);
  if (!o6?.startsWith('#LUT:') || (o5 !== null && !o5.startsWith('#LUT:')) || value(`${letter}6RAMMODE`) || value(`${letter}5RAMMODE`)
    || cfg.some(c => c.attr === '_ROUTETHROUGH' && c.name.startsWith(letter))) return new Set();
  return new Set((o5 !== null || /A6\+~A6/.test(o6) ? '12345' : '123456').split('').map(k => letter + k));
}

/**
 * The nets' routing trees on the device, and which net each node is of; loads taken off and put back on switches no net has.
 * cost(node): a node's delay; over(node, from): what it adds, driven in the tile `from` (-1: a source, which nothing drives), by the
 * X of the switch it is left by (columnX(tile)): the hard columns it passes over (#10540); null: nothing.
 */
function mountRoutes(design, device, { allow, cost, over, columnX, bound }) {
  const { general } = routingResources(device), insts = new Map(design.insts.map(i => [i.name, i]));
  const node = (inst, pin) => { const i = insts.get(inst); return i?.placed ? device.sitePinNode(i.site, pin) : -1; };
  const owner = new Int32Array(device.nodeCount).fill(-1), nets = [], byName = new Map();
  design.nets.forEach((n, id) => {
    const sources = n.outpins.map(p => node(p.inst, p.pin)).filter(x => x >= 0), t = n.pips.length ? netTree(n.pips, sources, device) : null;
    const tree = { net: n, id, parent: new Map(t ? t.parent : sources.map(x => [x, -1])), kids: new Map(t?.children), pip: new Map(), loads: new Map() };
    for (const p of n.inpins) { const x = node(p.inst, p.pin); if (x >= 0) { owner[x] = id; tree.loads.set(x, (tree.loads.get(x) ?? 0) + 1); } }
    for (const p of t ? n.pips : []) {
      const k = device.tile(p.tile), [a, b] = device.pipNodes(k, device.findPip(k, p.from, p.to));
      if (t.parent.get(b) === a) tree.pip.set(b, p); else if (t.parent.get(a) === b) tree.pip.set(a, p);
    }
    for (const x of tree.parent.keys()) owner[x] = id;
    // (a net whose switches are not a tree from its source is left as it is, a power net too)
    tree.movable = !!t && (n.type || 'wire') === 'wire' && n.outpins.length > 0 && tree.pip.size === n.pips.length;
    nets.push(tree); byName.set(n.name, tree);
  });
  const unlink = (t, x) => { const p = t.parent.get(x); t.parent.delete(x); t.pip.delete(x); t.kids.set(p, t.kids.get(p) - 1); owner[x] = -1; };
  const link = (t, x, p, pip) => { t.parent.set(x, p); t.pip.set(x, pip); t.kids.set(p, (t.kids.get(p) ?? 0) + 1); owner[x] = t.id; };

  /** The tile of the switch that drives a net's node (-1: its source, or a node with none). */
  const drivenIn = (t, x) => { const p = t.pip.get(x); return p ? device.tile(p.tile) : -1; };

  /** What the node n adds from the tile of the switch that drives it to that of the one it is left by. */
  const passing = (n, from, to) => { const by = to < 0 ? null : over(n, from), x = by ? columnX(to) : -1; return x < 0 ? 0 : by[x]; };

  /** A load taken off its net: the switches only it had, [[node, its parent, the PIP]], the load's first. */
  function takeOff(t, sink) {
    const gone = [];
    t.loads.delete(sink);
    for (let x = sink; t.parent.get(x) >= 0 && !t.kids.get(x) && !t.loads.get(x);) { const p = t.parent.get(x); gone.push([x, p, t.pip.get(x)]); unlink(t, x); x = p; }
    return gone;
  }
  // (whether a tile's PIP may be used: by its template, as the bit database knows them)
  const usable = device.templates.map(tp => new Uint8Array(tp.from.length));
  const mayUse = (k, i) => { const u = usable[device.tileTemplate[k]]; return (u[i] ||= allow(k, i) ? 1 : 2) === 1; };
  // a search's delays to the nodes and how it came: of this search alone where seen has its number
  const at = new Float64Array(device.nodeCount), seen = new Int32Array(device.nodeCount), fromNode = new Int32Array(device.nodeCount), fromTile = new Int32Array(device.nodeCount), fromPip = new Int32Array(device.nodeCount), went = new Int32Array(device.nodeCount);
  let search = 0, visited = 0;
  /**
   * The search of a net's fastest route to a pin's node, from all its nodes: whether there is one of `limit` ns at most (in at, fromNode,
   * fromTile and fromPip). pin: what is left to it from each tile at least (route-bound.js's toPin): the nodes too far to be in time are left out and those
   * towards the pin come first (#11467), with the same route found; null: all by their delay. With pin, null when two ways take
   * exactly as long, where the one kept depends on the order: searched again without.
   */
  function reachPin(t, sink, limit, pin) {
    const q = queue(), tied = new Set();
    let same = false;
    search++;
    const reach = (x, d, p, k, i) => { at[x] = d; seen[x] = search; fromNode[x] = p; fromTile[x] = k; fromPip[x] = i; };
    const reached = x => {
      if (seen[x] !== search) { const p = t.parent.get(x), k = drivenIn(t, x); reach(x, p < 0 ? 0 : reached(p) + passing(p, drivenIn(t, p), k) + Math.max(0, cost(x)), -1, k, 0); }
      return at[x];
    };
    // (what a node's delay comes to at the pin, at least; NEAR: the last digit's difference between two orders of a sum)
    // (a source, which no switch drives: from its own delay)
    const total = (x, d) => (!pin || x === sink || t.parent.get(x) === -1 ? d : d + bound.left(x, pin)), most = limit + (pin ? NEAR : 0);
    for (const x of t.parent.keys()) { const d = reached(x), f = total(x, d); if (!pin || f <= most) q.push(f, x); }
    let found = false;
    while (q.length) {
      const [f, x] = q.pop();
      if (f > (found ? at[sink] + NEAR : most)) break;
      if (x === sink) { found = true; if (pin) continue; break; }
      const d = at[x];
      if (f > total(x, d)) continue;
      const left = over(x, fromTile[x]);
      went[x] = search;
      visited++;
      device.forEachPip(x, (y, k, i, flags) => {
        if (flags & PIP_ROUTETHRU || owner[y] >= 0 || (y !== sink && !general[y])) return;
        const away = left ? columnX(k) : -1, e = d + (away < 0 ? 0 : left[away]) + Math.max(0, cost(y));
        if (e > limit || (seen[y] === search && e > at[y])) return;
        if (seen[y] === search && e === at[y]) {
          if (!pin || fromNode[y] === x || !mayUse(k, i)) return;
          tied.add(y);
          if (over(y, k) !== over(y, fromTile[y])) same = true;
          return;
        }
        if (!mayUse(k, i)) return;
        // (gone on from by a way longer in the last digit only, and driven elsewhere)
        if (pin && went[y] === search && over(y, k) !== over(y, fromTile[y])) same = true;
        reach(y, e, x, k, i);
        tied.delete(y);
        const g = total(y, e);
        if (g <= most) q.push(g, y);
      });
    }
    if (found && pin) for (let x = sink; fromNode[x] >= 0; x = fromNode[x]) if (tied.has(x)) same = true;
    return same ? null : found;
  }
  /** A net's fastest route to a pin's node by free switches, `limit` ns after its source at most, put on: the same list, or null. */
  function putOn(t, sink, limit) {
    if (owner[sink] >= 0 || !((bound && reachPin(t, sink, limit, bound.toPin(sink))) ?? reachPin(t, sink, limit, null))) return null;
    const added = [];
    for (let x = sink; fromNode[x] >= 0; x = fromNode[x]) { const { tile, from, dir, to } = device.pip(fromTile[x], fromPip[x]); added.push([x, fromNode[x], { tile, from, dir, to }]); }
    for (const [x, p, pip] of [...added].reverse()) link(t, x, p, pip);
    t.loads.set(sink, 1);
    return added;
  }
  const undoPut = (t, sink, added) => { t.loads.delete(sink); for (const [x] of added) unlink(t, x); };
  const undoTake = (t, sink, gone) => { for (const [x, p, pip] of [...gone].reverse()) link(t, x, p, pip); t.loads.set(sink, 1); };
  const delayTo = (t, sink) => {
    let d = 0;
    for (let x = sink, p; (p = t.parent.get(x)) >= 0; x = p) d += cost(x) + passing(p, drivenIn(t, p), drivenIn(t, x));
    return d;
  };
  return { node, byName, takeOff, putOn, undoPut, undoTake, delayTo, visited: () => visited };
}

const bounds = new WeakMap();
/** route-bound.js's of a device by a wire model, worked out once (a design's seeds share them). */
function boundOf(device, wires, delays) {
  const by = bounds.get(device) ?? bounds.set(device, new WeakMap()).get(device);
  if (!by.has(wires)) by.set(wires, routeBound(device, { general: routingResources(device).general, ...delays }));
  return by.get(wires);
}

const periods = clocks => new Map(clocks.map(c => [c.clock, c.period]));

/** What a design's timing must not go over: Map what -> ns, of each clock's period, each path from a clock to another, each
 *  pad's paths and each clock's hold time (what it lacks: 0 when none). */
function limitsOf(timing, pads) {
  const out = new Map(), at = (k, ns) => out.set(k, Math.max(out.get(k) ?? -Infinity, ns));
  for (const c of timing.clocks) at(`period ${c.clock}`, c.period);
  for (const c of timing.cross) at(`cross ${c.from} ${c.launch} ${c.to} ${c.capture}`, c.delay);
  for (const x of pads.inputs) { at(`setup ${x.pad} ${x.clock}`, x.setup); at(`hold ${x.pad} ${x.clock}`, x.hold); }
  for (const x of pads.outputs) at(`output ${x.pad} ${x.clock}`, x.delay);
  for (const x of pads.padToPad) at(`pads ${x.from} ${x.to}`, x.delay);
  for (const x of pads.hold) at(`hold ${x.clock}`, Math.max(0, -x.slack));
  return out;
}
const within = (now, was) => [...now].every(([k, ns]) => ns <= (was.get(k) ?? 0) + EPS);

/**
 * The critical connections of a routed Spartan-6 design on their LUTs' faster pins and on faster routes (the header).
 */
export function fasterPinsS6(design, device, { allow = () => true, model = speedModelS6(design.part), blind = false } = {}) {
  const same = { design, moved: 0, pins: 0, before: new Map(), after: new Map(), delays: null, visited: 0 };
  const { tg, delay, clk } = timedS6(design, device, model), w = model.wires;
  let now = tg.analyze(delay, clk.net);
  if (!now.clocks.length) return same;
  const before = periods(now.clocks), limits = limitsOf(now, tg.pads(delay, clk.late));
  const costs = new Float64Array(device.nodeCount).fill(NaN);
  const cost = n => { if (Number.isNaN(costs[n])) costs[n] = (w.classes[CLASSES6[wireClass6(nodeWire(device, n)[1])]] ?? 0) + (w.types[nodeType(device, n)] ?? w.other); return costs[n]; };
  const column = columnDelay(device, w), classes = new Int8Array(device.nodeCount).fill(-1);
  const classOf = n => CLASSES6[classes[n] < 0 ? (classes[n] = wireClass6(nodeWire(device, n)[1])) : classes[n]];
  const over = (n, from) => (from < 0 ? null : column.of(classOf(n), from));
  const last = n => w.pins[PIN_KINDS[pinKind(nodeWire(device, n)[1])]] ?? 0;
  const bound = blind ? null : boundOf(device, w, { cost, over, columnX: column.x });
  const R = mountRoutes(design, device, { allow, cost, over, columnX: column.x, bound });

  // each connection's pin now, and the connections by pin; the LUT positions' pins as they were: position -> { pin now: the pin it was }
  const { conns } = tg, given = new Map(conns.map((c, i) => [`${c.toPin.inst}\u0000${c.toPin.pin}`, i])), pinOf = conns.map(c => c.toPin.pin), connAt = new Map(given);
  const insts = new Map(design.insts.map(i => [i.name, i])), positions = new Map(), taken = new Set(design.nets.flatMap(n => n.inpins.map(p => `${p.inst}\u0000${p.pin}`)));
  const position = (inst, letter) => { const k = `${inst}\u0000${letter}`; if (!positions.has(k)) positions.set(k, { pins: swappablePins(insts.get(inst), letter), was: Object.fromEntries('123456'.split('').map(x => [letter + x, letter + x])) }); return positions.get(k); };
  const extra = conns.map(c => w.base + w.fanout * Math.max(0, R.byName.get(c.net).net.inpins.length - 1));
  const delayOf = (i, sink) => Math.max(0, extra[i] + last(sink) + R.delayTo(R.byName.get(conns[i].net), sink));
  // the most a route may take for the connection i to end within `ns` at a pin
  const limitOf = (i, sink, ns) => ns - extra[i] - last(sink);

  /** The connection i put on a pin of its LUT (its own: another route), the one there on i's: { undo, changed: [[connection, ns]] } or null. */
  function change(i, pin) {
    const { inst } = conns[i].toPin, a = R.byName.get(conns[i].net), from = R.node(inst, pinOf[i]), to = R.node(inst, pin);
    const j = pin === pinOf[i] ? undefined : connAt.get(`${inst}\u0000${pin}`), b = j === undefined ? null : R.byName.get(conns[j].net);
    if (to < 0 || (j === undefined ? pin !== pinOf[i] && taken.has(`${inst}\u0000${pin}`) : !b.movable || b === a || !b.parent.has(to))) return null;
    const offA = R.takeOff(a, from), offB = b && R.takeOff(b, to);
    const onA = R.putOn(a, to, limitOf(i, to, delay[i] - 1e-6));
    // (the other may take what its paths have to spare; one that no clock times, what it took)
    const onB = onA && b && R.putOn(b, from, limitOf(j, from, delay[j] + (Number.isFinite(now.slack[j]) ? Math.max(0, now.slack[j]) : 0)));
    const undo = () => {
      if (onB) R.undoPut(b, from, onB);
      if (onA) R.undoPut(a, to, onA);
      if (b) R.undoTake(b, to, offB);
      R.undoTake(a, from, offA);
    };
    if (!onA || (b && !onB)) { undo(); return null; }
    return { undo, changed: [[i, delayOf(i, to)], ...(b ? [[j, delayOf(j, from)]] : [])] };
  }
  const withDelays = changed => { const d = delay.slice(); for (const [i, ns] of changed) d[i] = ns; return d; };

  /** The connection i's best change on its clock's path kept: true, or false when none makes it faster. */
  function improve(i, clock) {
    const { inst } = conns[i].toPin, m = LUT_PIN.exec(pinOf[i]), pos = m && position(inst, m[1]), was = periods(now.clocks);
    const pins = pos?.pins.has(pinOf[i]) ? [pinOf[i], ...[...pos.pins].filter(p => p !== pinOf[i])] : [pinOf[i]], found = [];
    for (const pin of pins) {
      tries++;
      const c = change(i, pin);
      if (!c) continue;
      const after = periods(tg.analyze(withDelays(c.changed), clk.net).clocks);
      if ([...was].every(([k, ns]) => (after.get(k) ?? 0) <= ns + EPS)) found.push({ pin, period: after.get(clock), ns: c.changed[0][1] });
      c.undo();
    }
    found.sort((x, y) => (Math.abs(x.period - y.period) > EPS ? x.period - y.period : x.ns - y.ns));
    for (const { pin } of found) {
      const c = change(i, pin), d = withDelays(c.changed), next = tg.analyze(d, clk.net);
      if (!within(limitsOf(next, tg.pads(d, clk.late)), limits)) { c.undo(); continue; }
      const own = pinOf[i], at = p => `${inst}\u0000${p}`;
      for (const [k, ns] of c.changed) { delay[k] = ns; moved.add(k); }
      if (pin !== own) {
        const j = connAt.get(at(pin));
        connAt.set(at(pin), i); pinOf[i] = pin; taken.add(at(pin));
        if (j === undefined) { connAt.delete(at(own)); taken.delete(at(own)); } else { connAt.set(at(own), j); pinOf[j] = own; }
        [pos.was[pin], pos.was[own]] = [pos.was[own], pos.was[pin]];
      }
      now = next;
      return true;
    }
    return false;
  }

  let tries = 0;
  const moved = new Set(), done = new Set();
  for (let better = true, again = false; better && tries < MAX_TRIES;) {
    better = false;
    for (const c of [...now.clocks].sort((a, b) => b.period - a.period)) {
      // (the graph's pins are those of the design as given)
      const path = c.path.filter(p => p.kind === 'net').map(p => given.get(`${p.inst}\u0000${p.pin}`));
      for (const i of path) {
        if (i === undefined || done.has(i) || !R.byName.get(conns[i].net).movable || !R.byName.get(conns[i].net).parent.has(R.node(conns[i].toPin.inst, pinOf[i]))) continue;
        done.add(i);
        if (improve(i, c.clock)) { better = true; break; }
      }
      if (better) break;
    }
    // (a connection is tried once; when none is left, all again if any changed since: what they left free, what moved)
    if (better) again = true; else if (again) { done.clear(); again = false; better = true; }
  }
  if (!moved.size) return { ...same, before, after: before, visited: R.visited() };
  const out = rewritten(design, R, conns, pinOf, moved, positions);
  // (the whole design analysed again: a clock made by logic arrives by nets that may have moved)
  const r = analyzeTimingS6(out, device, { model }), after = periods(r.clocks);
  if (!within(limitsOf(r, r.pads), limits)) return { ...same, before, after: before, visited: R.visited() };
  return { design: out, visited: R.visited(), moved: moved.size, pins: [...moved].filter(i => pinOf[i] !== conns[i].toPin.pin).length, before, after,
    delays: () => new Map(conns.flatMap((c, i) => { const sink = R.node(c.toPin.inst, pinOf[i]); return R.byName.get(c.net).parent.get(sink) >= 0 ? [[`${c.toPin.inst}.${pinOf[i]}`, delayOf(i, sink)]] : []; })) };
}

/** The design with the routes, the pins and the LUT equations as they are now (what did not change, the same objects). */
function rewritten(design, R, conns, pinOf, moved, positions) {
  const pin = new Map([...moved].map(i => [conns[i].toPin, pinOf[i]])), nets = new Set([...moved].map(i => conns[i].net)), renamed = new Map();
  for (const [key, { was }] of positions) {
    if (Object.entries(was).every(([a, b]) => a === b)) continue;
    const [inst, letter] = key.split('\u0000');
    if (!renamed.has(inst)) renamed.set(inst, {});
    renamed.get(inst)[letter] = Object.fromEntries(Object.entries(was).map(([p, old]) => [old[1], p[1]]));
  }
  return {
    ...design,
    nets: design.nets.map(n => (nets.has(n.name) ? { ...n, inpins: n.inpins.map(p => (pin.has(p) ? { ...p, pin: pin.get(p) } : p)), pips: [...R.byName.get(n.name).pip.values()] } : n)),
    insts: design.insts.map(inst => {
      const by = renamed.get(inst.name);
      if (!by) return inst;
      const { cfgRaw, ...rest } = inst;
      return { ...rest, cfg: inst.cfg.map(c => (/^[A-D][56]LUT$/.test(c.attr) && by[c.attr[0]] && /^#LUT:/.test(c.value) ? { ...c, value: c.value.replace(/A([1-6])/g, (_, k) => `A${by[c.attr[0]][k]}`) } : c)) };
    }),
  };
}
