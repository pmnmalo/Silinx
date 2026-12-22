#!/usr/bin/env node
// Exact functional decomposition of few-input circuits into K-LUTs (#9250, the research line #6091). The EPFL records
// of circuits with few primary inputs (int2float, cavlc: 10-11) use K-input LUTs only and share them between outputs,
// where Yosys/ABC's mapping leaves about 40 % of its LUTs part-empty. With few inputs every output is a fully known
// function, so the whole circuit is decomposed rather than windows of it (#8180): Ashenhurst-Curtis decomposition, a
// bound set B of at most K inputs whose columns (the function's restrictions for each value of B) take mu distinct values
// is replaced by ceil(log2 mu) LUTs of B that encode the column, and the rest, a function of the free inputs and the
// code, decomposed again until it fits one LUT. Several outputs are decomposed together (their columns side by side), so
// that a bound set's code is shared; every LUT is kept once (its inputs and table). The result is proved equal to the
// circuit by SAT (scripts/exact-resynth.mjs's proveSame) and its LUTs compared with the mapping and the record.
//
//   node scripts/lut-decompose.mjs [--k 6] [--circuits leko,int2float,cavlc,…] [--whole 16] [--cone 14] [--restarts 30]
//     [--budget seconds (#8180's windows after, 0 none)] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EPFL_CIRCUITS, flows, yosys } from './collapse-cone.mjs';
import { lutCount, mapped, proveSame, readLuts, resynth } from './exact-resynth.mjs';

/** Every output's truth table over the primary inputs (input 0 the low bit), by simulating the netlist exhaustively. */
export function outputTables(net) {
  const N = net.inputs.length;
  if (N > 20) throw new Error(`${N} inputs: too many to decompose exhaustively`);
  const tts = net.outputs.map(() => new Uint8Array(1 << N));
  for (let t = 0; t < 1 << N; t++) {
    const v = new Map(net.inputs.map((x, j) => [x, (t >> j) & 1]));
    const at = x => {
      if (v.has(x)) return v.get(x);
      const n = net.nodes.get(x);
      const r = n.tt[n.ins.reduce((a, i, j) => a | (at(i) << j), 0)];
      v.set(x, r);
      return r;
    };
    net.outputs.forEach((o, i) => { tts[i][t] = at(o); });
  }
  return tts;
}

/** The variables a table over `vars` depends on. */
function support(tt, vars) {
  return vars.filter((_, j) => { for (let t = 0; t < tt.length; t++) if (!((t >> j) & 1) && tt[t] !== tt[t | (1 << j)]) return true; return false; });
}

/** A table over `vars` restricted to `keep` (the others it does not depend on, read at 0). */
function project(tt, vars, keep) {
  const pos = keep.map(x => vars.indexOf(x)), out = new Uint8Array(1 << keep.length);
  for (let t = 0; t < out.length; t++) out[t] = tt[pos.reduce((a, p, j) => a | (((t >> j) & 1) << p), 0)];
  return out;
}

/** The columns of tables (side by side) over `vars` for a bound set (positions): each bound value's column id, and the
 * distinct columns. */
function columns(tts, vars, bound) {
  const free = vars.map((_, j) => j).filter(j => !bound.includes(j)), ids = new Map(), col = [];
  for (let b = 0; b < 1 << bound.length; b++) {
    const base = bound.reduce((a, p, j) => a | (((b >> j) & 1) << p), 0);
    let key = '';
    for (const tt of tts) for (let f = 0; f < 1 << free.length; f++) key += tt[base | free.reduce((a, p, j) => a | (((f >> j) & 1) << p), 0)];
    if (!ids.has(key)) ids.set(key, ids.size);
    col.push(ids.get(key));
  }
  return { col, mu: ids.size, free };
}

function* subsets(n, k, from = 0, cur = []) {
  if (cur.length === k) { yield cur; return; }
  for (let i = from; i <= n - (k - cur.length); i++) yield* subsets(n, k, i + 1, [...cur, i]);
}

