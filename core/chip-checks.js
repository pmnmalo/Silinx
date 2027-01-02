// Silinx - a design checked for a chip (#11127), before it is exported for one (LibreLane, Tiny Tapeout): what an FPGA gives and a
// chip does not, on the elaborated design, each message with its file and line. A chip's flow says little of it: a register
// whose initial value is lost passes every check of the layout, and the chip does not start (the study, #11108).
//
//   chipCheck(sources, top, { reset, budget, evenUnchecked, levels }) = { ok, unchecked, why, levels, top, at, diags, notes, reset, resets, clocks, ports, input }
//     sources: [{ path, lang, text }] with the primitives' models they use (core/unisim.js primitiveSources) or without
//     reset: { port, high } the reset input, or none: found; budget: the ms its check may take (core/chip-reset.js)
//     ok: accepted, with no error and its reset checked to the end; unchecked: why it is not when the reset was not, or null;
//     why: what stopped the check of the reset (the time over, the simulation's error), or null
//     at: { file, line } the top's declaration
//     diags: [{ severity: 'error' | 'warning', file, line, col, message, check: 'chip-…', tool: 'Silinx' }]
//     notes: [message] what is only said (the reset used, a multiplier's area); reset: { name, high } or null;
//     resets: [{ name, high, sure, looks, of }] all of them (sure: the design suggests that level; looks: it suggests this other one), a design with several (core/chip-reset.js)
//     clocks: [{ name, w, file, line }] the inputs its clocks come from
//     ports: [{ name, dir: 'in' | 'out' | 'inout', bits: [name] }] the top's, in order, each bit as its language names it, the lowest first
//     input: the flat Verilog of an accepted design (core/synth-front.js synthesisInput), else null;
//     levels: asked for (a Tiny Tapeout project, #12265), [{ name, high }] of the inputs named as a reset, when the check found none
//       (core/chip-reset-level.js): those whose level the design shows
//     evenUnchecked: of one with no error whose reset was not checked too (an export asked for all the same, #11192)
// Isomorphic (no DOM, no Node APIs); loaded on first use.
import { compile, elaborate } from './compile.js';
import { designChecks, eachStmt, exprsOf, hasEdgeOf, targetBits } from './lint.js';
import { primitiveSources } from './unisim.js';
import { synthesisInput } from './synth-front.js';
import { synthesisSources } from './translate-off.js';
import { CYCLES, bitName, clockInputsOf, nameOf, resetCheck } from './chip-reset.js';
import { levelFinder, resetLevels } from './chip-reset-level.js';

/** What the figures are of, and the bits of written memories a design may have in all: 1 KB, the most the study measured (0.31 mm2). */
const CHIP_PROCESS = 'SKY130';
export const MEMORY_LIMIT = 8192;
// the area on SKY130 (sky130_fd_sc_hd), as the study measured it, um2: a bit of a written memory with its decoding and
// its reading (1 K x 8: 0.31 mm2), and a multiplier's for each pair of its operands' bits (16 x 16: 8600)
const BIT_AREA = 38, PRODUCT_AREA = 33.6;

const isModel = f => String(f || '').startsWith('<silinx>/');
const isC = n => n?.k === 'c';
const area = um2 => (um2 >= 10000 ? `${(um2 / 1e6).toFixed(2)} mm2` : `${Math.round(um2 / 100) * 100} um2`);
const list = names => (names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', '));
// (the primitives a design may have and its registers still be told: a buffer is a wire)
const BUFFERS = /^(BUFG|BUFGP|IBUF|IBUFG|OBUF|BUF)$/;

/** Why a design with no error is not accepted: the check's last line says it. */
const UNCHECKED = 'the reset was not checked to the end, so the design is neither accepted nor refused';

