// Silinx - a drawing's generated code by its node's base language (#5486, roadmap #5479): in a System's microcontroller
// node whose base language is C or C++ (core/bench-layout.js baseLang, #5488), a drawing's file is a unit of its node's
// Arduino program made through the synchronous reactive model (core/reactive-from.js, core/reactive-c.js generateUnit; a
// PIC24's and a dsPIC33's on their registers, core/reactive-c-pic24.js, #5552, #11169; an STM32's and an MSP430's on theirs, core/reactive-c-stm32.js,
// core/reactive-c-msp430.js, #7842; a PIC32's, core/reactive-c-pic32.js, #12185),
// next to it as `<module>.c` (`.cpp` in C++), its <module>_init() and <module>_tick() called by the node's program,
// the user's (#7197); in one of MicroPython a MicroPython program (core/reactive-py.js, #5487), `<module>.py`; elsewhere its
// HDL (core/view-hdl.js), as before. A schematic, a circuit and a register map are hardware: refused in a CPU node. The
// pins of the drawing's ports are its node's GPIO interfaces named as the ports (their pins, bit 0 first); the others the
// board's next free ones. Its ports are the node contract's typed ports (core/bench-ports.js, #5485): pins at the
// board's level (the Arduino's 5 V, the ESP32's and the Pico's 3.3 V). A MicroPython node on a board that does not run
// it (an Arduino: the ESP32's and the Pico's nodes are #5495 and #5494) gets the ESP32 DevKit's program, said.
// One module for the server's drawings kept in sync (core/drawing-sync.js), the MCP server and the interface.
// Isomorphic ES module: no DOM and no Node APIs.
import { compile } from './compile.js';
import { modulesFromLibrary } from './schdoc.js';
import { definesModule, viewHdl } from './view-hdl.js';
import { SCHEMATIC_ON_CPU, drawingKind, reactiveFromFile } from './reactive-from.js';
import { arduinoHal, generateUnit } from './reactive-c.js';
import { generatePic24Unit } from './reactive-c-pic24.js';
import { generateStm32Unit } from './reactive-c-stm32.js';
import { generateMsp430Unit } from './reactive-c-msp430.js';
import { generatePic32Unit } from './reactive-c-pic32.js';
import { generateMicroPython } from './reactive-py.js';
import { PY_BOARDS, pyBoardOf } from './reactive-py-pins.js';
import { PLAN_KINDS, mcuBoard, nodeMcuBoard } from './bench-doc.js';
import { baseLang, inLibrary, nodeOfPath, relInNode } from './bench-layout.js';
import { DEVICE_CLASSES } from './device-classes.js';
import { psOfBoard, isPsPath, psNodeRoot } from './zynq-ps.js';
import { projectBenchModel } from './project-bench-model.js';
import { loneDevice } from './import-source.js';
import { port } from './bench-ports.js';

/** A CPU node's base languages: the microcontrollers' (core/device-classes.js). */
export const CPU_LANGS = DEVICE_CLASSES.mcu.langs;
export const isCpuLang = (lang) => CPU_LANGS.includes(lang);
/** The extension of a drawing's code in a node of base language `lang`: py for MicroPython, cpp for C++, else c. */
export const codeExt = (lang) => (lang === 'micropython' ? 'py' : lang === 'cpp' ? 'cpp' : 'c');
/** The name of a drawing's code in a node of base language `lang` in the messages: MicroPython, C++ or C (#7645). */
export const codeName = (lang) => (lang === 'micropython' ? 'MicroPython' : lang === 'cpp' ? 'C++' : 'C');
/** The file a drawing's code is written to: next to it, named after its module (its extension `ext`, codeExt's). */
export const drawnCodePath = (path, module, ext = 'c') => `${String(path).includes('/') ? String(path).replace(/\/[^/]*$/, '') : 'src'}/${module}.${ext}`;
/** Whether a drawing's generated file is its code (an Arduino sketch, a MicroPython program). */
export const isCodeFile = (path) => /\.(c|cpp|ino|py)$/i.test(String(path ?? ''));

const HARDWARE = { sch: SCHEMATIC_ON_CPU, circ: 'A circuit is hardware: it cannot run on a CPU.', regs: 'A register map is hardware: it cannot run on a CPU.' };