/** A netlist builder: LUTs kept once by their inputs and table (a table of one input that is the identity, the input). */
function builder() {
  const nodes = new Map(), seen = new Map();
  let n = 0;
  const lut = (ins, tt) => {
    const sup = support(tt, ins);
    if (sup.length < ins.length) return lut(sup, project(tt, ins, sup));
    if (ins.length === 1 && tt[0] === 0 && tt[1] === 1) return ins[0];
    const key = `${ins.join(',')}:${tt.join('')}`;
    if (seen.has(key)) return seen.get(key);
    const name = `$d${n++}`;
    nodes.set(name, { ins: [...ins], tt: [...tt] });
    seen.set(key, name);
    return name;
  };
  // (whether a LUT of these inputs and table is kept already: a bound set reusing it costs nothing)
  const has = (ins, tt) => seen.has(`${ins.join(',')}:${tt.join('')}`);
  return { nodes, lut, has };
}

/** Tables over `vars` (signals) decomposed into K-LUTs of the builder: the signals computing them. Each step picks the
 * bound set that removes most inputs from all the tables together (its code's bits fewer than its inputs), the larger
 * one on a tie; a table of at most K inputs is one LUT. With no such bound set, Shannon's expansion on one input. */
function decompose(tts, vars, k, b, rnd = null, shared = false) {
  const sups = tts.map(tt => support(tt, vars));
  const all = vars.filter(x => sups.some(s => s.includes(x)));
  tts = tts.map(tt => project(tt, vars, all));
  vars = all;
  if (tts.every((tt, i) => sups[i].length <= k)) return tts.map(tt => b.lut(vars, tt));
  // (tables that fit a LUT on their own taken out, the rest decomposed together)
  const small = tts.map((_, i) => sups[i].length <= k);
  if (small.some(Boolean)) {
    const big = tts.filter((_, i) => !small[i]), res = decompose(big, vars, k, b, rnd, shared);
    let j = 0;
    return tts.map((tt, i) => (small[i] ? b.lut(sups[i], project(tt, vars, sups[i])) : res[j++]));
  }
  if (shared && tts.length > 1) {
    const r = sharedStep(tts, vars, k, b, rnd, sups);
    if (r) return r;
  }
  let best = null;
  for (let s = Math.min(k, vars.length - 1); s >= 2; s--) {
    for (const bound of subsets(vars.length, s)) {
      const c = columns(tts, vars, bound), bits = Math.ceil(Math.log2(Math.max(2, c.mu)));
      const gain = s - bits;
      if (gain <= 0 || (best && gain < best.gain)) continue;
      // (on a tie, the bound set whose code LUTs are kept already, #9250; then, with rnd, by chance)
      const bv = bound.map(p => vars[p]);
      const fresh = Array.from({ length: bits }, (_, i) => !b.has(bv, c.col.map(id => (id >> i) & 1))).filter(Boolean).length;
      const tie = rnd ? rnd() : 0;
      if (!best || gain > best.gain || fresh < best.fresh || (fresh === best.fresh && tie < best.tie)) best = { bound, gain, bits, fresh, tie, ...c };
    }
    if (best) break;
  }
  if (!best) {
    // (Shannon: f = x ? f1 : f0, each cofactor decomposed, a LUT choosing)
    const x = vars.length - 1, rest = vars.slice(0, x);
    const cof = v => tts.map(tt => project(tt.filter((_, t) => ((t >> x) & 1) === v), rest, rest));
    const f0 = decompose(cof(0), rest, k, b, rnd, shared), f1 = decompose(cof(1), rest, k, b, rnd, shared);
    return tts.map((_, i) => b.lut([vars[x], f0[i], f1[i]], [0, 0, 1, 0, 0, 1, 1, 1].map((_, t) => ((t & 1) ? ((t >> 2) & 1) : ((t >> 1) & 1)))));
  }
  // (the code's bits: column id's bits, each a LUT of the bound set)
  const bvars = best.bound.map(p => vars[p]);
  const code = Array.from({ length: best.bits }, (_, i) => b.lut(bvars, best.col.map(id => (id >> i) & 1)));
  // (the rest: a table over the free inputs and the code; codes no column has are copies of column 0)
  const fvars = best.free.map(p => vars[p]), nv = [...fvars, ...code];
  const rep = new Map();
  best.col.forEach((id, bv) => { if (!rep.has(id)) rep.set(id, bv); });
  const rest = tts.map(tt => {
    const out = new Uint8Array(1 << nv.length);
    for (let t = 0; t < out.length; t++) {
      const f = t & ((1 << fvars.length) - 1), id = t >> fvars.length;
      const bv = rep.get(id) ?? rep.get(0);
      const at = best.bound.reduce((a, p, j) => a | (((bv >> j) & 1) << p), 0) | best.free.reduce((a, p, j) => a | (((f >> j) & 1) << p), 0);
      out[t] = tt[at];
    }
    return out;
  });
  return decompose(rest, nv, k, b, rnd, shared);
}

