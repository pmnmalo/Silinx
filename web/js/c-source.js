// Silinx HLS in the app (#1531): a C source is a module of the project whose HDL is made in memory from its top function
// (core/view-hdl.js); its Design row has the C as its base and its HDL, generated from it, shown read-only here.
import { h } from './dom.js';
import { S, findDoc, closeDoc, openDoc, openFile } from './app.js';
import { icons } from './icons.js';
import { appText, log, showConsolePage, startRun } from './console.js';
import { showCommandLines } from './messages.js';
import { cReportLines, hlsClockOf, hlsClockSource, hlsFamilyOf, hlsLutsOf, hlsMultsOf, hlsRoomOf } from '/core/c-report.js';
import { hdlBadge } from './design-only.js';
import { blackboxModels, undeclaredBlackboxes } from '/core/c-blackbox.js';
import { cState } from './state-c.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { checkCpuC, cpuC, cpuOfSources, isCpuSource, mcuOfSources } from '/core/cpu-c.js';

import { hdlLanguageOf } from '/core/preferred-language.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { pathProject } from '/core/bench-devices.js';
import { noDevice } from '/core/project-devices.js';
import { archLangs, runsPython } from '/core/device-classes.js';
export const isC = (p) => /\.(c|cpp|cc|cxx)$/i.test(p || '');
/** The processor a source of the open project is for (core/cpu-c.js: pic24, avr, ps…), or null: an FPGA's, Silinx HLS's
 *  (#6127, #6128, #6129). */
