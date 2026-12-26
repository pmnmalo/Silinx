// Silinx - Verify's liveness proof (#8774): a module's liveness properties, SystemVerilog's
// `assert property (@(posedge clk) [a |-> | a |=>] s_eventually b)`, proved for every input sequence or refuted by a
// loop. The front end lowers each to a wire, silinx$live<N>, 1 while an obligation is outstanding (an a with no b yet,
// packages/silinx-hdl/src/verilog/parser-assert.js); the property fails when the design can loop through its states with that wire 1 all
// along, the inputs of the loop repeated forever. Yosys makes the flat module an AIG (each live wire an output, the
// module's assumptions one more, trigger: one fails, `miter -assert`; its safety assertions left to Verify Assertions);
// here it is made a safety problem (Biere, Artho, Schuppan's liveness to safety): an input that saves the state once,
// a copy of every register taken then, and for each property a flag that its wire has been 1 since; the problem's one
// output is 1 when the state is back to the saved one with a flag set and no assumption broken so far. ABC (linked into
// Yosys, as for Verify Equivalence, core/verify-abc.js) checks it: bmc3 for the shortest loop in `depth` clock cycles,
// then pdr for a proof (ABC itself refuses an AIG's justice properties: this is why the translation is done here).
//
//   liveOf(text)             the live wires of a flat module: [{ name (its name for Yosys), file, line }]
//   liveText(text)           the flat module as Yosys reads it for this (its live wires renamed: Yosys's patterns
//                            skip a name with a $)
//   liveScript()             Yosys's script making silinx_uut.sv the AIG LIVE_AAG (ASCII, its symbols)
//   toSafety(aag, n)         the safety problem's AIG, binary, ABC's to read: { bytes, inputs, outputs }
//   abcLiveScript(depth, s)  Yosys's script running ABC on it (bmc3 then pdr, `s` seconds each at most)
//   readLive(files, props)   the verdict: { status: 'proved' | 'failed' | 'bounded', method, property, cycles, loop }
//   proveLiveness(run, text, { lives, depth, left, inputs, onLine })   the whole: both runs, the verdict

import { parseAag, parseSymbols, parseWitness, PDR_SECONDS } from './verify-abc.js';
import { runWithin } from './verify-limit.js';

const UUT = 'silinx_uut', MITER = 'silinx_miter';
const LIVE_AAG = 'silinx_live.aag';
const LIVE_AIG = 'silinx_l2s.aig', BMC_CEX = 'silinx_live_bmc.aiw', PDR_CEX = 'silinx_live_pdr.aiw';
const BMC_STATUS = 'silinx_live_bmc.sts', PDR_STATUS = 'silinx_live_pdr.sts';
const ABC_HOST = 'silinx_abc.v';
const HOST_TEXT = 'module silinx_abc(input a, b, output y); assign y = a & b; endmodule\n';
const inline = cmds => `+${cmds.map(c => c.trim().replace(/\s+/g, ',')).join(';')}`;

/** The live wires of a flat module (toVerilog's formal text): [{ name, file, line }], in their order. */
export function liveOf(text) {
  const out = [];
  const lines = String(text).split('\n');
  lines.forEach((l, i) => {
    const m = /^\s*(\S*silinx\$live\d+)\s+<?= /.exec(l);
    if (!m || out.some(x => x.name === m[1])) return;
    // (its source: the comment of its block, "// assign_3 (src/t.v:3)")
    const c = lines.slice(Math.max(0, i - 3), i).reverse().map(x => /\/\/ \S+ \((.+):(\d+)\)\s*$/.exec(x)).find(Boolean);
    out.push({ name: plain(m[1]), file: c?.[1] ?? null, line: c ? +c[2] : null });
  });
  return out;
}

// a live wire's name for Yosys: silinx$live3 is silinx_live3_
const plain = n => n.replace(/silinx\$live(\d+)/g, 'silinx_live$1_');
/** The flat module as Yosys reads it for the liveness proof: its live wires renamed. */
export const liveText = text => plain(String(text));

/** Yosys's script: the flat module's AIG, its live wires and `trigger` (an assumption broken) its outputs. */
function liveScript(free = false) {
  return [
    // (the live wires made outputs at once: read by nothing else, they and their registers are dead logic to opt_clean)
    `read_verilog -sv -formal ${UUT}.sv`, `hierarchy -top ${UUT}`, 'proc', ...(free ? ['setundef -undriven -expose'] : []), 'expose w:*silinx_live*_', 'memory', 'opt_clean', 'async2sync',
    // (its safety assertions are Verify Assertions'; its assumptions kept: made assertions, miter's trigger)
    'chformal -assert -remove', 'chformal -cover -remove', 'chformal -assume2assert', 'chformal -lower',
    `miter -assert -flatten -make_outputs ${UUT} ${MITER}`, `hierarchy -top ${MITER}`, 'opt_clean',
    'setundef -zero -init', 'techmap', 'opt -fast', 'dffunmap', 'setundef -zero', 'aigmap', 'opt_clean',
    `write_aiger -ascii -symbols -zinit ${LIVE_AAG}`,
  ].join('; ');
}

