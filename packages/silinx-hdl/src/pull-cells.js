// The PULLUP, PULLDOWN and KEEPER that a design instantiates (#10757), before its synthesis: no driver of their net, but a setting of its pad.
// Each is taken out of the elaborated design. On a net that reaches a pin of the top it becomes that pin's pull (the port's `pulls`, written
// as pad_pull: pad-attrs.js); on a net inside the device, which has no pull, what the net is with no driver on is the tri-states' rule
// (synth-tristate.js: 1), a warning when a PULLDOWN asks for 0. Isomorphic.
import { bitpos } from './interp.js';
import { fold } from './elaborate.js';
import * as V from './values.js';
import { SynthError } from './synth-verilog.js';
import { mayBeZ } from './synth-tristate.js';

const PULL = /^(pullup|pulldown|keeper)$/i;

/** The bits [{ sig, i }] of an expression that is a signal, its parts or a concatenation of them, the lowest first; null: of anything else. */
function bitsOf(n) {
  if (n?.k === 'sig' || n?.k === 'resx') return n.t?.kind === 'logic' && !n.t.fields ? Array.from({ length: n.t.w }, (_, i) => ({ sig: n.sig, i })) : null;
  if (n?.k === 'cat') { const parts = n.parts.map(bitsOf); return parts.includes(null) ? null : parts.reverse().flat(); }
  if (n?.k === 'conv') { const a = n.a?.t?.w === n.t?.w ? bitsOf(n.a) : null; return a; }
  const base = ['slice', 'bit', 'dslice', 'pslice'].includes(n?.k) ? bitsOf(n.base) : null;
  if (!base) return null;
  if (n.k === 'slice') return base.slice(n.lo, n.lo + n.t.w);
  const at = (n.k === 'bit' ? [n.index] : n.k === 'pslice' ? [n.start] : [n.left, n.right]).map(x => { const c = fold(x); return c?.k === 'c' && !c.val.x ? V.toNum(c.val) : null; });
  if (at.includes(null)) return null;
  const end = n.k === 'bit' ? at[0] : n.k === 'pslice' ? (n.dir === '+' ? at[0] + n.t.w - 1 : at[0] - n.t.w + 1) : at[1];
  const lo = Math.min(bitpos(n.base.t, at[0]), bitpos(n.base.t, end));
  return lo < 0 ? null : base.slice(lo, lo + (n.t?.w ?? 1));
}

/** The design's nets, bit by bit: `both` the instances' connections, `on` the copies of one net to another (assign io = n). */
function connections(design) {
  const both = new Map(), on = new Map(), key = ({ sig, i }) => `${sig.path}#${i}`;
  const put = (map, a, b) => { const k = key(a); if (!map.has(k)) map.set(k, []); map.get(k).push(b); };
  for (const p of design.procs) {
    let s = p.body;
    while (s?.k === 'blk' && s.stmts.length === 1) s = s.stmts[0];
    if (p.mode === 'initial' || s?.k !== 'asg') continue;
    const to = bitsOf(s.target), from = bitsOf(s.value);
    if (!to || !from || to.length !== from.length) continue;
    to.forEach((t, k) => { if (p.kind === 'glue') { put(both, t, from[k]); put(both, from[k], t); } else put(on, from[k], t); });
  }
  return { both, on, key };
}

/** The pull c's net inside the device (its bits), when nothing drives it, is the pull's constant in the design. */
function held(design, c, bits, key) {
  const mine = new Set(bits.map(key)), fed = new Set();
  for (const p of design.procs) {
    if (p.mode === 'initial' || !bits.some(b => p.writes?.has(b.sig))) continue;
    const to = p.body?.k === 'asg' ? bitsOf(p.body.target) : null, from = p.kind === 'glue' && to ? bitsOf(p.body.value) : null;
    if (!to) return;
    for (const [k, b] of to.entries()) if (mine.has(key(b))) { if (!from || !mine.has(key(from[k]))) return; fed.add(key(b)); }
  }
  const t = { kind: 'logic', w: 1, s: false }, open = bits.filter(b => !fed.has(key(b)));
  for (const { sig, i } of open.length ? open : bits.slice(0, 1)) {
    const whole = { k: 'sig', sig, t: sig.t, name: sig.name }, target = sig.t.scalar ? whole : { k: 'slice', base: whole, lo: i, t };
    design.procs.push({ name: c.name, kind: 'assign', mode: 'comb', body: { k: 'asg', target, value: { k: 'c', val: V.mk(1, /^pullup$/i.test(c.module) ? 1n : 0n), t }, nb: false, delay: null }, triggers: [], lang: 'verilog', loc: c.loc, file: c.instFile, inst: sig.inst, id: `${c.path}__pull${i}`, timeUnit: 1000, reads: new Set(), writes: new Set([sig]) });
  }
}

