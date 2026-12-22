// A System's Arduino node's firmware compiled, from the interface (#5503, roadmap #4695's phase 5), a PIC24's (XC16,
// #5482), a Python node's program checked (#6542): its node's Implement's Build, the local server's job (server/avr-compile.js: Silinx's avr-gcc or the
// arduino-cli config.json names; server/xc16-compile.js, XC16: POST /projects/:p/firmware with
// { node }), its errors and warnings in the console as a run of its own, by file and line; its .hex in the node's folder,
// the node's firmware, which Emulate Bench runs. The browser edition builds an Arduino's program itself: its .asm by
// Silinx's AVR assembler (#5933), its sketch by Arduino's avr-gcc in WebAssembly (#5934), as the server does; an STM32's
// C by clang-arm in WebAssembly (#6647); a PIC24's C by Silinx's XC16 in WebAssembly (#7813); a Python node's it checks itself (core/python-build.js). A build says its memory report
// (core/mcu-memory.js, #6542), in the console and in build/nodes/<id>/memory.txt (View Memory Report's).
import { S } from './app.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun } from './console.js';
import { t } from './i18n.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { saveAll } from './processes.js';
import { reloadProject } from './project.js';
import { readBenchModel, systemFileText } from '/core/bench-doc.js';
import { changeNode } from '/core/bench-edit.js';
import { assembleNode, nodeAssembly, nodeSketch } from '/core/avr-compile.js';
import { buildNodeSketch } from '/core/avr-sketch-build.js';
import { debugElfPath, elfText } from '/core/c-debug.js';
import { nodePic24Assembly } from '/core/pic24-asm-program.js';   // (its assembler loaded on first use, #6302)
import { isPic24, nodeProgram } from '/core/xc16-compile.js';
import { isStm32, nodeStm32, isMsp430, nodeMsp430, isRp2040C, nodeRp2040, ownBuildLines, systemBuildPlan } from '/core/bench-plan.js';
import { buildPythonNode, isPythonNode } from '/core/python-build.js';
import { firmwareMemory, memoryReportPath, memoryReportText, withMemory } from '/core/mcu-memory.js';
import { browserAvrGcc } from './avr-gcc-browser.js';
import { filesState } from './state-files.js';
import { textTag } from '/core/text-tag.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

// the run of the device `id`'s Build named `process` (#9463): Silinx's own lines drawn in the interface's language, a
// compiler's as it wrote them (log); an error of the build's, its reason too (fail)
function buildRun(process, id) {
  const R = startRun({ process, source: 'impl' }), own = ownBuildLines([id]);
  return {
    log: (line, c = cls(line), opts = {}) => R.log(line, c, own(line) ? { draw: appText, ...opts } : opts),
    fail: reason => R.log(`ERROR: ${id}: ${reason}`, 'err', { draw: line => { const said = appText(line); return said === line ? `ERROR: ${id}: ${t(reason)}` : said; } }),
    failed: R.failed, stopped: R.stopped,
  };
}

/** The firmware of the node `node` (its id, its board `board`) compiled, its System document `file`; whether it ended
 *  well. One run at a time, as an implementation. `reopen` false: its open document not opened again (the bench whose Try
 *  it builds it first, #7787: its editor kept, trying it). */