/** Why the drawing `path` cannot be in a node of base language `lang` (a schematic, a circuit or a register map on a
 *  CPU), or null. */
export function cpuDrawingRefusal(path, lang) {
  if (!isCpuLang(lang)) return null;
  const why = HARDWARE[drawingKind(path)];
  return why ? `${path}: ${why}` : null;
}

/** The drawing's node in its project's System: { node, lang (its base language) }, or null (none: an FPGA or a design
 *  project's drawing, or one at the project's root). `files` the project's paths, `texts` its System document's. */
export function drawingNode(pj, path, { files = [], texts = {} } = {}) {
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  if (implicit || !model) return null;
  const id = nodeOfPath(path, model.nodes.map((n) => n.id));
  const node = id == null ? null : model.nodes.find((n) => n.id === id);
  return node ? { node, lang: baseLang(node, pj?.preferredLanguage) } : null;
}

/**
 * Whether a path of the project is in one of its System's CPU nodes' folders: a predicate (none in an FPGA or a design
 * project). Such a node's C sources and drawings are its board's program, never the FPGA's: neither Silinx HLS's nor a
 * module of the FPGA's design (the flows' sources leave them out).
 */
export function inCpuNode(pj, { files = [], texts = {} } = {}) {
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  if (!model) return () => false;
  // (a Zynq board's PS's program, its node's ps/, a single device project's at its root: 'ps', #4686)
  const zynq = model.nodes.filter((n) => n.kind === 'fpga' && psOfBoard(n.board, n.variant));
  // (a node's project, core/bench-fpga-project.js nodeProject: its PS's folder, psDir, <id>/ps, #4687)
  // (its node's folder's ps/, a single device's too; a project of before's at its root, #7200's step 3; a node's project's
  // psDir, nodeProject's, as it names it)
  const inPs = (path) => (pj?.psDir != null && relInNode(path, pj.psDir) != null) || zynq.some((n) => (psNodeRoot(n, files) == null ? isPsPath(path) : isPsPath(relInNode(path, n.id))));
  // (a lone device's, its files at its folder's root, its folder not known from them: <a folder>/ps/ too, but the Library's, #9683)
  const lonePs = (path) => implicit && zynq.length > 0 && !/^(lib|src|sim|build)\//i.test(path) && isPsPath(String(path).replace(/^[^/]+\/(?=ps\/)/i, ''));
  const ids = implicit ? [] : model.nodes.filter((n) => isCpuLang(baseLang(n, pj?.preferredLanguage))).map((n) => n.id);
  if (!ids.length && !zynq.length) return () => false;
  return (path) => (inPs(path) || lonePs(path) ? 'ps' : ids.length > 0 && nodeOfPath(path, ids) != null);
}
/** Whether two of the HDL `sources` declare a module of one name (two devices' own, #10308). */
export function declaredTwice(sources) {
  const names = sources.flatMap((s) => [...new Set([...String(s.text ?? '').matchAll(/^\s*(?:entity|module)\s+(\w+)/gim)].map((m) => m[1].toLowerCase()))]);
  return new Set(names).size < names.length;
}
/** The modules of HDL sources ([{ path, text }]), none when they cannot be compiled. */
export const modulesOfSources = (sources) => { try { return modulesFromLibrary(compile(sources), { sources: Object.fromEntries(sources.map((s) => [s.path, s.text])) }); } catch { return {}; } };
/**
 * Whose a file is on a bench of several devices (#10308): two devices may each have a module of one name, a drawing's or an
 * HDL file's. `files`, `texts` as drawingNode's. { foreign(path): whether a device's own project (core/bench-fpga-project.js
 * nodeProject) leaves the file to another device; ids: the devices', an FPGA's alone on its bench too (#10562; none: a processor board alone); near(sources, path): the sources but those of another device's folder, or
 * of the Library's to a device's (and back): where a module of the drawing's name is its HDL file, or a clash;
 * modulesAt(sources, shared, make): path => the modules the drawing at `path` sees, its folder's before the Library's before
 * the others' (make's of the sources in that order, once a folder; `shared` when no name is declared twice);
 * hdlFile(sources, modules): (module, path) => the HDL file of `sources` that defines the module of the drawing at `path`,
 * '' one of them (a device alone, a file of no device), null none }. */
