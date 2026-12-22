#!/usr/bin/env node
// Exact resynthesis of small windows (#7336, the research line #6091). #6624 left ABC's best flows 1.0-5.4 times above
// the EPFL suite's best 6-LUT results, which come from SAT-based exact resynthesis of subcircuits (eSLIM). Here a
// circuit is mapped by the best of #6624's two flows (both with &satlut), then, pass after pass, every LUT grows a window
// of the LUTs around it (what it reads, what reads it, what reads the same signals: a few LUTs, a small support, one output or a few: those read outside it), and
// scripts/exact-resynth.py asks CP-SAT (OR-Tools) whether the window's functions fit one LUT fewer; the windows that do are replaced, and the
// circuit is checked against the mapped one by simulation. The result is the LUTs before and after, and the run time.
//
//   node scripts/exact-resynth.mjs [--k 4|6] [--circuits ctrl,router,…|leko] [--luts 4] [--support 8] [--outputs 2] [--passes 4]
//     [--seconds 2 (a window)] [--budget 1800 (a circuit)] [--json file]
//     [--largest (each root's largest window only)] [--dc 16 (don't-cares: cones of at most 16 inputs)] [--fewest]
//
// OR-Tools is not a dependency of Silinx: it is the research's, installed by hand (scripts/exact-place.mjs's ORTOOLS).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EPFL_CIRCUITS, flows, yosys } from './collapse-cone.mjs';

const PY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'exact-resynth.py');

/** A LUT netlist read from a BLIF: inputs, outputs, and its nodes (name -> { ins, tt: one bit a minterm, input 0 the
 * low bit }) in the order written. */
export function readLuts(blif) {
  const lines = blif.replace(/\\\n/g, ' ').split('\n');
  const inputs = [], outputs = [], nodes = new Map();
  let cur = null;
  for (const raw of lines) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    if (l.startsWith('.')) {
      cur = null;
      const [kw, ...ns] = l.split(/\s+/);
      if (kw === '.inputs') inputs.push(...ns);
      else if (kw === '.outputs') outputs.push(...ns);
      else if (kw === '.names') {
        const out = ns.pop();
        cur = { ins: ns, tt: new Array(1 << ns.length).fill(0), on: [] };
        nodes.set(out, cur);
      }
      continue;
    }
    if (!cur) continue;
    const [cube, v] = cur.ins.length ? l.split(/\s+/) : ['', l];
    if (v !== '1') throw new Error(`only on-set covers: ${l}`);
    const fill = (j, t) => {
      if (j === cube.length) { cur.tt[t] = 1; return; }
      if (cube[j] !== '0') fill(j + 1, t | (1 << j));
      if (cube[j] !== '1') fill(j + 1, t);
    };
    fill(0, 0);
  }
  for (const n of nodes.values()) delete n.on;
  return { inputs, outputs, nodes };
}

/** A LUT netlist written back as a BLIF. */
export function writeLuts({ inputs, outputs, nodes }) {
  const out = ['.model top', `.inputs ${inputs.join(' ')}`, `.outputs ${outputs.join(' ')}`];
  for (const [name, n] of nodes) {
    out.push(`.names ${[...n.ins, name].join(' ')}`);
    n.tt.forEach((b, t) => { if (b) out.push(n.ins.length ? `${[...n.ins.keys()].map(j => (t >> j) & 1).join('')} 1` : '1'); });
  }
  return out.join('\n') + '\n.end\n';
}

const isBuffer = n => n.ins.length === 1 && n.tt[0] === 0 && n.tt[1] === 1;
/** The LUTs counted as Yosys's stat counts them after mapping: neither constants nor buffers. */
export const lutCount = net => [...net.nodes.values()].filter(n => n.ins.length && !isBuffer(n)).length;

/** A window's support (the signals it reads from outside), its outputs (the members read outside it, or primary
 * outputs) and their truth tables over the support. */
export function windowFunction(net, members, readers) {
  const inside = new Set(members);
  const support = [];
  for (const m of members) for (const i of net.nodes.get(m).ins) if (!inside.has(i) && !support.includes(i)) support.push(i);
  const outs = members.filter(m => net.outputs.includes(m) || readers.get(m).some(r => !inside.has(r)));
  const tts = outs.map(() => []);
  for (let t = 0; t < 1 << support.length; t++) {
    const v = new Map(support.map((s, j) => [s, (t >> j) & 1]));
    const at = x => {
      if (v.has(x)) return v.get(x);
      const n = net.nodes.get(x);
      const r = n.tt[n.ins.reduce((a, i, j) => a | (at(i) << j), 0)];
      v.set(x, r);
      return r;
    };
    outs.forEach((o, i) => tts[i].push(at(o)));
  }
  return { support, outs, tts };
}

