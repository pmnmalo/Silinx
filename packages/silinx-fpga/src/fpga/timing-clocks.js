// Silinx toolchain - the clocks that are another clock through a LUT (#9892): an inverted clock made in logic (and then
// on a global buffer or not) is the same clock half a period later, by the delay of its way there, not a clock of its own.
import { evalLut } from '../xdl.js';

/** A net that is a constant (a power net: ISE's types). */
export const isConstNet = n => /^(vcc|gnd|power|ground|vdd)$/i.test(n.type || '');

const PAD = /^(IOB|IBUF|IBUFG|IOBS|IOBM|DIFFM|DIFFS)$/;

/**
 * A slice's LUT that passes one input or inverts it to an output pin (X, Y of the Spartan-3E's slices, A to D and
 * AMUX to DMUX of the Spartan-6's): { pin: that input's, invert: 0 | 1 }; null for any other function.
 */
export function lutThrough(inst, out) {
  if (!inst || !/^SLICE/.test(inst.type)) return null;
  const cfg = a => inst.cfg?.find(c => c.attr === a)?.value;
  let lut = null, pin = null;
  if (out === 'X' && /^(F|undefined)$/.test(cfg('FXMUX'))) [lut, pin] = ['F', 'F'];
  else if (out === 'Y' && /^(G|undefined)$/.test(cfg('GYMUX'))) [lut, pin] = ['G', 'G'];
  else if (/^[A-D]$/.test(out)) [lut, pin] = [`${out}6LUT`, out];
  else if (/^[A-D]MUX$/.test(out) && /^O[56]$/.test(cfg(`${out[0]}OUTMUX`))) [lut, pin] = [`${out[0]}${cfg(`${out[0]}OUTMUX`)[1]}LUT`, out[0]];
  const eq = lut && /^#LUT:(?:D|O[56])=(.*)$/.exec(cfg(lut) || '')?.[1];
  if (!eq) return null;
  const used = [...new Set(eq.match(/A[1-6]/g) || [])], at = x => evalLut(eq, Object.fromEntries(used.map((a, k) => [a, x >> k & 1])));
  const f = Array.from({ length: 1 << used.length }, (_, x) => at(x));
  const deps = used.map((_, k) => k).filter(k => f.some((v, x) => v !== f[x ^ (1 << k)]));
  return deps.length === 1 ? { pin: `${pin}${used[deps[0]][1]}`, invert: f[0] } : null;
}

/**
 * Where a net comes from through the clock buffers (a BUFGMUX's I0) and the LUTs that pass or invert it: trace(net) ->
 * { net, root (the first net of the way), invert, luts, from: the net before it or null, pin: its load the way goes
 * through ({ inst, pin }), out: this net's driver, kind: 'buffer' | 'lut' | null at the root }. A ring (a net made of
 * itself) ends at its own net, a root.
 */
export function clockTracer(design) {
  const inst = new Map(design.insts.map(i => [i.name, i])), nets = new Map(design.nets.map(n => [n.name, n])), inNet = new Map(), memo = new Map();
  for (const n of design.nets) for (const p of n.inpins || []) inNet.set(`${p.inst}\u0000${p.pin}`, n.name);
  const trace = net => {
    if (memo.has(net)) return memo.get(net);   // (null: being traced, a ring)
    memo.set(net, null);
    const out = nets.get(net)?.outpins?.[0], d = out && inst.get(out.inst);
    let r = { net, root: net, invert: 0, luts: 0, from: null, pin: null, out, kind: null };
    if (d) {
      const buffer = /^BUF[GH]/.test(d.type), lut = buffer ? null : lutThrough(d, out.pin);
      const pin = lut?.pin ?? (buffer ? ['I0', 'I'].find(p => inNet.has(`${d.name}\u0000${p}`)) : null);
      const from = pin && inNet.get(`${d.name}\u0000${pin}`), t = from ? trace(from) : null;
      if (t) r = { net, root: t.root, invert: t.invert ^ (lut?.invert ?? 0), luts: t.luts + (lut ? 1 : 0), from, pin: { inst: d.name, pin }, out, kind: lut ? 'lut' : 'buffer' };
    }
    memo.set(net, r);
    return r;
  };
  return trace;
}