export async function runNodeFirmware(node, file, board = null, { reopen = true } = {}) {
  const name = 'Build';
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  await (await import('./drawing-check.js')).drawingsBeforeFlow();   // (its drawings' missing code made first, #7708)
  if (api.standalone) {
    // (an Arduino's assembly program assembled here, #5933: Silinx's AVR assembler, as the local server does)
    // (and its sketch built here, #5934: Arduino's avr-gcc in WebAssembly, web/js/avr-gcc-browser.js)
    // (a PIC24's assembly program here too, #5932: silinx-pic24's assembler; its C Silinx's XC16's, #7813)
    const own = await browserProgram(node, file);
    if (own?.error) { logError(`${name}: ${own.error}`); return false; }
    if (own) return buildHere(own, file, { reopen });
    logError(`${name}: the node has no sketch (an .ino) nor assembly program (an .asm) in its folder ${node}/: write one, or give the node a .hex made elsewhere`);
    return false;
  }
  // (the sketch as the editor shows it: saved first)
  if (!await saveAll()) return false;
  procState.busy = true;
  const what = `${name} (${node})`;   // (Implement's Build, #6542: Compile Firmware before)
  const R = buildRun(what, node);
  let ok = false;
  try {
    const { job } = await api.firmware(S.project.name, node);
    runState.currentJob = job;
    runState.stopRequested = false;
    const res = await followJob(job, line => R.log(line));
    if (runState.stopRequested) { R.stopped(); return false; }
    ok = res.status === 'ok';
    if (ok) R.log(`\nProcess "${what}" completed successfully`, 'ok');
    else R.failed(res.error);
    return ok;
  } catch (e) {
    failedRun(R, what, e);
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    // (its .hex a file of the project now, and the System's firmware set when it had none: the open System read again)
    if (ok) await refreshSystem(file, { reopen });
  }
}

// a Build that could not run (its request refused, its tools not found): why, an ERROR line of the run and an entry of its
// Errors tab (#7946: a run's result, "Process … failed: …", is none, and a run before Try it or Emulate said only that
// the firmware did not build), then its result
function failedRun(R, what, e) {
  R.fail(e.message);
  R.log(`\nProcess "${what}" failed`, 'err');
}

// the node `id` of the System `file` and its program in the browser edition: { node, sys, asm } (its .asm, #5933) or
// { node, sys, sketch } (its sketch, #5934), { node, sys, pic } (a PIC24's assembly, #5932), { node, sys, picC } (a PIC24's
// C, #7813: Silinx's XC16), { node, sys, py } (a Python
// node's, #6542: the project's files), { node, sys, stm32 } (an STM32's C, #6647), { node, sys, msp430 } (an MSP430's C,
// #6648), { node, sys, rp2040 } (a Pico's C, #9231), { error }, or null (none)
async function browserProgram(id, file) {
  const sys = readBenchModel(await api.readFile(S.project.name, file).catch(() => ''), { path: file, project: S.project.name }).system;
  const node = sys?.nodes?.find(n => n.id === id);
  if (!node) return null;
  const files = filesState.diskTree || [];
  // (a Raspberry Pi Pico's C built here by clang-arm in the flow's worker, #9231: core/rp2040-device-build.js)
  if (isRp2040C(node)) { const rp2040 = nodeRp2040(node, files); return rp2040.error ? { error: rp2040.error } : { node, sys, rp2040 }; }
  if (isPythonNode(node)) return { node, sys, py: files };   // (its program checked here, #6542)
  // (an STM32's C built here by clang-arm in the flow's worker, #6647: core/stm32-device-build.js)
  if (isStm32(node)) { const stm32 = nodeStm32(node, files); return stm32.error ? { error: stm32.error } : { node, sys, stm32 }; }
  // (an MSP430's C built here by msp430-elf-gcc in WebAssembly, in its worker, #6648: core/msp430-device-build.js)
  if (isMsp430(node)) { const msp430 = nodeMsp430(node, files); return msp430.error ? { error: msp430.error } : { node, sys, msp430 }; }
  if (isPic24(node)) {
    const pic = nodePic24Assembly(node, files);
    if (pic) return pic.error ? { error: pic.error } : { node, sys, pic };
    const picC = nodeProgram(node, files);
    return picC.error ? { error: picC.error } : { node, sys, picC };
  }
  const asm = nodeAssembly(node, files);
  if (asm) return { node, sys, asm };
  const sketch = nodeSketch(node, files);
  return sketch.error ? null : { node, sys, sketch };
}

// an AVR's assembly program's result with its memory report (#6542)
const assembledWithMemory = (node, r) => (r.ok ? withMemory(r, firmwareMemory(node, { flash: r.size, assembly: true })) : r);

