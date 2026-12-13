// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A schematic placed as a chip of a circuit or of the bench (#8219's phase 2, the maintainer's D1): run by the
// schematic's own Try it engine (core/schlive.js buildLiveSim: the schematic elaborated in memory, its module symbols from
// the project's HDL and its drawings' HDL made in memory, core/drawn-sources.js), no HDL file of its own: its input ports'
// levels forced from the chip's input pins, the circuit settled, its output ports' levels driven on its output pins, as
// core/circuit-live-model.js's chips (their names `port` or `port[i]`, in lower case). Isomorphic module.
import { buildLiveSim } from './schlive.js';
import { compile } from './compile.js';
import { generateHdl, modulesFromLibrary, normalizeDoc } from './schdoc.js';
import { primitiveSources } from './unisim-lazy.js';
import * as V from './values.js';

const BITS = { 0: [0n, 0n], 1: [1n, 0n], X: [0n, 1n], Z: [1n, 1n] };
// a 1-bit value's level: 0, 1, X, Z
const levelOf = (v, k = 0) => {
  if (!v || typeof v.v !== 'bigint') return 'X';
  const b = (v.v >> BigInt(k)) & 1n;
  if ((v.x >> BigInt(k)) & 1n) return b ? 'Z' : 'X';
  return b ? '1' : '0';
};
// a vector's index i's bit position (0 its rightmost), its indexes left to right (its type's range)
const posOf = (t, i) => (t.desc ? i - t.right : t.right - i);
const rangeOf = (t) => Array.from({ length: t.w }, (_, k) => (t.desc ? t.left - k : t.left + k));
const scalar = (t) => t.scalar || t.w === 1;

/** The project's modules (`sources`: its HDL and its drawings' made in memory, [{ path, text, lang }]) as a schematic's
 *  module symbols read them. */
export function schContext(sources = []) {
  const hdl = sources.map((s) => ({ ...s, lang: s.lang ?? (/\.s?v$/i.test(s.path) ? 'verilog' : /\.vhdl?$/i.test(s.path) ? 'vhdl' : null) })).filter((s) => s.lang === 'vhdl' || s.lang === 'verilog');
  let modules = {};
  try { modules = modulesFromLibrary(compile(hdl), { sources: Object.fromEntries(hdl.map((s) => [s.path, s.text])) }); } catch { /* none */ }
  return { modules, sources: hdl };
}

// the primitives' sources a schematic's HDL and the sources it uses need (its palette's flip-flops, a BUFG: UNISIM's,
// core/unisim-lazy.js, once loaded: none before)
function primitivesOf(doc, modules, sources) {
  try { const g = generateHdl(normalizeDoc(JSON.parse(JSON.stringify(doc))), { modules }); return primitiveSources([...sources, { path: g.filename, text: g.code, lang: doc.lang ?? 'vhdl' }]); } catch { return []; }
}

/**
 * The schematic `model` (its JSON's object) as a chip's live model: run(inputs) → outputs ({ port: level }), or
 * { reason } when it cannot run (its Try it's first error). `ctx`: schContext's ({ modules, sources }); `generics` its
 * instance's. Each call a copy of its own (its registers its own).
 */
export function schChipModel(model, ctx = {}, generics = null) {
  // (its own HDL, a file's or made in memory, left out by buildLiveSim: the schematic elaborated from itself)
  const sources = ctx.sources ?? [];
  let r;
  try { r = buildLiveSim(model, { modules: ctx.modules ?? {}, sources: [...primitivesOf(model, ctx.modules ?? {}, sources), ...sources], ...(generics && Object.keys(generics).length ? { generics } : {}) }); } catch (e) { return { reason: e.message }; }
  if (!r.ok) return { reason: r.errors[0] ?? 'it cannot be simulated' };
  const live = r.live;
  if (live.error) return { reason: live.error };
  // (its inputs unknown till the chip's pins say them, as an HDL chip's are, core/circuit-live-model.js liveModel: not 0
  // as Try it's sheet starts them, a flip-flop's first clock edge then the same)
  for (const i of live.inputs) live.sim.force(i.sig, V.mk(i.width, 0n, V.mask(i.width)));
  live.settle();
  if (live.error) return { reason: live.error };
  const ins = live.inputs.map((i) => ({ ...i, key: String(i.name).toLowerCase() }));
  const outs = live.doc.ports.filter((p) => p.dir === 'out').map((p) => ({ id: p.id, key: String(p.name).toLowerCase(), sig: live.portSig.get(p.id) })).filter((o) => o.sig);
  return {
    run(levels) {
      for (const i of ins) {
        const t = i.sig.t;
        let v = 0n, x = 0n;
        if (scalar(t)) [v, x] = BITS[levels[i.key]] ?? BITS.X;
        else for (const k of rangeOf(t)) { const [bv, bx] = BITS[levels[`${i.key}[${k}]`]] ?? BITS.X, at = BigInt(posOf(t, k)); v |= bv << at; x |= bx << at; }
        live.sim.force(i.sig, V.mk(i.width, v, x));
      }
      live.settle();
      const out = {};
      for (const o of outs) {
        const t = o.sig.t, val = live.error ? null : o.sig.val;
        if (scalar(t)) { out[o.key] = levelOf(val); continue; }
        for (const k of rangeOf(t)) out[`${o.key}[${k}]`] = levelOf(val, posOf(t, k));
      }
      return out;
    },
    stopped: () => live.error,
  };
}
