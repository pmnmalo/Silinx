// Try it a node from the bench (#6651, #6541's "On the bench"): a node's own Try it, from its row of the Design pane and
// from its board part's Properties in the Circuit editor. A processor's program (core/node-try.js nodeTry: its
// MicroPython file, its assembly program, its sketch) opened in the code editor with its Try it panel (web/js/try-routine-ui.js:
// a routine or a function called, as the editor's own Try it); an FPGA node's top module's drawing, or a circuit node's
// circuit, opened with its live simulation (web/js/try-drawing-open.js). What it opened, or why not, said in the console.
import { S, openFile, findDoc } from './app.js';
import { api } from './api.js';
import { uiLog, logError } from './console.js';
import { filesState } from './state-files.js';
import { nodeTry, tryDrawingFiles } from '/core/node-try.js';

/** The node `n` (a System's, as its bench describes it) tried: its program or its drawing opened with Try it on; whether
 *  it was. */
export async function tryNode(n) {
  if (!S.project) return false;
  const files = filesState.diskTree || filesState.fileTree || [];
  const texts = {};
  for (const f of tryDrawingFiles(files, n)) texts[f] = await api.readFile(S.project.name, f).catch(() => '');
  const t = nodeTry(n, files, texts);
  if (t.error) { logError(`Try it: ${t.error}`); return false; }
  if (t.how === 'drawing') {
    await (await import('./try-drawing-open.js')).openTryDrawing(t.file, p => uiLog(`Try it: ${p} opened; the ASM chart's simulation is not in this version yet.`));
    uiLog(`Try it: node ${n.id}: ${t.file}`);
    return true;
  }
  await openFile(t.file);
  const d = findDoc(`file:${t.file}`);
  // (its Try it panel opened, as its editor's button does: open already, left as it is)
  if (d && !d.tryPanel) {
    const btn = d.el.querySelector('.try-routine-btn');
    await (await import('./try-routine-ui.js')).toggleTryRoutine(d, d.el, t.file, btn);
  }
  uiLog(`Try it: node ${n.id}: ${t.file}`);
  return true;
}

/** The node `id` of the bench tried (its board part's Try it, web/js/node-try-button.js): the node as the project's System
 *  describes it, else as its part does now (`part`: its kind, board and settings; a bench not saved yet). */
export async function tryPart(id, part) {
  const { shownSystem } = await import('./design-system.js');
  return tryNode(shownSystem()?.system?.nodes.find(n => n.id === id) ?? { id, ...part });
}
