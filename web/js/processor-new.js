// Silinx - New Project's processor boards (#5756, roadmap #5753: core/processor-board.js): the Board card's Board Type (FPGA,
// Arduino, PIC24, Raspberry Pi Pico, ESP32: web/js/project-start-step.js), the settings page's board list then that type's boards; a processor board chosen, the FPGA's fields are
// hidden (a Pico's Python firmware shown), the summary says its firmware, and Finish makes a single device project of that board
// alone, its starter firmware opened; or, from one of its type's examples (#5874: core/examples.js PROCESSOR_EXAMPLES), that
// example on the board chosen, its program opened.
import { PROCESSOR_BOARDS, boardType, boardsOfType, isProcessorBoard, processorProject, processorProjectText, processorNodeId, processorNodeOf, starterFiles, processorExampleText } from '/core/processor-board.js';
import { benchFileOf, boardKind, mcuBoard, mcuType, readBenchModel } from '/core/bench-doc.js';
import { RUNTIME_NAMES } from '/core/boards-mcu.js';
import { outsideCompiler } from '/core/device-classes.js';
import { api } from './api.js';
import { app } from './app.js';
import { openFirstDocument } from './view-state.js';
import { h } from './ui.js';
import { appLog } from './console.js';

/** The board list `boardSel` given the processor boards after the FPGA ones (Board Type shows one type's at a time). */
export function addProcessorBoards(boardSel) {
  boardSel.append(...PROCESSOR_BOARDS.map(b => h('option', { value: b.id, 'data-no-i18n': true, 'data-type': mcuType(b) }, b.name)));   // (names: data)
}

/**
 * The processor board's fields of New Project's settings page: { runtimeSel, rows (a Pico's Python firmware, its label and
 * select), sync(fpga, type, example) (the board list the Board Type's boards, `type` the Mode page's: an FPGA's, or a
 * processor's, its first chosen; the FPGA's fields `fpga` hidden while a processor board is chosen, the runtime shown for
 * a Pico that starts from no example),
 * chosen() (the processor board, or null), runtime() (its Python firmware, or 'c': made in C, #9231) }.
 */
export function processorFields(boardSel) {
  const runtimeSel = h('select', {}, ...['micropython', 'circuitpython'].map(r => h('option', { value: r, 'data-no-i18n': true }, RUNTIME_NAMES[r])));
  // (its default the preferences' for a MicroPython board, #7735, #7192: Settings ▸ Device Languages; C, #9231: a board
  // that takes it made in C, no Python firmware to choose, as an Arduino's; MicroPython on the others)
  let inC = false, synced = null;
  import('./device-languages.js').then(m => m.deviceLanguages()).then(l => { inC = l.python === 'c'; runtimeSel.value = inC ? 'micropython' : l.python; if (synced) sync(...synced); }, () => {});
  const label = h('label', {}, 'Python Firmware:');
  const chosen = () => (isProcessorBoard(boardSel.value) ? boardSel.value : null);
  const madeInC = () => inC && !!mcuBoard(chosen())?.langs?.includes('c');
  const sync = (fpga, type, example = false) => {
    synced = [fpga, type, example];
    // (the board list the type's: FPGA its FPGA boards and None Specified, a processor's its boards)
    for (const o of boardSel.options) o.hidden = o.disabled = (o.dataset.type ?? 'fpga') !== type;
    if (boardType(boardSel.value) !== type) {
      boardSel.value = type === 'fpga' ? '' : boardsOfType(type)[0]?.id ?? '';
      boardSel.dispatchEvent(new Event('change'));
    }
    const p = chosen();
    if (p) for (const el of fpga) for (const x of [el, el.previousElementSibling]) if (x && x !== boardSel && x !== boardSel.previousElementSibling) x.style.display = 'none';
    // (an example's Python is its own, #5874)
    for (const x of [label, runtimeSel]) x.style.display = mcuBoard(p)?.runtimes && !example && !madeInC() ? '' : 'none';
  };
  return { runtimeSel, rows: [label, runtimeSel], sync, chosen, runtime: () => (madeInC() ? 'c' : runtimeSel.value) };
}

