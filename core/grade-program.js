// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading of a microcontroller's program (#7894, core/grade-program-format.js): a submission's program found on
// its bench (its one device on the exercise's board), its languages and drawings checked against the exercise, built
// from its sources by Silinx's own compilers as its Build does (a .hex of the submission is never read), then run for
// each `run` test on a bench of the grader's own: the board alone, its header pins and its USB serial port the grader's,
// so what the student wired around it does not count. The run is Simulate Bench's (core/bench-run.js: deterministic).
// Its verdicts are the present ones: a Compile Error (its compiler's messages), an Interface Error (another board, a
// language or a drawing not allowed), a Wrong Answer (the time, the pin or the serial port, expected and obtained), a
// Runtime Error (an error of the run). A run test's expected levels are filled from the teacher's own program the same
// way (programExpected). Isomorphic.
import { mcuBoard, newSystem } from './bench-doc.js';
import { addNode } from './bench-edit.js';
import { baseLang, relInNode, listedDrawings, sourceLang, LANG_NAMES, VIEW_RE } from './bench-layout.js';
import { nodeSketch } from './avr-compile.js';
import { compileProgram, nodeProgramOf } from './device-program-build.js';
import { drawingC, isCodeFile, nodeCodeOpts } from './drawing-code.js';
import { listedCode } from './listed-code.js';
import { isNodeFile } from './micropython-files.js';
import { buildPythonNode, isPythonNode } from './python-build.js';
import { checkPython } from './py-check.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, bytesText } from './bench-run.js';
import { emulationBoards, withBoards, watchBoards } from './bench-emu.js';
import { stimulusSteps, runSteps } from './bench-stimulus.js';
import { pinLevelNow, nsText } from './bench-expect.js';
import { drawingKind } from './grade-design.js';
import { benchMcus, boardLanguages, PROGRAM_DRAWINGS, baudOf, boardPin, entryNs, runProblems, textPattern, usbUart } from './grade-program-format.js';

const SLICE_MS = 50;   // (the run's slices of the engine's time: the page breathes and the time limit is seen between them)
const FIRMWARE = 'program.hex';
const said = (lines, kind) => lines.filter(l => l.startsWith(`${kind}: `)).map(l => l.slice(kind.length + 2));

/** The submission's device on the exercise's board: { node } (its bench's) or { verdict, messages }. */
function submissionDevice(ex, files) {
  const b = mcuBoard(ex.program.board), { mcus, error } = benchMcus(files);
  if (error) return { verdict: 'CE', messages: [error] };
  const mine = mcus.filter(n => n.board === b.id);
  if (mine.length === 1) return { node: mine[0] };
  if (mine.length) return { verdict: 'IE', messages: [`the submission has ${mine.length} devices on the ${b.name} (${mine.map(n => n.id).join(', ')}): this exercise grades one`] };
  return { verdict: 'IE', messages: [mcus.length ? `the submission's device is ${mcus.map(n => `${n.id}, on the ${mcuBoard(n.board).name}`).join('; ')}: this exercise is for the ${b.name}` : `the submission has no ${b.name} on its bench`] };
}