/** The nodes the signals depend on, each after what it reads, and their primary inputs (iteratively: a deep netlist
 * would overflow a recursion). */
function coneOf(net, signals) {
  const seen = new Set(), order = [], inputs = [];
  const stack = [...signals].reverse().map(x => [x, false]);
  while (stack.length) {
    const [x, read] = stack.pop();
    if (read) { order.push(x); continue; }
    if (seen.has(x)) continue;
    seen.add(x);
    const n = net.nodes.get(x);
    if (!n) { inputs.push(x); continue; }
    stack.push([x, true]);
    for (let i = n.ins.length - 1; i >= 0; i--) if (!seen.has(n.ins[i])) stack.push([n.ins[i], false]);
  }
  return { order, inputs };
}

/** The nodes of `order` evaluated, their values added to `v`. */
function evaluate(net, order, v) {
  for (const x of order) {
    const n = net.nodes.get(x);
    v.set(x, n.tt[n.ins.reduce((a, i, j) => a | (v.get(i) << j), 0)]);
  }
  return v;
}

/** A window's care set (#8180): the patterns of its support that occur, found exactly by evaluating the support on
 * every pattern of the primary inputs it depends on; null (every pattern cares) when they are more than `limit`. The
 * other patterns are satisfiability don't-cares: no input of the circuit makes them, so the window may compute anything
 * there and the circuit is still the same. */
export function careSet(net, support, limit = 16) {
  const { order, inputs: vars } = coneOf(net, support);
  if (vars.length > limit) return null;
  const care = new Set();
  for (let t = 0; t < 2 ** vars.length; t++) {
    const v = evaluate(net, order, new Map(vars.map((x, j) => [x, Math.floor(t / 2 ** j) & 1])));
    care.add(support.reduce((a, x, j) => a | (v.get(x) << j), 0));
    if (care.size === 1 << support.length) return null;
  }
  return [...care].sort((a, b) => a - b);
}

/** Every node's readers (the nodes reading it). */
function readersOf(net) {
  const rd = new Map([...net.nodes.keys()].map(k => [k, []]));
  for (const [k, n] of net.nodes) for (const i of n.ins) rd.get(i)?.push(k);
  return rd;
}

/** True when a signal depends on one of the members (a path out of the window and back: replacing it would loop). */
function reaches(net, from, members) {
  const seen = new Set(), stack = [from];
  while (stack.length) {
    const x = stack.pop();
    if (members.has(x)) return true;
    if (seen.has(x) || !net.nodes.has(x)) continue;
    seen.add(x);
    stack.push(...net.nodes.get(x).ins);
  }
  return false;
}

/** The windows of a pass: each LUT grown neighbour by neighbour (at most `luts` LUTs, `support` inputs, `outputs`
 * outputs), every size from two kept; the windows in the netlist's order, from its outputs back, until `end` (ms). */
export function windows(net, { luts = 4, support = 8, outputs = 2, largest = false, end = Infinity } = {}) {
  const rd = readersOf(net), res = [];
  const lut = x => net.nodes.has(x) && net.nodes.get(x).ins.length && !isBuffer(net.nodes.get(x));
  for (const root of [...net.nodes.keys()].reverse()) {
    if (Date.now() > end) break;
    if (!lut(root)) continue;
    const members = [root];
    while (members.length < luts) {
      let added = false;
      // (its neighbours: what it reads, what reads it, then what reads the same signals)
      const near = [...members.flatMap(m => net.nodes.get(m).ins), ...members.flatMap(m => rd.get(m)),
        ...members.flatMap(m => net.nodes.get(m).ins.flatMap(i => rd.get(i) || []))];
      for (const next of near) {
        if (!lut(next) || members.includes(next)) continue;
        const grown = [...members, next];
        const f = windowFunction(net, grown, rd);
        if (f.support.length > support || f.outs.length > outputs) continue;
        const set = new Set(grown);
        if (f.support.some(s => reaches(net, s, set))) continue;
        members.push(next);
        // (large windows, #8180: only each root's largest, the smaller ones its parts)
        if (largest && res.at(-1)?.members[0] === root) res.pop();
        res.push({ members: [...members], ...f });
        added = true;
        break;
      }
      if (!added) break;
    }
  }
  return res;
}

