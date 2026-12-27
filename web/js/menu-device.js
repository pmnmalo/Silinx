// The menu bar's and the search box's commands on one device of a bench of several (#11302): I/O Pin Planning and the Design
// Summary of the device of the Design pane's selected row, as that row's own menu opens them; no device selected, or one that
// is not an FPGA, refused with the reason. (Loaded on the first use: the start-up's budget.)
import { commandError, commandWarning } from './console.js';
import { selectedDevice } from './design.js';
import { projectNodes } from './design-bench.js';
import { isFpga } from '/core/bench-constraints.js';
import { nodeOfPath } from '/core/bench-layout.js';
import { psAlone } from '/core/project-devices.js';

// the FPGA the command `title` is for: the device whose folder `file` is in, else the selected row's; null, the reason said
function fpgaOf(title, file) {
  const nodes = projectNodes(), id = (file ? nodeOfPath(file, nodes.map((n) => n.id)) : null) ?? selectedDevice();
  const n = nodes.find((x) => x.id === id);
  if (!n) return commandWarning(title, 'Select a device, or a module of one, in the Design pane first.'), null;
  if (!isFpga(n)) return commandError(title, `${id} is not an FPGA`), null;
  return n;
}
/** I/O Pin Planning of the selected row's device (`file`: a constraints file's own); `view`: the view shown first. */
export async function devicePins({ view, file = null } = {}) {
  const n = fpgaOf('I/O Pin Planning', file);
  return n && (await import('./bench-constraints-ui.js')).openNodePins(n.id, { view });
}
/** The Design Summary of the selected row's device. */
export async function deviceSummary() {
  const n = fpgaOf('Design Summary');
  if (!n) return;
  if (!n.module && !psAlone(n)) return commandError('Design Summary', `${n.id}: no top module (Set as Top Module on one of its modules)`);
  return (await import('./impl-views.js')).openSummary({ node: n.id });
}
