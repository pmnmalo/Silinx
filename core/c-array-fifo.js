// Silinx HLS (#2455): a local array between two processes of a DATAFLOW region made a FIFO, as Vitis HLS makes it with
// #pragma HLS STREAM or syn.dataflow.default_channel=fifo: written by one process once an element, in order, and read by
// one other the same way, its values the FIFO's, so that both run at once (a buffer's reader waits for the writer's end).
// Only an array both take in a loop for (i = 0; i < n; i++) x[i] of the same count, that nothing leaves before its end; any
// other stays a buffer (core/c-process-buffers.js). Isomorphic ES module: no DOM and no Node APIs.
//
//   arrayFifos(fn, funcs, consts, firs) -> Map of an array's name to { n, depth, from, to }: from and to { k, callee, param, loop },
//     k the call's place among the region's; depth the STREAM pragma's, or null
//   behind(edges, isBuffer, from) -> what waits for from's end: the processes a way with a buffer in it leads to
//   waiting(edges, isFifo, isBuffer) -> the FIFOs' names whose reader waits for their writer's end all the same
//   streamArgs(fn, names)   fn's arguments of those names made streams, each access a read() or a write()
//   fifoDepths(found, edges, flight) -> Map of an array's name to the depth its FIFO needs for no process to wait for ever
//     (edges: [{ name, from, to }], every channel; flight(k, loop) -> the iterations a loop has begun and not ended, or null)
import { constValue } from './c-const-value.js';
import { accesses, asStream } from './c-stream-access.js';
import { typeOf } from './c-types.js';

/** The longest FIFO made of an array with no depth asked for: past it, a buffer (a block RAM) takes less. */
export const LONGEST = 32;

const some = (x, is) => {
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some((y) => some(y, is));
  return is(x) || Object.entries(x).some(([k, v]) => k !== 'loc' && k !== 'type' && some(v, is));
};
const LEAVES = ['break', 'continue', 'return', 'goto'];
/** A statement without its labels, L: for (…). */
const unlabelled = (s) => (s?.kind === 'label' ? unlabelled(s.stmt) : s);
const pragmasOf = (f, name) => (f.body?.items || []).filter((s) => s.kind === 'pragma' && s.pragma.name === name).map((s) => s.pragma.args);
/** Whether a pragma of f other than STREAM names the variable: its memory as it asks. */
const named = (f, name) => some(f.body, (x) => x.kind === 'pragma' && x.pragma?.name !== 'STREAM' && [x.pragma?.args?.variable, x.pragma?.args?.port].includes(name));

/** The count of a loop for (i = 0; i < n; i++) that ends at n only, i not changed in it; else null. */
function countOf(l, consts) {
  if (l?.kind !== 'for') return null;
  const v = l.init?.kind === 'decl' ? (l.init.vars.length === 1 ? l.init.vars[0] : null) : null;
  const a = l.init?.kind === 'expr' && l.init.e.kind === 'assign' && l.init.e.op === '=' && l.init.e.l.kind === 'id' ? l.init.e : null;
  const i = v?.name ?? a?.l.name, first = v?.init ?? a?.r;
  const isI = (e) => e?.kind === 'id' && e.name === i;
  if (!i || !first || constValue(first, consts) !== 0n || l.cond?.kind !== 'binary' || l.cond.op !== '<' || !isI(l.cond.l)) return null;
  if (!['postfix', 'prefix', 'unary'].includes(l.step?.kind) || l.step.op !== '++' || !isI(l.step.e)) return null;
  const n = constValue(l.cond.r, consts);
  const moved = (x) => (x.kind === 'assign' && isI(x.l)) || (['unary', 'postfix', 'prefix'].includes(x.kind) && ['++', '--', '&'].includes(x.op) && isI(x.e)) || (x.kind === 'var' && x.name === i);
  if (n === null || n < 1n || some(l.body, (x) => LEAVES.includes(x.kind) || moved(x))) return null;
  // (unrolled: its accesses several at once, a memory's)
  if (some(l.body, (x) => x.kind === 'pragma' && x.pragma?.name === 'UNROLL')) return null;
  return { i, n: Number(n) };
}