/** CP-SAT's answers for a batch of windows: each a network of one LUT fewer than it has, or none. */
export function exact(batch, k, seconds, budget = Infinity) {
  if (!batch.length) return [];
  const req = batch.map(w => ({ n: w.support.length, tts: w.tts, luts: w.members.length - 1, k, seconds, ...(w.care ? { care: w.care } : {}), ...(w.fewest ? { fewest: true } : {}) }));
  // (a solver that hangs, idle past the budget, is stopped and its batch left as it was)
  const limit = budget < Infinity ? { timeout: Math.ceil((budget + 2 * seconds + 60) * 1000), killSignal: 'SIGKILL' } : {};
  try {
    return JSON.parse(execFileSync('python3', [PY, ...(budget < Infinity ? [String(budget)] : [])], { input: JSON.stringify(req), maxBuffer: 1 << 28, ...limit }).toString());
  } catch (e) {
    if (e.code !== 'ETIMEDOUT') throw e;
    console.error(`the solver was stopped past its ${Math.round(budget)} s: ${batch.length} windows left as they were`);
    return batch.map(() => ({ ok: false, status: 'TIMEOUT' }));
  }
}

/** The windows replaced by CP-SAT's networks, none touching another: each output keeps its name (a buffer when two
 * outputs are one step), the other steps named anew. */
export function replace(net, found) {
  const used = new Set();
  let n = 0;
  for (const { w, sol } of found) {
    if (w.members.some(m => used.has(m) || !net.nodes.has(m)) || w.support.some(s => used.has(s))) continue;
    w.members.forEach(m => used.add(m));
    const names = sol.steps.map(() => null);
    const extra = [];
    sol.outs.forEach((st, o) => { if (names[st] === null) names[st] = w.outs[o]; else extra.push([w.outs[o], names[st]]); });
    names.forEach((x, i) => { if (x === null) names[i] = `$xr${n++}_${w.members[0]}`; });
    const sig = s => s < w.support.length ? w.support[s] : names[s - w.support.length];
    for (const m of w.members) net.nodes.delete(m);
    sol.steps.forEach((st, i) => net.nodes.set(names[i], { ins: st.ins.map(sig), tt: st.tt }));
    for (const [alias, of] of extra) net.nodes.set(alias, { ins: [of], tt: [0, 1] });
  }
  return net;
}

/** Random simulation of two netlists on the same inputs: true when every output agrees on every vector. */
export function sameOutputs(a, b, vectors = 4096) {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 16 & 1;
  const orders = new Map([a, b].map(net => [net, coneOf(net, net.outputs).order]));
  const sim = (net, v) => {
    const val = evaluate(net, orders.get(net), new Map(net.inputs.map((x, j) => [x, v[j]])));
    return net.outputs.map(x => val.get(x));
  };
  for (let t = 0; t < vectors; t++) {
    const v = a.inputs.map(rnd);
    if (sim(a, v).join() !== sim(b, v).join()) return false;
  }
  return true;
}

/** Two netlists' miter (#8180): one netlist, their nodes side by side (the second's renamed), whose one output `miter`
 * is 1 when some output differs. */
export function miter(a, b) {
  const nodes = new Map(a.nodes), ren = x => (b.nodes.has(x) ? `$b$${x}` : x);
  for (const [k, n] of b.nodes) nodes.set(ren(k), { ins: n.ins.map(ren), tt: n.tt });
  const xs = a.outputs.map((o, i) => { const x = `$x${i}`; nodes.set(x, { ins: [o, ren(b.outputs[i])], tt: [0, 1, 1, 0] }); return x; });
  // (an OR tree of the differences, two at a time)
  let level = xs, n = 0;
  while (level.length > 1) {
    const up = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 === level.length) { up.push(level[i]); continue; }
      const o = `$o${n++}`;
      nodes.set(o, { ins: [level[i], level[i + 1]], tt: [0, 1, 1, 1] });
      up.push(o);
    }
    level = up;
  }
  nodes.set('miter', level.length ? { ins: [level[0]], tt: [0, 1] } : { ins: [], tt: [0] });
  return { inputs: a.inputs, outputs: ['miter'], nodes };
}

/** Two netlists proved equivalent by SAT in Yosys (#8180): 'proved', 'different', or 'unknown' (past the time limit).
 * With don't-cares random simulation no longer suffices: a window may change its function on patterns that never
 * occur, which is safe, but one wrong care set would be caught only by a vector reaching it. */