export function chipCheck(sources, top, { reset = null, budget, evenUnchecked = false, levels: wantLevels = false } = {}) {
  const srcs = synthesisSources(sources).filter(s => !isModel(s.path));
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  const design = elaborate(lib, top), diags = [], notes = [];
  const add = (severity, check, at, message) => {
    if (!diags.some(d => d.message === message && d.file === at.file && d.line === at.line)) diags.push({ severity, file: at.file || srcs[0]?.path || '', line: at.line || 1, col: 1, message, check, tool: 'Silinx' });
  };
  let resets = [], clocks = [], ports = [], unchecked = UNCHECKED, why = null, levels = [];
  const result = (used = null, input = null) => ({ ok: !unchecked && !diags.some(d => d.severity === 'error'), unchecked, why, levels, top, at: { file: design.top?.file, line: design.top?.mod?.loc?.line }, diags, notes, reset: used && { name: used.name, high: used.high }, resets, clocks, ports, input });
  // (a design with errors: Check Syntax's, which its callers run first)
  const wrong = [...lib.errors, ...design.diags].filter(d => d.severity === 'error');
  if (wrong.length || !design.top) { diags.push(...wrong.map(d => ({ check: 'syntax', tool: 'HDLCompiler', ...d }))); if (!diags.length) add('error', 'syntax', {}, `cannot elaborate '${top}'`); return result(); }

  ports = design.top.ports.map(p => ({ name: p.name, dir: p.dir, bits: Array.from({ length: p.sig.t.w || 0 }, (_, i) => bitName(p.sig, i, design.top.lang)) }));
  clocks = clockInputsOf(design).map(x => ({ name: x.name, w: x.t.w, file: x.file || design.top.file, line: x.loc?.line }));
  const procs = design.procs.filter(p => !isModel(p.file) && !isModel(p.inst?.mod?.file) && p.mode !== 'initial' && p.mode !== 'loop');
  const primitives = primitivesOf(design.top);
  for (const i of primitives) {
    const at = { file: i.instFile || i.parent?.file, line: i.loc?.line }, name = i.module.toUpperCase();
    add('error', 'chip-primitive', at, i.blackbox ? `Instance <${i.name}>: the module <${i.module}> has no description to make a chip of.`
      : `Instance <${i.name}>: <${name}> is a part of an FPGA; a chip has none. Describe what it does in the design's own HDL.`);
  }
  asyncLoads(procs, add);
  undriven(design, add);
  tristates(procs, add);
  for (const d of designChecks(lib, design, { sources: srcs })) {
    const sig = /<([^>]+)>/.exec(d.message)?.[1];
    if (d.check === 'latch') add('warning', 'chip-latch', d, `Signal <${sig}> is a latch: LibreLane stops at one unless the project says it is meant.`);
    if (d.check === 'data-as-clock') add('warning', 'chip-clock', d, `Signal <${sig}> is a clock made by logic: the chip's timing is checked for the clocks that come from a pin.`);
  }
  memories(procs, add);
  multipliers(procs, notes);

  let used = null;
  if (!primitives.some(i => i.blackbox || !BUFFERS.test(i.module.toUpperCase()))) {
    const r = resetCheck(design, { reset, budget, levelOf: levelFinder(design) });
    used = r.reset;
    resets = r.resets;
    if (!r.failed) unchecked = null;
    why = r.failed;
    if (r.failed) add('warning', 'chip-reset', { file: design.top.file, line: design.top.mod?.loc?.line }, `Whether the reset sets every register was not checked: ${r.failed}.`);
    registers(r, add);
    // (each reset on a chip's pin held at its power-up: the design starts)
    if (resets.length > 1) add('warning', 'chip-resets', { file: design.top.file, line: design.top.mod?.loc?.line }, `The design has ${resets.length} resets: ${resets.map(x => `${x.name}, active ${x.high ? 'high' : 'low'}, sets ${list(x.of)}`).join('; ')}. Hold ${resets.length > 2 ? 'them all' : 'both'} at power-up; Tiny Tapeout has one reset pin.`);
    else if (used && resets[0].sure) notes.push(`The reset is ${used.name}, active ${used.high ? 'high' : 'low'}.`);
    else if (!used && !r.failed && !r.dead.length && !r.causes.length && !r.outputs.length) notes.push('No reset was looked for: no register was seen to need its initial value; one with none is unknown in the simulation too.');
    for (const x of resets) if (!x.sure) notes.push(`The reset is taken to be ${x.name}, active ${x.high ? 'high' : 'low'}, ${x.looks == null ? 'which the design does not show' : `but in the design it looks active ${x.looks ? 'high' : 'low'}`}: look for it in the source.`);
  }
  if (diags.some(d => d.severity === 'error')) return result(used);
  if (wantLevels && !resets.length) levels = resetLevels(design);
  try {
    const input = synthesisInput(design);
    for (const w of input.warnings) add('warning', 'chip-synthesis', { file: design.top.file }, w);
    return result(used, unchecked && !evenUnchecked ? null : input);
  } catch (e) {
    add('error', 'chip-synthesis', { file: e.file || design.top.file, line: e.loc?.line }, e.message);
    return result(used);
  }
}

