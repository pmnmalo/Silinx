// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading (#7894): the part of an exercise (core/grade-format.js) that grades a bench of several devices in place
// of a module or a program. `bench` stands for `top` and `ports`:
//   bench: { circuit: { … } }                       the bench, as its file bench.circ.json has it: its devices, by their
//                                                   names, its cables, terminals and parts. The submission gives each
//                                                   device's program or design; its own wiring does not count
//   bench: { circuit: { … }, wiring: 'graded' }     the submission's bench is run, its wiring with it: the circuit says
//                                                   the devices, and the teacher's wiring stays out of the student's copy
// Its tests are `check` and `run`, a program's (core/grade-program-format.js), each entry saying where:
//   controls: [{ node, control, on | value, at_ms }]   a board's switch or button, a processor's pin, a part of the bench
//                                                      (a stimulus file's words, core/bench-controls.js)
//   type:     [{ terminal, text, at_ms }]              a text typed in a terminal
//   expect:   [{ node, pin, value, at_ms }             a device's pin then: 0, 1 or 'z'
//            | { terminal, text, at_ms }]              what a terminal has received by then
// A terminal: a Terminal of the bench, by its name, or a board's own USB serial port (`uno.usb`; MicroPython's console,
// `esp32.repl`). Isomorphic.
import { MCU_BOARDS, mcuBoard, benchFileOf, readBenchModel, BENCH_PATH } from './bench-doc.js';
import { boardPinLocs, isFpga } from './bench-constraints.js';
import { flattenBench } from './bench-flatten.js';
import { resolveBoard } from './devices.js';
import { psLeds, runsPs } from './grade-zynq.js';
import { boardPin, programLanguages, entriesProblems, isLevel, textPattern } from './grade-program-format.js';

const HDL = ['vhdl', 'verilog'];
/** The devices of a bench (`system`: readBenchModel's): its boards' nodes, its processors' and its FPGAs'. */
export const benchDevices = system => system.nodes.filter(n => mcuBoard(n.board) || isFpga(n));
/** Does the exercise grade the submission's own wiring? */
export const gradesWiring = ex => ex.bench?.wiring === 'graded';
/** An FPGA device's board's pins an expectation names, upper case (LED0, SW3, JA2), each with its package pin. */
export const fpgaPins = node => boardPinLocs(node.board, { io: true });
/** A device's board's name. */
export const deviceBoard = n => mcuBoard(n.board)?.name ?? resolveBoard(n.board)?.board?.name ?? n.board ?? n.chip ?? 'no board';

