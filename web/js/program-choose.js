// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Program with no device chosen, on a bench of devices each in its folder (#7925, the maintainer's decisions): the
// toolbar's and the menu's Program programs the device alone on the bench; with several, it asks which in a dialog (each
// device, or every one: Program All, the explicit choice), never taking one of them on its own; with none, it says so.
// The MCP's program_board does the same (server/mcp-board.js).
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { commandError } from './console.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { benchProgrammable } from '/core/bench-devices.js';

/** Every device: Program All's value in the dialog. */
const ALL = '*';

/** The device the user picks among `ids` (or ALL), or null when the dialog is cancelled. */
async function askDevice(ids) {
  const sel = h('select', { 'data-program': 'device' }, ...ids.map((id) => h('option', { value: id }, id)), h('option', { value: ALL }, 'Every device (Program All)'));
  const ok = await dialog({
    title: 'Program', width: 380,
    body: h('div', { class: 'form-grid' }, h('label', {}, 'Device:'), sel),
    buttons: [{ label: 'Program', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  return ok ? sel.value : null;
}

/** Program on the open project's bench: its device alone programmed, several asked for (askDevice), none said. */
export async function programOnBench() {
  const ids = benchProgrammable(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} }) ?? [];
  if (!ids.length) return commandError('Program', `the project '${S.project?.name}' has no device to program on its bench`);
  const node = ids.length === 1 ? ids[0] : await askDevice(ids);
  if (node == null) return null;
  return (await import('./bench-program-ui.js')).runProgramNodes(node, node === ALL ? 'Program All' : 'Program Device');
}