/** How f takes its argument: { read, loop, n } when an element an iteration of one loop, in order; else null. Written, once
 *  whatever the iteration; read, any number of times, or only sometimes: its element is taken all the same. */
function inOrder(f, param, consts) {
  if (!f?.body || f.blackbox || named(f, param) || pragmasOf(f, 'DATAFLOW').length || pragmasOf(f, 'PIPELINE').length) return null;
  const { found, bad } = accesses(f, new Set([param]));
  const all = found.get(param), [a] = all, loop = a?.loops[0];
  if (bad.has(param) || !loop || all.some((x) => x.loops[0] !== loop || x.read !== a.read)) return null;
  if (!a.read && (all.length > 1 || a.cond || a.loops.length > 1)) return null;
  // (the loop itself reached once a call: a statement of the function's own body, nothing leaving before it)
  const items = f.body.items.map(unlabelled), at = items.indexOf(loop);
  if (at < 0 || some(items.slice(0, at), (x) => x.kind === 'return') || some(f.body, (x) => x.kind === 'goto')) return null;
  const c = countOf(loop, consts);
  if (!c || !all.every((x) => some(loop.body, (y) => y === x.node) && x.node.i.kind === 'id' && x.node.i.name === c.i)) return null;
  // (its element taken first, for nothing where only read sometimes: the states of a loop that is no pipeline, more cycles)
  if ((all.length > 1 || a.cond) && some(loop.body, (x) => x.kind === 'pragma' && x.pragma?.name === 'PIPELINE' && x.pragma.args.off !== undefined)) return null;
  return { read: a.read, loop, n: c.n };
}

export function arrayFifos(fn, funcs, consts = new Map(), firs = null) {
  const out = new Map();
  const items = fn?.body?.items || [];
  if (!pragmasOf(fn ?? {}, 'DATAFLOW').length || items.some((s) => s.kind === 'pragma' && s.pragma.name === 'TASK')) return out;
  const calls = items.filter((s) => s.kind === 'expr' && s.e?.kind === 'call' && s.e.callee.kind === 'id' && s.e.callee.name !== 'assert').map((s) => s.e);
  const asked = new Map(pragmasOf(fn, 'STREAM').filter((a) => a.variable).map((a) => [a.variable, a]));
  for (const v of items.filter((s) => s.kind === 'decl').flatMap((s) => s.vars)) {
    const t = v.type.kind === 'array' ? typeOf(v.type.of) : null, st = asked.get(v.name), type = String(st?.type ?? '').toLowerCase();
    if (!t || v.init || v.static || named(fn, v.name) || (st && (st.off !== undefined || (type && type !== 'fifo') || (st.depth !== undefined && !/^[1-9]\d*$/.test(String(st.depth)))))) continue;
    const is = (e) => e.kind === 'id' && e.name === v.name;
    const uses = calls.flatMap((c, k) => (some(c.args, is) ? [{ c, k }] : []));
    if (uses.length !== 2 || items.some((s) => s.kind !== 'decl' && !(s.kind === 'expr' && calls.includes(s.e)) && s.kind !== 'pragma' && some(s, is))) continue;
    const ends = uses.map(({ c, k }) => {
      const at = c.args.map((e, i) => (some(e, is) ? i : -1)).filter((i) => i >= 0), f = funcs.get(c.callee.name), pa = f?.params[at[0]];
      // (a filter's or a blackbox's own hardware: its ports a memory's, not of its C)
      if (at.length !== 1 || !is(c.args[at[0]]) || !pa || f.blackbox || firs?.has(f.name)) return null;
      const pt = pa.type.kind === 'array' ? typeOf(pa.type.of) : pa.type.kind === 'ptr' ? typeOf(pa.type.to) : null;
      const use = pt && pt.w === t.w && pt.s === t.s ? inOrder(f, pa.name, consts) : null;
      return use && { k, callee: f.name, param: pa.name, ...use };
    });
    if (ends.includes(null) || ends[0].read || !ends[1].read || ends[0].n !== ends[1].n) continue;
    const length = v.type.length ? Number(v.type.length) : v.type.size ? Number(constValue(v.type.size, consts) ?? 0n) : 0;
    if (ends[0].n > length) continue;
    out.set(v.name, { n: ends[0].n, depth: st?.depth !== undefined ? Number(st.depth) : null, from: ends[0], to: ends[1] });
  }
  return out;
}