/** A table over the free inputs and a code: for each free value and code, the table at a bound value of that column
 * (codes no column has copy column 0's). */
function restTable(tt, bound, free, col, bits) {
  const rep = new Map();
  col.forEach((id, bv) => { if (!rep.has(id)) rep.set(id, bv); });
  const out = new Uint8Array(1 << (free.length + bits));
  for (let t = 0; t < out.length; t++) {
    const f = t & ((1 << free.length) - 1), bv = rep.get(t >> free.length) ?? rep.get(0);
    out[t] = tt[bound.reduce((a, p, j) => a | (((bv >> j) & 1) << p), 0) | free.reduce((a, p, j) => a | (((f >> j) & 1) << p), 0)];
  }
  return out;
}

/** One step of a bound set shared by several tables, each with a code of its own (#9250: the record circuits share a
 * bound set between outputs whose columns differ): the bound set that removes most inputs over all the tables, less the
 * new code LUTs; null when none gains. */
function sharedStep(tts, vars, k, b, rnd, sups) {
  let best = null;
  for (let s = Math.min(k, vars.length - 1); s >= 2; s--) {
    for (const bound of subsets(vars.length, s)) {
      const bv = bound.map(p => vars[p]), per = [];
      let score = 0;
      for (let i = 0; i < tts.length; i++) {
        const dep = bv.filter(x => sups[i].includes(x)).length;
        if (!dep) { per.push(null); continue; }
        const c = columns([tts[i]], vars, bound), bits = Math.ceil(Math.log2(Math.max(2, c.mu)));
        if (bits >= dep) { per.push(null); continue; }
        const fresh = Array.from({ length: bits }, (_, j) => !b.has(bv, c.col.map(id => (id >> j) & 1))).filter(Boolean).length;
        score += dep - bits - fresh;
        per.push({ ...c, bits });
      }
      const tie = rnd ? rnd() : 0;
      if (score > 0 && (!best || score > best.score || (score === best.score && tie < best.tie))) best = { bound, per, score, tie };
    }
  }
  if (!best) return null;
  const bvars = best.bound.map(p => vars[p]), free = vars.map((_, j) => j).filter(j => !best.bound.includes(j));
  const fvars = free.map(p => vars[p]), codes = [], tables = [];
  tts.forEach((tt, i) => {
    const c = best.per[i];
    if (!c) { tables.push({ tt, over: vars }); return; }
    const code = Array.from({ length: c.bits }, (_, j) => b.lut(bvars, c.col.map(id => (id >> j) & 1)));
    for (const x of code) if (!codes.includes(x)) codes.push(x);
    tables.push({ tt: restTable(tt, best.bound, free, c.col, c.bits), over: [...fvars, ...code] });
  });
  // (the tables grouped while their inputs together stay few, each group decomposed on: a group's tables over the union
  // of their inputs, each reading only its own)
  const groups = [];
  tables.forEach((t, i) => {
    const g = groups.find(h => new Set([...h.vars, ...t.over]).size <= Math.max(16, vars.length));
    if (g) { g.idx.push(i); for (const x of t.over) if (!g.vars.includes(x)) g.vars.push(x); } else groups.push({ idx: [i], vars: [...t.over] });
  });
  const res = [];
  for (const g of groups) {
    const lifted = g.idx.map(i => {
      const { tt, over } = tables[i], pos = over.map(x => g.vars.indexOf(x)), out = new Uint8Array(1 << g.vars.length);
      for (let t = 0; t < out.length; t++) out[t] = tt[pos.reduce((a, p, j) => a | (((t >> p) & 1) << j), 0)];
      return out;
    });
    decompose(lifted, g.vars, k, b, rnd, true).forEach((x, j) => { res[g.idx[j]] = x; });
  }
  return res;
}