/** New Project's summary of a processor board's project (from the example `template`, or its starter). */
export function processorSummary(name, board, runtime, template = 'empty') {
  const b = mcuBoard(board), inC = runtime === 'c', start = starterFiles(board, processorNodeId(board), b.runtimes && !inC ? runtime : null, inC ? 'c' : null);
  const example = template && template !== 'empty';
  return 'Project Navigator will create a new project with the following specifications.\n\n'
    + `Project:\n  Project Name: ${name}\n${example ? `  Template:     ${template}\n` : ''}  Start with:   Single device\n\n`
    + `Board:\n  Board:        ${b.name}\n  Processor:    ${b.mcu}`
    + (example ? '' : `\n\nFirmware:\n  ${/\.c$/.test(start.files[0]?.path ?? '') ? `Starter:      ${start.files[0].path} (${start.firmware ? `its Build makes ${start.firmware}` : `Silinx does not build it: ${outsideCompiler(boardKind(b))} does, in MPLAB X, and its .hex is given as the Firmware`})` : `Starter:      ${start.firmware}`}${b.runtimes && !inC ? `\n  Python:       ${RUNTIME_NAMES[runtime]}` : ''}`);
}

// a node's program as the user reads it: a .hex's sketch, C (the PIC24 examples', #7898) or assembly in its node's folder (a
// build's .hex in its build/, #7787), else the firmware itself
const sourceOf = (fw, files) => (/\.hex$/i.test(fw) ? ['.ino', '.c', '.asm'].map(x => fw.replace(/(^|\/)build\/(?=[^/]+$)/, '$1').replace(/\.hex$/i, x)).find(f => files.includes(f)) ?? fw : fw);

// the single device project `name` made from the processor board's example `template` on `board` (one of its type's) and opened,
// its program opened, its line in the console (#5874), its bench over it (#6786)
async function createFromExample(name, board, template) {
  await api.createProject({ name, template });
  const pj = await api.project(name), files = pj.fileTree || [];
  delete pj.fileTree;
  const sys = benchFileOf(files);
  // (loaded on first use, #6477: the start-up's budget)
  const { exampleOnBoard } = await import('/core/processor-example.js');
  const r = exampleOnBoard(pj, { path: sys, text: await api.readFile(name, sys) }, board);
  if (r.error) throw new Error(r.error);
  for (const w of r.writes) await api.writeFile(name, w.path, w.text);
  if (r.writes.length) await api.saveProject(name, r.project);
  const node = processorNodeOf(readBenchModel(r.writes[0]?.text ?? await api.readFile(name, sys), { path: sys, project: name }).system);
  await app.openProject(name);
  if (node?.firmware) await openFirstDocument(sourceOf(node.firmware, files));
  appLog(processorExampleText(name, template, board, node?.firmware), 'info');
  // (its bench over it, #6786: an example's circuit first; not the Explorer 16/32's, its board alone, no Bench row, #6788)
  const [{ firstDocument }, { shieldable }] = await Promise.all([import('/core/first-document.js'), import('/core/processor-shield.js')]);
  const first = shieldable(board) ? firstDocument(files, { top: pj.top }) : null;
  if (first) await openFirstDocument(first);
  return r;
}

/** The single device project `name` of the processor board `board` made (its bench holding its board alone, its starter firmware; or the
 *  example `template`, #5874) and opened, its firmware opened, its line in the console. */
export async function createProcessorProject(name, board, runtime, template = 'empty') {
  if (template && template !== 'empty') return createFromExample(name, board, template);
  const rt = mcuBoard(board).runtimes && runtime !== 'c' ? runtime : null;
  await api.createProject({ name, template: 'empty', start: 'multi' });   // (its bench its board's alone, written below, #7735)
  const pj = await api.project(name);
  delete pj.fileTree;
  // (a C board's language the preferences' default, #7735, #7192: C or C++, where its board takes it)
  const languages = await import('./device-languages.js').then(m => m.deviceLanguages(), () => null);
  const r = processorProject(pj, board, { runtime: rt, languages });
  if (r.error) throw new Error(r.error);
  for (const w of r.writes) await api.writeFile(name, w.path, w.text);
  await api.saveProject(name, r.project);
  await app.openProject(name);
  // (an STM32 board's starter its main.c, its .hex not built yet, #6647)
  const program = r.writes.find(w => /\/main\.c$/.test(w.path))?.path;
  if (program) await openFirstDocument(program);
  else if (r.firmware && !/\.hex$/.test(r.firmware)) await openFirstDocument(r.firmware);
  // (an AVR's starter its .asm, its .hex built in the project's build/, #7787)
  else if (r.firmware) await openFirstDocument(r.writes.find(w => /\.asm$/.test(w.path))?.path ?? r.firmware);
  appLog(processorProjectText(name, board, r.firmware), 'info');
  return r;
}