/** The bench `text` of the file `path` read, its sub-circuits' (in `files`, texts by path) devices its own: { system, circuit } or { error }. */
export function readBench(text, path = BENCH_PATH, files = new Map()) {
  const circuits = Object.fromEntries([...files].filter(([p]) => /\.circ\.json$/i.test(p) && !/^build\//.test(p)));
  const r = readBenchModel(text, { path, circuits });
  return r.error ? { error: `${path}: ${r.error}` } : { system: r.system, circuit: flattenBench(JSON.parse(text), circuits).model };
}
/** The bench of an exercise read: { system, circuit } or { error }. */
export const exerciseBench = bench => readBench(JSON.stringify(bench.circuit));

// why a device cannot be graded, or null
const deviceRefusal = n => (isFpga(n) && n.psFn ? `${n.id}: a function of its program in the PL is not graded`
  : isFpga(n) && !resolveBoard(n.board) ? `${n.id}: a device on no board is not graded (an exercise of its top module, with its "ports", needs no board)` : null);

/** The bench a new exercise of a project grades (`files`: its texts by path): { circuit, devices }, { error }, or null (fewer
 *  than two devices on it, and no Zynq whose processors run, #9996: its program or its top module is graded). */
export function projectBench(files) {
  const path = benchFileOf([...files.keys()]);
  if (!path) return null;
  const r = readBench(files.get(path), path, files);
  if (r.error) return r;
  const devices = benchDevices(r.system), why = devices.map(deviceRefusal).find(Boolean);
  return devices.length < 2 && !devices.some(runsPs) ? null : why ? { error: why } : { circuit: r.circuit, devices };
}

/** What a project with no bench of several devices is told, and its devices as they are said. */
export const NO_BENCH = 'the project has no bench of several devices';
export const devicesText = devices => devices.map(n => `${n.id} (${n.board})`).join(', ');

/** The languages a bench's devices take, and whether one is a processor, an FPGA. */
export function benchLanguages(devices) {
  const cpus = devices.filter(n => !isFpga(n));
  return { languages: [...new Set([...(cpus.length < devices.length ? HDL : []), ...cpus.flatMap(programLanguages), ...(devices.some(runsPs) ? ['c'] : [])])], cpu: cpus.length > 0, fpga: cpus.length < devices.length };
}

/** Why `bench` is none ([] when it can be graded). */
export function benchProblems(bench) {
  const c = bench?.circuit;
  if (!bench || typeof bench !== 'object' || Array.isArray(bench) || !c || typeof c !== 'object' || c.format !== 'silinx-circuit') return ['"bench": { "circuit" }, a bench as its file bench.circ.json has it'];
  const out = [];
  if (bench.wiring !== undefined && bench.wiring !== 'graded' && bench.wiring !== 'given') out.push('"bench.wiring": "given" (the exercise\'s) or "graded" (the submission\'s)');
  const r = exerciseBench(bench);
  if (r.error) return [...out, `"bench.circuit": ${r.error}`];
  const devices = benchDevices(r.system);
  if (!devices.length) out.push('"bench.circuit": it has no device');
  return [...out, ...devices.map(deviceRefusal).filter(Boolean).map(m => `"bench.circuit": ${m}`)];
}

// (a terminal: the node whose one interface is a serial port, on no board)
const isTerminal = n => !n.board && !n.circuit && !n.chip && n.interfaces?.length === 1 && n.interfaces[0].kind === 'uart';
// where an entry is: a device or another node of the bench, a terminal of it or a board's own serial port
const nodeProblem = (e, sys) => (sys.nodes.some(n => n.id === e.node) ? null : `"node": no device '${e.node ?? ''}' on the bench (${sys.nodes.map(n => n.id).join(', ')})`);
const terminalProblem = (e, sys) => {
  const own = sys.nodes.filter(isTerminal).map(n => n.id), usb = /^(\w+)\.(usb|repl)$/.exec(e.terminal ?? '');
  return own.includes(e.terminal) || (usb && MCU_BOARDS.some(b => sys.nodes.some(n => n.id === usb[1] && n.board === b.id))) ? null
    : `"terminal": no terminal '${e.terminal ?? ''}' on the bench (${[...own, ...sys.nodes.filter(n => mcuBoard(n.board)).map(n => `${n.id}.usb`)].join(', ') || 'none'})`;
};
// (an FPGA board's controls that are no pin's, core/bench-controls.js: its encoder, its serial port's line, its power, its XADC)
const FPGA_CONTROLS = ['rot', 'rx', 'power', 'xadc'];
const LISTS = {
  controls: { keys: ['node', 'control', 'on', 'value', 'baud', 'input', 'instance'], check(e, sys) {
    if (typeof e.control !== 'string' || !e.control) return '"control": a switch, a button, a pin or a part';
    const n = sys.nodes.find(x => x.id === e.node);
    if (n && isFpga(n) && !FPGA_CONTROLS.includes(e.control.toLowerCase()) && !fpgaPins(n).has(e.control.toUpperCase())) return `"control": no button or switch '${e.control}' on the ${deviceBoard(n)}`;
    return nodeProblem(e, sys) ?? (e.on === undefined && e.value === undefined ? '"on": true or false, or its "value"' : e.on !== undefined && typeof e.on !== 'boolean' ? '"on": true or false' : null);
  } },
  type: { keys: ['terminal', 'text'], check: (e, sys) => terminalProblem(e, sys) ?? (typeof e.text === 'string' && e.text ? null : '"text": the text sent') },
  expect: { keys: ['node', 'pin', 'value', 'terminal', 'text'], check(e, sys) {
    if ((e.pin === undefined) === (e.text === undefined)) return 'a "node", its "pin" and its "value", or a "terminal" and its "text"';
    if (e.text !== undefined) {
      if (typeof e.text !== 'string' || !e.text || e.value !== undefined || e.node !== undefined) return '"text": the text received';
      return terminalProblem(e, sys) ?? (textPattern(e.text) ? null : `"text": '${e.text}' is not a regular expression`);
    }
    const n = benchDevices(sys).find(x => x.id === e.node);
    if (!n) return `"node": no device '${e.node ?? ''}' on the bench (${benchDevices(sys).map(x => x.id).join(', ')})`;
    if (!(isFpga(n) ? fpgaPins(n).has(String(e.pin).toUpperCase()) || psLeds(n).some(l => l.toLowerCase() === String(e.pin).toLowerCase()) : boardPin(n.board, e.pin))) return `"pin": no pin '${e.pin}' of the ${deviceBoard(n)}`;
    return isLevel(e.value) ? null : '"value": 0, 1 or "z"';
  } },
};

/** The problems of a run test `t` of a bench that can be graded. */
export const benchRunProblems = (t, bench) => entriesProblems(t, LISTS, exerciseBench(bench).system, '{ "node", "pin", "value", "at_ms" } or { "terminal", "text", "at_ms" }');

/** The bench of the student's copy: a graded wiring's devices and terminals alone, none of the teacher's wiring. */
export function visibleBench(bench) {
  if (bench.wiring !== 'graded') return bench;
  const { system } = exerciseBench(bench), keep = new Set(system.nodes.filter(n => !n.circuit).map(n => n.id));
  const { format, version, name, lang, vhdlStandard, parts } = bench.circuit;
  // (a device's interfaces name the pins the teacher wired)
  return { ...bench, circuit: { format, version, name, lang, ...(vhdlStandard && { vhdlStandard }), parts: parts.filter(p => keep.has(p.label || p.id)).map(({ interfaces, ...p }) => p), wires: [], cables: [] } };   // eslint-disable-line no-unused-vars
}
