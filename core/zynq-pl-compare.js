// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A function of a Zynq device's PS program compared in the PS and in the PL (#9246, step 4; the maintainer's decision: the two
// versions' figures side by side, each said for what it is, and no speed-up ratio: they are not of one unit). Wherever the
// function is now, both versions are made of its one C (core/zynq-pl-move.js bothSides), nothing written:
//   - in the PS: the program run alone by the simulated PS (core/zynq-pl-calls.js) with the function in it, each call's
//     arguments, result and steps taken: steps of Silinx's C interpreter, not a Cortex-A9's cycles;
//   - in the PL: the same calls, one after another, on the function's hardware (core/zynq-pl-fn.js, the run's and the
//     build's), its FCLK0 cycles from ap_start to ap_done, as the co-simulation counts
//     a call's latency (core/c-cosim.js), 0 for a function with no clock; not the driver's accesses over AXI;
//   - the hardware's size as Silinx HLS's report has it (states, register bits, multiplier blocks): its LUTs are the build's.
// The results of each call are compared too: a difference is a warning. Loaded when used. Isomorphic ES module, no DOM.
//
//   const r = await compareFunction(P, 'proj', { fn: 'gcd', yosys });
//   r -> { device, function, program, source, calls, ps: { steps }, pl: { cycles, clockHz, latency, states, registerBits,
//          multipliers }, differences, lines, warnings }; an Error says why there is none
import { LIMITS, runCalls } from './zynq-pl-calls.js';
import { bothSides, zynqContext } from './zynq-pl-move.js';
import { plFunction, runNetlist } from './zynq-pl-fn.js';
import { nodePs } from './zynq-ps-clocks.js';

export { LIMITS };
const DIFFERENCES = 5;   // (said one by one)

const n = (v) => Number(v).toLocaleString('en');
const span = (l) => ({ min: Math.min(...l), max: Math.max(...l), total: l.reduce((a, b) => a + b, 0) });
const range = (s) => (s.min === s.max ? n(s.min) : `${n(s.min)} to ${n(s.max)}`);
const s = (k) => (k === 1 ? '' : 's');

/** The function `fn` of the project's Zynq device `device` compared in the PS and in the PL (`file`: the program's C file it
 *  is in, else found; `ns`: the program's time run; `ms`: its hardware's calls' simulation, at most; `yosys`: Yosys's run;
 *  `engine`: core/zynq-pl-calls.js's runCalls, a page's in the bench's worker). */
export async function compareFunction(P, name, { fn, device = null, file = null, ns = LIMITS.ns, ms: most = LIMITS.ms, yosys, engine = runCalls }) {
  const ctx = await zynqContext(P, name, { device, file, fn }), id = ctx.node.id;
  const both = await bothSides(ctx, fn, file), hw = plFunction(both.node, both.hls);
  if (hw.error) throw new Error(hw.error);
  const net = await runNetlist(hw, yosys);
  const { calls, began, error, answers, cut } = await engine({ source: both.program, file: both.path, ps: nodePs(both.node), ns, ms: most, fn: { name: fn, regs: hw.regs, fclkHz: hw.fclkHz }, net });
  const ms = `${n(ns / 1e6)} ms`, stopped = cut ? null : error;   // (cut: calls after these)
  if (!calls.length) {
    throw new Error(stopped ? `${both.path}: the program stopped before a call of ${fn} returned: ${stopped}`
      : began ? `${both.path}: ${fn}'s first call had not returned after ${ms} of the program` : `${both.path}: the program did not call ${fn} in its first ${ms}: nothing to compare`);
  }
  const late = `, ${n(most / 1000)} s of simulation`;
  const cycles = [], differences = [], w = hw.regs.find((r) => r.ret)?.w, warnings = [];
  for (const [k, c] of calls.entries()) {
    const r = answers[k], said = `call ${k + 1}, ${fn}(${c.args.join(', ')})`;
    if ('unfinished' in r) throw new Error(`${said}: in the PL it had not finished after ${n(r.unfinished)} cycles${r.late ? late : ''}`);
    cycles.push(r.cycles);
    // (the PL's bits read as the program reads them, signed or not, as the PS's result is)
    if (w && BigInt.asUintN(w, c.ret ?? 0n) !== r.ret) differences.push({ call: k + 1, args: c.args.map(String), ps: String(c.ret), pl: String(c.signed ? BigInt.asIntN(w, r.ret) : r.ret), said });
  }
  for (const d of differences.slice(0, DIFFERENCES)) warnings.push(`${d.said}: ${d.ps} in the PS, ${d.pl} in the PL`);
  if (differences.length > DIFFERENCES) warnings.push(`${fn}: ${differences.length - DIFFERENCES} more calls with another result in the PL`);
  if (stopped) warnings.push(`${both.path}: the program stopped after these calls: ${stopped}`);
  const rep = hw.report, ps = { steps: span(calls.map((c) => c.steps)) };
  const pl = { cycles: span(cycles), clockHz: hw.fclkHz, latency: rep.latency ?? { min: 0, max: 0 }, states: rep.states ?? 0, registerBits: rep.registerBits ?? 0, multipliers: rep.blocks ?? 0 };
  const lat = pl.latency, latency = lat.max == null ? `at least ${n(lat.min)}` : range(lat);
  const first = cut || calls.length >= LIMITS.calls ? ` (its first ones${cut ? late : ''})` : '';
  const lines = [
    `${id}: ${fn} in the PS and in the PL, the same ${n(calls.length)} call${s(calls.length)} of ${both.path}${first}`,
    `  in the PS: ${range(ps.steps)} step${s(ps.steps.max)} a call, ${n(ps.steps.total)} in all (steps of Silinx's C interpreter, not Cortex-A9 cycles)`,
    `  in the PL: ${range(pl.cycles)} cycle${s(pl.cycles.max)} a call, ${n(pl.cycles.total)} in all (of FCLK0, ${Number((hw.fclkHz / 1e6).toFixed(3))} MHz, from ap_start to ap_done, without the driver's register accesses)`,
    `  its hardware, as Silinx HLS reports it: latency ${latency} cycle${s(lat.max ?? 2)}, ${n(pl.states)} state${s(pl.states)}, ${n(pl.registerBits)} register bit${s(pl.registerBits)}, ${n(pl.multipliers)} multiplier block${s(pl.multipliers)} (its LUTs: once implemented, the Device Utilization Summary)`,
    ...(both.node.psMap || Object.keys(both.node.psEmio ?? {}).length ? ['  the program run alone: what it reads of the PL\'s other registers and lines is not the bench\'s'] : []),
    ...(differences.length || !w ? [] : ['  the same results in both']),
  ];
  return { device: id, function: fn, program: both.path, source: both.source, calls: calls.length, ps, pl, differences: differences.map(({ said, ...d }) => d), lines, warnings };
}
