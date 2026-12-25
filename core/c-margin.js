// Silinx HLS (#10292): more of the clock's period left for the wires between a function's operations, where it costs almost
// nothing. A schedule fills the period less its uncertainty (core/c-timing.js, 27 %); once routed, some paths filled so do
// not fit the clock. The design is made with half the period left too, and that one is kept when it is the same design (its
// ports, its warnings, its loops' II) for few more cycles, registers and LUTs; else the design is as it was.
// Isomorphic ES module: no DOM and no Node APIs.
//
//   withMargin(plain, { family, clock }, make) -> the design to keep: plain, or make(uncertainty)'s

import { notUnrolled } from './c-area.js';
import { DEFAULT_CLOCK, over } from './c-timing.js';

/** The families whose designs were routed both ways, and the part of the period left. */
const ROOM = { __proto__: null, artix7: 0.5 };
/** What it may cost: 3 % more cycles, a quarter more register bits (or 128, a small design's), a tenth more LUTs. */
const CYCLES = 1.03, REGISTERS = 1.25, FEW_BITS = 128, LUTS = 1.1;

export const hasMargin = (family) => family in ROOM;

const known = (r) => r && r.min !== null && r.max !== null;
const within = (now, was) => known(was) && known(now) && now.min <= was.min * CYCLES && now.max <= was.max * CYCLES;
// (a warning by where it is and what it says was made: why a loop is not unrolled, and the LUTs and the blocks estimated, are
// each schedule's own)
const ESTIMATE = /\b\d+(?= (?:LUTs|without|multiplier blocks)\b)/g;
const keyOf = (d) => {
  const not = notUnrolled('');   // (not at load: core/c-area.js comes to this module through core/c-hdl.js)
  return `${d.file}:${d.line}:${d.col}:${d.severity}:${d.message.startsWith(not) ? not : d.message.replace(ESTIMATE, 'N')}`;
};
const said = (g) => new Set(g.diagnostics.map(keyOf));
const portsOf = (g) => JSON.stringify(g.ports.map((p) => [p.name, p.dir, p.w]));
// (the II of its pipelined loops, and of the function pipelined; a process's or a sub-module's in their latencies)
const iis = ({ report: r }) => JSON.stringify([r.pipeline?.ii ?? null, ...(r.loops || []).map((l) => (l.pipeline ? l.ii : null))]);
// (a task runs by itself, not counted in its region's latency: each by its own)
const tasksOf = ({ report: r }) => (r.processes || []).filter((p) => p.task).map((p) => p.latency);

// (what View C Synthesis Report warns of, core/c-report-text.js: a loop's path, the multipliers' multiplexers', an AXI master's)
const slower = ({ report: now }, { report: was }, clock) => (now.slowLoops || []).some((l) => !(was.slowLoops || []).some((x) => x.line === l.line))
  || (over(now.unitsNs || 0, clock) && !over(was.unitsNs || 0, clock)) || (!!now.busNs && !was.busNs);

/** Whether the design with more room (now) is the same one (was) for little more: its latency known and within the limits. */
export function worthIt(now, was, clock = DEFAULT_CLOCK) {
  if (!now.ok || !now.logic || !was.logic || portsOf(now) !== portsOf(was) || iis(now) !== iis(was)) return false;
  const before = said(was), tasks = tasksOf(was);
  if ([...said(now)].some((d) => !before.has(d)) || slower(now, was, clock)) return false;
  if (!within(now.report.latency, was.report.latency) || !tasksOf(now).every((l, k) => within(l, tasks[k]))) return false;
  if (was.report.interval && !within(now.report.interval, was.report.interval)) return false;
  return now.logic.regs <= Math.max(was.logic.regs * REGISTERS, was.logic.regs + FEW_BITS) && now.logic.luts <= was.logic.luts * LUTS;
}

// (what is proved the least at this clock, #10171, is proved of the schedule that fills it: said of the design with more room
// only where it takes the same cycles)
function provedOf(now, was) {
  const same = JSON.stringify((now.chains || []).map((c) => [c.state, c.cycles])) === JSON.stringify((was.chains || []).map((c) => [c.state, c.cycles]));
  const loops = now.loops?.map(({ least: _, ...l }, k) => {
    const { least = null, depth } = was.loops[k];
    return least ? { ...l, least: { ...least, depth: least.depth && l.depth === depth } } : l;
  });
  return { ...now, ...(loops ? { loops } : {}), ...(now.chains ? { chains: same ? was.chains : now.chains.map((c) => ({ ...c, least: false })) } : {}) };
}

/** The design to keep: plain, or the one make(uncertainty) makes with the family's room. */
export function withMargin(plain, { family, clock }, make) {
  if (!plain.ok || !plain.report?.sequential || !hasMargin(family)) return plain;
  const roomy = make(ROOM[family]);
  if (roomy.hdl === plain.hdl || !worthIt(roomy, plain, clock)) return plain;
  // (what is warned of said as the first schedule says it, its figures those of the hardware first made)
  const first = new Map(plain.diagnostics.map((d) => [keyOf(d), d]));
  return { ...roomy, diagnostics: roomy.diagnostics.map((d) => first.get(keyOf(d))), report: provedOf(roomy.report, plain.report) };
}