/** A netlist decomposed: its outputs' tables rebuilt in K-LUTs, every output keeping its name. */
export function decomposeNet(net, k = 6, mode = 'together', seed = 0) {
  const b = builder(), tts = outputTables(net);
  let x = seed;
  const rnd = seed ? () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32) : null;
  // (together: all outputs' columns side by side; apart: each output alone, the LUTs still kept once; shared: a bound
  // set shared, each output's code its own)
  const sigs = mode === 'apart' ? tts.map(tt => decompose([tt], net.inputs, k, b, rnd)[0]) : decompose(tts, net.inputs, k, b, rnd, mode === 'shared');
  const nodes = new Map(b.nodes);
  net.outputs.forEach((o, i) => {
    const s = sigs[i];
    if (typeof s === 'string') nodes.set(o, { ins: [s], tt: [0, 1] });
    else nodes.set(o, { ins: [], tt: [s[0]] });
  });
  return { inputs: net.inputs, outputs: net.outputs, nodes };
}

/** The best of several decompositions of a netlist (both modes, `restarts` tie-breaking seeds each), or null. */
export function bestDecomposition(net, k, restarts = 30) {
  let best = null;
  for (let s = 0; s < restarts; s++) for (const m of ['together', 'apart', 'shared']) {
    const d = decomposeNet(net, k, m, s);
    if (!best || lutCount(d) < lutCount(best)) best = d;
  }
  return best;
}

/** The primary inputs each node depends on (iteratively: a deep netlist would overflow a recursion). */
function coneInputs(net) {
  const memo = new Map();
  for (const root of net.nodes.keys()) {
    const stack = [root];
    while (stack.length) {
      const x = stack.at(-1);
      if (memo.has(x)) { stack.pop(); continue; }
      const n = net.nodes.get(x);
      if (!n) { memo.set(x, new Set([x])); stack.pop(); continue; }
      const todo = n.ins.filter(i => !memo.has(i));
      if (todo.length) { stack.push(...todo); continue; }
      const r = new Set();
      for (const i of n.ins) for (const y of memo.get(i)) r.add(y);
      memo.set(x, r);
      stack.pop();
    }
  }
  return memo;
}

/** A netlist without the nodes no output reads. */
export function sweep(net) {
  const live = new Set(), stack = [...net.outputs];
  while (stack.length) { const x = stack.pop(); if (live.has(x) || !net.nodes.has(x)) continue; live.add(x); stack.push(...net.nodes.get(x).ins); }
  return { ...net, nodes: new Map([...net.nodes].filter(([x]) => live.has(x))) };
}

/** Groups of the outputs whose cones have at most `limit` primary inputs, greedily merged while their union stays
 * within it (outputs sharing inputs decomposed together share LUTs). */
