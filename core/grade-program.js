// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading of a microcontroller's program (#7894, core/grade-program-format.js): a submission's program found on
// its bench (its one device on the exercise's board), its languages and drawings checked against the exercise, built
// from its sources by Silinx's own compilers as its Build does (a .hex of the submission is never read), then run for
// each `run` test on a bench of the grader's own: the board alone, its header pins and its USB serial port the grader's,
// so what the student wired around it does not count. The run is Simulate Bench's (core/bench-run.js: deterministic).
// Its verdicts are the present ones: a Compile Error (its compiler's messages), an Interface Error (another board, a
// language or a drawing not allowed), a Wrong Answer (the time, the pin or the serial port, expected and obtained), a
// Runtime Error (an error of the run). Isomorphic.
import { mcuBoard, newSystem } from './bench-doc.js';
import { addNode } from './bench-edit.js';
import { relInNode, listedDrawings, sourceLang, LANG_NAMES, VIEW_RE } from './bench-layout.js';
import { nodeAssembly, nodeSketch, assembleNode } from './avr-compile.js';
import { buildNodeSketch } from './avr-sketch-build.js';
import { pinClashes, uncalledLine, uncalledUnits, unitSources, unitsOf } from './device-units.js';
import { listedCode } from './listed-code.js';
import { firmwareMemory, withMemory } from './mcu-memory.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, bytesText } from './bench-run.js';
import { emulationBoards, withBoards, watchBoards } from './bench-emu.js';
import { stimulusSteps, runSteps } from './bench-stimulus.js';
import { pinLevelNow, nsText } from './bench-expect.js';
import { drawingKind } from './grade-design.js';
import { benchMcus, PROGRAM_LANGUAGES, PROGRAM_DRAWINGS, baudOf, boardPin, entryNs, textPattern } from './grade-program-format.js';

const SLICE_MS = 50;   // (the run's slices of the engine's time: the page breathes and the time limit is seen between them)
const FIRMWARE = 'program.hex';
const said = (lines, kind) => lines.filter(l => l.startsWith(`${kind}: `)).map(l => l.slice(kind.length + 2));

/** The submission's device on the exercise's board: { node } (its bench's) or { verdict, messages }. */
export function submissionDevice(ex, files) {
  const b = mcuBoard(ex.program.board), { mcus, error } = benchMcus(files);
  if (error) return { verdict: 'CE', messages: [error] };
  const mine = mcus.filter(n => n.board === b.id);
  if (mine.length === 1) return { node: mine[0] };
  if (mine.length) return { verdict: 'IE', messages: [`the submission has ${mine.length} devices on an ${b.name} (${mine.map(n => n.id).join(', ')}): this exercise grades one`] };
  return { verdict: 'IE', messages: [mcus.length ? `the submission's device is ${mcus.map(n => `${n.id}, on the ${mcuBoard(n.board).name}`).join('; ')}: this exercise is for the ${b.name}` : `the submission has no ${b.name} on its bench`] };
}

