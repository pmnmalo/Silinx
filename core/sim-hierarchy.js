// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's list (#8875, the maintainer's decision: its test benches, one under the other, under the project's
// row since #9129; #8840 a single
// device's, the design's hierarchy with each test bench under the module it tests before, #8650): each test bench with the
// module it tests (its unit under test) and its instances under it, as SSim's Instances show them; a single device's, a
// Circuit project's and each device's of a bench of several devices (web/js/tasks-sim-rows.js), the MCP's project_info's
// (server/mcp-projects.js). Isomorphic (browser + Node).
//
//   uutOf(bench, { instancesOf, isDesign })     the bench's unit under test: { module, inst }, or null
//   simBenches({ benches, instancesOf, skip })  the Simulation tab's test benches, each with its unit under test and its
//                                               instances under it (its unit under test's among them)
//   libSimBenches(lib, { isBench, deviceOf })   the same of a compiled library (each its device, a bench of several devices')
//   simBenchLines(list, { top })                as text (the MCP's), each test bench naming the module it tests (#8875,
//                                               #9131: `tb : module`), under the project's line (#9129)
//   simChoices(project, modules)                the modules Simulate can run (the Simulation tab's list, the MCP's
//                                               project_info's): the test benches, then the design's, the bench among them
//   simChoiceLabel(project, modules, name)      a module's name in that list (the bench's the project's, #9135)

import { instanceOrder, instancesOf as instancesOfMod, naturalCompare, placeOf } from './hier-order.js';
import { BENCH_PATH } from './bench-doc.js';

const lc = s => String(s ?? '').toLowerCase();
// an instance a test bench names as its unit under test
const UUT_NAME = /^(uut|dut)(_|$)/i;

/** The unit under test of the test bench `bench`: the instance it names uut or dut (uut_x…) of a design module, else the
 *  design module it instantiates that none of its others holds (the highest), the first of them in its instances' order;
 *  null: it instantiates none. `instancesOf(name, arch)`: a module's instances [{ name, module, arch }], in its
 *  architecture `arch` when one is given (null: no module of that name); `isDesign(name)`: a module of the design (not a test bench, not a part). */
export function uutOf(bench, { instancesOf, isDesign }) {
  const cands = (instancesOf(bench) || []).filter(k => isDesign(k.module));
  if (!cands.length) return null;
  const named = cands.find(k => UUT_NAME.test(String(k.name).split('.').pop()));
  if (named) return { module: named.module, inst: named.name };
  // (the modules each candidate holds, down its hierarchy: a candidate another holds is not the highest)
  const below = new Set();
  const walk = (of, seen) => {
    for (const k of instancesOf(of.module, of.arch) || []) {
      const at = placeOf(k.module, k.arch);
      if (seen.has(at)) continue;
      if (lc(k.module) !== lc(of.module)) below.add(lc(k.module));   // (another architecture of its own: not another module)
      walk(k, new Set([...seen, at]));
    }
  };
  for (const k of cands) walk(k, new Set([placeOf(k.module, k.arch)]));
  const top = cands.find(k => !below.has(lc(k.module))) || cands[0];
  return { module: top.module, inst: top.name };
}

/** The Simulation tab's list (#8840, #8875): each test bench of `benches`
 *  [{ name, uut: { module, inst } or null, children }], its instances under it down the hierarchy as SSim's Instances show
 *  them ([{ module, inst, uut (its unit under test's row), children }]); `instancesOf(name)`: a module's instances [{ name, module }] (null: no module of that name); `skip(module)`: a
 *  module that has no row (a circuit's part, #4216). */
export function simBenches({ benches = [], instancesOf, skip = () => false }) {
  const benchSet = new Set(benches.map(lc));
  const isDesign = n => !benchSet.has(lc(n)) && !skip(n) && instancesOf(n) != null;
  const node = (k, above, uut = null) => {
    const at = placeOf(k.module, k.arch), up = [...above, at];
    // (a module that holds itself: a leaf where it comes back, as the Design pane's)
    const kids = above.includes(at) ? [] : (instancesOf(k.module, k.arch) || []).filter(c => !skip(c.module));
    return { module: k.module, inst: k.name, uut: !!uut && uut.inst === k.name, children: kids.map(c => node(c, up)) };
  };
  return benches.map(name => {
    const uut = uutOf(name, { instancesOf, isDesign });
    return { name, uut, children: (instancesOf(name) || []).filter(k => !skip(k.module)).map(k => node(k, [lc(name)], uut)) };
  });
}