export function smallConeGroups(net, limit = 14) {
  const cones = coneInputs(net), groups = [];
  const outs = net.outputs.filter(o => net.nodes.has(o) && cones.get(o).size <= limit).sort((a, b) => cones.get(b).size - cones.get(a).size);
  for (const o of outs) {
    const c = cones.get(o);
    let g = null, best = Infinity;
    for (const h of groups) {
      const u = new Set([...h.inputs, ...c]);
      const extra = u.size - h.inputs.size;
      if (u.size <= limit && extra < best) { best = extra; g = h; }
    }
    if (g && best < c.size) { g.outputs.push(o); for (const x of c) g.inputs.add(x); } else groups.push({ outputs: [o], inputs: new Set(c) });
  }
  return groups.map(g => ({ outputs: g.outputs, inputs: [...g.inputs] }));
}

/** A netlist with its equal LUTs (the same inputs, in any order, and function) kept once, and what nothing reads left out. */
export function merge(net) {
  const same = new Map(), seen = new Map(), nodes = new Map(), done = new Set();
  const to = x => same.get(x) ?? x;
  for (const root of net.nodes.keys()) {
    const stack = [root];
    while (stack.length) {
      const x = stack.at(-1), n = net.nodes.get(x);
      if (!n || done.has(x)) { stack.pop(); continue; }
      const todo = n.ins.filter(i => net.nodes.has(i) && !done.has(i));
      if (todo.length) { stack.push(...todo); continue; }
      stack.pop();
      done.add(x);
      // (inputs that became one signal read once, then sorted)
      const old = n.ins.map(to), ins = [...new Set(old)].sort();
      const tt = Array.from({ length: 1 << ins.length }, (_, t) => n.tt[old.reduce((r, i, j) => r | (((t >> ins.indexOf(i)) & 1) << j), 0)]);
      const wire = ins.length === 1 && !tt[0] && tt[1] ? ins[0] : seen.get(`${ins}:${tt.join('')}`);
      if (wire === undefined) { seen.set(`${ins}:${tt.join('')}`, x); nodes.set(x, { ins, tt }); } else { same.set(x, wire); nodes.set(x, { ins: [wire], tt: [0, 1] }); }
    }
  }
  return sweep({ ...net, nodes });
}

/** The small cones of a netlist decomposed: the groups of outputs, then each output alone, swapped one at a time where the
 * circuit loses LUTs, and all at once (LUTs that several groups share go only when every one of them leaves them); the
 * better one, again while it gains and `seconds` last. */
export function decomposeCones(net, { k = 6, cone = 14, restarts = 8, rounds = 4, seconds = 1800 } = {}) {
  const end = Date.now() + seconds * 1000;
  let id = 0;
  const swap = (cur, { outputs, d }) => {
    const nodes = new Map(cur.nodes), tag = `$g${id++}`, name = i => (d.nodes.has(i) && !outputs.includes(i) ? tag + i : i);
    for (const [x, v] of d.nodes) nodes.set(name(x), { ins: v.ins.map(name), tt: v.tt });
    return merge({ ...cur, nodes });
  };
  let cur = merge(net);
  for (let r = 0; r < rounds; r++) {
    const start = lutCount(cur), groups = smallConeGroups(cur, cone);
    const single = groups.flatMap(g => (g.outputs.length > 1 ? g.outputs.map(o => smallConeGroups(sweep({ ...cur, outputs: [o] }), cone)[0]) : []));
    for (const set of [groups, single]) {
      // (past the time limit the cones left stay as they are)
      const cuts = set.map(g => Date.now() < end && ({ outputs: g.outputs, d: bestDecomposition(sweep({ inputs: g.inputs, outputs: g.outputs, nodes: cur.nodes }), k, restarts) })).filter(Boolean);
      const inTime = f => (c, g) => (Date.now() < end ? f(c, g) : c);
      const fewer = (a, b) => (lutCount(b) < lutCount(a) ? b : a);
      const all = cuts.reduce(swap, cur), each = cuts.reduce(inTime((c, g) => fewer(c, swap(c, g))), cur);
      cur = fewer(fewer(cur, each), cuts.reduce(inTime((c, g) => fewer(c, swap(c, g))), all));
    }
    if (lutCount(cur) === start) break;
  }
  return cur;
}