// the program built in the page (core/avr-compile.js assembleNode, core/avr-sketch-build.js buildNodeSketch: the local
// server's too): a run of the console, its .hex written, the node's firmware set when it had none
async function buildHere({ node, sys, asm, sketch, pic, picC, py, stm32, msp430, rp2040 }, file, { reopen = true } = {}) {
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (!await saveAll()) return false;
  const what = `Build (${node.id})`;
  if (py) return checkHere(node, py, what);
  const R = buildRun(what, node.id);
  procState.busy = true;
  try {
    const read = f => api.readFile(S.project.name, f);
    // (a drawing's unit its sketch does not call, #7197, a pin two of them take, #7239: said)
    if (sketch || picC) {
      const U = await import('/core/device-units.js');
      const texts = Object.fromEntries(await Promise.all(U.unitSources((sketch || picC).sources, node.id).map(async f => [f, await read(f).catch(() => '')])));
      for (const u of U.uncalledUnits(texts)) R.log(U.uncalledLine(u, node.id));
      for (const w of U.pinClashes(node.id, U.unitsOf(texts))) R.log(`WARNING: ${w}`);   // (#7239)
    }
    // (the drawn modules it lists from outside its folder, #7193, #7388: their code made for its pins, beside its sources,
    // as the local server's build does; an STM32's and an MSP430's C too, #7842)
    let own = { read }, picListed = [];
    if (sketch || stm32 || msp430 || picC || rp2040) {
      const L = await import('/core/listed-code.js');
      const listed = await L.listedCode(node, filesState.diskTree || [], read, S.project?.preferredLanguage);
      for (const l of [...listed.lines, ...listed.errors]) R.log(l);
      if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
      if (sketch) sketch.extra = listed.units;
      else if (picC) picListed = listed.units;
      else own = L.withListed(node.id, (stm32 || msp430 || rp2040).sources, read, listed.units);
    }
    // (the record of what it is built from, as the local server's: Emulate's build first reads it, #7787)
    const FF = await import('./firmware-first.js');
    const entry = systemBuildPlan(sys, { files: filesState.diskTree || [] }).nodes.find(e => e.id === node.id);
    const record = entry ? await FF.takePageRecord(node, (rp2040 || msp430 || stm32 || pic || picC || asm || sketch).hex, entry.sources) : null;
    const r = msp430 ? await (await import('/core/msp430-device-build.js')).buildMsp430Node((await import('./msp430-gcc-browser.js')).browserMsp430Gcc({ log: l => R.log(l, '') }), node, { ...msp430, sources: own.sources }, own.read)
      : rp2040 ? await (await import('/core/rp2040-device-build.js')).buildRp2040Node(node, { ...rp2040, sources: own.sources }, own.read, clangRunner(R))
      : stm32 ? await (await import('/core/stm32-device-build.js')).buildStm32Node(node, { ...stm32, sources: own.sources }, own.read, clangRunner(R))
      : pic ? (await import('/core/pic24-asm-device.js')).assemblePic24Node(node, pic, await read(pic.main))
      : picC ? await (await import('/core/xc16-open-build.js')).buildPic24Node((await import('./xc16-browser.js')).browserXc16({ log: l => R.log(l, '') }), node, picC, read, picListed)
      : asm ? assembledWithMemory(node, assembleNode(node, asm, await read(asm.main)))
        : await buildNodeSketch(browserAvrGcc({ log: l => R.log(l, '') }), node, sketch, read);
    const hex = (rp2040 || msp430 || stm32 || pic || picC || asm || sketch).hex;
    for (const l of r.lines) R.log(l);
    if (!r.ok) { R.fail(r.error); R.failed(`the device(s) ${node.id} failed`); return false; }
    await api.writeFile(S.project.name, hex, r.hex);
    if (r.elf) await api.writeFile(S.project.name, debugElfPath(node.id), elfText(r.elf));   // (a sketch's ELF, its debugger's, #6618; an STM32's, an MSP430's, a PIC24's)
    await api.writeFile(S.project.name, memoryReportPath(node.id), memoryReportText(r.memory));
    if (record) await FF.writePageRecord(node, record);
    if (!node.firmware) {
      // (the bench read again: a change of it during the build kept, as the local server's, #9394)
      const now = await read(file).catch(() => ''), c = changeNode(readBenchModel(now, { path: file, project: S.project.name }).system ?? sys, node.id, { firmware: hex });
      if (!c.error) { await api.writeFile(S.project.name, file, systemFileText(file, c.system, now), { ifMatch: textTag(now) }); R.log(`${node.id}: its firmware set to ${hex} in ${file}.`); }
    }
    R.log(`\nProcess "${what}" completed successfully`, 'ok');
    await refreshSystem(file, { reopen });
    return true;
  } catch (e) {
    failedRun(R, what, e);
    return false;
  } finally { procState.busy = false; }
}