/** chipCheck's answer as a Worker posts it (web/js/hdl-check-worker.js, server/chip-worker.js): plain data, without the flat design. */
export function chipResult(sources, top, options) {
  const { input: _, ports: _ports, ...r } = chipCheck(sources, top, options);
  return JSON.parse(JSON.stringify(r));
}

// ------------------------------------------------------------------ the rows
/** The instances of an FPGA's parts, and of modules with no description (each once, not what is in it). */
function primitivesOf(top) {
  const out = [];
  const visit = i => { for (const c of i.children || []) if (!c.procs || !c.mod || c.blackbox || isModel(c.mod.file)) out.push(c); else visit(c); };
  visit(top);
  return out;
}

/** The registers a chip starts without, the counters that make a reset, the memories whose first contents are lost, the outputs that hide an unknown register. */
function registers({ resets, dead, causes, outputs }, add) {
  const why = resets.length > 1 ? `the resets ${resets.map(x => x.name).join(', ')} do not set it in ${CYCLES} clock cycles.` : resets.length ? `the reset ${resets[0].name} does not set it in ${CYCLES} clock cycles.` : `the design has no reset input that sets it in ${CYCLES} clock cycles.`;
  for (const c of causes) add('error', 'chip-power-up', c, `Register <${c.name}> makes the reset of ${c.of.length === 1 ? 'a register' : `${c.of.length} registers`} (${list(c.of)}) by counting from its initial value, which a chip does not have: reset them from an input.`);
  for (const r of dead) {
    if (r.mem) add('error', 'chip-memory-contents', r, `Memory <${r.name}> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.`);
    else add('error', 'chip-no-reset', r, `Register <${r.name}> has a known value at the start of the simulation, and an unknown one on a chip: ${why}`);
  }
  for (const o of outputs) add('error', 'chip-output', o, `Output <${o.name}> has a known value in the simulation, and an unknown one on a chip: it depends on ${o.of.length === 1 ? 'a register' : `${o.of.length} registers`} with no known value (${list(o.of)}), and ${why}`);
}

// a process's branches before its clock edge: [{ body }], its asynchronous sets and resets
function asyncBranches(p) {
  const one = s => { while (s?.k === 'blk' && s.stmts.length === 1) s = s.stmts[0]; return s; };
  const out = [];
  if (p.lang === 'verilog') {
    const edges = (p.triggers || []).filter(t => t.edge === 'pos' || t.edge === 'neg').length;
    for (let s = one(p.body), k = 1; k < edges && s?.k === 'if'; k++, s = one(s.else)) out.push(s.then);
    return out;
  }
  let clocked = false;
  for (let s = one(p.body); s?.k === 'if'; s = one(s.else)) { if (hasEdgeOf(s.c)) { clocked = true; break; } out.push(s.then); }
  return clocked ? out : [];
}
const constant = e => { let k = true; const go = n => { if (!k || !n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(go); return; } if (n.k === 'sig' || n.k === 'loc') { k = false; return; } for (const [key, x] of Object.entries(n)) if (!['t', 'fn', 'val', 'loc', 'src'].includes(key)) go(x); }; go(e); return k; };

function asyncLoads(procs, add) {
  for (const p of procs) for (const b of asyncBranches(p)) eachStmt(b, s => {
    if (s.k !== 'asg' || constant(s.value)) return;
    const sig = targetBits(s.target)[0]?.sig;
    if (sig) add('error', 'chip-async-load', { file: p.file, line: s.loc?.line ?? p.loc?.line }, `Register <${nameOf(sig)}> is loaded asynchronously with a value that is not constant: no cell of the chip does it. Load it on the clock edge.`);
  });
}

/** The outputs, or their bits, that nothing drives. */
function undriven(design, add) {
  const driven = new Map();   // a signal -> its bits driven (true: all)
  const mark = (sig, bits) => { if (!bits || [...bits].some(b => typeof b !== 'number')) driven.set(sig, true); else if (driven.get(sig) !== true) driven.set(sig, new Set([...(driven.get(sig) || []), ...bits])); };
  for (const p of design.procs) {
    const seen = new Set();
    eachStmt(p.body, s => { if (s.k === 'asg') for (const { sig, bits } of targetBits(s.target)) { seen.add(sig); mark(sig, bits); } });
    for (const s of p.writes || []) if (!seen.has(s)) mark(s, null);   // (a task's, a model's)
  }
  for (const pt of design.top.ports) {
    if (pt.dir === 'in' || pt.dir === 'inout') continue;
    const d = driven.get(pt.sig), at = { file: pt.sig.file, line: pt.sig.loc?.line };
    if (!d) add('error', 'chip-undriven', at, `Output <${pt.name}> has no driver.`);
    else if (d !== true && d.size < pt.sig.t.w) add('error', 'chip-undriven', at, `Output <${pt.name}> has no driver for ${pt.sig.t.w - d.size} of its ${pt.sig.t.w} bits.`);
  }
}

