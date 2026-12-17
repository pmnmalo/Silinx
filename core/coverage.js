// Silinx - a simulation run's coverage report (#8661, the verification roadmap's phase 1, #8659): its code coverage
// (statements, branches, the ports' toggles: packages/silinx-hdl/src/sim-coverage.js), its state machines' states and
// transitions (core/coverage-fsm.js) and its functional cover points, per instance of the hierarchy, with the totals of
// the design under test, a summary line and the warnings the console says. The interface and the MCP's simulate both
// make it here.
//
//   const cov = startCoverage(sim); sim.run(until); const r = coverageReport(sim, sources);
//   r.summary, r.warnings, r.totals, r.units
//
// A cover point is a comment `-- @cover <name>` (VHDL) or `// @cover <name>` (Verilog) at the end of a line of a
// statement, in the test bench or the design: it is covered each time the last statement of its line runs (as
// `if count = 9 then null; -- @cover wrap`); a point on a line with no statement is not counted (a warning says so).
// The totals count the design under test: every instance but the test bench (the top when it has no ports); its cover
// points count wherever they are, and so do its covergroups' bins (SystemVerilog's, #8829: each type's instances'
// counts merged; a bin covered when hit option.at_least times, a default bin not counted).
import { simCoverage } from '../packages/silinx-hdl/src/sim-coverage.js';
import { fsmCoverage } from './coverage-fsm.js';

const POINT = /(?:--|\/\/)\s*@cover\s+([A-Za-z_][\w.]*)/;

/** Coverage counted on the simulator `sim` from now on (its run's restarts counting again): its collector. */
export function startCoverage(sim) {
  const cov = simCoverage(sim);
  cov.fsm ??= fsmCoverage(cov, sim.design);
  return cov;
}

/** The cover points of `sources` ([{ path, text }]): [{ name, file, line }] (lines from 1). */
export function coverPoints(sources) {
  const points = [];
  for (const { path, text } of sources ?? []) {
    String(text ?? '').split('\n').forEach((l, i) => {
      const m = POINT.exec(l);
      if (m) points.push({ name: m[1], file: path, line: i + 1 });
    });
  }
  return points;
}

// hit of total as a part: "8/10 (80%)" (rounded down: never 100% short of all)
const part = ({ hit, total }) => `${hit}/${total} (${Math.floor((hit * 100) / total)}%)`;

const KINDS = ['statements', 'branches', 'toggles', 'states', 'transitions', 'points', 'bins'];
const LABELS = { statements: 'statements', branches: 'branches', toggles: 'toggles', states: 'states', transitions: 'transitions', points: 'cover points', bins: 'covergroup bins' };

// a coverpoint's bins of counts: [{ name, count, default? }], its hit and total (the bins hit at_least times, not the
// default one) and its coverage, 0 to 100
function pointOf(p, counts) {
  const bins = p.bins.map((b, k) => ({ name: b.name, count: counts[k], ...(b.default ? { default: true } : {}) }));
  const counted = bins.filter(b => !b.default), hit = counted.filter(b => b.count >= Math.max(1, p.at_least)).length;
  return { name: p.name, hit, total: counted.length, coverage: counted.length ? (100 * hit) / counted.length : 100, bins };
}
// typed: weighted by type_option.weight (a type's counts merged), else option.weight (an instance's)
const groupOf = (cover, counts, typed = false) => {
  // (a cross: the names of the coverpoints it crosses, #8829)
  const points = cover.points.map((p, i) => ({ ...pointOf(p, counts[i]), ...(p.cross ? { cross: p.cross.map(k => cover.points[k].name) } : {}) }));
  const wt = (p) => (typed ? p.type.weight : p.weight), w = cover.points.reduce((a, p) => a + wt(p), 0);
  return { coverage: w ? points.reduce((a, q, i) => a + wt(cover.points[i]) * q.coverage, 0) / w : 100, points };
};

/** The run's covergroups (sim.cgs: sv-cover.js's), each type's: [{ name, scope, coverage, points, instances:
 *  [{ name, coverage, points }] }], its points its instances' counts merged, its coverage get_coverage()'s (IEEE
 *  1800-2017 19.11.3: its instances' mean, or with type_option.merge_instances its counts merged). */
