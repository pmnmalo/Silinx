// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Test Bench Wizard's constrained-random stimulus (#8689, the verification roadmap's phase 2, #8659): the inputs'
// values drawn under constraints (SystemVerilog's syntax, core/rand.js) in phases one after another (a sequence), from a
// seed; written into the bench's tables as every other stimulus (core/testbench.js), so that the bench replays exactly
// and runs in any simulator. The bench says its seed, reports its first mismatch with its cycle and the seed, and
// declares a cover point (#8661) for each bin of the inputs (each range or value their `inside` and `dist` name) and
// each phase, which the Coverage report counts.
import { randomizer } from './rand.js';
import { parseConstraints } from './rand-parse.js';
import { MAX_VECTORS } from './testbench.js';
import { isName } from './ident.js';


// (the constraints' names as the ports' own: VHDL's whatever their case)
function onPorts(tree, inputs, lang) {
  const by = new Map(inputs.map(p => [lang === 'verilog' ? p.name : p.name.toLowerCase(), p.name]));
  const fix = (x) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(fix); return; }
    if (x.k === 'id') x.name = by.get(lang === 'verilog' ? x.name : x.name.toLowerCase()) ?? x.name;
    if (x.k === 'before') { x.first = x.first.map(n => by.get(lang === 'verilog' ? n : n.toLowerCase()) ?? n); x.then = x.then.map(n => by.get(lang === 'verilog' ? n : n.toLowerCase()) ?? n); }
    for (const [k, y] of Object.entries(x)) if (k !== 'src') fix(y);
  };
  fix(tree);
  return tree;
}

const bitsOf = (v, w) => {
  const m = 1n << BigInt(w);
  return (((v % m) + m) % m).toString(2).padStart(w, '0');
};
const numName = (v) => (v < 0n ? `m${-v}` : `${v}`);

// the bins a constraint names: an input's `inside` or `dist` ranges of constant bounds
function binsOf(tree, inputs) {
  const out = [];
  const constant = (e) => (e.k === 'num' ? e.v : e.k === 'un' && e.op === '-' && e.a.k === 'num' ? -e.a.v : null);
  for (const c of tree) {
    const [x, ranges] = c.k === 'dist' ? [c.e, c.items] : c.k === 'expr' && c.e.k === 'inside' ? [c.e.a, c.e.set] : [];
    const p = x?.k === 'id' ? inputs.find(q => q.name === x.name) : null;
    if (!p) continue;
    for (const r of ranges) {
      const lo = constant(r.lo), hi = constant(r.hi);
      if (lo == null || hi == null) continue;
      out.push({ name: lo === hi ? `${p.name}_${numName(lo)}` : `${p.name}_${numName(lo)}_to_${numName(hi)}`, port: p.name, lo, hi });
    }
  }
  return out;
}

/**
 * Constrained-random input vectors of `inputs` (tbPorts' inputs, the clock and reset left out) for core/testbench.js:
 *   spec: { seed, count, constraints (SystemVerilog's syntax, every phase's), sequences: [{ name, count, constraints }] }
 *   (no sequences: one phase, `random`, of `count` vectors); lang: the bench's (VHDL's names whatever their case).
 * Returns { vectors: [{ in: { port: bits } }], random: { seed, constraints, phases: [{ name, from, count, constraints }],
 * bins: [{ name, port, lo, hi }], solved } } (solved: 'exact' or 'search', core/rand.js's); an Error otherwise.
 */
export function randomVectors(inputs, spec = {}, lang = 'vhdl') {
  const seed = (spec.seed ?? 1) >>> 0;
  const ios = inputs.filter(p => p.dir === 'inout');
  if (ios.length) throw new Error(`constrained stimulus: the bidirectional port(s) ${ios.map(p => p.name).join(', ')} are not driven at random`);
  const parse = (text, where) => {
    try { return onPorts(parseConstraints(String(text ?? '')), inputs, lang); } catch (e) { throw new Error(`${where}${e.message}`); }
  };
  const global = parse(spec.constraints, '');
  const phases = (spec.sequences?.length ? spec.sequences : [{ name: 'random', count: spec.count ?? 32 }]).map((s, i) => {
    const name = String(s.name ?? `phase${i + 1}`);
    if (!isName(name)) throw new Error(`sequence ${i + 1}: '${name}' is not a name (a letter, then letters, digits and _)`);
    const count = Math.floor(Number(s.count ?? 0));
    if (!(count >= 1)) throw new Error(`sequence ${name}: its count must be at least 1`);
    return { name, count, tree: parse(s.constraints, `sequence ${name}: `) };
  });
  const dup = phases.find((p, i) => phases.findIndex(q => q.name.toLowerCase() === p.name.toLowerCase()) !== i);
  if (dup) throw new Error(`sequence ${dup.name}: two sequences of one name`);
  const total = phases.reduce((n, p) => n + p.count, 0);
  if (total > MAX_VECTORS) throw new Error(`constrained stimulus: ${total} vectors, more than ${MAX_VECTORS}`);
  const vars = inputs.map(p => ({ name: p.name, width: p.width, signed: p.kind === 'signed' }));
  const vectors = [], out = [];
  let solved = 'exact', from = 0;
  phases.forEach((ph, i) => {
    let r;
    try {
      // (each phase its own seed: a change to one phase leaves the others' vectors as they were)
      r = randomizer({ vars, constraints: [...global, ...ph.tree], seed: (seed + Math.imul(i, 0x9e3779b9)) >>> 0 });
      for (let k = 0; k < ph.count; k++) {
        const m = r.next();
        vectors.push({ in: Object.fromEntries(inputs.map(p => [p.name, bitsOf(m.get(p.name), p.width)])) });
      }
    } catch (e) { throw new Error(phases.length > 1 || spec.sequences?.length ? `sequence ${ph.name}: ${e.message}` : e.message); }
    if (r.solved === 'search') solved = 'search';
    out.push({ name: ph.name, from, count: ph.count, constraints: ph.tree.map(c => c.src).join(' ') });
    from += ph.count;
  });
  const bins = [];
  for (const b of [...binsOf(global, inputs), ...phases.flatMap(p => binsOf(p.tree, inputs))]) if (!bins.some(x => x.name === b.name)) bins.push(b);
  return { vectors, random: { seed, constraints: global.map(c => c.src).join(' '), phases: out, bins, solved } };
}
