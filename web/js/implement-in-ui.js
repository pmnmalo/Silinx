// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement in… in the interface (#7196, core/implement-in-apply.js, the MCP's implement_in): a chip of the project's bench
// moved into a device of it, from the chip's side panel in the Circuit editor; the bench saved first; what was done in the
// console, the project read again and its bench opened again on what was written.
import { S } from './app.js';
import { appLog, commandError } from './console.js';
import { reloadProject } from './project.js';
import { pageStore, serialDrawings } from './page-store.js';
import { systemDocOf, reopenSystemDoc } from './system-doc-open.js';
import { BENCH_PATH } from '/core/system-doc.js';

const what = 'Implement in';

/** The chip `chip` of the project's bench implemented in its device `device` (its node's id). */
export async function implementInUi(chip, device) {
  if (systemDocOf(BENCH_PATH)?.dirty) return commandError(what, `${BENCH_PATH} has unsaved changes: save it first`);
  const { implementIn } = await import('/core/implement-in-apply.js');
  let r;
  try { r = await serialDrawings(() => implementIn(pageStore(), S.project.name, chip, device)); } catch (e) { return commandError(what, e.message); }
  for (const l of r.lines) appLog(l, /^WARNING/.test(l) ? 'warn' : 'info');
  await reloadProject(false);
  await reopenSystemDoc(BENCH_PATH);
}