function coverGroups(sim) {
  const types = new Map();
  for (const e of sim?.cgs ?? []) {
    const key = `${e.scope}|${e.type}`;
    if (!types.has(key)) types.set(key, { name: e.type, scope: e.scope, objs: [] });
    types.get(key).objs.push(e.o);
  }
  return [...types.values()].map(({ name, scope, objs }) => {
    // (its objects' bins merged by name: a covergroup with arguments makes each object's own)
    const m = sim.cgs.merge(objs), merged = groupOf(m.cover, m.counts, true);
    const instances = objs.map(o => ({ ...(o.cover.name ? { name: o.cover.name } : {}), ...groupOf(o.cover, o.cg.counts) }));
    const coverage = m.cover.type.merge_instances ? merged.coverage : instances.reduce((a, x) => a + x.coverage, 0) / instances.length;
    return { name, scope, coverage, points: merged.points, instances };
  });
}

/** The report of the simulator `sim`'s coverage (startCoverage's), with the cover points of `sources` ([{ path, text }],
 *  the run's HDL): { top, units: [{ path, module, file, lang, statements, branches, toggles, fsms, points, bench }],
 *  totals: { statements, branches, toggles, states, transitions, points: { hit, total } }, summary, warnings }. A
 *  unit's statements, branches and toggles are sim-coverage.js's, its fsms coverage-fsm.js's, its points
 *  [{ name, file, line, count }]; bench: the test bench (left out of the totals). */
export function coverageReport(sim, sources = []) {
  const cov = startCoverage(sim);
  const { instances } = cov.result();
  const fsms = cov.fsm.result();
  const topInst = sim.design?.top ?? null, top = topInst?.module ?? topInst?.name ?? '';
  const benchPath = topInst && !(topInst.ports ?? []).length && topInst.children?.length ? topInst.path : null;
  const warnings = [];
  const units = instances.map(u => ({ ...u, fsms: fsms.filter(f => f.path === u.path), points: [], ...(u.path === benchPath ? { bench: true } : {}) }));
  for (const pt of coverPoints(sources)) {
    let on = false;
    for (const u of units) {
      const here = u.statements.items.filter(s => s.file === pt.file && s.line === pt.line);
      if (!here.length) continue;
      on = true;
      const last = here.reduce((a, s) => (s.col >= a.col ? s : a));
      u.points.push({ ...pt, count: last.count });
    }
    if (!on) warnings.push(`cover point ${pt.name} (${pt.file} line ${pt.line}) is on no statement: it is not counted`);
  }
  const totals = Object.fromEntries(KINDS.map(k => [k, { hit: 0, total: 0 }]));
  const add = (k, hit, total) => { totals[k].hit += hit; totals[k].total += total; };
  const groups = coverGroups(sim);
  for (const g of groups) {
    for (const p of g.points) add('bins', p.hit, p.total);
    const never = g.points.flatMap(p => p.bins.filter(b => !b.default && b.count < 1).map(b => `${p.name}.${b.name}`));
    if (never.length) warnings.push(`covergroup ${g.name}${g.scope ? ` in ${g.scope}` : ''}: ${never.length === 1 ? 'bin' : 'bins'} ${never.slice(0, 10).join(', ')}${never.length > 10 ? `, … ${never.length - 10} more` : ''} never hit`);
  }
  for (const u of units) {
    for (const p of u.points) add('points', p.count ? 1 : 0, 1);
    if (u.bench) continue;
    for (const k of ['statements', 'branches', 'toggles']) add(k, u[k].hit, u[k].total);
    for (const f of u.fsms) { add('states', f.states.hit, f.states.total); add('transitions', f.transitions.hit, f.transitions.total); }
  }
  for (const u of units) {
    for (const p of u.points) if (!p.count) warnings.push(`cover point ${p.name} (${p.file} line ${p.line}) was never reached in ${u.path}`);
    for (const f of u.fsms) {
      const never = f.states.items.filter(s => !s.count).map(s => s.name);
      if (never.length && !u.bench) warnings.push(`${never.length === 1 ? 'state' : 'states'} ${never.join(', ')} of ${f.signal} in ${u.path} never reached`);
    }
  }
  const parts = KINDS.filter(k => totals[k].total).map(k => `${LABELS[k]} ${part(totals[k])}`);
  const summary = `Coverage of ${top}: ${parts.length ? parts.join(', ') : 'nothing to cover'}`;
  return { top, units, groups, totals, summary, warnings };
}