export function streamArgs(fn, names) {
  const { found } = accesses(fn, new Set(names));
  for (const [name, all] of found) {
    const pa = fn.params.find((p) => p.name === name), [a] = all;
    if (all.length === 1 && !a.cond && a.loops.length === 1) { asStream(pa, a); continue; }
    // (read more than once, or not always: read first in the iteration, then its value)
    const [loop] = a.loops, { loc } = a.node, v = `ap_el_${name}`, type = pa.type.of ?? pa.type.to;
    const first = { node: { ...a.node }, read: true };
    asStream(pa, first);
    for (const x of all) { for (const k of Object.keys(x.node)) if (k !== 'loc') delete x.node[k]; Object.assign(x.node, { kind: 'id', name: v }); }
    const items = loop.body.kind === 'block' ? loop.body.items : [loop.body], k = items.findIndex((s) => s.kind !== 'pragma');
    loop.body = { kind: 'block', loc: loop.body.loc, items: [...items.slice(0, k), { kind: 'decl', loc, vars: [{ kind: 'var', name: v, type, init: first.node, loc }] }, ...items.slice(k)] };
  }
}

export function behind(edges, isBuffer, from) {
  const seen = new Set([from]), late = new Set();
  for (const p of seen) for (const e of edges) if (e.from === p) (isBuffer(e.name) ? late : seen).add(e.to);
  for (const p of late) for (const e of edges) if (e.from === p) late.add(e.to);
  return late;
}

export function waiting(edges, isFifo, isBuffer) {
  const out = new Set();
  // (one made a buffer: others may wait through it)
  for (let more = true; more;) {
    const now = edges.filter((e) => isFifo(e.name) && !out.has(e.name) && behind(edges, (n) => isBuffer(n) || out.has(n), e.from).has(e.to));
    more = now.length > 0;
    for (const e of now) out.add(e.name);
  }
  return [...out];
}

export function fifoDepths(found, edges, flight) {
  const reach = (from, list) => {
    const seen = new Set([from]);
    for (const p of seen) for (const e of list) { if (e.from === p) seen.add(e.to); if (e.to === p) seen.add(e.from); }
    return seen;
  };
  // (a channel that is the only way between its two processes: neither can wait for the other through a third, 2 words do)
  const alone = (e) => !reach(e.from, edges.filter((x) => x !== e)).has(e.to);
  const joined = edges.filter((e) => !alone(e));
  const depths = new Map();
  for (const e of edges) {
    const f = found.get(e.name);
    if (!f) continue;
    if (f.depth !== null) { depths.set(e.name, f.depth); continue; }
    if (!joined.includes(e)) { depths.set(e.name, Math.min(2, f.n)); continue; }
    // (processes joined by several ways: where each takes all its channels in one loop, an element an iteration, none is
    // more than its iterations under way ahead or behind, and as many words as all of them hold what one waits for; else
    // every word a call writes, no write waiting)
    const around = reach(e.from, joined), near = joined.filter((x) => around.has(x.from));
    let words = 1;
    for (const k of around) {
      const loops = new Set(near.flatMap((x) => { const g = found.get(x.name); return [...(x.from === k ? [g?.from.loop] : []), ...(x.to === k ? [g?.to.loop] : [])]; }));
      const [l] = loops, n = loops.size === 1 && l ? flight(k, l) : null;
      words = n === null || words === null ? null : words + n;
    }
    const same = near.every((x) => found.get(x.name)?.n === f.n);
    depths.set(e.name, words === null || !same ? f.n : Math.min(f.n, words));
  }
  return depths;
}
