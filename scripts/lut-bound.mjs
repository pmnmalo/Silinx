#!/usr/bin/env node
// Lower bounds on a circuit's K-LUT count (#7478, #6580's phase 5, the research line #6091): a result reported with a
// proved bound beside it ("LUTs 114, bound >= b, gap <= x%"). Every fact a bound uses is proved, never assumed: an
// output depends on an input when simulation finds two vectors, one input apart, that change it; two outputs are
// distinct functions, and an output is not a constant nor an input or its complement, when a vector shows it. What
// simulation does not prove is left out, so the bounds can only be lower than the truth:
// Up to 16 inputs, every vector is simulated and the facts are exact.
//   - outputs: each distinct output function that is not trivial needs a LUT of its own (one LUT computes one function);
//   - a cone: an output depending on n inputs needs ceil((n-1)/(K-1)) K-LUTs (each LUT adds at most K-1 inputs);
//   - the network: L LUTs have at most K*L input pins; every input of the support U is read, and every LUT but the m
//     outputs' is read by another, so K*L >= |U| + L - m, and L >= ceil((|U|-m)/(K-1)).
//
//   node scripts/lut-bound.mjs [--k 4|6] [--circuits ctrl,router,…|leko] [--vectors 1024] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readLuts } from './exact-resynth.mjs';
import { EPFL_CIRCUITS } from './collapse-cone.mjs';

/** The nodes in an order where every node comes after what it reads. */
function topo(net) {
  const order = [], seen = new Set(net.inputs);
  const visit = n => {
    const stack = [[n, 0]];
    while (stack.length) {
      const top = stack.at(-1), [name, i] = top, node = net.nodes.get(name);
      if (seen.has(name) || !node) { stack.pop(); seen.add(name); continue; }
      if (i < node.ins.length) { top[1]++; stack.push([node.ins[i], 0]); continue; }
      stack.pop(); seen.add(name); order.push(name);
    }
  };
  for (const n of net.nodes.keys()) visit(n);
  return order;
}

/** A node's words from its inputs' words (bit-parallel: each bit a vector). */
function evalNode(node, ins, words) {
  const out = new Uint32Array(words);
  for (let t = 0; t < node.tt.length; t++) {
    if (!node.tt[t]) continue;
    for (let w = 0; w < words; w++) {
      let v = 0xffffffff;
      for (let j = 0; j < ins.length; j++) v &= (t >> j) & 1 ? ins[j][w] : ~ins[j][w];
      out[w] |= v;
    }
  }
  return out;
}

/** A seeded generator (xorshift32): the same vectors on every run. */
const rng = (s = 0x9e3779b9) => () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; };

/** Up to this many inputs, every vector is simulated: then the facts are exact, not only proved. */
const EXHAUSTIVE = 16;

/** What simulation proves of a netlist's outputs: each one's support, and whether it is trivial (a constant, an input
 * or its complement, as far as the vectors tell); its signature (the outputs equal on every vector share one). */