// the most uncovered items of a kind listed per unit in a summary
const UNCOVERED_MAX = 50;

// a covergroup's data: its coverage (rounded to 0.01) and its coverpoints' hits; 'summary' the bins never hit, 'full'
// every bin's count and each instance's coverage
function groupData(g, detail) {
  const r2 = x => Math.round(x * 100) / 100;
  const points = g.points.map(p => ({
    name: p.name, ...(p.cross ? { cross: p.cross } : {}), coverage: r2(p.coverage), hit: p.hit, total: p.total,
    ...(detail === 'full' ? { bins: p.bins } : { uncovered: p.bins.filter(b => !b.default && b.count < 1).map(b => b.name).slice(0, UNCOVERED_MAX) }),
  }));
  return { name: g.name, scope: g.scope, coverage: r2(g.coverage), points, ...(detail === 'full' ? { instances: g.instances.map(x => r2(x.coverage)) } : {}) };
}

/** A report's (coverageReport's) data as the MCP's simulate returns it: `detail` 'summary' each unit's hits and totals and
 *  what it left uncovered (its lines as file:line, its branches as file:line kind, its port bits' toggles as port[bit]
 *  rise / fall, its states, transitions and cover points; at most 50 of each), 'full' the report's units as they are. */
export function coverageData(report, detail = 'summary') {
  const base = { summary: report.summary, warnings: report.warnings, totals: report.totals, ...(report.groups?.length ? { covergroups: report.groups.map(g => groupData(g, detail)) } : {}) };
  if (detail === 'full') return { ...base, units: report.units };
  const cap = (list) => (list.length > UNCOVERED_MAX ? [...list.slice(0, UNCOVERED_MAX), `… ${list.length - UNCOVERED_MAX} more`] : list);
  const units = report.units.map(u => {
    const states = u.fsms.flatMap(f => f.states.items.filter(s => !s.count).map(s => `${f.signal}=${s.name}`));
    const transitions = u.fsms.flatMap(f => f.transitions.items.filter(t => !t.count).map(t => `${f.signal}: ${t.from} > ${t.to}`));
    const toggles = u.toggles.ports.flatMap(p => p.rise.flatMap((r, i) => [
      ...(r ? [] : [`${p.name}${p.width > 1 ? `[${i}]` : ''} rise`]), ...(p.fall[i] ? [] : [`${p.name}${p.width > 1 ? `[${i}]` : ''} fall`])]));
    const lines = [...new Set(u.statements.items.filter(s => !s.count).map(s => `${s.file}:${s.line}`))];
    const sum = (k) => u.fsms.reduce((a, f) => ({ hit: a.hit + f[k].hit, total: a.total + f[k].total }), { hit: 0, total: 0 });
    return {
      path: u.path, module: u.module, ...(u.bench ? { bench: true } : {}),
      statements: { hit: u.statements.hit, total: u.statements.total }, branches: { hit: u.branches.hit, total: u.branches.total },
      toggles: { hit: u.toggles.hit, total: u.toggles.total }, states: sum('states'), transitions: sum('transitions'),
      points: { hit: u.points.filter(p => p.count).length, total: u.points.length },
      uncovered: {
        lines: cap(lines), branches: cap(u.branches.items.filter(b => !b.count).map(b => `${b.file}:${b.line} ${b.kind}`)), toggles: cap(toggles),
        states: cap(states), transitions: cap(transitions), points: cap(u.points.filter(p => !p.count).map(p => p.name)),
      },
    };
  });
  return { ...base, units };
}