export async function proveSame(a, b, seconds = 600) {
  const f = await yosys(writeLuts(miter(a, b)), 'flatten; opt -fast; tee -q -o s.txt sat -prove miter 0', seconds);
  if (!f) return 'unknown';
  const t = new TextDecoder().decode(f['s.txt']);
  return /SUCCESS!/.test(t) ? 'proved' : /FAIL!/.test(t) ? 'different' : 'unknown';
}

/** A circuit mapped by #6624's best whole flow: its LUT netlist. Each flow runs under collapse-cone's time limit
 * (collapsing a big circuit's BDDs may never end: LEKO(G1296)'s ran for a day, #7472); one that fails or passes it is
 * skipped. */
export async function mapped(blif, k) {
  let best = null;
  for (const cmd of Object.values(flows(k))) {
    const f = await yosys(blif, `${cmd}; opt_clean; write_blif out.blif`);
    if (!f) continue;
    const net = readLuts(new TextDecoder().decode(f['out.blif']));
    if (!best || lutCount(net) < lutCount(best)) best = net;
  }
  return best;
}

/** Passes of exact resynthesis on a LUT netlist: its LUTs after each pass, the netlist checked against the start. */
export function resynth(start, { k = 6, luts = 4, support = 8, outputs = 2, passes = 4, seconds = 2, budget = Infinity, dc = 0, fewest = false, largest = false } = {}) {
  const end = Date.now() + budget * 1000;
  let net = { ...start, nodes: new Map(start.nodes) };
  const counts = [lutCount(net)];
  for (let p = 0; p < passes; p++) {
    const ws = windows(net, { luts, support, outputs, largest, end });
    // (don't-cares, #8180: each window's care set when its cone has at most dc primary inputs; the fewest LUTs searched)
    if (dc) for (const w of ws) w.care = Date.now() < end ? careSet(net, w.support, dc) : null;
    if (fewest) for (const w of ws) w.fewest = true;
    const left = (end - Date.now()) / 1000;
    if (left <= 0) break;
    const sols = exact(ws, k, seconds, left);
    const found = ws.map((w, i) => ({ w, sol: sols[i] })).filter(x => x.sol.ok);
    if (!found.length) break;
    net = replace(net, found);
    counts.push(lutCount(net));
    if (counts.at(-1) >= counts.at(-2)) break;
  }
  if (!sameOutputs(start, net)) throw new Error('exact resynthesis changed the circuit');
  return { net, counts };
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
  const k = +opt('k', 6), o = { k, luts: +opt('luts', 4), support: +opt('support', 8), outputs: +opt('outputs', 2), passes: +opt('passes', 4), seconds: +opt('seconds', 2), budget: +opt('budget', 1800),
    largest: argv.includes('--largest'), dc: +opt('dc', 0), fewest: argv.includes('--fewest') };
  const ids = opt('circuits', null)?.split(',');
  const list = [];
  if (ids?.includes('leko')) {
    const { CIRCUITS, fetchFile, LEKO_DIR } = await import('./leko-leku.mjs');
    for (const c of CIRCUITS.filter(c => c.files.length === 1 && c.id !== 'cd')) list.push({ name: c.name, ref: c.bound, blif: () => fetchFile(LEKO_DIR, c.files[0]) });
  }
  const dir = path.join(os.homedir(), '.cache', 'silinx', 'epfl', '82d8cc691041');
  for (const c of EPFL_CIRCUITS.filter(c => !ids || ids.includes(c.name))) list.push({ name: c.name, ref: k === 6 ? c.best6 : null, blif: () => fs.readFileSync(path.join(dir, c.file), 'utf8') });
  const results = [];
  console.log('| Circuit | Reference | Mapped | Exact resynthesis (each pass) | Seconds | Check |\n|---|---|---|---|---|---|');
  for (const c of list) {
    const t = Date.now();
    const net = await mapped(await c.blif(), k);
    if (!net) { console.log(`| ${c.name} | ${c.ref ?? '–'} | failed | – | – |`); continue; }
    const { counts, net: out } = resynth(net, o);
    const s = (Date.now() - t) / 1000;
    // (with don't-cares the result proved equal by SAT, #8180)
    const proof = o.dc ? await proveSame(net, out) : 'simulated';
    results.push({ name: c.name, k, ref: c.ref, counts, seconds: s, proof });
    console.log(`| ${c.name} | ${c.ref ?? '–'} | ${counts[0]} | ${counts.slice(1).join(' → ') || '–'} | ${s.toFixed(0)} | ${proof} |`);
  }
  if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify({ options: o, results }, null, 2) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });

