// The Simulation tab's rows (#8875, the maintainer's decision: the test benches, one under the other, no design's tree;
// #9129: under the project's row; #8840 before, #8650's design hierarchy before that): each test bench's row named with the
// module it tests, as an instance's row its module (`tb_clock : clock`, #9131; its name alone when it tests none), its
// instances under it as SSim's Instances show them, its unit under test's (`uut : clock`) among them
// (core/sim-hierarchy.js simBenches, the MCP's project_info's); a single device's and a Circuit project's
// (web/js/tasks-sim-panel.js), a bench of several devices' FPGA device's (web/js/bench-simulate-ui.js), and SSim's
// Instances' (web/js/viewers.js benchUuts). No DOM: unit tested (test/tasks-sim-rows.test.js).
import { simBenches } from '../../core/sim-hierarchy.js';   // (relative: tasks.js loads in Node too, #4843)
import { instanceOrder } from '../../core/hier-order.js';
import { designState } from './state-design.js';

const lc = s => String(s ?? '').toLowerCase();
/** An instance's row's name, as the Design pane's (#7198): `inst : module`, the module's alone when they are the same. */
export const instLabel = (inst, module) => (lc(inst) !== lc(module) ? `${inst} : ${module}` : module);
/** A test bench's row's name (#9131): `tb_clock : clock`, the module it tests after it as an instance's row its module's;
 *  its name alone when it tests none. */
export const benchLabel = (name, uut) => (uut ? `${name} : ${uut}` : name);

// the test benches `benches` as core/sim-hierarchy.js simBenches lists them, on the app's compiled modules
const simListOf = (app, benches) => {
  const instancesOf = (n, arch) => { const i = app.moduleInfo(n); return i?.mod ? instanceOrder(app.instancesOf(i.mod, arch)) : null; };
  const skip = n => !!designState.partModules?.has(lc(n));
  return simBenches({ benches, instancesOf, skip });
};

/** The rows of the test benches `benches` (module names, in the list's order): `bench({ name, uut, label, children })` a
 *  test bench's row (`uut` the module it tests, null: none; `label` its row's name; `children` its instances' rows
 *  { label, ico, raw, children }); `app` web/js/app.js's (its moduleInfo, instancesOf: not imported, this module loads in
 *  Node too). */
export function benchRows(app, benches, bench) {
  const row = n => ({ label: instLabel(n.inst, n.module), ico: 'module', raw: true, children: n.children.map(row) });
  return simListOf(app, benches).map(b => {
    const uut = b.uut?.module ?? null;
    return bench({ name: b.name, uut, label: benchLabel(b.name, uut), children: b.children.map(row) });
  });
}

/** The module each test bench of `benches` tests (#9131: SSim's Instances' rows, web/js/viewers.js): a Map of name to
 *  module, null when it tests none. */
export function benchUuts(app, benches) {
  return new Map(simListOf(app, benches).map(b => [b.name, b.uut?.module ?? null]));
}
