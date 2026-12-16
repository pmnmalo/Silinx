// The Simulation tab's rows under a device (#8650): the device's modules as the Design pane shows them (its roots, the top
// first, each module's instances under it, `inst : module`), each test bench under the module it tests, a test bench whose
// unit under test is not found after them (core/sim-hierarchy.js); a single device's (web/js/tasks-sim-panel.js), a
// multi-device project's FPGA node's (web/js/bench-simulate-ui.js). No DOM: unit tested (test/tasks-sim-rows.test.js).
import { simHierarchy } from '../../core/sim-hierarchy.js';   // (relative: tasks.js loads in Node too, #4843)
import { hierarchyRoots, instanceOrder } from '../../core/hier-order.js';
import { inBench, inLibrary } from '../../core/bench-layout.js';
import { noDevice } from '../../core/project-devices.js';
import { BENCH_PATH } from '../../core/bench-doc.js';
import { designState } from './state-design.js';

const lc = s => String(s ?? '').toLowerCase();
/** An instance's row's name, as the Design pane's (#7198): `inst : module`, the module's alone when they are the same. */
export const instLabel = (inst, module) => (lc(inst) !== lc(module) ? `${inst} : ${module}` : module);

/** The roots of a device's hierarchy, as the Design pane's (the top first, then in natural order): the design's modules no
 *  other one instantiates, not a test bench, not the bench's circuit, its top wherever it is; not a Library module (the
 *  Library row's) nor, in a project with a device, one of the bench's own (the bench's row's); `lib` the compiled library, `app`
 *  web/js/app.js's (its moduleInfo, S.project). */
export function deviceRoots(app, lib, top = '') {
  if (!lib) return [];
  const file = n => app.moduleInfo(n)?.file ?? '';
  const visible = n => app.moduleInfo(n)?.role !== 'sim';
  const bench = !app.S?.project || noDevice(app.S.project);
  return hierarchyRoots(lib, { top, visible }).filter(r => file(r) !== BENCH_PATH && (lc(r) === lc(top) || (!inLibrary(file(r)) && (bench || !inBench(file(r))))));
}

/** The rows ({ label, ico, children, raw }) of the modules `roots` with the test benches `benches` under the modules they
 *  test: `bench(name, inst)` a test bench's row (`inst` its unit under test's instance, null: none found); `top` the
 *  device's top module (its icon); `id` a prefix of the rows' ids (a process tree's, its folded rows kept by them). */
export function simRows(app, { roots, benches, bench, top = '', id = null }) {
  const instancesOf = n => { const i = app.moduleInfo(n); return i?.mod ? instanceOrder(app.instancesOf(i.mod)) : null; };
  const skip = n => !!designState.partModules?.has(lc(n));
  const { rows, loose } = simHierarchy({ roots, benches, instancesOf, skip });
  const def = (n, path = '', depth = 0) => {
    const label = n.inst ? instLabel(n.inst, n.module) : n.module, at = `${path}/${n.inst ?? n.module}`;
    return {
      ...(id ? { id: `${id}${at}` } : {}), label, ico: !n.inst && top && lc(n.module) === lc(top) ? 'moduleTop' : 'module', raw: true,
      // (a module that holds itself: its rows end there, core/sim-hierarchy.js; no deeper than the Design pane's)
      children: [...n.benches.map(b => bench(b.name, b.inst)), ...(depth > 30 ? [] : n.children.map(c => def(c, at, depth + 1)))],
    };
  };
  return [...rows.map(n => def(n)), ...loose.map(b => bench(b.name, null))];
}