const someZ = v => (Array.isArray(v) ? v.some(someZ) : v?.v !== undefined && ((v.x ?? 0n) & v.v) !== 0n);
function tristates(procs, add) {
  const said = new Set();
  for (const p of procs) eachStmt(p.body, s => {
    if (s.k !== 'asg') return;
    let z = false;
    const go = n => { if (z || !n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(go); return; } if (isC(n)) { z = someZ(n.val); return; } if (n.k === 'cond') { go(n.a); go(n.b); return; } for (const k of ['a', 'parts', 'value']) go(n[k]); };
    go(s.value);
    const sig = z && targetBits(s.target)[0]?.sig;
    if (!sig || said.has(sig)) return;
    said.add(sig);
    add('warning', 'chip-tristate', { file: p.file, line: s.loc?.line ?? p.loc?.line }, `Signal <${nameOf(sig)}> is three-state: it takes three-state cells, and Tiny Tapeout's bidirectional pins need an output enable (uio_oe) in place of it.`);
  });
}

/** The memories the design writes: flip-flops on a chip, the kit having no memory block; refused past MEMORY_LIMIT in all. */
function memories(procs, add) {
  const mems = new Map();
  for (const p of procs) if (p.kind === 'process') for (const s of p.writes || []) {
    const t = s.t;
    if (t?.kind !== 'array' || t.fields || mems.has(s) || !(hasEdgeOf(p.body) || (p.triggers || []).some(x => x.edge === 'pos' || x.edge === 'neg'))) continue;
    const len = Array.isArray(s.init) ? s.init.length : t.len, w = bitsOf(t.elem);
    if (len > 0 && w > 0) mems.set(s, { len, w });
  }
  let total = 0;
  for (const [s, { len, w }] of mems) {
    total += len * w;
    add('warning', 'chip-memory', { file: s.file, line: s.loc?.line }, `Memory <${nameOf(s)}> (${len} x ${w}) becomes ${len * w} flip-flops on a chip, about ${area(len * w * BIT_AREA)} on ${CHIP_PROCESS}.`);
  }
  const big = [...mems].sort((a, b) => b[1].len * b[1].w - a[1].len * a[1].w)[0]?.[0];
  if (total > MEMORY_LIMIT) add('error', 'chip-memory-size', { file: big.file, line: big.loc?.line }, `The design's written memories hold ${total} bits, all flip-flops on a chip: at most ${MEMORY_LIMIT}.`);
}
const bitsOf = t => (t?.kind === 'array' ? (t.fields ? t.fields.reduce((a, f) => a + bitsOf(f.t), 0) : (t.len || 0) * bitsOf(t.elem)) : rangeBits(t));
const rangeBits = t => (t?.kind === 'int' && t.rlo != null && t.rhi != null ? Math.max(1, (t.rlo < 0 ? 1 : 0) + Math.max(BigInt(Math.abs(t.rhi)).toString(2).length, BigInt(Math.abs(t.rlo)).toString(2).length)) : t?.w || 0);

/** The multipliers' area (each product of two values that are not constant, once for its line). */
function multipliers(procs, notes) {
  const seen = new Set();
  for (const p of procs) eachStmt(p.body, s => {
    const go = n => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(go); return; }
      if (n.k === 'bin' && n.o === '*' && !constant(n.a) && !constant(n.b)) {
        const [a, b] = [n.a, n.b].map(x => rangeBits((x.k === 'conv' ? x.a : x).t)), line = s.loc?.line ?? p.loc?.line;
        const said = `"${p.file}" Line ${line}: a ${a} x ${b} multiplier, about ${area(a * b * PRODUCT_AREA)} on ${CHIP_PROCESS}.`;
        if (!seen.has(said)) { seen.add(said); notes.push(said); }
      }
      for (const [k, x] of Object.entries(n)) if (x && typeof x === 'object' && !['t', 'sig', 'fn', 'val', 'loc', 'src'].includes(k)) go(x);
    };
    exprsOf(s).forEach(go);
  });
}
