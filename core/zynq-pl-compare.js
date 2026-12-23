// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A function of a Zynq device's PS program compared in the PS and in the PL (#9246, step 4; the maintainer's decision: the two
// versions' figures side by side, each said for what it is, and no speed-up ratio: they are not of one unit). Wherever the
// function is now, both versions are made of its one C (core/zynq-pl-move.js bothSides), nothing written:
//   - in the PS: the program run alone by the simulated PS (core/zynq-ps-sim.js) with the function in it, each call's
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
import { CompiledNode, compiledNodeModel } from './bench-sim-compiled.js';
import { Stop } from './c-interp.js';
import { bothSides, zynqContext } from './zynq-pl-move.js';
import { plFunction, runNetlist } from './zynq-pl-fn.js';
import { runPs } from './zynq-ps-sim.js';
import { nodePs } from './zynq-ps-clocks.js';

/** The program's time run, its calls taken and a call's cycles waited for, at most. */
export const LIMITS = Object.freeze({ ns: 20e6, calls: 1000, cycles: 1_000_000 });
const DIFFERENCES = 5;   // (said one by one)

const n = (v) => Number(v).toLocaleString('en');
const span = (l) => ({ min: Math.min(...l), max: Math.max(...l), total: l.reduce((a, b) => a + b, 0) });
const range = (s) => (s.min === s.max ? n(s.min) : `${n(s.min)} to ${n(s.max)}`);
const s = (k) => (k === 1 ? '' : 's');

// the function's hardware called with `args`: { ret (null: void), cycles } or null, not finished
function hardware(fn, model) {
  const period = Math.round(1e12 / fn.fclkHz), node = new CompiledNode({ ...model, period });
  const ins = fn.regs.filter((r) => !r.ret), ret = fn.regs.find((r) => r.ret);
  const to = (cycle) => node.advanceTo(cycle * period);
  let at = 8;   // (its reset over)
  to(at);
  return (args) => {
    ins.forEach((r, k) => { const v = BigInt.asUintN(r.w, args[k]); for (let i = 0; i < r.w; i++) node.setPin(r.w === 1 ? `r${r.off}` : `r${r.off}[${i}]`, Number((v >> BigInt(i)) & 1n)); });
    node.setPin('start', 1);
    let seen = to(++at);
    node.setPin('start', 0);
    const from = at;
    for (let wait = 16; at - from < LIMITS.cycles; wait = Math.min(2 * wait, 4096)) {
      seen = [...seen, ...to(at += wait)];
      const done = seen.find((c) => c.pin === 'fin');
      if (!done) continue;
      let v = null;
      if (ret) { v = 0n; for (let i = 0; i < ret.w; i++) if (node.value(ret.w === 1 ? 'ret' : `ret[${i}]`)) v |= 1n << BigInt(i); }
      // (from the edge that takes ap_start, the one after it rises, to ap_done's rise, the one before `fin` keeps it)
      return { ret: v, cycles: Math.max(0, Math.round((done.t - seen.find((c) => c.pin === 'st').t) / period) - 2) };
    }
    return null;
  };
}

/** The function `fn` of the project's Zynq device `device` compared in the PS and in the PL (`file`: the program's C file it
 *  is in, else found; `ns`: the program's time run; `yosys`: Yosys's run). */
