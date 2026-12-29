// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Library modules the FPGAs being built use and their Modules do not list (#11288, core/library-used.js), listed on the bench
// before the build and its Check Syntax, a line in the console: the same for a device alone and for one beside others, for
// Synthesize, Implement, Generate Programming File, Implement Bench and Build All. The MCP's run_process does it too. Loaded
// when a build starts.
import { S, app } from './app.js';
import { api } from './api.js';
import { uiLog } from './console.js';
import { designState } from './state-design.js';
import { pageStore } from './page-store.js';
import { reopenSystemDoc, systemDocOf } from './bench-doc-open.js';
import { listUsed } from '/core/library-used.js';
import { BENCH_PATH } from '/core/bench-doc.js';

/** What the FPGAs `ids` (every one's, null) use and do not list, listed; the documents saved before. A bench with changes that
 *  could not be saved is not written: the build says what it takes. */
export async function listUsedLibrary(ids = null) {
  if (systemDocOf(BENCH_PATH)?.dirty) return;
  let r;
  try { r = await listUsed({ ...pageStore(), writeFile: (...a) => api.writeFile(...a) }, S.project.name, ids); } catch (e) { uiLog(`ERROR: ${e.message}`, 'err'); return; }
  for (const l of r.lines) uiLog(l, 'info');
  if (!r.text) return;
  designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: r.text };
  await reopenSystemDoc(BENCH_PATH);
  app.renderHierarchy();
}
