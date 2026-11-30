// Silinx - a System's waves (#4699, docs/SYSTEMS.md): one set of waves for the whole system, from what the
// co-simulation scheduler recorded (core/system-sim.js: each link's changes at its source, `sent`, and at its other
// ends, `trace`): a scope per node with its linked pins (an output as it drove the link, an input as the link reached
// it, later by the link's lag; a processor's in a Simulate run each once, as it is on the board, linked or not: #6550),
// and a scope `links` with each link's named signal (`uart_avr_tx`: its source's changes). The waves have the
// simulator's shape (a design's scopes and signals, each its wave { t, v }), so that the waveform viewer shows them
// and the simulator's toVCD writes their VCD (core/simulator.js). Isomorphic ES module.
import * as V from './values.js';
import { toVCD } from './simulator.js';
import { mcuBoard } from './system-doc.js';

const X = V.allX(1);
const valueOf = (v) => (v == null ? X : V.mk(1, BigInt(v ? 1 : 0)));

// a signal of one bit from changes [t, value…] (a change to the same value dropped)
function signal(name, changes) {
  const wave = { t: [], v: [] };
  let last;
  for (let i = 0; i + 1 < changes.length; i += 2) {
    const v = changes[i + 1] == null ? null : changes[i + 1] ? 1 : 0;
    if (wave.t.length && v === last) continue;
    if (wave.t.length && changes[i] === wave.t.at(-1)) { wave.v[wave.v.length - 1] = valueOf(v); last = v; continue; }
    wave.t.push(changes[i]); wave.v.push(valueOf(v)); last = v;
  }
  return { name, kind: 'signal', net: 'wire', t: { kind: 'logic', w: 1, s: false, scalar: true }, wave, val: wave.v.at(-1) ?? X };
}

// a signal of `w` bits from changes [t, value…] (a variable's, #6558)
function wide(name, w, changes) {
  const wave = { t: [], v: [] };
  for (let i = 0; i + 1 < changes.length; i += 2) {
    const v = V.mk(w, BigInt(changes[i + 1]));
    if (wave.t.length && changes[i] === wave.t.at(-1)) { wave.v[wave.v.length - 1] = v; continue; }
    wave.t.push(changes[i]); wave.v.push(v);
  }
  return { name, kind: 'signal', net: 'reg', t: { kind: 'logic', w, s: false, left: w - 1, right: 0, desc: true, scalar: false }, wave, val: wave.v.at(-1) ?? V.allX(w) };
}

// a scope (an instance, as the simulator's: its path, its signals' too, `top.node.pin`, as the waveform viewer names them)
const scope = (name, signals, parent = null) => {
  const inst = { name, path: parent ? `${parent}.${name}` : name, ports: [], signals, children: [] };
  for (const g of signals) Object.assign(g, { path: `${inst.path}.${g.name}`, inst });
  return inst;
};

/** The nodes whose every pin a Simulate run records (#6550: the processors', core/system-doc.js mcuBoard; their pins in
 *  the waves each once, linked or not): `sim` the run's scheduler, `system` its System. Before the run starts. */
export function recordProcessors(sim, system) {
  for (const n of system.nodes) if (mcuBoard(n.board) && sim.nodes.has(n.id)) sim.record(n.id);
}

// a recorded pin's level on the board (#6550): what the node drives (`own`: [t, value, weak, …]), else what reaches it
// (`back`: its link's [t, value, …]), else the node's pull-up; its changes [t, value, …]
function boardLevel(own, back) {
  const ev = [];
  for (let i = 0; i < own.length; i += 3) ev.push([own[i], 0, own[i + 1], own[i + 2]]);
  for (let i = 0; i + 1 < back.length; i += 2) ev.push([back[i], 1, back[i + 1]]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let v = null, weak = false, b = null;
  const out = [];
  for (const e of ev) {
    if (e[1] === 0) { v = e[2]; weak = e[3]; } else b = e[2];
    out.push(e[0], v != null && !weak ? v : b ?? v);
  }
  return out;
}

// two lists of changes [t, value, …] as one, in time order (the second's after the first's at a time)
function outside(a, b) {
  if (!b.length) return a;
  const ev = [];
  for (let i = 0; i + 1 < a.length; i += 2) ev.push([a[i], 0, a[i + 1]]);
  for (let i = 0; i + 1 < b.length; i += 2) ev.push([b[i], 1, b[i + 1]]);
  return ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]).flatMap(([t, , v]) => [t, v]);
}

/** The system's waves: { design: { top, signals } } (the scopes `system` ▸ each node, `links`). A recorded node's pins
 *  (#6550: a Simulate run's processor) each once, its level on the board, those that were ever 0 or 1. */
export function systemWaves(sys, { name = 'system' } = {}) {
  const pins = new Map([...sys.nodes.keys()].map((n) => [n, []]));
  const rec = sys.recorded ?? new Map();
  const recorded = new Set([...rec.keys()].map((k) => k.slice(0, k.lastIndexOf('.'))));
  const links = [];
  for (const l of sys.links.values()) {
    if (l.sent.some((v, i) => i % 2 && v && typeof v === 'object')) continue;   // (a network link's messages: no wave, #5500)
    if (!recorded.has(l.src.node)) pins.get(l.src.node).push(signal(l.src.pin, l.sent));
    for (const d of l.dsts) if (!recorded.has(d.node)) pins.get(d.node).push(signal(d.pin, l.trace));
    links.push(signal(l.name, l.sent));
  }
  for (const [key, own] of rec) {
    if (own.some((v, i) => i % 3 === 1 && v && typeof v === 'object')) continue;   // (a network's port: no wave)
    // (what reaches it: its link's, or what holds it from outside, a header pin or a button set: `held`)
    const changes = boardLevel(own, outside(sys.drivenBy.get(key)?.trace ?? [], sys.held?.get(key) ?? []));
    if (changes.some((v, i) => i % 2 && v != null)) pins.get(key.slice(0, key.lastIndexOf('.'))).push(signal(key.slice(key.lastIndexOf('.') + 1), changes));
  }
  const children = [...pins].map(([n, s]) => scope(n, s, name));
  // (a recorded processor's variables, a scope `vars` under its node's, each its bytes' width, #6558)
  for (const c of children) {
    const vs = [...(sys.vars ?? new Map())].filter(([k]) => k.slice(0, k.lastIndexOf('.')) === c.name);
    if (vs.length) c.children.push(scope('vars', vs.map(([k, v]) => wide(k.slice(k.lastIndexOf('.') + 1), v.size * 8, v.changes)), c.path));
  }
  const top = { ...scope(name, []), children: [...children, scope('links', links, name)] };
  const signals = [...children.flatMap((c) => [...c.signals, ...c.children.flatMap((v) => v.signals)]), ...links];
  signals.forEach((g, i) => { g.id = i; });
  return { design: { top, signals } };
}

/** The system's VCD (its waves, systemWaves'), in ps. */
export function systemVcd(sys, opts = {}) {
  const { design } = systemWaves(sys, opts);
  return toVCD(design, null, { signals: design.signals });
}
