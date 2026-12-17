// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's hierarchy (#8650): the design's modules as the Design pane shows them (its roots, the top first,
// each module's instances under it down the hierarchy), each test bench under the module it tests (its unit under test),
// as ISE's Simulation view relates them; a test bench whose unit under test is not found (it instantiates no module of
// the design) loose, under the device: a multi-device project's nodes' (web/js/bench-simulate-ui.js). A single device's
// tab lists its test benches instead (#8840: simBenches, the MCP's project_info's, server/mcp-projects.js; the tab's rows
// web/js/tasks-sim-panel.js). Isomorphic (browser + Node).
//
//   uutOf(bench, { instancesOf, isDesign })     the bench's unit under test: { module, inst }, or null
//   simHierarchy({ roots, benches, instancesOf, skip })   { rows, loose }: rows [{ module, inst, benches, children }]
//   simBenches({ benches, instancesOf, skip })  the single device's Simulation tab since #8840: its test benches, each
//                                               with its instances under it (its unit under test's among them)
//   libSimBenches(lib, { isBench }), simBenchLines(list)   the same of a compiled library, and as text (the MCP's)

import { instanceOrder, instancesOf as instancesOfMod, naturalCompare } from './hier-order.js';

const lc = s => String(s ?? '').toLowerCase();
// an instance a test bench names as its unit under test
const UUT_NAME = /^(uut|dut)(_|$)/i;

/** The unit under test of the test bench `bench`: the instance it names uut or dut (uut_x…) of a design module, else the
 *  design module it instantiates that none of its others holds (the highest), the first of them in its instances' order;
 *  null: it instantiates none. `instancesOf(name)`: a module's instances [{ name, module }] (null: no module of that
 *  name); `isDesign(name)`: a module of the design (not a test bench, not a part). */
export function uutOf(bench, { instancesOf, isDesign }) {
  const cands = (instancesOf(bench) || []).filter(k => isDesign(k.module));
  if (!cands.length) return null;
  const named = cands.find(k => UUT_NAME.test(String(k.name).split('.').pop()));
  if (named) return { module: named.module, inst: named.name };
  // (the modules each candidate holds, down its hierarchy: a candidate another holds is not the highest)
  const below = new Set();
  const walk = (name, seen) => {
    for (const k of instancesOf(name) || []) {
      if (seen.has(lc(k.module))) continue;
      below.add(lc(k.module));
      walk(k.module, new Set([...seen, lc(k.module)]));
    }
  };
  for (const k of cands) walk(k.module, new Set([lc(k.module)]));
  const top = cands.find(k => !below.has(lc(k.module))) || cands[0];
  return { module: top.module, inst: top.name };
}

/** The hierarchy of the design's `roots` (module names, in the Design pane's order) with the test benches `benches` under
 *  the modules they test: `rows` [{ module, inst (null: a root), benches: [{ name, inst }], children }], each test bench
 *  under its unit under test's first row (depth first, the top first); `loose` the test benches whose unit under test has
 *  no row ([{ name, uut }]: uut its module, or null). `skip(module)`: a module that has no row (a circuit's part, #4216). */
export function simHierarchy({ roots, benches = [], instancesOf, skip = () => false }) {
  const benchSet = new Set(benches.map(lc));
  const isDesign = n => !benchSet.has(lc(n)) && !skip(n) && instancesOf(n) != null;
  const uuts = benches.map(name => ({ name, uut: uutOf(name, { instancesOf, isDesign }) }));
  const placed = new Set();
  const node = (module, inst, above) => {
    const mine = uuts.filter(b => b.uut && !placed.has(b.name) && lc(b.uut.module) === lc(module));
    for (const b of mine) placed.add(b.name);
    const up = [...above, lc(module)];
    // (a module that holds itself: a leaf where it comes back, as the Design pane's)
    const kids = above.includes(lc(module)) ? [] : (instancesOf(module) || []).filter(k => !skip(k.module) && !benchSet.has(lc(k.module)));
    return { module, inst, benches: mine.map(b => ({ name: b.name, inst: b.uut.inst })), children: kids.map(k => node(k.module, k.name, up)) };
  };
  const rows = roots.filter(r => !benchSet.has(lc(r))).map(r => node(r, null, []));
  const loose = uuts.filter(b => !placed.has(b.name)).map(b => ({ name: b.name, uut: b.uut?.module ?? null }));
  return { rows, loose };
}

/** The Simulation tab's list (#8840: a single device's, in place of the hierarchy above): each test bench of `benches`
 *  [{ name, uut: { module, inst } or null, children }], its instances under it down the hierarchy as SSim's Instances show
 *  them ([{ module, inst, uut (its unit under test's row), children }]); `instancesOf` and `skip` as simHierarchy's. */
export function simBenches({ benches = [], instancesOf, skip = () => false }) {
  const benchSet = new Set(benches.map(lc));
  const isDesign = n => !benchSet.has(lc(n)) && !skip(n) && instancesOf(n) != null;
  const node = (k, above, uut = null) => {
    const up = [...above, lc(k.module)];
    // (a module that holds itself: a leaf where it comes back, as the Design pane's)
    const kids = above.includes(lc(k.module)) ? [] : (instancesOf(k.module) || []).filter(c => !skip(c.module));
    return { module: k.module, inst: k.name, uut: !!uut && uut.inst === k.name, children: kids.map(c => node(c, up)) };
  };
  return benches.map(name => {
    const uut = uutOf(name, { instancesOf, isDesign });
    return { name, uut, children: (instancesOf(name) || []).filter(k => !skip(k.module)).map(k => node(k, [lc(name)], uut)) };
  });
}

/** simBenches of the compiled library `lib` (core/compile.js): `isBench(file)` a test bench's file (its role sim). */
export function libSimBenches(lib, { isBench }) {
  const mods = [...lib.modules.values()].filter(m => m.kind !== 'package');
  const benches = mods.filter(m => isBench(m.file)).map(m => m.name).sort(naturalCompare);
  const instancesOf = n => { const m = lib.modules.get(lc(n)); return m ? instanceOrder(instancesOfMod(m)) : null; };
  return simBenches({ benches, instancesOf });
}

/** A simBenches list as text lines, two spaces a level: a test bench `name (test bench)`, each instance `inst : module`
 *  (its module's name alone when they are the same), its unit under test's `… (unit under test)`. */
export function simBenchLines(list) {
  const out = [];
  const add = (n, depth) => {
    out.push(`${'  '.repeat(depth)}${lc(n.inst) !== lc(n.module) ? `${n.inst} : ${n.module}` : n.module}${n.uut ? ' (unit under test)' : ''}`);
    for (const c of n.children) add(c, depth + 1);
  };
  for (const b of list) {
    out.push(`${b.name} (test bench)`);
    for (const c of b.children) add(c, 1);
  }
  return out;
}