/**
 * The design's clock nets that are another of its clocks through a LUT: Map net -> { clock: that one's net, invert }.
 * The other: the clock net of the same origin with no LUT on its way (one on the net's own way first, else the one of the
 * most loads); with none, the first of those made by LUTs, which stands for the clock.
 */
export function derivedClocks(design, clockPin) {
  const trace = clockTracer(design), byRoot = new Map(), out = new Map();
  for (const n of design.nets) {
    const loads = (n.inpins || []).filter(p => clockPin.test(p.pin)).length;
    if (!loads || isConstNet(n)) continue;
    const t = trace(n.name);
    if (!byRoot.has(t.root)) byRoot.set(t.root, []);
    byRoot.get(t.root).push({ ...t, loads });
  }
  for (const group of byRoot.values()) {
    if (!group.some(t => t.luts)) continue;
    const plain = group.filter(t => !t.luts).sort((a, b) => b.loads - a.loads);
    for (const t of group.filter(x => x.luts)) {
      const way = new Set();
      for (let x = t; x.from; x = trace(x.from)) way.add(x.from);
      const ref = plain.find(x => way.has(x.net)) ?? plain[0] ?? group.find(x => x.luts);
      if (ref !== t) out.set(t.net, { clock: ref.net, invert: t.invert ^ ref.invert });
    }
  }
  return out;
}

/**
 * How much later than its clock each load of a derived clock (derivedClocks') has it: { inst: Map instance -> ns, pin:
 * Map 'inst\0clock pin' -> ns (an IOB's registers', which may have two clocks), clocks: [{ net, clock, invert, pins,
 * skew: the largest }] }. The family's delays: wire(net, load) a connection's, lut(inst, in, out) a LUT's, buffer a
 * global buffer's with its global line's, line(net, load) a load of a buffer's net beyond that.
 */
export function derivedSkew(design, derived, clockPin, { wire, lut, buffer, line }) {
  const out = { inst: new Map(), pin: new Map(), clocks: [] };
  if (!derived.size) return out;
  const trace = clockTracer(design), nets = new Map(design.nets.map(n => [n.name, n]));
  const loadsOf = net => nets.get(net).inpins.filter(p => clockPin.test(p.pin));
  // the arrival at a net's driver, from its root's
  const source = t => (!t.kind ? 0 : arrival(t.from, t.pin) + (t.kind === 'lut' ? lut(t.out.inst, t.pin.pin, t.out.pin) : buffer));
  const arrival = (net, load) => { const t = trace(net); return source(t) + (t.kind === 'buffer' ? line : wire)(nets.get(net), load); };
  for (const [net, d] of derived) {
    const t = trace(d.clock), ref = t.kind === 'buffer' ? source(t) : loadsOf(d.clock).reduce((m, p) => Math.min(m, arrival(d.clock, p)), Infinity);
    let skew = -Infinity;
    const loads = loadsOf(net);
    for (const p of loads) {
      const s = arrival(net, p) - ref;
      skew = Math.max(skew, s);
      out.pin.set(`${p.inst}\u0000${p.pin}`, s);
      if (!/^(ICLK|OTCLK)/.test(p.pin)) out.inst.set(p.inst, s);
    }
    out.clocks.push({ net, clock: d.clock, invert: d.invert, pins: loads.length, skew });
  }
  return out;
}

/** The port a net comes from through the clock buffers and the LUTs that pass or invert it; null when from no pad. */
export function tracedPort(design, net) {
  const t = clockTracer(design)(net), r = design.nets.find(n => n.name === t.root)?.outpins?.[0];
  const i = r && design.insts.find(x => x.name === r.inst);
  return i && PAD.test(i.type) ? i.name : null;
}
