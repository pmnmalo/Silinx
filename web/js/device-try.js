// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's Try it (#7785: Try it runs whatever it is started on; a device's, the device on its board): an FPGA's top on
// its board (the Board Emulator's view, web/js/viewers.js openEmulator, a single device project's own device; a bench's
// FPGA node, the bench's emulator with that node alone, web/js/system-emu-open.js), a microcontroller's program on its
// board with its bench (core/processor-shield.js withShield, as Emulate Node); a device with no board, its own chip, on its
// bench with the circuit around it (#8049: the bench's Try it, web/js/circuit-try-bench.js); an FPGA's on one of its models
// (#5612: its Processes row's children, web/js/system-processes.js). The views titled Try it; what ran said in the console. Loaded
// when it runs (the menus' and the Processes rows' actions).
import { S } from './app.js';
import { uiLog, logError } from './console.js';
import { shownSystem } from './design-system.js';
import { MODEL_NAMES } from '/core/system-models.js';
import { withShield } from '/core/processor-shield.js';
import { deviceDir } from '/core/import-source.js';

const AS = 'Try it';

// whether a bench's node (`n`: { kind }) is tried on its board: a device (an FPGA, a microcontroller); a circuit's is its
// circuit's (web/js/node-try-ui.js)
const TRIED = ['fpga', 'mcu'];
const triesDevice = n => !!n && TRIED.includes(n.kind);

/** The node `n` of the shown System (the bench's) tried on its board, on the model `model` (an FPGA's: 'rtl', null, or one
 *  its toolchain makes); a processor board's with its bench. Whether it opened. */
export async function tryDevice(n, { model = null } = {}) {
  const s = shownSystem();
  if (!s?.system) { logError(`Try it: ${n?.id ?? 'the device'}: ${s ? `${s.file} is not read` : 'the project has no bench'}`); return false; }
  const node = s.system.nodes.find(x => x.id === n.id) ?? n;
  if (!triesDevice(node)) { logError(`Try it: ${node.id}: a ${node.kind} has no Try it of its own (its circuit's)`); return false; }
  // (a device's own chip, no board, #8049: its Try it the bench's, its pins wired there)
  if (node.kind === 'fpga' && !node.board) { await (await import('./circuit-try-bench.js')).tryBench(); return true; }
  // (its drawings' missing code made first, #7708, as Emulate's)
  await (await import('./drawing-check.js')).drawingsBeforeFlow();
  uiLog(`Try it: ${node.id} on its board${model && model !== 'rtl' ? `, its ${MODEL_NAMES[model]} model` : ''}`);
  await (await import('./system-emu-open.js')).openSystemEmulator(s.file, null, { nodes: withShield(s.system, node.id), models: model ? { [node.id]: model } : null, as: AS });
  return true;
}

// the project's own device tried on its board (a single FPGA project's: its top, `model` one of its toolchain's)
async function tryOwnDevice({ model = null } = {}) {
  const top = S.project?.top;
  if (!top) { logError('Try it: the device has no top module (its Top module, in its Properties)'); return false; }
  // (a device with no board, #8049: its own chip on the bench, tried there with the circuit around it, as the bench's Try it)
  if (!S.project.board) return (await import('./circuit-try-bench.js')).tryChipBench(deviceDir(S.project) ?? 'fpga');
  const [{ openEmulator }, { SIM_MODEL_NAMES }] = await Promise.all([import('./viewers.js'), import('./processes.js')]);
  uiLog(`Try it: ${top} on its board${model ? `, its ${SIM_MODEL_NAMES[model]} model` : ''}`);
  await openEmulator(top, { model, as: AS });
  return true;
}

/** A device's Try it in its row's menu (`n` a bench's node, else the project's own device), or null: none. */
export function deviceTryItem(n) {
  if (n) return triesDevice(n) ? { label: 'Try it', action: () => tryDevice(n) } : null;
  return { label: 'Try it', disabled: !S.project?.top, action: () => tryOwnDevice() };
}
