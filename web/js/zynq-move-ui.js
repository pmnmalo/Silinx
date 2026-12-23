// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Move Function to the PL and Move Function Back to the PS (#9246, core/zynq-pl-move.js, the MCP's move_function): the
// editor's menu on a function of a Zynq's PS program, on its driver there once it is in the PL, and on its HLS source. The
// documents saved first; one command, its Undo the project's, taken back whole when it fails; what was done and Silinx
// HLS's warnings in the console, the reason of a refusal too. In the PL, its HLS source is opened. And Compare Function in
// the PS and the PL: its figures in the console. Loaded when used.
import { api } from './api.js';
import { S, closeDoc, findDoc, openFile } from './app.js';
import { runAction } from './ui.js';
import { appLog, commandError, commandWarning, showConsolePage } from './console.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { functionAt } from '/core/zynq-partition.js';
import { moveFunction } from '/core/zynq-pl-move.js';

const TITLE = 'Move Function', COMPARE = 'Compare Function';

// the function on line `line` of `path`'s text, or its HLS source's; none: said
function named(title, path, { text, line, source }) {
  const fn = source ? path.split('/').pop().replace(/\.c$/i, '') : functionAt(text, line)?.name;
  if (!fn) commandError(title, `${path}:${line}: no function on this line: choose it on the function`);
  return fn;
}

/** The function on line `line` of the text `text` of `path` moved `to` 'pl' or 'ps'; `source`: `path` is its HLS source. */
export async function moveFunctionUi(path, { text, line, to, source = false }) {
  const fn = named(TITLE, path, { text, line, source });
  if (!fn || !await saveAll()) return;   // (said)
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

/** That function's two versions compared (core/zynq-pl-compare.js, the MCP's compare_function), in the console: nothing written. */
export async function compareFunctionUi(path, { text, line, source = false }) {
  const fn = named(COMPARE, path, { text, line, source });
  if (!fn || !await saveAll()) return;   // (said)
  const name = S.project.name;
  try {
    const [{ compareFunction }, { emulatorYosys }, { callsInWorker }] = await Promise.all([import('/core/zynq-pl-compare.js'), import('./emulator-yosys.js'), import('./bench-remote.js')]);
    const r = await compareFunction(pageStore(), name, { fn, device: path.split('/')[0], file: source ? null : path, yosys: await emulatorYosys(api.standalone), engine: callsInWorker });
    if (S.project?.name !== name) return;   // (another project opened meanwhile)
    showConsolePage('console');
    for (const l of r.lines) appLog(l, 'info');
    for (const w of r.warnings) commandWarning(COMPARE, w);
  } catch (e) { commandError(COMPARE, e.message); }
}
