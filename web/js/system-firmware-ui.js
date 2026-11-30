// A System's Arduino node's firmware compiled, from the interface (#5503, roadmap #4695's phase 5), a PIC24's (XC16,
// #5482): its node's row's Compile Firmware, the local server's job (server/avr-compile.js: Silinx's avr-gcc or the
// arduino-cli config.json names; server/xc16-compile.js, XC16: POST /projects/:p/firmware with
// { node }), its errors and warnings in the console as a run of its own, by file and line; its .hex in the node's folder,
// the node's firmware, which Emulate System runs. The browser edition builds an Arduino's program itself: its .asm by
// Silinx's AVR assembler (#5933), its sketch by Arduino's avr-gcc in WebAssembly (#5934), as the server does; a PIC24's C
// it cannot: it says so.
import { S, findDoc, closeDoc, activateDoc } from './app.js';
import { api, followJob } from './api.js';
import { logError, startRun } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { docsState } from './state-docs.js';
import { saveAll } from './processes.js';
import { reloadProject } from './project.js';
import { mcuBoard, readSystem, systemFileText } from '/core/system-doc.js';
import { changeNode } from '/core/system-edit.js';
import { assembleNode, nodeAssembly, nodeSketch } from '/core/avr-compile.js';
import { buildNodeSketch } from '/core/avr-sketch-build.js';
import { nodePic24Assembly } from '/core/pic24-asm-program.js';   // (its assembler loaded on first use, #6302)
import { isPic24 } from '/core/xc16-compile.js';
import { browserAvrGcc } from './avr-gcc-browser.js';
import { filesState } from './state-files.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

/** The firmware of the node `node` (its id, its board `board`) compiled, its System document `file`; whether it ended
 *  well. One run at a time, as an implementation. */
export async function runNodeFirmware(node, file, board = null) {
  const name = 'Compile Firmware';
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (api.standalone) {
    // (an Arduino's assembly program assembled here, #5933: Silinx's AVR assembler, as the local server does)
    // (and its sketch built here, #5934: Arduino's avr-gcc in WebAssembly, web/js/avr-gcc-browser.js)
    // (a PIC24's assembly program here too, #5932: silinx-pic24's assembler; its C XC16's, #5482)
    const own = await browserProgram(node, file);
    if (own?.error) { logError(`${name}: ${own.error}`); return false; }
    if (own) return buildHere(own, file);
    logError(mcuBoard(board)?.arch === 'pic24'
      ? `${name}: a PIC24 node's C is compiled by XC16, on the local server or its ISE machine (the browser edition assembles its .s or .asm only): give the node the .hex MPLAB X built`
      : `${name}: the node has no sketch (an .ino) nor assembly program (an .asm) in its folder ${node}/: write one, or give the node a .hex made elsewhere`);
    return false;
  }
  // (the sketch as the editor shows it: saved first)
  if (!await saveAll()) return false;
  procState.busy = true;
  const what = `${name} (System node ${node})`;
  const R = startRun({ process: what, source: 'impl' });
  let ok = false;
  try {
    const { job } = await api.firmware(S.project.name, node);
    runState.currentJob = job;
    runState.stopRequested = false;
    const res = await followJob(job, line => R.log(line, cls(line)));
    if (runState.stopRequested) { R.log('\nProcess stopped by the user.', 'info'); return false; }
    ok = res.status === 'ok';
    if (ok) R.log(`\nProcess "${what}" completed successfully`, 'ok');
    else R.log(`\nProcess failed: ${res.error || 'see log'}`, 'err', { diag: !!res.error });
    return ok;
  } catch (e) {
    R.log(`Process "${what}" failed: ${e.message}`, 'err');
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    // (its .hex a file of the project now, and the System's firmware set when it had none: the open System read again)
    if (ok) await refreshSystem(file);
  }
}

// the node `id` of the System `file` and its program in the browser edition: { node, sys, asm } (its .asm, #5933) or
// { node, sys, sketch } (its sketch, #5934), { node, sys, pic } (a PIC24's assembly, #5932), { error }, or null (none)
async function browserProgram(id, file) {
  const sys = readSystem(await api.readFile(S.project.name, file).catch(() => ''), { path: file, project: S.project.name }).system;
  const node = sys?.nodes?.find(n => n.id === id);
  if (!node) return null;
  const files = filesState.diskTree || [];
  if (isPic24(node)) {
    const pic = nodePic24Assembly(node, files);
    return pic?.error ? { error: pic.error } : pic ? { node, sys, pic } : null;
  }
  const asm = nodeAssembly(node, files);
  if (asm) return { node, sys, asm };
  const sketch = nodeSketch(node, files);
  return sketch.error ? null : { node, sys, sketch };
}

// the program built in the page (core/avr-compile.js assembleNode, core/avr-sketch-build.js buildNodeSketch: the local
// server's too): a run of the console, its .hex written, the node's firmware set when it had none
async function buildHere({ node, sys, asm, sketch, pic }, file) {
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (!await saveAll()) return false;
  const what = `Compile Firmware (System node ${node.id})`;
  const R = startRun({ process: what, source: 'impl' });
  procState.busy = true;
  try {
    const read = f => api.readFile(S.project.name, f);
    const r = pic ? (await import('/core/pic24-asm-node.js')).assemblePic24Node(node, pic, await read(pic.main))
      : asm ? assembleNode(node, asm, await read(asm.main))
        : await buildNodeSketch(browserAvrGcc({ log: l => R.log(l) }), node, sketch, read);
    const hex = (pic || asm || sketch).hex;
    for (const l of r.lines) R.log(l, cls(l));
    if (!r.ok) { R.log(`ERROR: System node ${node.id}: ${r.error}`, 'err'); R.log(`\nProcess failed: the System node(s) ${node.id} failed`, 'err', { diag: true }); return false; }
    await api.writeFile(S.project.name, hex, r.hex);
    if (!node.firmware) {
      const c = changeNode(sys, node.id, { firmware: hex });
      if (!c.error) { await api.writeFile(S.project.name, file, systemFileText(file, c.system, await api.readFile(S.project.name, file).catch(() => ''))); R.log(`System node ${node.id}: its firmware set to ${hex} in ${file}.`); }
    }
    R.log(`\nProcess "${what}" completed successfully`, 'ok');
    await refreshSystem(file);
    return true;
  } catch (e) {
    R.log(`Process "${what}" failed: ${e.message}`, 'err');
    return false;
  } finally { procState.busy = false; }
}

/** The project read again after a build (its .hex a file of it now, the System's firmware set when it had none): the open
 *  System `file` reopened unless it has unsaved edits. */
export async function refreshSystem(file) {
  await reloadProject();
  const d = findDoc(`sys:${file}`);
  if (!d || d.dirty) return;
  const front = docsState.active === d ? null : docsState.active;
  await closeDoc(d);
  await (await import('./system-open.js')).openSystem(file);
  if (front && docsState.docs.includes(front)) activateDoc(front);
}
