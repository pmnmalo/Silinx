// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The device a wizard of a device's primitives writes its module for (#11286; the Clocking, Block Memory and XADC wizards'):
// the one whose folder it goes to, or is in, as the MCP server's (core/bench-devices.js pathProject); not the project's,
// which has none with several devices on the bench.
import { ipRefusal } from '/core/bench-devices.js';
import { nodeOfPath } from '/core/bench-layout.js';
import { projectAt } from './c-source.js';
import { commandError } from './console.js';
import { cleanLoc } from './wizard-util.js';

/** The device the wizard `title` works for ({ pj: the project as that device has it, elsewhere(path): why a path typed is not
 *  its, or null }), by the module written again (`edit`) or its folder (`location`); null: none it can be, said in the
 *  Console. `type` New Source's, `label` its name. */
export function wizardDevice(title, { type, label, edit = null, location }) {
  const d = projectAt(edit ?? `${cleanLoc(location)}/x`), why = ipRefusal(d, { edit, type, label });
  if (why) { commandError(title, why); return null; }
  return { pj: d.project, elsewhere: (path) => (d.node == null || nodeOfPath(path, [d.node]) ? null : `${path} is not in the folder of ${d.node}, the device this wizard was opened for: open it with that folder's Add Source.`) };
}
