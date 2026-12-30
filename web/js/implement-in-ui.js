// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement in… in the interface (#7196, core/implement-in-apply.js, the MCP's implement_in): a chip of the project's bench
// moved into a device of it, from the chip's side panel in the Circuit editor; the bench saved first; a module the bench
// still uses asked about as Move to ▸ asks (#7724); a chip's refusal dropped from the Errors tab when it is implemented
// again (#9277); one step of Undo (#11718); what was done in the console, the project read again and its bench
// opened again on what was written.
import { S } from './app.js';
import { appLog, commandError, dropRun } from './console.js';
import { reloadProject } from './project.js';
import { runAction } from './ui.js';
import { pageStore, serialDrawings } from './page-store.js';
import { systemDocOf, reopenSystemDoc } from './bench-doc-open.js';
import { BENCH_PATH } from '/core/bench-doc.js';

const what = 'Implement in';

/** The chip `chip` of the project's bench implemented in its device `device` (its node's id). */
export async function implementInUi(chip, device) {
  // (the chip's own run: its last refusal replaced, as a process run again replaces its errors, #9277)
  const run = `${what} ${S.project.name} ${chip}`, refuse = (message) => commandError(what, message, { run });
  dropRun(run);
  if (systemDocOf(BENCH_PATH)?.dirty) return refuse(`${BENCH_PATH} has unsaved changes: save it first`);
  const { implementIn } = await import('/core/implement-in-apply.js');
  // (one command, its Undo the project's, #11718; the question between two tries, out of both: one refused writes nothing and leaves no step)
  const go = (keep) => runAction(what, async () => {
    const r = await serialDrawings(() => implementIn(pageStore(), S.project.name, chip, device, { keep }));
    for (const l of r.lines) appLog(l, /^WARNING/.test(l) ? 'warn' : 'info');
    await reloadProject(false);
    await reopenSystemDoc(BENCH_PATH);
  });
  try { await go(null); } catch (e) {
    // (a module the bench still uses, another chip of it: Move to ▸'s question, #7724)
    if (!e.inUse) return refuse(e.message);
    const keep = await (await import('./library-moves-ui.js')).inUseQuestion(what)(e);
    if (!keep) return;
    try { await go(keep); } catch (x) { refuse(x.message); }
  }
}