// a variable-length number of the binary AIGER's ANDs
const varint = (out, x) => { while (x >= 0x80) { out.push((x & 0x7f) | 0x80); x >>>= 7; } out.push(x); };

/**
 * The safety problem of the AIG `aag` (LIVE_AAG's text): { bytes (binary AIGER, its one output the loop found),
 * inputs (the design's inputs, by their names and bits: [[bit, name]], then the save input), live (each property's
 * output of the AIG, by liveOf's names), flags } — or null when the AIG has no live wire.
 */
export function toSafety(aag, names) {
  const g = parseAag(aag), sym = parseSymbols(aag);
  const out = name => g.outputs[sym.output.findIndex(e => e && e[1] === name)];
  const live = names.map(n => out(n));
  if (!live.length || live.some(l => l === undefined)) return null;
  const trig = out('trigger') ?? 0;
  let M = g.M;
  const ands = g.ands.map(a => [...a]);
  const fresh = () => 2 * (++M);
  const AND = (x, y) => { if (x === 0 || y === 0) return 0; if (x === 1) return y; if (y === 1) return x; const l = fresh(); ands.push([l, x, y]); return l; };
  const OR = (x, y) => AND(x ^ 1, y ^ 1) ^ 1;
  // the save input, saved (it was), the copy of each register, each property's flag, an assumption broken so far
  const save = fresh(), saved = fresh(), broken = fresh();
  const copies = g.latches.map(() => fresh()), flags = live.map(() => fresh());
  const saving = AND(save, saved ^ 1);
  const latches = g.latches.map(([l, n]) => [l, n]);
  latches.push([saved, OR(saved, save)], [broken, OR(broken, trig)]);
  g.latches.forEach(([l], i) => latches.push([copies[i], OR(AND(saving, l), AND(saving ^ 1, copies[i]))]));
  // (a flag: its wire 1 at every cycle from the saving one on)
  live.forEach((w, k) => latches.push([flags[k], AND(OR(saving, AND(saved, flags[k])), w)]));
  let same = 1;
  g.latches.forEach(([l], i) => { same = AND(same, AND(AND(l, copies[i] ^ 1) ^ 1, AND(l ^ 1, copies[i]) ^ 1)); });
  const bad = AND(AND(AND(saved, broken ^ 1), trig ^ 1), AND(same, flags.reduce((a, f) => OR(a, f), 0)));
  // the binary AIGER: inputs 1…I, latches I+1…I+L, the ANDs after them in their order (each after what it reads)
  const inputs = [...g.inputs, save];
  const num = new Map([[0, 0]]);
  inputs.forEach((l, i) => num.set(l >> 1, i + 1));
  latches.forEach(([l], i) => num.set(l >> 1, inputs.length + i + 1));
  ands.forEach(([l], i) => num.set(l >> 1, inputs.length + latches.length + i + 1));
  const ren = l => 2 * num.get(l >> 1) + (l & 1);
  const head = `aig ${inputs.length + latches.length + ands.length} ${inputs.length} ${latches.length} 1 ${ands.length}\n`
    + latches.map(([, n]) => `${ren(n)}\n`).join('') + `${ren(bad)}\n`;
  const body = [];
  for (const [l, a, b] of ands) {
    const [x, y] = [ren(a), ren(b)].sort((p, q) => q - p);
    varint(body, ren(l) - x);
    varint(body, x - y);
  }
  const bytes = new Uint8Array([...new TextEncoder().encode(head), ...body]);
  return { bytes, inputs: g.inputs.map((_, j) => sym.input[j] ?? null), g, live, latches, ands, flags, saved, save };
}

/** Yosys's script running ABC on the safety problem: bmc3 for `depth` clock cycles, then pdr, `seconds` each at most. */
function abcLiveScript(depth, seconds) {
  const T = Math.max(1, Math.floor(seconds));
  return [`read_verilog ${ABC_HOST}`, 'hierarchy -top silinx_abc', 'techmap',
    `abc -script ${inline(['strash', '&get -n', `read_aiger ${LIVE_AIG}`, `bmc3 -F ${depth} -T ${T}`, `write_cex -a ${BMC_CEX}`, `write_status ${BMC_STATUS}`,
      `pdr -T ${T}`, `write_cex -a ${PDR_CEX}`, `write_status ${PDR_STATUS}`, '&put'])}`].join('; ');
}

/** The files of ABC's run on the safety problem `s` (toSafety's). */
const abcLiveFiles = s => ({ [ABC_HOST]: HOST_TEXT, [LIVE_AIG]: s.bytes });