export function facts(net, vectors = 1024) {
  const n = net.inputs.length, all = n <= EXHAUSTIVE, next = rng(), order = topo(net);
  const words = all ? Math.max(1, (1 << n) >>> 5) : Math.max(1, Math.ceil(vectors / 32));
  const column = j => Uint32Array.from({ length: words }, (_, w) => { let v = 0; for (let b = 0; b < 32; b++) v |= (((w * 32 + b) >> j) & 1) << b; return v >>> 0; });
  const val = new Map(net.inputs.map((i, j) => [i, all ? column(j) : Uint32Array.from({ length: words }, next)]));
  const sim = (vals, names) => { for (const n of names) { const nd = net.nodes.get(n); vals.set(n, evalNode(nd, nd.ins.map(i => vals.get(i) ?? new Uint32Array(words)), words)); } };
  sim(val, order);
  const readers = new Map();
  for (const [n, nd] of net.nodes) for (const i of nd.ins) (readers.get(i) ?? readers.set(i, []).get(i)).push(n);
  const pos = new Map(order.map((n, i) => [n, i]));
  const sig = o => Array.from(val.get(o) ?? new Uint32Array(words)).join(',');
  const support = new Map(net.outputs.map(o => [o, new Set()]));
  for (const i of net.inputs) {
    const cone = new Set(), todo = [i];
    while (todo.length) for (const r of readers.get(todo.pop()) ?? []) if (!cone.has(r)) { cone.add(r); todo.push(r); }
    const flipped = new Map(val);
    flipped.set(i, val.get(i).map(w => ~w >>> 0));
    sim(flipped, [...cone].sort((a, b) => pos.get(a) - pos.get(b)));
    for (const o of net.outputs) if (o === i || cone.has(o)) if (flipped.get(o).some((w, k) => w !== val.get(o)[k])) support.get(o).add(i);
  }
  const lits = new Set(net.inputs.flatMap(i => [sig(i), Array.from(val.get(i), w => ~w >>> 0).join(',')]));
  const zero = new Uint32Array(words).join(','), one = new Uint32Array(words).fill(0xffffffff).map(w => w >>> 0).join(',');
  return net.outputs.map(o => { const s = sig(o); return { name: o, support: support.get(o), signature: s, trivial: s === zero || s === one || lits.has(s) }; });
}

/** The three bounds of a netlist's K-LUT count (the header's), and the best of them. */
export function bounds(net, k, vectors) {
  const fs_ = facts(net, vectors).filter(f => !f.trivial);
  const m = new Set(fs_.map(f => f.signature)).size;
  const union = new Set(fs_.flatMap(f => [...f.support]));
  const cone = Math.max(0, ...fs_.map(f => Math.ceil((f.support.size - 1) / (k - 1))));
  const network = Math.max(0, Math.ceil((union.size - m) / (k - 1)));
  return { outputs: m, cone, network, support: union.size, bound: Math.max(m, cone, network) };
}

/** A BLIF as a netlist; one with off-set covers (the EPFL suite's) written again by Yosys, on-set only. */
async function netlist(blif) {
  try { return readLuts(blif); } catch {}
  const { runYosys } = await import('@yowasp/yosys');
  const f = await runYosys(['-q', '-p', 'read_blif in.blif; write_blif out.blif'], { 'in.blif': blif }, { stdout: null, stderr: null, fetchProgress: () => {} });
  return readLuts(typeof f['out.blif'] === 'string' ? f['out.blif'] : new TextDecoder().decode(f['out.blif']));
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
  const k = +opt('k', 6), vectors = +opt('vectors', 1024), ids = opt('circuits', null)?.split(',');
  const list = [];
  if (ids?.includes('leko')) {
    const { CIRCUITS, fetchFile, LEKO_DIR } = await import('./leko-leku.mjs');
    for (const c of CIRCUITS.filter(c => c.files.length === 1)) list.push({ name: c.name, ref: c.bound, blif: () => fetchFile(LEKO_DIR, c.files[0]) });
  }
  const dir = path.join(os.homedir(), '.cache', 'silinx', 'epfl', '82d8cc691041');
  for (const c of EPFL_CIRCUITS.filter(c => !ids || ids.includes(c.name))) list.push({ name: c.name, ref: k === 6 ? c.best6 : null, blif: () => fs.readFileSync(path.join(dir, c.file), 'utf8') });
  const results = [];
  console.log('| Circuit | Inputs | Outputs | Bound: outputs | cone | network | Bound | Best known | Best / bound |\n|---|---|---|---|---|---|---|---|---|');
  for (const c of list) {
    const net = await netlist(await c.blif()), b = bounds(net, k, vectors);
    results.push({ name: c.name, k, ref: c.ref, inputs: net.inputs.length, outputs: net.outputs.length, ...b });
    console.log(`| ${c.name} | ${net.inputs.length} | ${net.outputs.length} | ${b.outputs} | ${b.cone} | ${b.network} | ${b.bound} | ${c.ref ?? '–'} | ${c.ref ? (c.ref / b.bound).toFixed(2) : '–'} |`);
  }
  if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify({ k, vectors, results }, null, 2) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