export async function compareFunction(P, name, { fn, device = null, file = null, ns = LIMITS.ns, yosys }) {
  const ctx = await zynqContext(P, name, { device, file, fn }), id = ctx.node.id;
  const both = await bothSides(ctx, fn, file), hw = plFunction(both.node, both.hls);
  if (hw.error) throw new Error(hw.error);
  const calls = [];
  let began = 0;
  const run = runPs(both.program, { ps: nodePs(both.node), file: both.path, untilNs: ns,
    onCall: { name: fn, began: () => { began++; }, done: (c) => { calls.push(c); if (calls.length >= LIMITS.calls) throw new Stop('its calls taken'); } } });
  const ms = `${n(ns / 1e6)} ms`, stopped = run.error ? `${run.error.line ? `line ${run.error.line}: ` : ''}${run.error.message}` : null;
  if (!calls.length) {
    throw new Error(stopped ? `${both.path}: the program stopped before a call of ${fn} returned: ${stopped}`
      : began ? `${both.path}: ${fn}'s first call had not returned after ${ms} of the program` : `${both.path}: the program did not call ${fn} in its first ${ms}: nothing to compare`);
  }
  const net = await runNetlist(hw, yosys), call = hardware(hw, compiledNodeModel(net.json, { top: net.top, clock: 'clk', pins: ['st', 'fin'] }));
  const cycles = [], differences = [], w = hw.regs.find((r) => r.ret)?.w, warnings = [];
  for (const [k, c] of calls.entries()) {
    const r = call(c.args), said = `call ${k + 1}, ${fn}(${c.args.join(', ')})`;
    if (!r) throw new Error(`${said}: in the PL it had not finished after ${n(LIMITS.cycles)} cycles`);
    cycles.push(r.cycles);
    // (the PL's bits read as the program reads them, signed or not, as the PS's result is)
    if (w && BigInt.asUintN(w, c.ret ?? 0n) !== r.ret) differences.push({ call: k + 1, args: c.args.map(String), ps: String(c.ret), pl: String(c.ret < 0n ? BigInt.asIntN(w, r.ret) : r.ret), said });
  }
  for (const d of differences.slice(0, DIFFERENCES)) warnings.push(`${d.said}: ${d.ps} in the PS, ${d.pl} in the PL`);
  if (differences.length > DIFFERENCES) warnings.push(`${fn}: ${differences.length - DIFFERENCES} more calls with another result in the PL`);
  if (stopped) warnings.push(`${both.path}: the program stopped after these calls: ${stopped}`);
  const rep = hw.report, ps = { steps: span(calls.map((c) => c.steps)) };
  const pl = { cycles: span(cycles), clockHz: hw.fclkHz, latency: rep.latency ?? { min: 0, max: 0 }, states: rep.states ?? 0, registerBits: rep.registerBits ?? 0, multipliers: rep.blocks ?? 0 };
  const lat = pl.latency, latency = lat.max == null ? `at least ${n(lat.min)}` : range(lat);
  const lines = [
    `${id}: ${fn} in the PS and in the PL, the same ${n(calls.length)} call${s(calls.length)} of ${both.path}${calls.length >= LIMITS.calls ? ' (its first ones)' : ''}`,
    `  in the PS: ${range(ps.steps)} step${s(ps.steps.max)} a call, ${n(ps.steps.total)} in all (steps of Silinx's C interpreter, not Cortex-A9 cycles)`,
    `  in the PL: ${range(pl.cycles)} cycle${s(pl.cycles.max)} a call, ${n(pl.cycles.total)} in all (of FCLK0, ${Number((hw.fclkHz / 1e6).toFixed(3))} MHz, from ap_start to ap_done, without the driver's register accesses)`,
    `  its hardware, as Silinx HLS reports it: latency ${latency} cycle${s(lat.max ?? 2)}, ${n(pl.states)} state${s(pl.states)}, ${n(pl.registerBits)} register bit${s(pl.registerBits)}, ${n(pl.multipliers)} multiplier block${s(pl.multipliers)} (its LUTs: once implemented, the Device Utilization Summary)`,
    ...(both.node.psMap || Object.keys(both.node.psEmio ?? {}).length ? ['  the program run alone: what it reads of the PL\'s other registers and lines is not the bench\'s'] : []),
    ...(differences.length || !w ? [] : ['  the same results in both']),
  ];
  return { device: id, function: fn, program: both.path, source: both.source, calls: calls.length, ps, pl, differences: differences.map(({ said, ...d }) => d), lines, warnings };
}
