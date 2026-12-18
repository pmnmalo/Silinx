// The Simulation tab's rows (#8875, the maintainer's decision: the test benches alone, one under the other, no project's or
// design's tree; #8840 before, #8650's design hierarchy before that): each test bench's row named with the module it tests
// beside it, as a device's row its board (`tb_clock (clock)`), its instances under it as SSim's Instances show them, its unit
// under test's (`uut : clock`) among them (core/sim-hierarchy.js simBenches, the MCP's project_info's); a single device's
// and a Circuit project's (web/js/tasks-sim-panel.js), a bench of several devices' FPGA device's
// (web/js/bench-simulate-ui.js). No DOM: unit tested (test/tasks-sim-rows.test.js).
import { simBenches } from '../../core/sim-hierarchy.js';   // (relative: tasks.js loads in Node too, #4843)
import { instanceOrder } from '../../core/hier-order.js';
import { designState } from './state-design.js';

const lc = s => String(s ?? '').toLowerCase();
/** An instance's row's name, as the Design pane's (#7198): `inst : module`, the module's alone when they are the same. */
export const instLabel = (inst, module) => (lc(inst) !== lc(module) ? `${inst} : ${module}` : module);
/** A test bench's row's meta: the module it tests, `(clock)`; '' when it tests none. */
export const uutMeta = module => (module ? `(${module})` : '');

/** The rows of the test benches `benches` (module names, in the list's order): `bench({ name, uut, meta, children })` a test
 *  bench's row (`uut` the module it tests, null: none; `meta` its row's; `children` its instances' rows { label, ico, raw,
 *  children }); `app` web/js/app.js's (its moduleInfo, instancesOf: not imported, this module loads in Node too). */
export function benchRows(app, benches, bench) {
  const instancesOf = n => { const i = app.moduleInfo(n); return i?.mod ? instanceOrder(app.instancesOf(i.mod)) : null; };
  const skip = n => !!designState.partModules?.has(lc(n));
  const row = n => ({ label: instLabel(n.inst, n.module), ico: 'module', raw: true, children: n.children.map(row) });
  return simBenches({ benches, instancesOf, skip }).map(b => {
    const uut = b.uut?.module ?? null;
    return bench({ name: b.name, uut, meta: uutMeta(uut), children: b.children.map(row) });
  });
}