export function deviceScopes(pj, { files = [], texts = {} } = {}) {
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  const alone = loneDevice(pj), nodes = implicit || !model ? [] : model.nodes.filter((n) => PLAN_KINDS.includes(n.kind)).map((n) => n.id), others = pj?.otherDevices ?? [];
  const ids = alone != null ? [alone] : nodes.length < 2 ? [] : nodes;
  const of = (path) => (!ids.length ? null : nodeOfPath(path, ids) ?? (inLibrary(path) ? 'lib/' : null));
  const near = (sources, path) => {
    const at = of(path);
    return at == null ? sources : sources.filter((s) => { const o = of(s.path); return o == null || o === at; });
  };
  const hdlFile = (sources, modules) => {
    const known = new Set(Object.keys(modules).map((n) => n.toLowerCase()));
    return (mod, path) => {
      if (!known.has(String(mod).toLowerCase())) return null;
      const seen = near(sources, path);
      return seen.length === sources.length ? '' : seen.find((s) => definesModule(s.text, mod, s.path))?.path ?? null;
    };
  };
  const modulesAt = (sources, shared, make = modulesOfSources) => {
    if (!ids.length || !declaredTwice(sources)) return () => shared;
    const made = new Map();
    return (path) => {
      const at = of(path);
      if (at == null) return shared;
      // (a library keeps the module read last)
      const rank = (s) => { const o = of(s.path); return o === at ? 3 : o === 'lib/' ? 2 : o == null ? 1 : 0; };
      if (!made.has(at)) made.set(at, make([0, 1, 2, 3].flatMap((r) => sources.filter((s) => rank(s) === r))));
      return made.get(at);
    };
  };
  return { ids, foreign: (path) => others.length > 0 && nodeOfPath(path, others) != null, near, modulesAt, hdlFile };
}
/** Why a C source cannot be compiled by Silinx HLS (it is a CPU node's, a Zynq's PS's), or null. */
export const hlsRefusal = (path, inCpu) => {
  const cpu = inCpu(path);
  return cpu === 'ps' ? `${path} is a Zynq's PS's C: it is built for its Cortex-A9, not by Silinx HLS`
    : cpu ? `${path} is a microcontroller's C: it is built for its board, not by Silinx HLS` : null;
};

/** The pins a node gives its drawings' ports: { port: [pins] }, from its GPIO interfaces named as the ports. */
export function nodePins(node) {
  const out = {};
  for (const i of node?.interfaces ?? []) if (i.kind === 'gpio' && Array.isArray(i.pins) && i.pins.length) out[i.name] = i.pins;
  return out;
}
/** drawingC's options of a node: its pins (nodePins') and its board. */
export const nodeCodeOpts = (node) => ({ pins: nodePins(node), board: node?.board ?? null, ...(node?.mcu ? { mcu: node.mcu } : {}) });

const UNO_VOLTS = 5;   // the Arduino Uno's and Nano's I/O level

// the boards whose C is on their registers (#5552, #7842): a unit's generator by its board's engine, its compiler (C, not C++)
const REGISTER_C = {
  pic24: { unit: (model, pins, board) => generatePic24Unit(model, { pins, board }), compiler: 'XC16\'s' },
  dspic33: { unit: (model, pins, board) => generatePic24Unit(model, { pins, board }), compiler: 'XC16\'s' },   // (#11169)
  stm32: { unit: (model, pins, board) => generateStm32Unit(model, { pins, board }), compiler: 'arm-none-eabi-gcc\'s or clang\'s' },
  msp430: { unit: (model, pins, board) => generateMsp430Unit(model, { pins, board }), compiler: 'msp430-elf-gcc\'s' },
  pic32: { unit: (model, pins) => generatePic32Unit(model, { pins }), compiler: 'mipsel-elf-gcc\'s' },   // (#12185)
};

/** A model's ports as typed ports (core/bench-ports.js): its inputs, then its outputs, pins at the board's level. */
const reactivePorts = (model, volts = UNO_VOLTS) => [...model.inputs.map((i) => port({ name: i.name, dir: 'in', volts, width: i.width })),
  ...model.outputs.map((o) => port({ name: o.name, dir: 'out', volts, width: o.width }))];

