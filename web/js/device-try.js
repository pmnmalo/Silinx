// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's Try it (#7785: Try it runs whatever it is started on; a device's, the device on its board): its row's menu's
// item (the Processes' too before #8444), through Try it's one front door (#8051 phase 4, web/js/try-it.js tryIt): a single
// device project's own device on its board (its bench of one), a bench's FPGA or microcontroller with what it needs, an
// FPGA's on one of its models (#5612: Try it Properties' model; its Processes row's children before #8444); a device with no board, its
// own chip, on its bench with the circuit around it (#8049). Loaded when it runs.
import { S, app } from './app.js';
import { simModelsOf } from './tool-descriptors.js';

const tried = async () => import('./try-it.js');

/** The node `n` of the shown System (the bench's) tried on its board, on the model `model` (an FPGA's: 'rtl', null, or one
 *  its toolchain makes); a processor board's with its bench. Whether it opened. */
async function tryDevice(n, { model = null } = {}) {
  return (await tried()).tryIt({ node: n, model });
}

// (a bench's node tried on its board: an FPGA, a microcontroller; a circuit's is its circuit's: the bench's Try it)
const TRIED = ['fpga', 'mcu'];

/** A device's Try it in its row's menu (`n` a bench's node, else the project's own device), or null: none. */
export function deviceTryItem(n) {
  if (n) return TRIED.includes(n.kind) ? { label: 'Try it', action: () => tryDevice(n) } : null;
  return { label: 'Try it', disabled: !S.project?.top, action: async () => (await tried()).tryIt() };
}

/** An FPGA's Try it Properties… in its row's menu, or null: its toolchain makes no model. The project's own (#8118): its model;
 *  a bench's `n` (#11304): the bench's, the devices its Try it runs and each FPGA's model. */
export async function deviceTryPropsItem(n = null) {
  const models = n ? n.module && (await import('/core/bench-models.js')).nodeModels(n) : S.project?.top && simModelsOf(app.projectTool());
  return models?.length ? { label: 'Try it Properties…', action: async () => (await import('./bench-emulate-ui.js')).tryProperties() } : null;
}
