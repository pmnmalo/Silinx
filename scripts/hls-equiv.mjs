// Research (#8002, #6580's phase 7): the HLS's scheduling validated by equivalence, design by design. The HDL the HLS makes
// at a clock (its states chained and split, its wide multiplications cut in 18 x 18 ones) is proved equal to the HDL of the
// same C made at a clock no path exceeds (REF_CLOCK: each block one state, often no state at all, the C as logic): both
// started with the same arguments, held, their results taken when each is done, compared once both are. Yosys writes the
// miter as an AIG and ABC (linked into Yosys WASM, as core/verify-abc.js runs it) unrolls it from its initial state for as
// many cycles as both machines' longest latency needs, merges the equal nodes of the two (fraig: the same operation of
// the same held arguments, in whatever cycle each machine makes it) and proves the difference unsatisfiable (dsat). Each
// machine is started once and its results then held, so the unrolling, deep enough for both to be done, is a proof for
// every argument (`proved`); a satisfiable difference is a counterexample (`failed`). Only to measure: no part of the
// flow runs it.
//
//   node scripts/hls-equiv.mjs [--clock 10,5] [--only kernels|designs|corpus] [--filter text] [--time 120] [--json file]
//   hlsEquivalence(source, opts, { clock, time, run }) -> { status: 'proved' | 'failed' | 'undecided' | 'unsupported',
//     why, depth, latency: { uut, ref }, seconds }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cToHdl } from '../core/c-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { toVerilog } from '../core/synth-verilog.js';
import { abcFiles } from '../core/verify-abc.js';

export const REF_CLOCK = 1000;
const STATUS = 'silinx_status.txt';

/** The HLS's module of the C at a clock, renamed: { gen, text } or { why } when it is not one the miter takes. */
export function hlsModule(source, opts, clock, name) {
  const gen = cToHdl(source, { ...opts, lang: 'verilog', clock });
  if (!gen.ok) return { why: `the HLS failed: ${gen.diagnostics.find((d) => d.severity === 'error')?.message ?? 'no module'}` };
  const other = gen.ports.filter((p) => p.role && p.role !== 'arg' && p.role !== 'return' || p.role === 'arg' && p.dir !== 'in');
  if (other.length) return { why: `ports the miter does not drive: ${[...new Set(other.map((p) => p.role))].join(', ')}` };
  if (!gen.ports.some((p) => p.name === 'ap_done')) return { why: 'no block protocol (ap_ctrl_none)' };
  if (!gen.ports.some((p) => p.role === 'return')) return { why: 'no result to compare' };
  if (gen.sequential && gen.report?.latency?.max == null) return { why: 'a latency with no bound' };
  return { gen, text: gen.hdl.replace(new RegExp(`\\bmodule ${gen.top}\\b`), `module ${name}`) };
}

/** The miter of uut and ref (their ports the same): the arguments held from the first cycle, both started in the second,
 *  each one's results taken when it is first done; `bad` when both are done and a result differs. */
export function miterText(uut, ref) {
  const ins = uut.gen.ports.filter((p) => p.role === 'arg'), outs = uut.gen.ports.filter((p) => p.role === 'return');
  const r = (p) => `[${p.w - 1}:0]`;
  const inst = (mod, m, x) => `  ${mod} ${x} (${m.gen.sequential ? '.ap_clk(clk), ' : ''}.ap_rst(1'b0), .ap_start(start), .ap_done(done_${x}), ${[
    ...ins.map((p) => `.${p.name}(h_${p.name})`), ...outs.map((p) => `.${p.name}(${p.name}_${x})`)].join(', ')});`;
  return `module miter (input clk, ${ins.map((p) => `input ${r(p)} ${p.name}, `).join('')}output bad, output both);
  reg [1:0] ph = 0;
  reg got_u = 0, got_r = 0;
${ins.map((p) => `  reg ${r(p)} h_${p.name} = 0;`).join('\n')}
${outs.map((p) => `  wire ${r(p)} ${p.name}_u, ${p.name}_r;\n  reg ${r(p)} k_${p.name}_u = 0, k_${p.name}_r = 0;`).join('\n')}
  wire start = ph == 1, done_u, done_r;
  assign both = got_u && got_r;
  assign bad = got_u && got_r && !(${outs.map((p) => `k_${p.name}_u == k_${p.name}_r`).join(' && ') || '1'});
  always @(posedge clk) begin
    if (ph == 0) begin ${ins.map((p) => `h_${p.name} <= ${p.name}; `).join('')}end
    if (ph != 2) ph <= ph + 1;
    if (done_u && !got_u) begin got_u <= 1; ${outs.map((p) => `k_${p.name}_u <= ${p.name}_u; `).join('')}end
    if (done_r && !got_r) begin got_r <= 1; ${outs.map((p) => `k_${p.name}_r <= ${p.name}_r; `).join('')}end
  end
${inst('uut', uut, 'u')}
${inst('ref', ref, 'r')}
endmodule
`;
}