export const cpuOf = (p) => (S.project && isCpuSource(p) ? cpuOfSources(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} })(p) : null);
/** The processor any file of the project is for ('avr', 'pic24', 'ps'), or null: its assembly's language (#6407). */
export const cpuOfFile = (p) => (S.project ? cpuOfSources(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} })(p) : null);
/** The device any file of the project is for ('ATmega2560'), or null (#10121). */
export const mcuOfFile = (p) => (S.project ? mcuOfSources(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} })(p) : null);
/** The open project as the device the file `path` is for has it (core/bench-devices.js pathProject, #11286). */
export const projectAt = (path) => pathProject(S.project, path, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
const partOf = (device) => (device && S.devices?.parts?.find((p) => p.part === device.part)) || null;
/** The device the file `path` is for, or null: none of its own, or a project with no device (#11312). */
export const deviceFor = (path) => (noDevice(S.project) ? null : projectAt(path).project.device);
/** The part of that device: its record in the device database (a Device Primitives' family and count,
 *  #791), or null. */
export const partAt = (path) => partOf(deviceFor(path));
// the processors whose C a Simulate run debugs by its lines (an Arduino's sketch: its Build's ELF, #6618; a PIC24's,
// XC16's ELF, #7069; an STM32's and a Raspberry Pi Pico's, their Build's ELF, #7068, #9231), and whose MicroPython (an ESP32's, traced line by line, #6619; a Pico's, its lines hooked, #6649; a
// micro:bit's traced, #6646)
// (every architecture's that takes C, that takes MicroPython: its languages, core/device-classes.js)
const cLines = (c) => !!archLangs(c)?.includes('c');
/** Whether the editor of `p` has a breakpoint gutter (#6565, #6618, #6619, #6649): a processor's assembly program, an
 *  Arduino's sketch, a PIC24's, an STM32's or a Pico's C (#7069, #7068, #9231), a Zynq's PS's (#4690), an ESP32's or a Pico's MicroPython; a VHDL or a Verilog file, its test bench's
 *  Simulate's (#6650). */
export const debuggable = (p) => { const c = cpuOfFile(p); return /\.(vhdl?|v|sv)$/i.test(p) || !!c && (/\.(asm|s)$/i.test(p) || ((cLines(c) || c === 'ps') && /\.(ino|c|cpp)$/i.test(p)) || (runsPython(c) && /\.py$/i.test(p))); };
/** A processor's source's checks, the editor's (its text) and Check Syntax's: its diagnostics. */
export const cpuDiagnostics = (path, text, cpu) => checkCpuC(text, path, cpu, { files: filesState.fileTree || [] }).diagnostics;
/** A processor's C's name (Check Syntax's "Analyzing XC16 C file"). */
export const cpuName = (cpu) => cpuC(cpu).name;
/** The editor's menu's moves of a function of a Zynq's PS program (#9246, web/js/zynq-move-ui.js) on line `line` of the text
 *  `text` of `path`: to the PL, or back where its driver is; back on its HLS source, a device's `psFn`; and its two
 *  versions compared; [] elsewhere. */
export function functionMoves(path, text, line) {
  const source = /\.c$/i.test(path) && (designState.viewTexts?.[BENCH_PATH] ?? '').includes(`"psFn": ${JSON.stringify(path)}`);
  if (!source && !(/\.c$/i.test(path) && cpuOf(path) === 'ps')) return [];
  // (in its driver: between its two comments, core/zynq-partition.js's, each of them too)
  const lines = text.split('\n'), marks = lines.slice(0, line - 1).join('\n').match(/\/\* silinx:pl \w+(?::| end)/g);
  const back = source || !!marks?.at(-1).endsWith(':') || /\/\* silinx:pl \w+:/.test(lines[line - 1] ?? '');
  return ['-', { label: back ? 'Move Function Back to the PS' : 'Move Function to the PL',
    action: () => import('./zynq-move-ui.js').then((m) => m.moveFunctionUi(path, { text, line, to: back ? 'ps' : 'pl', source })) },
  { label: 'Compare Function in the PS and the PL', action: () => import('./zynq-move-ui.js').then((m) => m.compareFunctionUi(path, { text, line, source })) }];
}
// (its badge: C or C++, #1590)
export const cBadge = (p) => (/\.c$/i.test(p || '') ? 'C' : 'C++');

/** The HDL made from a C source, read-only, in a document of its own (made again when it is opened again). */
export async function openCHdl(path) {
  const { refusal } = hlsAt(path);
  if (refusal) { log(`ERROR:SilinxC - ${refusal}`, 'err'); return null; }
  const src = designState.sources.find((s) => s.view && s.path === path);
  const id = `chdl:${path}`;
  const old = findDoc(id);
  if (old) await closeDoc(old);
  const lang = src?.lang === 'verilog' ? 'verilog' : 'vhdl';
  const { createEditor } = await import('./editor.js');   // (the editor loaded when first used, #5093)
  const name = `${src?.module || path.split('/').pop().replace(/\.(c|cpp|cc|cxx)$/i, '')}.${lang === 'verilog' ? 'v' : 'vhd'}`;
  return openDoc({
    id, title: name, tooltip: `${name}, generated from ${path}`, icon: lang,
    create(el, d) {
      const link = h('a', { onclick: () => openFile(path) }, path.split('/').pop());
      const bar = h('div', { class: 'editor-bar' }, h('span', { class: 'gen-banner read-only' }, 'Read-only, generated from ', link));   // (no name: the tab's, #2710)
      const host = h('div', { class: 'editor-host' });
      el.append(bar, host);
      d.editor = createEditor(host, { text: src?.text || '', lang, path: name, readOnly: true });
      el.append(d.editor.status);   // (its status line, #2763)
      // (the C saved: its HDL made again, shown here, e.g. beside the C, #1619)
      const follow = () => { const t = designState.sources.find((s) => s.view && s.path === path)?.text; if (t != null && t !== d.editor.getValue()) d.editor.setValue(t); };
      addEventListener('silinx:design-changed', follow);
      return { lang, destroy: () => { removeEventListener('silinx:design-changed', follow); d.editor.destroy(); } };
    },
  });
}

/** Whether a C source's module is sequential (a state machine: its ASM chart, #1575). */
export const cSequential = (path) => !!designState.sources.find((s) => s.view && s.path === path)?.sequential;

/** A sequential C module's machine as an ASM chart (core/c-asm.js), read-only, in a document of its own (#1575). */
export async function openCAsm(path) {
  const id = `casm:${path}`;
  const old = findDoc(id);
  if (old) await closeDoc(old);
  const { cAsm } = await import('/core/c-asm.js');
  const { options, refusal } = hlsAt(path);
  if (refusal) { log(`ERROR:SilinxC - ${refusal}`, 'err'); return null; }
  const r = cAsm(await text(path), { file: path, lang: hdlLang(), ...options, ...(cState.hls || {}) });
  if (!r.ok) { log(`ERROR:SilinxC - "${path}" ${r.diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join('; ')}`, 'err'); return null; }
  const { mountAsmEditor } = await import('./asm-editor.js');
  const name = `${r.model.name}.asm`;
  return openDoc({
    id, title: name, tooltip: `${name}, the state machine made from ${path}`, icon: 'asm',
    create(el, d) {
      const link = h('a', { onclick: () => openFile(path) }, path.split('/').pop());
      // (its notice at the right end of the chart's toolbar, no bar of its own: the name is the tab's, #2710)
      const banner = h('span', { class: 'gen-banner read-only' }, 'Read-only, the state machine made from ', link);
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      d.asmEditor = mountAsmEditor(host, { model: r.model, readOnly: true, banner });
      return { destroy: () => d.asmEditor.destroy?.() };
    },
  });
}

/** A C module's badges on its Design row: the C (its base, opened), a sequential one's ASM chart, its HDL (generated from
 *  it, read-only). */
export function cBadges(file, lang, context) {
  return [
    { text: cBadge(file), base: true, title: 'Open', open: () => openFile(file), context },
    ...(cSequential(file) ? [{ text: 'ASM', base: false, title: 'The state machine made from the C (read-only)', open: () => openCAsm(file), context }] : []),
    { text: hdlBadge(lang), base: false, title: 'Generated from the C', open: () => openCHdl(file), context },
  ];
}

/** The C sources whose HDL cannot be made (#2995: a C error, a blackbox refused): cState.cFailed[path] = { module, diagnostics }
 *  (failed: [[path, viewHdl's result]] of compileProject), each said in the Console once for its errors; their Design rows
 *  marked (web/js/design.js), their errors Check Syntax's. A blackbox's C model is not a module (#2854): not one.
 *  sources: the project's C sources, { path: text }. */
export function noteFailedC(failed, sources = {}) {
  const models = blackboxModels(cState.hls);
  // (a blackbox no C source declares: a warning of its description, Check Syntax's, #3022)
  cState.bbUndeclared = undeclaredBlackboxes(cState.hls, sources);
  cState.cFailed = {};
  for (const [f, r] of failed) if (r?.errors?.length && !models.has(f)) cState.cFailed[f] = { module: r.module || null, diagnostics: r.diagnostics || [] };
  const said = (cState.cFailedSaid ||= new Map());
  for (const f of [...said.keys()]) if (!cState.cFailed[f]) said.delete(f);
  for (const [f, c] of Object.entries(cState.cFailed)) {
    const key = c.diagnostics.map((d) => `${d.file}:${d.line}:${d.message}`).join('\n');
    if (said.get(f) === key) continue;
    said.set(f, key);
    log(`The HDL of ${f} cannot be made${c.module ? ` (its module ${c.module} is not in the design)` : ''}:`, 'err', { diag: false });
    for (const d of c.diagnostics) log(`ERROR:SilinxC - "${d.file}" Line ${d.line}: ${d.message}`, 'err', { diag: false });   // (the Errors tab: Check Syntax's)
  }
}
/** The errors of the C sources whose HDL cannot be made, and the blackboxes no C source declares (#3022), as Check
 *  Syntax's diagnostics. */
export const failedCDiags = () => [...Object.values(cState.cFailed || {}).flatMap((c) => c.diagnostics), ...(cState.bbUndeclared || [])].map((d) => ({ ...d, tool: 'SilinxC' }));

// ------------------------------------------------------------------ C simulation and C/RTL co-simulation (#1528)
const text = async (path) => { const d = findDoc(`file:${path}`); if (d?.editor) return d.editor.getValue(); return (await import('./api.js')).api.readFile(S.project.name, path); };
const hdlLang = () => hdlLanguageOf(S.project);
/** The test bench's files (#1897): the project's files its strings name (core/c-interp-lib.js), read from the project
 *  only, the C simulation's in-memory files (in the browser edition too). */
async function tbFiles(src) {
  const { testBenchFiles } = await import('/core/c-interp-lib.js');
  const paths = testBenchFiles(src, filesState.diskTree || filesState.fileTree || []);
  return Object.fromEntries(await Promise.all(paths.map(async (p) => [p, await text(p)])));
}

/** C Simulation: the C source's main() run (core/c-interp.js), its output in the Console. */
async function runCSimulation(path) {
  const { simulateC } = await import('/core/c-interp.js');
  const R = startRun({ process: 'C Simulation', source: 'sim', of: ` of ${path}` });   // (its lines its own, #4749)
  showConsolePage('console');
  showCommandLines('sim');   // (in the Edit task too, #2262)
  const src = await text(path);
  const r = simulateC(src, { file: path, files: await tbFiles(src), ...(cState.hls || {}) });
  if (r.output) for (const l of r.output.replace(/\n$/, '').split('\n')) R.log(l);
  // (the files it wrote: in memory, the project's left as they are)
  const wrote = Object.keys(r.files || {});
  if (wrote.length) R.log(`${wrote.length} file(s) written by the test bench, in memory (not saved to the project): ${wrote.slice(0, 5).join(', ')}${wrote.length > 5 ? ', …' : ''}`);
  if (!r.ok) {
    const why = r.error ? `line ${r.error.line}: ${r.error.message}` : r.diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join('; ');
    R.log(`ERROR:SilinxC - "${path}" ${why}`, 'err');
    R.log('\nProcess "C Simulation" failed', 'err', { diag: false });
    return false;
  }
  R.log(`main() returned ${r.exitCode}; ${r.calls.length} call(s) of '${r.top || '?'}'.`);
  R.log('\nProcess "C Simulation" completed successfully', 'ok');
  return true;
}

/** C/RTL Co-simulation: the test bench's calls of the top function replayed on its HDL (core/c-cosim.js), compared. */
async function runCosimulation(path) {
  const { cosimulate } = await import('/core/c-cosim.js');
  const lang = hdlLang();
  const R = startRun({ process: 'C/RTL Co-simulation', source: 'sim', of: ` of ${path} (${lang === 'vhdl' ? 'VHDL' : 'Verilog'})` });   // (its lines its own, #4749)
  showConsolePage('console');
  showCommandLines('sim');
  const { options, refusal } = hlsAt(path);
  if (refusal) { R.log(`ERROR:SilinxC - ${refusal}`, 'err'); R.log('\nProcess "C/RTL Co-simulation" failed', 'err', { diag: false }); return false; }
  const src = await text(path);
  const r = cosimulate(src, { file: path, lang, files: await tbFiles(src), ...options, ...(cState.hls || {}) });
  for (const e of r.errors) R.log(`ERROR:SilinxC - "${path}" ${e}`, 'err');
  if (!r.ok || r.errors.length) { R.log('\nProcess "C/RTL Co-simulation" failed', 'err', { diag: false }); return false; }
  R.log(`C simulation: ${r.calls} call(s) of '${r.gen.top}' replayed on its ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}.`);
  if (r.latency) R.log(`Latency: ${r.latency.min} to ${r.latency.max} cycles (average ${r.latency.avg.toFixed(1)}).`);
  for (const m of r.mismatches.slice(0, 20)) R.log(`ERROR:SilinxC - call ${m.call ?? '-'}, ${m.port}: the C gives ${m.expected}, the HDL ${m.got ?? 'X'}`, 'err');
  if (r.mismatches.length > 20) R.log(`… ${r.mismatches.length - 20} more mismatch(es)`, 'err');
  if (!r.pass) { R.log(`\nC/RTL co-simulation FAIL: ${r.mismatches.length} mismatch(es)`, 'err'); R.log('\nProcess "C/RTL Co-simulation" failed', 'err', { diag: false }); return false; }
  R.log(`\nC/RTL co-simulation PASS: ${r.calls} call(s), the same results`, 'ok');
  R.log('\nProcess "C/RTL Co-simulation" completed successfully', 'ok');
  return true;
}

/** What Silinx HLS schedules the C source `path` for, its device's (#11292: the one whose folder it is in, core/bench-devices.js;
 *  the project's when it is alone): `options` { clock (#1924: the period, in ns, of its board's oscillator, else 20 ns),
 *  family (#2080: its delays, core/c-timing.js, else the Artix-7's), mults (#2125: the multiplier blocks a cycle may take), luts
 *  (#2249), room (#2454: its registers and block RAMs); no device: no limit }, clockFrom (#8150: where the clock comes from)
 *  and refusal: why its device is not known (a Library source of devices that differ), or null. (core/c-report.js, #2674) */
export function hlsAt(path) {
  const { project, refusal } = projectAt(path);
  const board = S.devices?.boards?.find((x) => x.id === project?.board), d = project?.device, part = partOf(d);
  return { options: { clock: hlsClockOf(board), family: hlsFamilyOf(d), mults: hlsMultsOf(d, part), luts: hlsLutsOf(d, part), room: hlsRoomOf(d, part) }, clockFrom: hlsClockSource(board), refusal };
}
/** Whether a line of the report is a sentence of Silinx's own, in the interface's language: why local arrays of vectors are not
 *  whole (#2454, core/c-room.js); the report's others stay as they are. */
export const cReportOwn = (line) => line.startsWith('Local arrays of vectors: ');

/** View C Synthesis Report (#1531): what the C was made into (core/c-hdl.js's report): the module, its ports, its
 *  states and registers, its memories, each loop's pragmas, II and cycles. */
async function runCReport(path) {
  const { cToHdl } = await import('/core/c-hdl.js');
  const lang = hdlLang();
  const R = startRun({ process: 'View C Synthesis Report', source: 'impl', of: ` of ${path}` });   // (its lines its own, #4749)
  showConsolePage('console');
  showCommandLines('impl');
  const { options, clockFrom, refusal } = hlsAt(path);
  if (refusal) { R.log(`ERROR:SilinxC - ${refusal}`, 'err'); R.log('\nProcess "View C Synthesis Report" failed', 'err', { diag: false }); return false; }
  const r = cToHdl(await text(path), { file: path, lang, ...options, ...(cState.hls || {}) });
  for (const d of r.diagnostics) R.log(`${d.severity === 'error' ? 'ERROR' : 'WARNING'}:SilinxC - "${path}" line ${d.line}: ${d.message}`, d.severity === 'error' ? 'err' : 'warn');
  if (!r.ok) { R.log('\nProcess "View C Synthesis Report" failed', 'err', { diag: false }); return false; }
  // (its lines and its warnings: core/c-report.js, #2674)
  const { lines, warnings } = cReportLines(r, { path, lang, clock: options.clock, clockFrom });
  for (const l of lines) R.log(l, '', cReportOwn(l) ? { draw: appText } : {});
  for (const w of warnings) R.log(w, 'warn');
  R.log('\nProcess "View C Synthesis Report" completed successfully', 'ok');
  return true;
}

/** The processes of a C module (#1531): the Processes panel's group, in both views. */
export function cProcesses(path) {
  return [{ id: 'c-hls', label: 'C Synthesis (HLS)', ico: 'procGroup', children: [
    { id: 'c-open', label: 'View/Edit C Source', ico: 'template', run: () => openFile(path) },
    { id: 'c-sim', label: 'C Simulation', ico: 'wave', run: () => runCSimulation(path) },
    { id: 'c-cosim', label: 'C/RTL Co-simulation', ico: 'wave', run: () => runCosimulation(path) },
    { id: 'c-report', label: 'View C Synthesis Report', ico: 'summary', run: () => runCReport(path) },
    { id: 'c-hdl', label: 'View Generated HDL', ico: 'process', run: () => openCHdl(path) },
    ...(cSequential(path) ? [{ id: 'c-asm', label: 'View State Machine (ASM)', ico: 'asm', run: () => openCAsm(path) }] : []),
  ] }];
}

/** The C editor's buttons: C Simulation, C/RTL Co-simulation. */
export function cRunButtons(path) {
  const b = (label, title, fn) => h('button', { class: 'btn', style: { minWidth: '0' }, title, onclick: () => fn(path) }, h('span', { class: 'ico-inline', html: icons.wave }), ` ${label}`);
  return [b('C Simulation', "Run the test bench, main()", runCSimulation), b('C/RTL Co-simulation', "Replay main()'s calls of the top function on its HDL and compare", runCosimulation)];
}