// clang's and ld.lld's steps in the flow's worker (web/js/open-flow-browser.js runBrowserClang: @silinx/clang-arm, downloaded
// with the first build, its lines the run's) as core/stm32-clang.js's runner
const clangRunner = R => async (tool, args, tree) => {
  const r = await (await import('./open-flow-browser.js')).runBrowserClang({ tool, args, tree, onLine: l => R.log(l, '') });
  return r.ok ? { ok: r.code === 0, output: r.text, tree: r.files } : { ok: false, output: r.error };
};

// a Python node's Build in the page (core/python-build.js, as the local server's): its .py checked by MicroPython's
// compiler (when this page has it), its files measured; a run of the console, its memory report written
async function checkHere(node, files, what) {
  const R = buildRun(what, node.id);
  procState.busy = true;
  try {
    const { checkPython } = await import('/core/py-check.js');
    const r = await buildPythonNode(node, files, f => api.readFile(S.project.name, f), (t, f) => checkPython(t, f).catch(() => null), S.project?.preferredLanguage);
    for (const l of r.lines) R.log(l);
    if (!r.ok) { R.fail(r.error); R.failed(`the device(s) ${node.id} failed`); return false; }
    await api.writeFile(S.project.name, memoryReportPath(node.id), memoryReportText(r.memory));
    // (a micro:bit's .hex too, #6646: MicroPython's firmware the local server's, /vendor/microbit/)
    const { buildMicrobitHex, isMicrobitNode } = await import('/core/microbit-build.js');
    if (isMicrobitNode(node)) {
      const { MICROBIT_FIRMWARE } = await import('/core/microbit-firmware.js');
      const fw = async () => { const res = await fetch(`/vendor/microbit/${MICROBIT_FIRMWARE.file}`); if (!res.ok) throw new Error(`MicroPython's firmware for the micro:bit is the local server's (${(await res.json().catch(() => ({}))).error || `HTTP ${res.status}`})`); return res.text(); };
      const h = await buildMicrobitHex(node, files, f => api.readFile(S.project.name, f), fw);
      for (const l of h.lines) R.log(l);
      if (!h.ok) { R.failed(`the device(s) ${node.id} failed`); return false; }
      await api.writeFile(S.project.name, h.path, h.hex);
      await reloadProject();
    }
    R.log(`\nProcess "${what}" completed successfully`, 'ok');
    return true;
  } catch (e) {
    failedRun(R, what, e);
    return false;
  } finally { procState.busy = false; }
}

/** The project read again after a build (its .hex a file of it now, the System's firmware set when it had none): the open
 *  bench `file` opened again unless it has unsaved edits (#6678). */
export async function refreshSystem(file, { reopen = true } = {}) {
  await reloadProject();
  if (reopen) await (await import('./bench-doc-open.js')).reopenSystemDoc(file);
  // (its build plan asked again: a node built, its Program's state, a micro:bit's .hex, #6646)
  (await import('./bench-implement-tree.js')).planChanged({ draw: true });
}