// a status file: { s: SAT | UNSAT | UNK, frame }
const status = text => { const m = /^snl_(SAT|UNSAT|UNK) (-?\d+)(?: \S+ \d+ (\d+))?/.exec(String(text ?? '')); return m && { s: m[1], frame: m[3] === undefined ? undefined : +m[3] }; };

/**
 * ABC's verdict on the safety problem `s`: { status: 'proved' } (no loop, pdr), { status: 'failed', property (its
 * index), cycles ([{ in }] as Verify's counterexamples: the inputs of each clock cycle), loop: { from, to } (its first and
 * last clock cycles, 1-based, repeated forever) }, { status: 'bounded' } (no loop in `depth` cycles, no proof) or null
 * (no result).
 */
function readLive(files, s) {
  const b = status(files?.[BMC_STATUS]), p = status(files?.[PDR_STATUS]);
  if (!b && !p) return null;
  if (b?.s === 'SAT' || p?.s === 'SAT') return lasso(files[b?.s === 'SAT' ? BMC_CEX : PDR_CEX], s) ?? { status: 'error' };
  if (p?.s === 'UNSAT' || b?.s === 'UNSAT') return { status: 'proved', method: p?.s === 'UNSAT' ? 'pdr' : 'reach' };
  return { status: 'bounded' };
}

// the witness simulated on the problem: the design's inputs of each cycle, the cycle of the saving, the property whose
// flag is set when the state comes back
function lasso(text, s) {
  const w = parseWitness(text);
  if (!w.frames.length) return null;
  const all = new Map();
  const val = l => (l < 2 ? l : (all.get(l >> 1) ?? 0) ^ (l & 1));
  let state = new Map(s.latches.map(([l]) => [l >> 1, 0]));
  const cycles = [];
  let from = null;
  for (let f = 0; f < w.frames.length; f++) {
    all.clear();
    for (const [v, x] of state) all.set(v, x);
    const bits = w.frames[f];
    [...s.g.inputs, s.save].forEach((l, j) => all.set(l >> 1, bits[j] === '1' ? 1 : 0));
    for (const [l, a, b] of s.ands) all.set(l >> 1, val(a) & val(b));
    if (from === null && val(s.save) && !val(s.saved)) from = f;
    // (back to the saved state, a flag set: the loop is cycles from…f-1)
    if (from !== null && f > from) {
      const k = s.flags.findIndex(fl => val(fl));
      if (k >= 0 && s.latches.slice(0, s.g.latches.length).every(([l], i) => val(l) === val(s.latches[s.g.latches.length + 2 + i][0]))) {
        return { status: 'failed', property: k, cycles, loop: { from: from + 1, to: f } };
      }
    }
    const c = { in: {} };
    s.inputs.forEach((e, j) => { if (e) (c.in[e[1]] ||= [])[e[0]] = bits[j] === '1' ? 1 : 0; });
    for (const [n, arr] of Object.entries(c.in)) c.in[n] = [...arr].reverse().map(x => x ?? 0).join('');
    cycles.push(c);
    state = new Map(s.latches.map(([l, n]) => [l >> 1, val(n)]));
  }
  return null;
}

/**
 * The liveness properties `lives` (liveOf's) of the flat module `text` proved, `left` seconds at most: { status:
 * 'proved' | 'failed' | 'bounded' | 'timeout' | 'error', method, property ({ file, line } of the one that fails), loop,
 * cycles (the inputs `inputs`' alone, the loop's cycles once) }.
 */
export async function proveLiveness(run, text, { lives, depth, left, inputs, free = false, onLine = () => {} }) {
  const t0 = Date.now(), rest = () => left - (Date.now() - t0) / 1000;
  const a = await runWithin(run, ['-p', liveScript(free)], { 'silinx_uut.sv': liveText(text) }, onLine, Math.max(rest(), 0.001));
  if (a.timedOut) return { status: 'timeout' };
  const aag = a.files?.[LIVE_AAG];
  const s = aag && toSafety(typeof aag === 'string' ? aag : new TextDecoder().decode(aag), lives.map(l => l.name));
  if (!s) return { status: 'error' };
  const b = await runWithin(run, ['-p', abcLiveScript(depth, Math.min(PDR_SECONDS, rest() * 0.4))], abcLiveFiles(s), onLine, Math.max(rest(), 0.001));
  if (b.timedOut) return { status: 'timeout' };
  const r = readLive(b.files, s);
  if (!r) return { status: 'error' };
  if (r.status !== 'failed') return r;
  const keep = new Set(inputs);
  const cycles = r.cycles.map(c => ({ in: Object.fromEntries(Object.entries(c.in).filter(([n]) => keep.has(n))) }));
  const { file, line } = lives[r.property];
  return { status: 'failed', property: { file, line }, loop: r.loop, cycles };
}