/** Dynamic strategies by size (#9250): a circuit of at most `whole` inputs decomposed whole; a larger one's groups of
 * outputs with small cones (at most `cone` inputs) decomposed each and kept where the circuit loses LUTs; then the
 * windows of #8180 with the time left. Every step kept only when it lowers the count; the steps taken returned. */
export function portfolio(net, { k = 6, whole = 16, cone = 14, restarts = 30, windows = null } = {}) {
  const steps = [];
  let cur = net;
  if (net.inputs.length <= whole) {
    const d = bestDecomposition(net, k, restarts);
    if (lutCount(d) < lutCount(cur)) { cur = d; steps.push(`whole ${lutCount(d)}`); }
  } else {
    const before = lutCount(cur);
    cur = decomposeCones(cur, { k, cone, restarts: Math.max(1, restarts >> 2) });
    const gained = before - lutCount(cur);
    if (gained) steps.push(`cones -${gained}`);
  }
  if (windows) {
    const r = resynth(cur, { k, ...windows });
    if (lutCount(r.net) < lutCount(cur)) { cur = r.net; steps.push(`windows ${r.counts.join('→')}`); }
  }
  return { net: cur, steps };
}

async function main(argv) {
  const opt = (key, d) => { const i = argv.indexOf(`--${key}`); return i < 0 ? d : argv[i + 1]; };
  const k = +opt('k', 6), ids = opt('circuits', null)?.split(','), budget = +opt('budget', 0);
  const o = { k, whole: +opt('whole', 16), cone: +opt('cone', 14), restarts: +opt('restarts', 30),
    windows: budget ? { luts: 6, support: 10, outputs: 3, largest: true, dc: 16, fewest: true, seconds: 5, budget } : null };
  const list = [];
  if (ids?.includes('leko')) {
    const { CIRCUITS, fetchFile, LEKO_DIR } = await import('./leko-leku.mjs');
    for (const c of CIRCUITS.filter(c => c.files.length === 1 && c.id !== 'cd')) list.push({ name: c.name, ref: c.bound, blif: () => fetchFile(LEKO_DIR, c.files[0]) });
  }
  const dir = path.join(os.homedir(), '.cache', 'silinx', 'epfl', '82d8cc691041');
  for (const c of EPFL_CIRCUITS.filter(c => !ids || ids.includes(c.name))) list.push({ name: c.name, ref: k === 6 ? c.best6 : null, blif: () => fs.readFileSync(path.join(dir, c.file), 'utf8') });
  const results = [];
  console.log('| Circuit | Inputs | Reference | Mapped | Dynamic strategies | Steps | Seconds | Check |\n|---|---|---|---|---|---|---|---|');
  for (const c of list) {
    const net = await mapped(await c.blif(), k);
    if (!net) { console.log(`| ${c.name} | – | ${c.ref ?? '–'} | failed | – | – | – | – |`); continue; }
    const t = Date.now(), r = portfolio(net, o), s = (Date.now() - t) / 1000;
    const proof = r.steps.length ? await proveSame(net, r.net) : 'unchanged';
    results.push({ name: c.name, inputs: net.inputs.length, ref: c.ref, mapped: lutCount(net), result: lutCount(r.net), steps: r.steps, seconds: s, proof });
    console.log(`| ${c.name} | ${net.inputs.length} | ${c.ref ?? '–'} | ${lutCount(net)} | ${lutCount(r.net)} | ${r.steps.join('; ') || '–'} | ${s.toFixed(0)} | ${proof} |`);
  }
  if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify({ options: o, results }, null, 2) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