/** simBenches of the compiled library `lib` (core/compile.js): `isBench(file)` a test bench's file (its role sim);
 *  `deviceOf(file)`: a bench of several devices' device a test bench's file is in (#8875), each test bench's `device` then,
 *  the list by device (in `devices`' order) then by name. */
export function libSimBenches(lib, { isBench, deviceOf = null, devices = [] }) {
  const mods = [...lib.modules.values()].filter(m => m.kind !== 'package');
  const benches = mods.filter(m => isBench(m.file)).map(m => m.name).sort(naturalCompare);
  const instancesOf = (n, arch) => { const m = lib.modules.get(lc(n)); return m ? instanceOrder(instancesOfMod(m, arch)) : null; };
  const list = simBenches({ benches, instancesOf });
  if (!deviceOf) return list;
  const at = d => { const i = devices.indexOf(d); return i < 0 ? devices.length : i; };
  return list.map(b => ({ ...b, device: deviceOf(lib.modules.get(lc(b.name))?.file ?? '') ?? null }))
    .sort((a, b) => at(a.device) - at(b.device) || String(a.device ?? '').localeCompare(String(b.device ?? '')) || naturalCompare(a.name, b.name));
}

/** A simBenches list as text lines, two spaces a level: a test bench `name : module (test bench)` (the module it tests, as
 *  the Simulation tab's row names it, #9131; `name (test bench)`: none, #8875), each instance `inst : module` (its module's
 *  name alone when they are the same), its unit under test's `… (unit under test)`; a test bench of a device (`device`, a
 *  bench of several devices') under its device's line `device:`; all under the project's line `top` when given (#9129),
 *  as the Simulation tab lists them. */
export function simBenchLines(list, { top = null } = {}) {
  const out = [];
  let device;
  const add = (n, depth) => {
    out.push(`${'  '.repeat(depth)}${lc(n.inst) !== lc(n.module) ? `${n.inst} : ${n.module}` : n.module}${n.uut ? ' (unit under test)' : ''}`);
    for (const c of n.children) add(c, depth + 1);
  };
  for (const b of list) {
    if (b.device && b.device !== device) out.push(`${(device = b.device)}:`);
    const d = b.device ? 1 : 0;
    out.push(`${'  '.repeat(d)}${b.uut ? `${b.name} : ${b.uut.module}` : b.name} (test bench)`);
    for (const c of b.children) add(c, d + 1);
  }
  return top == null ? out : [top, ...out.map(l => `  ${l}`)];
}

// the bench's module (#9135: the bench that holds a circuit, its HDL made in memory, its file the bench's document)
const isBench = (modules, n) => modules.some(m => m.name === n && m.file === BENCH_PATH);
/** A module's name in the Simulation tab's list (#9135): the bench's the Design pane's, the project's (`project`'s name);
 *  any other its own. `modules` [{ name, file }]. */
export const simChoiceLabel = (project, modules, n) => (isBench(modules, n) && project?.name ? project.name : n);

/** The modules Simulate can run (#1378, the Simulation tab's list; the MCP's project_info's): the test benches (`role`
 *  sim), then the design's modules, its top first, then the bench (#9135: a design module of the simulation), the others
 *  in natural order (#3819); `modules` [{ name, role, file }]. `benchCircuit` false: the bench holds no circuit (a bench of
 *  several devices', a module as its drawings are, its boards and cables alone), left out. */
export function simChoices(project, modules = [], { benchCircuit = true } = {}) {
  const benches = modules.filter(m => m.role === 'sim').map(m => m.name).sort(naturalCompare);
  const rank = n => (n === project?.top ? 0 : isBench(modules, n) ? 1 : 2);
  const design = modules.filter(m => m.role !== 'sim' && (benchCircuit || m.file !== BENCH_PATH)).map(m => m.name)
    .sort((a, b) => rank(a) - rank(b) || naturalCompare(a, b));
  return { benches, design };
}