export { pyBoardOf };   // (the MicroPython board whose pins a drawing's code is made for: core/reactive-py-pins.js)
/** Why a drawing's MicroPython is not made for the board `board`, one that runs it (a micro:bit), or null (#10564). */
export const pyNotMade = (board) => { const b = pyBoardOf(board) ? null : mcuBoard(board); return b?.langs.includes('micropython') ? `a drawing's MicroPython for the ${b.name} is not made yet: only an ESP32's and a Pico's are` : null; };

/**
 * A drawing's code on a CPU node, its C or its MicroPython: { path, lang, text, module, target (its .c, .cpp or .py), errors,
 * warnings, pins, ports (typed, reactivePorts') } (errors and warnings each `<path>: <message>`). lang: the node's base
 * language; pins: { port: [pins] }; board: the node's (core/bench-doc.js MCU_BOARDS', or an ESP32's or a Pico's); mcu: its chip, when not its board's.
 */
export function drawingC(path, text, { lang = 'c', pins = {}, board = null, mcu, tickMs } = {}) {
  // (notMade: no generator yet for the node's board, said when the drawing is adopted, not an error of the drawing)
  const fail = (module, messages, notMade = false) => ({ path, lang, text: '', module, target: null, errors: messages.map((m) => `${path}: ${m}`), warnings: [], pins: {}, ports: [], ...(notMade ? { notMade } : {}) });
  // (the generated C is the Arduino's, or on its registers a PIC24's, #5552, a dsPIC33's, #11169, an STM32's or an MSP430's, #7842, a PIC32's, #12185: their
  // compilers' C, not C++)
  const b = board && lang !== 'micropython' ? nodeMcuBoard({ board, mcu }) : null;
  const reg = b ? REGISTER_C[b.arch] : null;
  if (b && b.arch !== 'avr' && !reg) return fail(null, [`a drawing's C for the ${b.name}'s ${b.mcu} is not made yet: only an Arduino's, a PIC24's, a dsPIC33's, a PIC32's, an STM32's and an MSP430's are`], true);
  if (reg && lang === 'cpp') return fail(null, [`the ${b.name}'s ${b.mcu} runs C (${reg.compiler}): its device's language is C, not C++`], true);
  if (lang === 'micropython' && pyNotMade(board)) return fail(null, [pyNotMade(board)], true);
  const r = reactiveFromFile(path, text);
  if (r.errors) return fail(null, r.errors.map((d) => d.message));
  const py = lang === 'micropython';
  const pyBoard = py ? pyBoardOf(board) : null;
  // (a MicroPython node on an Arduino: the ESP32's program, on its free pins, said)
  const notPy = py && board && !pyBoard ? `the device's board, the ${mcuBoard(board)?.name ?? board}, does not run MicroPython: its program is the ${PY_BOARDS.esp32.name}'s, on its free pins` : null;
  // (a port its node names but not the drawing: not the drawing's)
  const own = notPy ? {} : Object.fromEntries(Object.entries(pins).filter(([p]) => [...r.model.inputs, ...r.model.outputs].some((x) => x.name === p)));
  const opts = { pins: own, ...(tickMs ? { tickMs } : {}) };
  const g = py ? generateMicroPython(r.model, { ...opts, board: pyBoard || 'esp32' }) : reg ? reg.unit(r.model, own, b.id) : generateUnit(r.model, { pins: own, lang, hal: arduinoHal(b?.id) });
  if (g.errors) return fail(r.model.name, g.errors);
  const warnings = [...(notPy ? [notPy] : []), ...g.warnings].map((w) => `${path}: ${w}`);
  return { path, lang, text: g.code, module: r.model.name, target: drawnCodePath(path, r.model.name, codeExt(lang)), errors: [], warnings, pins: g.pins, ports: reactivePorts(r.model, py ? PY_BOARDS[g.board].vio : reg ? b.vio : UNO_VOLTS) };
}

/** A drawing's generated code by its node's base language: drawingC's on a CPU node, else viewHdl's (its options). */
export function drawingCode(path, text, { nodeLang = null, node = null, ...opts } = {}) {
  if (isCpuLang(nodeLang)) return drawingC(path, text, { lang: nodeLang, ...nodeCodeOpts(node), tickMs: opts.tickMs });
  return viewHdl(path, text, opts);
}