/** The Yosys script: the miter as an AIG, unrolled `depth` cycles by ABC, its equal nodes merged, its property solved
 *  (`bad`, a difference; `both`, both machines done: satisfiable, else the proof would be empty). */
export function equivScript(depth, property = 'bad') {
  return ['read_verilog -sv miter.sv', 'proc', 'memory', 'opt_clean', 'async2sync', 'hierarchy -top miter', 'flatten', 'opt',
    'setundef -zero -init', 'techmap', 'opt -fast', 'dffunmap', 'setundef -zero', 'aigmap', `delete -output w:${property === 'bad' ? 'both' : 'bad'}`, 'opt_clean', 'write_aiger -zinit miter.aig',
    'design -reset', 'read_verilog silinx_abc.v', 'hierarchy -top silinx_abc', 'techmap',
    `abc -script +strash;&get,-n;read_aiger,miter.aig;frames,-F,${depth},-i;orpos;strash;fraig;dsat;write_status,${STATUS};&put`].join('; ');
}

/** ABC's status file read: 'proved' (snl_UNSAT), 'failed' (snl_SAT), else 'undecided'. */
export function readStatus(text) {
  const t = String(text ?? '').trim();
  return t.startsWith('snl_UNSAT') ? 'proved' : t.startsWith('snl_SAT') ? 'failed' : 'undecided';
}

const decode = (b) => (b == null ? '' : typeof b === 'string' ? b : new TextDecoder().decode(b));

/** The C's HLS module at `clock` against its module at REF_CLOCK (`reference`: another C's, to check the check). */
export async function hlsEquivalence(source, opts, { clock, time = 120, run, reference = null }) {
  const t0 = Date.now(), seconds = () => Math.round((Date.now() - t0) / 1000);
  const uut = hlsModule(source, opts, clock, 'uut');
  if (uut.why) return { status: 'unsupported', why: uut.why, seconds: seconds() };
  const ref = hlsModule(reference ?? source, opts, REF_CLOCK, 'ref');
  if (ref.why) return { status: 'unsupported', why: `the reference: ${ref.why}`, seconds: seconds() };
  const lat = (m) => (m.gen.sequential ? m.gen.report.latency.max : 0);
  const latency = { uut: lat(uut), ref: lat(ref) };
  // (the arguments held by the second cycle, both started then; each done by its latency, taken a cycle later)
  const depth = Math.max(latency.uut, latency.ref) + 4;
  let text;
  try { text = toVerilog(elaborate(compile([{ path: 'src/uut.v', lang: 'verilog', text: uut.text }, { path: 'src/ref.v', lang: 'verilog', text: ref.text },
    { path: 'src/miter.v', lang: 'verilog', text: miterText(uut, ref) }]), 'miter'), { name: 'miter' }).text; }
  catch (e) { return { status: 'unsupported', why: `the miter: ${e.message}`, latency, seconds: seconds() }; }
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), time * 1000);
  try {
    const solve = async (p) => readStatus(decode((await run(['-p', equivScript(depth, p)], { 'miter.sv': text, ...abcFiles() }, () => {}, undefined, { signal: ac.signal }))?.[STATUS]));
    // (both machines done within the depth, for some arguments: the proof is not vacuous)
    const done = await solve('both');
    if (done !== 'failed') return { status: done === 'proved' ? 'unsupported' : 'undecided', why: done === 'proved' ? `not both done in ${depth} cycles` : 'both done not shown', depth, latency, seconds: seconds() };
    return { status: await solve('bad'), depth, latency, seconds: seconds() };
  } catch (e) {
    return { status: 'undecided', why: ac.signal.aborted ? `${time} s` : e.message, depth, latency, seconds: seconds() };
  } finally { clearTimeout(timer); }
}

async function main(argv) {
  const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const clocks = arg('--clock', '10,5').split(',').map(Number), only = arg('--only', ''), filter = arg('--filter', ''), time = +arg('--time', 120);
  const { kernels, designs, corpus } = await import('./hls-ilp-compare.mjs');
  const { yosysNode } = await import('../packages/silinx-fpga/src/node.js');
  const sets = { kernels, designs, corpus };
  const all = [];
  for (const [k, f] of Object.entries(sets)) if (!only || only === k) all.push(...await f());
  const results = [];
  for (const clock of clocks) {
    for (const d of all.filter((x) => x.name.includes(filter))) {
      const r = await hlsEquivalence(d.source, d.opts, { clock, time, run: yosysNode });
      results.push({ design: d.name, clock, ...r });
      console.log(`${clock} ns ${d.name}: ${r.status}${r.why ? ` (${r.why})` : ''}${r.latency ? `, latency ${r.latency.uut} / ${r.latency.ref}` : ''}, ${r.seconds} s`);
    }
  }
  const json = arg('--json', null);
  if (json) fs.writeFileSync(json, JSON.stringify(results, null, 2) + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
