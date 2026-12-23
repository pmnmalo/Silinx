// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Move Function to the PL and Move Function Back to the PS (#9246, core/zynq-pl-move.js, the MCP's move_function): the
// editor's menu on a function of a Zynq's PS program, on its driver there once it is in the PL, and on its HLS source. The
// documents saved first; one command, its Undo the project's, taken back whole when it fails; what was done and Silinx
// HLS's warnings in the console, the reason of a refusal too. In the PL, its HLS source is opened. Loaded when used.
import { S, closeDoc, findDoc, openFile } from './app.js';
import { runAction } from './ui.js';
import { appLog, commandError, commandWarning } from './console.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { functionAt } from '/core/zynq-partition.js';
import { moveFunction } from '/core/zynq-pl-move.js';

const TITLE = 'Move Function';

/** The function on line `line` of the text `text` of `path` moved `to` 'pl' or 'ps'; `source`: `path` is its HLS source. */
export async function moveFunctionUi(path, { text, line, to, source = false }) {
  const fn = source ? path.split('/').pop().replace(/\.c$/i, '') : functionAt(text, line)?.name;
  if (!fn) { commandError(TITLE, `${path}:${line}: no function on this line: choose it on the function to move`); return; }
  if (!await saveAll()) return;   // (said)
  const name = S.project.name, device = path.split('/')[0];
  try {
    await runAction(TITLE, async () => {
      const r = await serialDrawings(() => moveFunction(pageStore(), name, { fn, to, device, file: source ? null : path }));
      for (const l of r.lines) appLog(l, 'ok');
      for (const w of r.warnings) commandWarning(TITLE, w);
      // (moved back: its HLS source's document closed with its file)
      const d = to === 'ps' ? findDoc(`file:${r.source}`) : null;
      if (d) await closeDoc(d);
      await reloadProject();
      markStale();
      await openFile(to === 'pl' ? r.source : r.program);
    }, { whole: true });
  } catch (e) { commandError(TITLE, e.message); }
}