// the drawings of the device's program: those in its folder and those it lists
const drawingsOf = (node, paths) => ({ own: paths.filter(p => VIEW_RE.test(p) && relInNode(p, node.id) != null && !/^build\//.test(relInNode(p, node.id))), listed: listedDrawings(node, paths).drawings });

/**
 * The code of the device's own drawings made again from them, in `files` (the grader's copy), in place of the
 * submission's: { made (its paths), errors, warnings }. A drawing whose code the submission has not is not its program's.
 * A file a drawing names as its code that is not the one made of it stays what it is: a source of the submission's.
 */
function redraw(node, drawings, files, lang) {
  const made = new Set(), errors = [], warnings = [];
  for (const p of drawings) {
    let link = null;
    try { link = JSON.parse(files.get(p))?.generatedFile ?? null; } catch { /* drawingC says it */ }
    // (an Arduino's drawing in C or in C++, as its file is)
    const own = lang === 'cpp' && /\.c$/i.test(link ?? '') ? 'c' : lang === 'c' && /\.cpp$/i.test(link ?? '') && boardLanguages(node.board).includes('cpp') ? 'cpp' : lang;
    const r = drawingC(p, files.get(p), { lang: own, ...nodeCodeOpts(node) });
    if (!(isCodeFile(link) && files.has(link)) && !(r.target && files.has(r.target))) continue;
    if (r.errors.length) { errors.push(...r.errors); continue; }
    warnings.push(...r.warnings);
    files.set(r.target, r.text);
    made.add(r.target);
  }
  return { made, errors, warnings };
}

/** The languages of `sources` the exercise does not allow (a sketch's .ino: C or C++). */
const refusedLanguages = (sources, allowed) => [...new Set(sources.map(p => (/\.ino$/i.test(p) && allowed.includes('c') ? null : /\.S$/.test(p) ? 'asm' : /\.h$/i.test(p) ? null : sourceLang(p)))
  .filter(l => l && !allowed.includes(l)))];

// what the grader lacks (a compiler, MicroPython, a firmware): a Grading Error, never the submission's
const lacking = message => Object.assign(new Error(message), { lacking: true });
const givenTools = tools => Object.fromEntries(['avrGcc', 'msp430Gcc', 'xc16', 'clang'].map(k => [k, async (...a) => {
  if (!tools[k]) throw lacking('no compiler for it');
  try { return await tools[k](...a); } catch (e) { throw lacking(e.message); }
}]));

// a Python program checked by MicroPython's compiler, its files as its board has them: { r (its build), program }
async function pythonProgram(node, files, preferred) {
  const { id } = node, paths = [...files.keys()], read = async f => files.get(f);
  const set = node.firmware && /\.py$/i.test(node.firmware) && relInNode(node.firmware, id) != null && files.has(node.firmware);
  const main = set ? node.firmware : `${id}/main.py`;
  if (!files.has(main)) return { r: { ok: false, lines: [`ERROR: ${id}: no main.py in its folder ${id}/`] } };
  const r = await buildPythonNode({ ...node, firmware: main }, paths, read, async (text, file) => {
    const d = await checkPython(text, file);
    if (!d) throw lacking('MicroPython\'s compiler cannot be loaded');
    return d;
  }, preferred);
  if (!r.ok) return { r };
  const own = new Map(paths.filter(p => p === main || (relInNode(p, id) != null && isNodeFile(relInNode(p, id)))).map(p => [p, files.get(p)]));
  for (const u of (await listedCode(node, paths, read, preferred)).units) own.set(`${id}/${u.file}`, u.text);
  return { r, program: { node: id, python: true, firmware: main, files: own } };
}

/**
 * A submission's program made ready for its tests, as prepareDesign's a design: { verdict: null | 'CE' | 'IE' | 'GE',
 * messages, warnings, sources: [], program: { node, python, firmware (its file), files (its texts by path) } }. Its
 * drawings' code is made again from them. `tools`: the compilers (core/device-program-build.js compileProgram's), each
 * asked for by a program that needs it alone; when one cannot be had, a Grading Error, not the submission's.
 */
export async function prepareProgram(ex, submission, { tools = {} } = {}) {
  const res = { verdict: null, messages: [], warnings: [], sources: [], program: null };
  const fail = (verdict, messages) => Object.assign(res, { verdict, messages });
  const files = new Map(submission.files instanceof Map ? submission.files : Object.entries(submission.files || {}));
  const dev = submissionDevice(ex, files);
  if (dev.verdict) return fail(dev.verdict, dev.messages);
  const { node } = dev, { id } = node, python = isPythonNode(node), preferred = submission.project?.preferredLanguage ?? null;
  if (node.runtime === 'circuitpython') return fail('IE', ['the submission\'s program is CircuitPython\'s: this exercise grades MicroPython']);
  const allow = ex.allow || {}, drawn = drawingsOf(node, [...files.keys()]);
  const kinds = [...new Set([...drawn.own, ...drawn.listed].map(drawingKind))].filter(k => !(allow.drawings || PROGRAM_DRAWINGS).includes(k));
  if (kinds.length) return fail('IE', kinds.map(k => `a drawing of kind '${k}' is not allowed in this exercise`));
  const again = redraw(node, drawn.own, files, python ? 'micropython' : baseLang(node, preferred));
  res.warnings.push(...again.warnings);
  const paths = [...files.keys()], p = nodeProgramOf(node, paths);
  if (!p || p.error) return fail('CE', [p?.error ?? nodeSketch(node, paths).error ?? `${id}: no program in its folder ${id}/`]);
  const sources = python ? paths.filter(f => /\.py$/i.test(f) && relInNode(f, id) != null) : p.kind.endsWith('-asm') ? [p.prog.main] : p.prog.sources;
  const refused = refusedLanguages(sources.filter(f => !again.made.has(f)), allow.languages || boardLanguages(node.board));
  if (refused.length) return fail('IE', refused.map(l => `${LANG_NAMES[l]} is not allowed in this exercise`));
  if (again.errors.length) return fail('CE', again.errors);
  // (its build's lines: its warnings, a drawing's unit its program does not call among them, and its errors)
  const lines = [];
  let r, program = null;
  try {
    if (python) ({ r, program } = await pythonProgram(node, files, preferred));
    else {
      const read = async (f) => { if (!files.has(f)) throw new Error(`no file ${f}`); return files.get(f); };
      r = await compileProgram(p.kind, p.prog, { node, files: paths, read, log: l => lines.push(l), signal: null, preferred, tools: givenTools(tools) });
      if (r.ok) program = { node: id, python: false, firmware: FIRMWARE, files: new Map([[FIRMWARE, r.hex]]) };
    }
  } catch (e) {
    if (e.lacking) return fail('GE', [`the program could not be built here: ${e.message}`]);
    const errs = said(lines, 'ERROR');
    if (!errs.length) throw e;
    r = { ok: false, lines: [] };
  }
  lines.push(...r.lines);
  res.warnings.push(...lines.filter(l => l.startsWith('WARNING: ') || / calls neither \w+_init\(\) nor /.test(l)).map(l => l.replace(/^WARNING: /, '')));
  if (!r.ok) { const errs = said(lines, 'ERROR'); return fail('CE', errs.length ? errs : [r.error]); }
  res.program = program;
  return res;
}

// the grader's bench: the board alone, under the submission's device's name, its serial port at the exercise's baud
async function graderBench(ex, { node: id, python, firmware, files }) {
  const made = addNode(newSystem('grade'), { kind: 'mcu', id, board: ex.program.board });
  if (made.error) throw new Error(made.error);
  // (the board as it is placed, its network with it, but of its UARTs its USB serial port's alone: another one's RX,
  // which nothing drives, would be held at 1, a pin of the program's)
  const serial = usbUart(ex.program.board)?.uart;
  const system = { ...made.system, nodes: made.system.nodes.map(n => ({ ...n, firmware, ...(!python && mcuBoard(n.board).langs.includes('micropython') ? { lang: 'c' } : {}), interfaces: n.interfaces.filter(f => f.kind !== 'uart' || f.name === serial).map(f => (f.kind === 'uart' ? { ...f, baud: baudOf(ex.program) } : f)) })) };
  const inputs = await systemInputs(system, { firmware: async f => files.get(f), ...(python ? { nodeFiles: async () => [...files.keys()] } : {}) });
  if (inputs.error) throw new Error(inputs.error);
  try { await loadEngines(inputs.system); } catch (e) { throw lacking(e.message); }
  const boards = emulationBoards(inputs.system, inputs), run = systemFromInputs(inputs.system, withBoards(inputs, boards));
  if (run.error) throw new Error(run.error);
  watchBoards(run.sim, boards);
  return { run, boards, terminal: `${id}.${python ? 'repl' : 'usb'}` };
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

// a pattern tried in place (`matches`' default): where the run is in a process of its own, stopped when its time is over
const inPlace = (re, text) => re.test(text);
const MATCH_MS = 1000;   // (a pattern's least time: a Worker's start is in it)

// an expectation `e` checked now, at `ns`: null as expected, else { message, detail }, or { late } when its pattern was
// still being tried at the test's `deadline` (`matches`, #9764)
async function difference({ run, terminal }, board, node, e, ns, { matches = inPlace, deadline }) {
  const at = nsText(ns), time = ns / 1e6;
  if (e.text !== undefined) {
    const term = run.terminals.get(terminal), got = textOf(term);
    const pattern = textPattern(e.text);
    const met = pattern.re ? await matches(pattern.re, got, Math.max(MATCH_MS, deadline - performance.now())) : pattern.test(got);
    if (met === null) return { late: true };
    return met ? null : { message: `at ${at}: the serial port has not sent ${/^\/.+\/[a-z]*$/s.test(e.text) ? `anything like ${e.text}` : JSON.stringify(e.text)} (${sentText(term)})`, detail: { time, signal: 'serial', expected: e.text, obtained: got } };
  }
  const pin = boardPin(board, e.pin), want = levelText(e.value), got = levelText(pinLevelNow(run.sim, node, pin));
  return got === want ? null : { message: `at ${at}: ${pin} is ${got}, expected ${want}`, detail: { time, signal: pin, expected: want, obtained: got } };
}

// the run test's run on the grader's bench: its controls and texts at their times, `look(bench, e, ns, deadline)` at each
// expectation's, in time's order, until it gives something ({ late }: the test's time is over): { refused: a result } (not run to its end), or { warnings }
async function runTest(ex, test, prep, { seconds }, look) {
  const deadline = performance.now() + seconds * 1000, end = test.ms * 1e6;
  const late = { refused: { verdict: 'TLE', messages: [`the test took more than ${seconds} s`] } };
  let bench;
  try { bench = await graderBench(ex, prep.program); } catch (e) {
    if (!e.lacking) throw e;
    return { refused: { verdict: 'GE', messages: [`the program could not be run here: ${e.message}`] } };
  }
  const { run, boards, terminal } = bench, id = prep.program.node;
  try {
    const at = e => entryNs(e) ?? 0;
    const steps = stimulusSteps({
      controls: (test.controls || []).map(e => ({ node: id, control: boardPin(ex.program.board, e.control), ...(e.on !== undefined ? { on: e.on } : { value: e.value }), at_ns: at(e) })),
      type: (test.type || []).map(e => ({ terminal, text: e.text, at_ns: at(e) })),
    }, { boards, terminals: [...run.terminals.keys()], nodes: run.sim.nodes, end: end * 1e3 });
    const expects = test.expect.map(e => ({ e, ns: entryNs(e) ?? end })).sort((a, b) => a.ns - b.ns);
    for (const { e, ns } of expects) {
      if (!await advance(run, steps, ns * 1e3, deadline)) return late;
      if (run.sim.finished) break;
      const seen = await look(bench, e, ns, deadline);
      if (seen?.late) return late;
      if (seen) break;
    }
    const errors = run.sim.messages('error');
    if (errors.length) return { refused: { verdict: 'RE', messages: errors.slice(0, 3) } };
    if (run.sim.finished) return { refused: { verdict: 'RE', messages: [`the program stopped at ${nsText(run.sim.now / 1e3)} (${run.sim.finished.why})`] } };
    return { warnings: [...new Set(run.sim.messages('warning'))].slice(0, 3).map(w => `WARNING: ${w}`) };
  } finally { disposeSystem(run); }
}

/** A run test on the submission's program (prepareProgram's): { verdict, messages, detail? }; the run's warnings said
 *  after its verdict's reason. `seconds`: the test's time limit; `matches(re, text, ms)`: a text's pattern tried for at most
 *  `ms` (true, false, null when its time was over), the page's in a Worker (#9764). */
export async function runProgram(ex, test, prep, { seconds, matches }) {
  if (test.warnings === false && prep.warnings.length) return { verdict: 'CE', messages: ['this exercise allows no warning', ...prep.warnings].slice(0, 6) };
  let wrong = null;
  const r = await runTest(ex, test, prep, { seconds }, async (bench, e, ns, deadline) => { wrong = await difference(bench, ex.program.board, prep.program.node, e, ns, { matches, deadline }); return wrong; });
  if (r.refused) return r.refused;
  return wrong ? { verdict: 'WA', messages: [wrong.message, ...r.warnings], detail: wrong.detail } : { verdict: 'AC', messages: r.warnings };
}

/**
 * A run test's expectations filled from a reference program, the teacher's own (`submission`: their project), as Expected
 * from the Reference fills a vectors test: { expect, pins, unmet, problems }. Each pin's level, left out or written,
 * becomes what the program shows at its time; a text stays as written (a part of what is sent, or a pattern), the ones
 * the program does not send said in `unmet`. problems: nothing filled. `tools`, `seconds`, `matches`: prepareProgram's, runProgram's.
 */
export async function programExpected(ex, test, submission, { tools = {}, seconds, matches }) {
  const fail = problems => ({ expect: null, pins: 0, unmet: [], problems });
  if (test?.kind !== 'run') return fail(['Expected from the Reference fills a run test of a program']);
  const blank = { ...test, expect: Array.isArray(test.expect) ? test.expect.map(e => (e?.pin !== undefined ? { ...e, value: 0 } : e)) : test.expect };
  const bad = runProblems(blank, ex.program, ex.allow);
  if (bad.length) return fail(bad);
  const prep = await prepareProgram(ex, submission, { tools });
  if (prep.verdict) return fail(prep.messages);
  const unmet = [], level = new Map();
  const r = await runTest(ex, blank, prep, { seconds }, async (bench, e, ns, deadline) => {
    if (e.text === undefined) level.set(e, pinLevelNow(bench.run.sim, prep.program.node, boardPin(ex.program.board, e.pin)) ?? 'z');
    else { const d = await difference(bench, ex.program.board, prep.program.node, e, ns, { matches, deadline }); if (d?.late) return d; if (d) unmet.push(d.message); }
    return null;
  });
  if (r.refused) return fail(r.refused.messages);
  return { expect: blank.expect.map(e => (level.has(e) ? { ...e, value: level.get(e) } : e)), pins: level.size, unmet, problems: [] };
}