// the drawings of the device's program, those in its folder and those it lists: their kinds and the files made of them
function drawingsOf(node, files) {
  const paths = [...files.keys()];
  const own = [...paths.filter(p => VIEW_RE.test(p) && relInNode(p, node.id) != null && !/^build\//.test(relInNode(p, node.id))), ...listedDrawings(node, paths).drawings];
  const made = new Set();
  for (const p of own) { try { const f = JSON.parse(files.get(p))?.generatedFile; if (f) made.add(f); } catch { /* its build says it */ } }
  return { kinds: [...new Set(own.map(drawingKind))], made };
}

/** The languages of `sources` the exercise does not allow (a sketch's .ino: C or C++). */
const refusedLanguages = (sources, allowed) => [...new Set(sources.map(p => (/\.ino$/i.test(p) && allowed.includes('c') ? null : /\.S$/.test(p) ? 'asm' : /\.h$/i.test(p) ? null : sourceLang(p)))
  .filter(l => l && !allowed.includes(l)))];

/**
 * A submission's program made ready for its tests, as prepareDesign's a design: { verdict: null | 'CE' | 'IE' | 'GE',
 * messages, warnings, sources: [], program: { node, hex } }. `avrGcc()`: Silinx's avr-gcc (createAvrGcc's), asked for by
 * a sketch alone; when it cannot be had, a Grading Error, not the submission's.
 */
export async function prepareProgram(ex, submission, { avrGcc = null } = {}) {
  const res = { verdict: null, messages: [], warnings: [], sources: [], program: null };
  const fail = (verdict, messages) => Object.assign(res, { verdict, messages });
  const files = submission.files instanceof Map ? submission.files : new Map(Object.entries(submission.files || {}));
  const dev = submissionDevice(ex, files);
  if (dev.verdict) return fail(dev.verdict, dev.messages);
  const { node } = dev, paths = [...files.keys()];
  const read = async (f) => { if (!files.has(f)) throw new Error(`no file ${f}`); return files.get(f); };
  const asm = nodeAssembly(node, paths), sketch = asm ? null : nodeSketch(node, paths);
  if (sketch?.error) return fail('CE', [sketch.error]);
  const drawn = drawingsOf(node, files), allow = ex.allow || {};
  const refused = [...refusedLanguages((asm ? [asm.main] : sketch.sources).filter(p => !drawn.made.has(p)), allow.languages || PROGRAM_LANGUAGES).map(l => `${LANG_NAMES[l]} is not allowed in this exercise`),
    ...drawn.kinds.filter(k => !(allow.drawings || PROGRAM_DRAWINGS).includes(k)).map(k => `a drawing of kind '${k}' is not allowed in this exercise`)];
  if (refused.length) return fail('IE', refused);
  let r;
  if (asm) {
    r = assembleNode(node, asm, await read(asm.main));
    if (r.ok) r = withMemory(r, firmwareMemory(node, { flash: r.size, assembly: true }));
  } else {
    const listed = await listedCode(node, paths, read, submission.project?.preferredLanguage ?? null);
    res.warnings.push(...said(listed.lines, 'WARNING'));
    if (listed.errors.length) return fail('CE', said(listed.errors, 'ERROR'));
    // (a drawing's unit its program does not call, a pin two of them take: its Build's)
    const units = Object.fromEntries(unitSources(paths, node.id).map(f => [f, files.get(f)]));
    res.warnings.push(...uncalledUnits(units).map(u => uncalledLine(u, node.id)), ...pinClashes(node.id, unitsOf(units)));
    let gcc;
    try { gcc = await avrGcc?.(); } catch (e) { return fail('GE', [`the program could not be built here: ${e.message}`]); }
    if (!gcc) return fail('GE', ['the program could not be built here: no compiler for a sketch']);
    r = await buildNodeSketch(gcc, node, { ...sketch, extra: listed.units }, read);
  }
  res.warnings.push(...said(r.lines, 'WARNING'));
  if (!r.ok) { const errs = said(r.lines, 'ERROR'); return fail('CE', errs.length ? errs : [r.error]); }
  res.program = { node: node.id, hex: r.hex };
  return res;
}

// the grader's bench: the board alone, under the submission's device's name, its serial port at the exercise's baud
async function graderBench(ex, { node: id, hex }) {
  const made = addNode(newSystem('grade'), { kind: 'mcu', id, board: ex.program.board });
  if (made.error) throw new Error(made.error);
  const system = { ...made.system, nodes: made.system.nodes.map(n => ({ ...n, firmware: FIRMWARE, interfaces: n.interfaces.map(f => (f.kind === 'uart' ? { ...f, baud: baudOf(ex.program) } : f)) })) };
  const inputs = await systemInputs(system, { firmware: async () => hex });
  if (inputs.error) throw new Error(inputs.error);
  await loadEngines(inputs.system);
  const boards = emulationBoards(inputs.system, inputs), run = systemFromInputs(inputs.system, withBoards(inputs, boards));
  if (run.error) throw new Error(run.error);
  watchBoards(run.sim, boards);
  return { run, boards, terminal: `${id}.usb` };
}

const breath = () => new Promise(resolve => { setTimeout(resolve, 0); });
// the run to `until` (ps), its steps on the way, in slices: false when the test's time limit (`deadline`) passed first
async function advance(run, steps, until, deadline) {
  for (;;) {
    await runSteps(run, steps, until, { deadline: performance.now() + SLICE_MS });
    if (run.sim.finished || (run.sim.now >= until && !(steps[0]?.t <= until))) return true;
    if (performance.now() > deadline) return false;
    await breath();
  }
}

const levelText = v => (v == null ? 'z' : String(v));
const textOf = term => new TextDecoder().decode(new Uint8Array(term.received.filter(b => !b.error).map(b => b.byte)));
// the last of what the serial port sent, as a terminal shows it
const sentText = term => (term.received.length ? `it has sent ${term.received.length > 60 ? '…' : ''}${JSON.stringify(bytesText(term.received.slice(-60)))}` : 'it has sent nothing');

// an expectation `e` checked now, at `ns`: null as expected, else { message, detail }
function difference({ run, terminal }, board, node, e, ns) {
  const at = nsText(ns), time = ns / 1e6;
  if (e.text !== undefined) {
    const term = run.terminals.get(terminal), got = textOf(term);
    return textPattern(e.text).test(got) ? null : { message: `at ${at}: the serial port has not sent ${/^\/.+\/[a-z]*$/s.test(e.text) ? `anything like ${e.text}` : JSON.stringify(e.text)} (${sentText(term)})`, detail: { time, signal: 'serial', expected: e.text, obtained: got } };
  }
  const pin = boardPin(board, e.pin), want = levelText(e.value), got = levelText(pinLevelNow(run.sim, node, pin));
  return got === want ? null : { message: `at ${at}: ${pin} is ${got}, expected ${want}`, detail: { time, signal: pin, expected: want, obtained: got } };
}

/** A run test on the submission's program (prepareProgram's): { verdict, messages, detail? }; the run's warnings said
 *  after its verdict's reason. `seconds`: the test's time limit. */
export async function runProgram(ex, test, prep, { seconds }) {
  if (test.warnings === false && prep.warnings.length) return { verdict: 'CE', messages: ['this exercise allows no warning', ...prep.warnings].slice(0, 6) };
  const deadline = performance.now() + seconds * 1000, end = test.ms * 1e6;
  const bench = await graderBench(ex, prep.program), { run, boards, terminal } = bench, id = prep.program.node;
  try {
    const at = e => entryNs(e) ?? 0;
    const steps = stimulusSteps({
      controls: (test.controls || []).map(e => ({ node: id, control: boardPin(ex.program.board, e.control), ...(e.on !== undefined ? { on: e.on } : { value: e.value }), at_ns: at(e) })),
      type: (test.type || []).map(e => ({ terminal, text: e.text, at_ns: at(e) })),
    }, { boards, terminals: [...run.terminals.keys()], nodes: run.sim.nodes, end: end * 1e3 });
    const expects = test.expect.map(e => ({ e, ns: entryNs(e) ?? end })).sort((a, b) => a.ns - b.ns);
    let wrong = null;
    for (const { e, ns } of expects) {
      if (!await advance(run, steps, ns * 1e3, deadline)) return { verdict: 'TLE', messages: [`the test took more than ${seconds} s`] };
      if (run.sim.finished) break;
      wrong = difference(bench, ex.program.board, id, e, ns);
      if (wrong) break;
    }
    const errors = run.sim.messages('error');
    if (errors.length) return { verdict: 'RE', messages: errors.slice(0, 3) };
    if (run.sim.finished) return { verdict: 'RE', messages: [`the program stopped at ${nsText(run.sim.now / 1e3)} (${run.sim.finished.why})`] };
    const warnings = [...new Set(run.sim.messages('warning'))].slice(0, 3).map(w => `WARNING: ${w}`);
    return wrong ? { verdict: 'WA', messages: [wrong.message, ...warnings], detail: wrong.detail } : { verdict: 'AC', messages: warnings };
  } finally { disposeSystem(run); }
}