/** The design with no pull cell, their pins' pulls on the top's ports: { design, warnings }; the same design when it has none. */
export function pullsToPads(design) {
  const cells = [];
  (function walk(inst) { for (const c of inst.children ?? []) if (PULL.test(c.module) && c.file === '<silinx>/unisim.vhd') cells.push(c); else walk(c); })(design.top);
  if (!cells.length) return { design, warnings: [] };
  const prefix = `${design.top.path}.`, short = x => (x.path.startsWith(prefix) ? x.path.slice(prefix.length) : x.path);
  const net = connections(design), ports = new Map(design.top.ports.map(p => [p.sig, p])), pulls = new Map(), inside = [], warnings = [];
  const line = c => (c.loc?.line ? ` (line ${c.loc.line})` : '');
  for (const c of cells) {
    const start = { sig: c.ports[0].sig, i: 0 }, seen = new Map([[net.key(start), start]]);
    const spread = (map) => { for (const b of seen.values()) for (const x of map.get(net.key(b)) ?? []) if (!seen.has(net.key(x))) seen.set(net.key(x), x); };
    const pins = () => [...seen.values()].filter(b => ports.has(b.sig));
    spread(net.both);
    const bits = [...seen.values()];
    // (a net copied to a pin, with no pin of its own)
    if (!pins().length) for (let n = 0; n !== seen.size;) { n = seen.size; spread(net.on); spread(net.both); }
    for (const { sig, i } of pins()) {
      const p = ports.get(sig), at = pulls.get(p) ?? pulls.set(p, new Map()).get(p), had = at.get(i);
      const name = `${p.name}${sig.t.scalar ? '' : `<${i}>`}`;
      if (had && had.module.toUpperCase() !== c.module.toUpperCase()) throw new SynthError(`Port <${name}>: it has both a ${had.module.toUpperCase()} (${short(had)}) and a ${c.module.toUpperCase()} (${short(c)})${line(c)}`, c.loc, c.instFile);
      at.set(i, c);
    }
    if (!pins().length) inside.push({ c, bits });
  }
  const gone = new Set(cells), own = new Set(cells.flatMap(c => c.signals ?? [])), dead = new Set(cells.flatMap(c => c.procs));
  const shared = new Set(cells.flatMap(c => c.ports.filter(p => p.alias).map(p => p.sig)));
  for (const s of shared) own.delete(s);
  const reads = p => [...(p.reads ?? []), ...(p.writes ?? [])];
  const without = inst => (inst.children?.length ? { ...inst, children: inst.children.filter(c => !gone.has(c)).map(without) } : inst);
  const top = { ...without(design.top), ports: design.top.ports.map(p => (pulls.has(p) ? { ...p, pulls: Array.from({ length: p.sig.t.w }, (_, i) => pulls.get(p).get(i)?.module.toUpperCase() ?? 'NONE').reverse() } : p)) };
  const made = { ...design, top, signals: design.signals.filter(s => !own.has(s)), procs: design.procs.filter(p => !dead.has(p) && !(p.kind === 'glue' && (reads(p).some(s => own.has(s)) || (bitsOf(p.body?.value) ?? []).some(b => own.has(b.sig)) || (bitsOf(p.body?.target) ?? []).some(b => own.has(b.sig))))) };
  for (const { c, bits } of inside) if (!/^keeper$/i.test(c.module)) held(made, c, bits.filter(b => !own.has(b.sig)), net.key);
  const low = inside.filter(({ c }) => /^pulldown$/i.test(c.module));
  if (low.length) {
    const z = mayBeZ(made);
    for (const { c, bits } of low) if (bits.some(b => (z(b.sig) >> BigInt(b.i)) & 1n)) warnings.push(`${short(c)}: a PULLDOWN on a net inside the device, which has no pull: the net is 1 when nothing drives it, not 0${line(c)}`);
  }
  return { design: made, warnings };
}
