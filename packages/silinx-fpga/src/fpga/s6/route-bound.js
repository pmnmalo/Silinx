// Silinx - the least a Spartan-6 route can still take to a pin (#11467), for a search that goes towards it (faster-pins.js):
// worked out between tiles alone, not between wires. From a tile to another, the fastest wire driven in the one and left in the other,
// whichever wire drives it and whether a net has it; so never more than what a route takes, and the search loses none.
//
//   routeBound(device, { general, cost, over, columnX }) -> { toPin(node), left(node, ns) }
//     general: the nodes a route may take (route-nets.js); cost(node), over(node, from), columnX(tile): the delays the search counts
//     toPin(node): { ns: Float64Array tile -> the least from a switch of that tile to a pin's node, own: that node's own delay, not in it }
//     left(node, pin): the least from a node on to there, by toPin's `pin` (ns), whichever tile it is driven in: so it is never more
//       than a switch's delay and the next node's own, and a search by delay and this comes to each node by its fastest way first
import { PIP_ROUTETHRU } from '../device.js';

/** Each node's tiles with a switch into it, or out of it (`out`; no route-throughs): { start, tiles } (node n's: start[n] to start[n + 1]). */
function switchTiles(device, out) {
  const has = device.templates.map(tp => { const u = new Uint8Array(tp.wires.length); (out ? tp.from : tp.to).forEach((w, i) => { if (!out || !(tp.flags[i] & PIP_ROUTETHRU)) u[w] = 1; }); return u; });
  const start = new Int32Array(device.nodeCount + 1), tiles = [];
  for (let n = 0; n < device.nodeCount; n++) {
    for (let j = device.nodeStart[n]; j < device.nodeStart[n + 1]; j++) {
      const w = device.nodeWires[j], k = device.wireTile[w];
      if (has[device.tileTemplate[k]][w - device.tileWireBase[k]] && !tiles.includes(k, start[n])) tiles.push(k);
    }
    start[n + 1] = tiles.length;
  }
  return { start, tiles: Int32Array.from(tiles) };
}

export function routeBound(device, { general, cost, over, columnX }) {
  const T = device.tileNames.length, into = switchTiles(device, false), out = switchTiles(device, true);
  // what each node adds, left in each of its tiles (out's): the least of the tiles it may be driven in
  const adds = new Float64Array(out.tiles.length);
  // the fastest wire from a tile to another: by the tile it is left in, the tiles it is driven in and its delay
  const before = Array.from({ length: T }, () => new Map());
  for (let n = 0; n < device.nodeCount; n++) {
    if (into.start[n] === into.start[n + 1] || out.start[n] === out.start[n + 1]) continue;
    const from = into.tiles.subarray(into.start[n], into.start[n + 1]), by = Array.from(from, k => over(n, k)), own = Math.max(0, cost(n));
    for (let j = out.start[n]; j < out.start[n + 1]; j++) {
      const b = out.tiles[j], x = columnX(b), m = before[b];
      adds[j] = Math.min(...by.map(l => (l && x >= 0 ? l[x] : 0)));
      if (general[n]) for (const a of from) { const ns = own + adds[j], was = m.get(a); if (a !== b && (was === undefined || ns < was)) m.set(a, ns); }
    }
  }
  const edges = before.map(m => [Int32Array.from(m.keys()), Float64Array.from(m.values())]), known = new Map();

  /** The least from a switch of each tile to a node driven in `tile`, that node's own delay left out. */
  function to(tile) {
    let ns = known.get(tile);
    if (ns) return ns;
    known.set(tile, ns = new Float64Array(T).fill(Infinity));
    ns[tile] = 0;
    // (a tile again in the list when a faster way to it is found: few are, the list being first in, first out)
    const waiting = new Uint8Array(T);
    for (let list = [tile]; list.length;) {
      const next = [];
      for (const b of list) {
        waiting[b] = 0;
        const [from, d] = edges[b];
        for (let i = 0; i < from.length; i++) { const a = from[i], v = ns[b] + d[i]; if (v < ns[a]) { ns[a] = v; if (!waiting[a]) { waiting[a] = 1; next.push(a); } } }
      }
      list = next;
    }
    return ns;
  }
  const pins = new Map();
  function toPin(n) {
    if (!pins.has(n)) {
      // (a pin is driven in one tile: the pins of a slice share its array)
      const tiles = [...into.tiles.subarray(into.start[n], into.start[n + 1])].map(to);
      pins.set(n, { ns: tiles.length === 1 ? tiles[0] : Float64Array.from({ length: T }, (_, k) => Math.min(Infinity, ...tiles.map(ns => ns[k]))), own: Math.max(0, cost(n)) });
    }
    return pins.get(n);
  }
  function left(n, { ns, own }) {
    let least = Infinity;
    for (let j = out.start[n]; j < out.start[n + 1]; j++) { const v = adds[j] + ns[out.tiles[j]]; if (v < least) least = v; }
    return least + own;
  }
  return { toPin, left };
}
