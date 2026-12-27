// A multi-device project's System document (`<name>.sys.json`, roadmap #4695, #4697, docs/SPECIFICATION.md): the project's one
// System, its top, a canvas of nodes and the typed links between their interfaces. Its format read and written here; its
// check is core/bench-check.js. Isomorphic module (browser + Node).
//
//   { format: 'silinx-system', version: 2, name,
//     nodes: [ { id, kind: 'fpga', module, board, variant?, constraints?: <its constraints file, in its folder>, capture?: <its logic analyzer's settings, core/capture-settings.js, #11281>, ps?: <a Zynq
//                board's PS's program, a .c of its folder's ps/, #4686>, psClocks?: { cpu, fclk0 } <its PS's clocks, Hz, #5896>, psMem?: 'ddr' <its PS's program in its board's DDR, #4692>, psFn?: <its program's function in the PL, its HLS source, #9246>, psMap?: <its PS–PL register map,
//                an AXI4-Lite .regs.json of its folder, #4688>, psEmio?: { <line>: <a board's pin, 'led[0]'> } <its PS's GPIO over EMIO, #9245>, lang, interfaces, x, y }
//              { id, kind: 'mcu', board: 'arduino-uno' | 'arduino-nano' | 'arduino-mega' | 'arduino-leonardo' | 'arduino-pro-mini' | 'arduino-pro-mini-3v3' | 'pro-micro' | 'pro-micro-3v3' | 'explorer-1632' | 'picdem2plus' | 'picdem4' | 'pico' | 'pico-w' | 'pico2' | 'pico2-w' | 'esp32-devkitc' | 'esp32-c3-devkitm' | 'esp32-s3-devkitc' | 'microbit-v2' | 'nucleo-f401re' | 'nucleo-f446re' | 'bluepill' | 'blackpill' | 'msp-exp430g2et' | 'msp-exp430fr2433', firmware: <a .hex / .elf of the project; a Pico's .py>, runtime?: 'circuitpython', mcu?: <the chip in its board's socket when it is not the board's own, a PICDEM 4's, #10068>, lang, usb, interfaces, x, y }
//              { id, kind: 'terminal', interfaces, x, y }
//              { id, kind: 'circuit', circuit: <a .circ.json of the project>, spiHz?: <its SPI parts' SCK (Hz), #5384>, interfaces: [], x, y } ],
//     links: [ { id, kind: 'uart' | 'gpio' | 'spi' | 'i2c', a: '<node>.<interface>', b: '<node>.<interface>' } ] }
//
// Each node's files live in its folder, `<id>/` (#5488, core/bench-layout.js): its firmware, its circuit, an FPGA node's
// module's sources; the edits refuse a file outside it. A node's `lang` is its base language (#5488, core/bench-layout.js: VHDL or Verilog for an FPGA or a design node; C,
// C++ or MicroPython for a microcontroller), written for the kinds that have one, its kind's default when not given. A
// Pico's `runtime` is its Python firmware (#5697): 'circuitpython', or none for MicroPython (its board's first).
// An interface is declared once, on its node: a UART { name, kind: 'uart', tx, rx, baud, frame } (an FPGA node's tx and
// rx its module's ports; a microcontroller's its board's UART, named as the board's, its pins the board's), GPIO wires
// { name, kind: 'gpio', pins: [...], dir: 'in' | 'out' } (an FPGA node's pins its module's ports, `led<0>` a bus's bit;
// a microcontroller's its board's pins), an SPI bus { name, kind: 'spi', sck, mosi, miso, ss, hz, mode } (#5214: an FPGA
// node's four its module's ports, the peripheral; a microcontroller's its board's SPI, named as the board's, its pins
// the board's, the master; hz its SCK's rate, mode 0 to 3), an I²C bus { name, kind: 'i2c', scl, sda, hz } (#5214: an
// FPGA node's two its module's ports, the peripheral, its SDA an inout port, driven low or released; a microcontroller's
// its board's Wire, the master; hz its SCL's rate). A UART link joins a's TX to b's RX and b's TX to a's RX; a
// GPIO link its ends' pins in order; an SPI link the master's SCK, MOSI and SS to the peripheral's, its MISO back; an I²C link the master's SCL
// to the peripheral's, and their SDA, each end pulling it low or releasing it (pulled up). An FPGA node is a module of the multi-device project itself (HDL or a drawing), on a board of its own: a
// multi-device project has no `board`. A circuit node (#5215) is what lies between the boards, a circuit of the project:
// its boards (an Arduino, an FPGA board, core/circuit-boards.js) are the System's nodes their labels name, its wires to
// their pins the links (core/bench-circuit.js); it has no interfaces.

import { isName } from './ident.js';
import { LANG_NAMES, nodeLangs, baseLang, langError } from './bench-layout.js';
import { boardKind, mcuBoard, mcuType, MCU_BOARDS } from './boards-mcu.js';
import { normalUsb } from './usb-id.js';
import { captureOf } from './capture-settings.js';
import { MCU_CHIP_BOARDS } from './mcu-chip-index.js';
import { flattenBench } from './bench-flatten.js';

// (the microcontrollers' boards, moved: #5496)
export { boardKind, mcuBoard, mcuType, MCU_BOARDS };

export const SYSTEM_FORMAT = 'silinx-system';
// (version 2, #5488: a node a folder of the project, its files in `<id>/`; version 1's projects, their files in src/ and
// firmware/, are not read: no backward compatibility, roadmap #5479)
export const SYSTEM_VERSION = 2;
/** Why a System document of version 1 is not read (#5488), the interface's and the MCP's words. */
export const OLD_SYSTEM = 'a System document of version 1, made before each device was a folder of its project (#5488): this Silinx does not read it; make the System again on a new project\'s bench (start multi), each device\'s files in its folder';
// (a design node: a design and simulation project's drawings, no board: the Digital Logic profile's, #5440)
export const NODE_KINDS = ['fpga', 'mcu', 'terminal', 'circuit', 'design', 'broker'];
/** The kinds of node that are ticked to run; a terminal runs with the nodes it is linked to. */
export const RUN_KINDS = ['fpga', 'mcu', 'circuit', 'design'];
/** The kinds of node the plan builds or programs, the devices, each its folder; the others (a terminal, a circuit, a
 *  peripheral) are the simulation's. */
export const PLAN_KINDS = ['fpga', 'mcu'];
/** The kinds of node a clock source of the bench can be the clock of (#11163, core/bench-own-clock.js). */
export const CLOCKED_KINDS = ['fpga'];
/** The nodes that can be ticked to run, in the document's order: their ids. */
export const runnableNodes = sys => (sys?.nodes || []).filter(n => RUN_KINDS.includes(n.kind) && !n.bench).map(n => n.id);   // (a bench runs with its boards, #6328)
export const LINK_KINDS = ['uart', 'gpio', 'spi', 'i2c', 'mqtt'];
export const INTERFACE_KINDS = ['uart', 'gpio', 'spi', 'i2c', 'mqtt'];
/** An SPI bus's default SCK rate (Hz): the Arduino's SPI_CLOCK_DIV128, 125 kHz. */
export const SPI_HZ = 125000;
/** An I²C bus's default SCL rate (Hz): the Arduino's Wire, 100 kHz. */
export const I2C_HZ = 100000;
/** A UART's frame: data bits, parity (None, Even, Odd), stop bits. */
export const FRAME_RE = /^[5-8][NEO][12]$/;

/** Why the microcontroller's board `b` (mcuBoard's) runs no program in `lang`, or null: `the Arduino Uno runs C or C++, not MicroPython`. */
export const boardLangError = (b, lang) => (b?.langs && lang && !b.langs.includes(lang)
  ? `the ${b.name} runs ${b.langs.map(l => LANG_NAMES[l] ?? l).join(' or ')}, not ${LANG_NAMES[lang] ?? lang}` : null);
/** The microcontroller's board of a node, with the chip its socket has (#10068: its node's `mcu`, one of its board's `mcus`): its
 *  `mcu` and what of the board is that chip's, its UART's pins; the board as it is for any other; null: no microcontroller's. */
export function nodeMcuBoard(node) {
  const b = mcuBoard(node?.board), own = b?.mcus && Object.hasOwn(b.mcus, node.mcu ?? '') ? b.mcus[node.mcu] : null;
  return own ? { ...b, ...own, mcu: node.mcu } : b;
}
/** Why a node's board does not take the chip `mcu`, or null: `the PICDEM 4's chip is PIC16F628A, …, not PIC16F84A`. */
export function mcuError(node, mcu = node?.mcu) {
  const b = mcuBoard(node?.board);
  if (!mcu || !b || Object.hasOwn(b.mcus ?? {}, mcu)) return null;
  return b.mcus ? `the ${b.name}'s chip is ${Object.keys(b.mcus).join(', ')}, not ${mcu}` : `the ${b.name} has no chip to choose (mcu ${mcu})`;
}
/** The architecture of a node's board (its sub-class, core/device-classes.js: 'avr', 'stm32'…), or null: no microcontroller's. */
export const nodeArch = node => mcuBoard(node?.board)?.arch ?? null;

/** Whether `path` is a System document. */
export const isSystemFile = path => /\.sys\.json$/i.test(String(path || ''));

/** A new, empty System named `name`. */
export const newSystem = name => ({ format: SYSTEM_FORMAT, version: SYSTEM_VERSION, name: String(name || 'system'), nodes: [], links: [] });

// an interface as written: its kind's fields only, in their order
function normalInterface(f) {
  const out = { name: String(f?.name ?? ''), kind: String(f?.kind ?? '') };
  if (out.kind === 'uart') {
    if (f.ps === true) out.ps = true;   // (a Zynq's PS UART: its board's MIO pins and USB serial port, #4687)
    for (const k of ['tx', 'rx']) if (f[k] != null) out[k] = String(f[k]);
    out.baud = f.baud; out.frame = f.frame;
  } else if (out.kind === 'gpio') {
    out.pins = Array.isArray(f.pins) ? f.pins.map(String) : [];
    out.dir = f.dir;
  } else if (out.kind === 'spi') {
    for (const k of ['sck', 'mosi', 'miso', 'ss']) if (f[k] != null) out[k] = String(f[k]);
    out.hz = f.hz ?? SPI_HZ; out.mode = f.mode ?? 0;
  } else if (out.kind === 'i2c') {
    for (const k of ['scl', 'sda']) if (f[k] != null) out[k] = String(f[k]);
    out.hz = f.hz ?? I2C_HZ;
  } else if (out.kind !== 'mqtt') Object.assign(out, f, out);   // (an MQTT interface, #5500: its name and kind only)
  return out;
}

/** A node's list of the modules placed in it (#7197, the maintainer's choice: a module used by several devices, each listing
 *  it): its names, each a name, once each whatever its case, in their order; a comma-separated text taken too. */
export function nodeModules(list) {
  const seen = new Set(), out = [];
  for (const x of Array.isArray(list) ? list : typeof list === 'string' ? list.split(',') : []) {
    const name = String(x ?? '').trim();
    if (!isName(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

// a node as written: its kind's fields, its interfaces, its place
function normalNode(n) {
  const out = { id: String(n?.id ?? ''), kind: String(n?.kind ?? '') };
  if (out.kind === 'fpga') {
    out.module = n.module ?? null; out.board = n.board ?? null;
    // (a device's own chip, #7189: its part, chip:<part>-<package>, a node with no board)
    if (!out.board && n.chip) out.chip = String(n.chip);
    if (n.variant != null) out.variant = String(n.variant);
    // (its device's speed grade, #7892: a single device's on its part, format 5)
    if (n.speed) out.speed = String(n.speed);
    // (its pins in its constraints file, #5581: `constraints` its path, else <id>/<module><ext>; a document's `pins`, one
    // of before or an edit's, kept until it is saved: core/bench-constraints.js pinsToConstraints)
    if (n.constraints) out.constraints = String(n.constraints);
    if (n.pins && typeof n.pins === 'object' && Object.keys(n.pins).length) out.pins = { ...n.pins };
    if (captureOf(n.capture)) out.capture = structuredClone(n.capture);   // (its logic analyzer's settings, #11281; none: no capture)
    // (a Zynq board's processing system's program, #4686: core/zynq-ps.js)
    if (n.ps) out.ps = String(n.ps);
    // (its PS's clocks of its own, #5896: core/zynq-ps-clocks.js)
    if (n.psClocks && typeof n.psClocks === 'object') out.psClocks = Object.fromEntries(['cpu', 'fclk0'].filter((k) => n.psClocks[k] != null).map((k) => [k, Number(n.psClocks[k])]));
    if (n.psEngine === 'arm') out.psEngine = 'arm';   // (its PS's program run compiled, instruction by instruction, #4690; else its C by the interpreter)
    if (n.psMem === 'ddr') out.psMem = 'ddr';   // (its PS's program linked, loaded and run in its board's DDR, #4692; else in the on-chip memory)
    if (n.psMap) out.psMap = String(n.psMap);   // (its PS–PL register map, #4688: core/zynq-ps-map.js)
    if (n.psFn) out.psFn = String(n.psFn);   // (a function of its program in the PL, its HLS source, #9246: core/zynq-ps-map.js)
    // (its PS's GPIO lines over EMIO, each on a pin of its board, #9245: core/zynq-ps-map.js)
    if (n.psEmio && typeof n.psEmio === 'object' && Object.keys(n.psEmio).length) out.psEmio = Object.fromEntries(Object.entries(n.psEmio).map(([k, v]) => [k, String(v)]));
    // (its VHDL standard, #7191: VHDL-2008, else VHDL-93, the project's of before, #6147)
    if (String(n.vhdlStandard ?? '') === '2008') out.vhdlStandard = '2008';
    if (n.verilogStandard === 'sv') out.verilogStandard = 'sv';   // (its Verilog's: SystemVerilog, #8034)
    // (the modules placed in it from outside its folder, #7197: its build takes them with its folder's; by name, once each)
    const mods = nodeModules(n.modules);
    if (mods.length) out.modules = mods;
  } else if (out.kind === 'mcu') {
    out.board = n.board ?? null; out.firmware = n.firmware ?? null;
    if (n.chip) out.chip = String(n.chip);   // (its bare chip on the bench, its board's, #7662: core/mcu-chips.js)
    if (n.runtime) out.runtime = String(n.runtime);
    if (n.mcu && n.mcu !== mcuBoard(out.board)?.mcu) out.mcu = String(n.mcu);   // (its board's own: not written)
    // (the modules placed in it from outside its folder, #7193: their drawings' code in its language, with its own)
    const mods = nodeModules(n.modules);
    if (mods.length) out.modules = mods;
  } else if (out.kind === 'circuit') {
    out.circuit = n.circuit ?? null;
    // (the System's bench, #6328: its boards' circuit, run with them, not a node to tick in the runs' properties)
    if (n.bench === true) out.bench = true;
    // (its SPI parts' clock, #5384: its wires' latency a sixteenth of its period; none: core/bench-circuit.js's default)
    if (Number(n.spiHz) > 0) out.spiHz = Number(n.spiHz);
  }
  else if (out.kind === 'design') out.module = n.module ?? null;
  // (none said on a board of two languages, a Pico's: the board's first, MicroPython, never C, #9231)
  if (nodeLangs(out.kind).length) out.lang = baseLang(n?.lang == null && mcuBoard(out.board)?.langs?.length > 1 ? { ...n, lang: mcuBoard(out.board).langs[0] } : n);
  // (its board told apart by its USB id, #5489: an FPGA's or a microcontroller's)
  const usb = (out.kind === 'fpga' || out.kind === 'mcu') && normalUsb(n.usb);
  if (usb) out.usb = usb;
  out.interfaces = Array.isArray(n?.interfaces) ? n.interfaces.map(normalInterface) : [];
  out.x = Number.isFinite(n?.x) ? n.x : 0; out.y = Number.isFinite(n?.y) ? n.y : 0;
  return out;
}

// a link's end as its node and interface spell themselves (#6252: the check finds them in any case, as the run must)
function endAsNamed(nodes, end) {
  const e = linkEnd(end), lc = x => String(x).toLowerCase();
  const n = e && nodes.find(x => lc(x.id) === lc(e.node)), f = n?.interfaces.find(x => lc(x.name) === lc(e.iface));
  return f ? `${n.id}.${f.name}` : end;
}
const normalLink = (l, nodes) => ({ id: String(l?.id ?? ''), kind: String(l?.kind ?? ''), a: endAsNamed(nodes, String(l?.a ?? '')), b: endAsNamed(nodes, String(l?.b ?? '')), ...(l?.shifter === true ? { shifter: true } : {}) });

/** A System's model with every field in its place and order (the fields a kind has not dropped), its links' ends as their
 *  nodes and interfaces are named. */
export function normalizeSystem(m) {
  const nodes = Array.isArray(m?.nodes) ? m.nodes.map(normalNode) : [];
  return { format: SYSTEM_FORMAT, version: SYSTEM_VERSION, name: String(m?.name ?? 'system'),
    nodes, links: Array.isArray(m?.links) ? m.links.map(l => normalLink(l, nodes)) : [] };
}

/** Why `id` is no node's id (#5446: a letter, then letters, digits and _), the System editor's and the MCP's words. */
export const nodeIdError = id => `'${id}' is not a device's id: a letter, then letters, digits and _`;

/** A System document's text read: { system } or { error } (not JSON, not a System, a newer version, a node's id that is
 *  no identifier). A bench's: `circuits` the project's circuits ({ path: text }), its sub-circuits' devices among its
 *  nodes (#7716, core/bench-flatten.js), each with its placement on the bench (`within`: U1, U1/U3). */
export function readBenchModel(text, { path = BENCH_PATH, project = null, circuits = null } = {}) {
  let m;
  try { m = JSON.parse(text); } catch (e) { return { error: `not a System document: ${e.message}` }; }
  // (a bench-only project's System: its bench's, #6433)
  // (its sub-circuits' devices its own, #7716: `circuits` the project's circuits, { path: text })
  if (m?.format === 'silinx-circuit' && Array.isArray(m.parts)) {
    const f = circuits ? flattenBench(m, circuits) : null, r = readBench(f?.model ?? m, path, project);
    // (a sub-circuit's device: its placement on the bench, `within`, U1 or U1/U3, its row's meta, #7716)
    return f && r.system ? { system: { ...r.system, nodes: r.system.nodes.map((n) => (f.within[lc(n.id)] ? { ...n, within: f.within[lc(n.id)] } : n)) } } : r;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.format !== SYSTEM_FORMAT) return { error: `not a System document (its format is not '${SYSTEM_FORMAT}')` };
  if (!Number.isInteger(m.version) || m.version < 1) return { error: 'not a System document (no version)' };
  if (m.version < SYSTEM_VERSION) return { error: OLD_SYSTEM };
  if (m.version > SYSTEM_VERSION) return { error: `a System document of version ${m.version}: this Silinx reads version ${SYSTEM_VERSION}` };
  const system = normalizeSystem(m);
  // (a node's id an identifier, #5446: it names its build folder, build/nodes/<id>/; the editor and the MCP make no other)
  const bad = system.nodes.find(n => !isName(n.id));
  if (bad) return { error: nodeIdError(bad.id) };
  // (a node's base language one of its kind's, #5488: never replaced by the default unsaid)
  const wrong = (Array.isArray(m.nodes) ? m.nodes : []).find(n => n?.lang != null && nodeLangs(n.kind).length && langError(n.kind, n.lang));
  if (wrong) return { error: `device ${wrong.id}: ${langError(wrong.kind, wrong.lang)}` };
  const chip = chipRefusal(system);
  if (chip) return { error: chip };
  return { system };
}

/** A System's text, as saved: its normalized model, two spaces, a last newline. */
export const writeSystem = m => `${JSON.stringify(normalizeSystem(m), null, 2)}\n`;

/** A link's end ('node.interface') split: { node, iface }, or null (no dot). */
export function linkEnd(end) {
  const s = String(end || ''), i = s.indexOf('.');
  return i > 0 && i < s.length - 1 ? { node: s.slice(0, i), iface: s.slice(i + 1) } : null;
}

/** A project's bench's circuit (#6328's third step, the assembly model), its node's id `bench`, at the project's root (#7426). */
export const BENCH_PATH = 'bench.circ.json';
/** A project's bench of format 3 (#6477 to #7426), in its folder bench/: moved to the root (BENCH_PATH) as the project
 *  opens (core/project-open.js); read as its bench till then. */
export const FOLDER_BENCH_PATH = 'bench/bench.circ.json';
const BENCH_ID = 'bench';
/** A new multi-device project's files (#6328, #6477): its bench, `bench.circ.json`, empty, its System its bench's (no
 *  System document), its boards placed on it by the user (each a node of the System); a processor board's single device
 *  project's too, its board's part placed then (core/processor-board.js processorProject: no System document, #7735). */
export function newSystemFiles(name, lang = 'vhdl') {
  // (its bench alone, #6477: a bench-only project, its System its bench's)
  const bench = { format: 'silinx-circuit', version: 1, name: BENCH_ID, lang: lang === 'verilog' ? 'verilog' : 'vhdl', parts: [], wires: [] };
  return [{ path: BENCH_PATH, text: `${JSON.stringify(bench, null, 2)}\n` }];
}

// ------------------------------------------------------------------ a bench's part as a node (#6431)
// (a UART's settings by default, core/bench-edit.js's: not imported, the page's start-up loading this module)
const UART_DEFAULTS = { baud: 9600, frame: '8N1' };

/** The node kinds a part of a bench is (#6431, #6433), each described (#6051: no node kind tested
 *  by its name): its settings as its part's properties (`props`, in their order), whether a board part is it (`board`: a
 *  microcontroller's board or an FPGA's), an instrument's part type and id prefix (`part`, `prefix`), its interfaces when
 *  its part says none (core/bench-edit.js addNode's: a microcontroller's its board's UARTs and its network's MQTT, a
 *  terminal's one UART, a broker's MQTT, an FPGA's none), its language when its part says none (a microcontroller of one
 *  language: the Pico's MicroPython). Here, as the circuit's normal form keeps a part's node settings on the page's
 *  start-up (#6440). */
const PART_KINDS = {
  fpga: { props: ['module', 'variant', 'speed', 'constraints', 'pins', 'capture', 'ps', 'psEngine', 'psClocks', 'psMem', 'psMap', 'psFn', 'psEmio', 'lang', 'vhdlStandard', 'verilogStandard', 'modules', 'usb', 'interfaces'], board: true, interfaces: () => [] },
  mcu: { props: ['firmware', 'runtime', 'mcu', 'lang', 'modules', 'usb', 'interfaces'], board: true, mcu: true,
    interfaces: (board, mcu) => { const b = nodeMcuBoard({ board, mcu }); return [...Object.keys(b?.uarts ?? {}).map((name) => ({ name, kind: 'uart', ...UART_DEFAULTS })), ...(b?.network ? [{ name: 'mqtt', kind: 'mqtt' }] : [])]; },
    lang: (board) => mcuBoard(board)?.langs?.[0] ?? null },
  terminal: { props: ['interfaces'], part: 'terminal', prefix: 'T', interfaces: () => [{ name: 'serial', kind: 'uart', ...UART_DEFAULTS }] },
  broker: { props: ['interfaces', 'links'], part: 'mqtt-broker', prefix: 'MB', network: true, interfaces: () => [{ name: 'mqtt', kind: 'mqtt' }] },
};
/** The node settings a part of each node kind keeps as its properties, in their order. */
export const NODE_PROPS = Object.fromEntries(Object.entries(PART_KINDS).map(([k, x]) => [k, x.props]));
/** The parts that are a System's nodes but not boards: a Terminal, an MQTT broker (their types by node kind, core/circuit-boards.js). */
export const INSTRUMENT_PARTS = Object.fromEntries(Object.entries(PART_KINDS).filter(([, x]) => x.part).map(([k, x]) => [k, x.part]));

/** The node kind a part of the bench is (`d` its definition, core/circuit-parts.js partDef's): 'fpga', 'mcu', 'terminal',
 *  'broker', or null (a part that is no node). A device's own chip (#6840, chip:<part>-<package>, no board) is an FPGA's
 *  node too (#7189: every device on the bench a node, its settings on its part), its board none; a microcontroller's chip
 *  (#7662, core/mcu-chips.js) its board's node, a microcontroller's. */
export function partNodeKind(p, d) {
  if (d?.kind === 'node') return d.node;   // (a Terminal, an MQTT broker: core/circuit-boards.js INSTRUMENTS)
  if (d?.kind === 'chip' && !mcuBoard(d.board)) return 'fpga';
  if (d?.kind !== 'board' && d?.kind !== 'chip') return null;
  return Object.keys(PART_KINDS).find((k) => PART_KINDS[k].board && !PART_KINDS[k].mcu === !mcuBoard(d.board));
}

// a broker part's MQTT links as written: [{ id, a, b }], an entry with no id or ends left out
const normalLinks = (list) => (Array.isArray(list) ? list : []).filter((l) => l?.id && linkEnd(l.a) && linkEnd(l.b)).map((l) => ({ id: String(l.id), a: String(l.a), b: String(l.b) }));

/**
 * A part's node settings in their normal form (the circuit's normal form keeps them, core/circuit.js normalizeCircuit):
 * those the part has of its node kind's (NODE_PROPS), each as the System document writes it; {} for a part that is no
 * node. `d` its definition.
 */
export function partNodeProps(p, d) {
  const kind = partNodeKind(p, d);
  if (!kind) return {};
  const given = NODE_PROPS[kind].filter((k) => p[k] != null);
  if (!given.length) return {};
  const node = normalizeSystem({ nodes: [{ id: 'n', kind, board: d?.board ?? null, ...Object.fromEntries(given.map((k) => [k, p[k]])) }] }).nodes[0];
  return Object.fromEntries(given.map((k) => [k, k === 'links' ? normalLinks(p.links) : node[k]]).filter(([, v]) => v != null));
}

// ------------------------------------------------------------------ the System made from its bench (#6431)
const lc = (s) => String(s ?? '').toLowerCase();
// the diagram's place of a node: its part's on the bench, in the System diagram's pixels
const SCALE = 20;
/** Whether a part (`d` its definition) is a System's node: a board, a device's own chip (#7189), or an instrument (a
 *  Terminal, an MQTT broker). */
export const isNodePart = (d) => d?.kind === 'board' || d?.kind === 'node' || d?.kind === 'chip';

/** The node id of a bench at `path`: its folder's name (`bench/bench.circ.json` of format 3: bench; a single device
 *  project's `shield/shield.circ.json`: shield), or `bench` (the project's at its root, `bench.circ.json`, #7426). */
export const benchNodeId = (path) => /^([^/]+)\//.exec(String(path ?? ''))?.[1] ?? 'bench';

/**
 * The System of a bench `m` (a circuit, normalized) at `path`, named `name`: core/bench-doc.js's model (normalized),
 * made from the bench alone. Its nodes: each board part's and instrument part's, in the bench's order, then the bench's
 * own (a circuit node, `bench: true` at `bench.circ.json`); its links: its brokers' MQTT links. Its cables stay
 * the bench's, the System's links as the run and the check take a bench's (core/circuit-cables.js withCableLinks,
 * core/bench-check-circuit.js withBenchCables). `defOf(type)`: a part's definition.
 */
export function benchModelOf(m, { path = BENCH_PATH, name = 'system', defOf }) {
  const nodes = [], mqtt = [];
  for (const p of m?.parts ?? []) {
    const d = defOf(p.type), kind = partNodeKind(p, d);
    if (!kind) continue;
    const props = partNodeProps(p, d), id = String(p.label || p.id);
    const { links, ...settings } = props;
    const k = PART_KINDS[kind], lang = !settings.lang ? k.lang?.(d.board) : null;
    nodes.push({ id, kind, ...(k.board ? { board: d.board ?? null } : {}), ...(d.kind === 'chip' ? { chip: String(p.type).replace(/^chip:/, '') } : {}), ...(lang ? { lang } : {}), ...settings,
      interfaces: settings.interfaces ?? k.interfaces(d?.board, settings.mcu), x: (p.x ?? 0) * SCALE, y: (p.y ?? 0) * SCALE });
    if (links) mqtt.push(...links.map((l) => ({ id: l.id, kind: 'mqtt', a: l.a, b: l.b })));
  }
  // (a System's bench, `bench.circ.json`, marked so, #6328: run with its boards; a single device project's assembly not)
  nodes.push({ id: benchNodeId(path), kind: 'circuit', circuit: path, ...(path === BENCH_PATH ? { bench: true } : {}), ...(m?.spiHz ? { spiHz: m.spiHz } : {}), interfaces: [],
    // (in the block view below its parts' nodes)
    x: 0, y: nodes.length ? Math.max(...nodes.map((n) => n.y)) + 200 : 0 });
  return normalizeSystem({ name, nodes, links: mqtt });
}

// the circuit node of a System that is its bench: the one at BENCH_PATH, else the first whose circuit holds a board part
// naming one of its nodes on that board, else none
function benchNodeOf(sys, circuits, defOf) {
  const cs = sys.nodes.filter((n) => n.circuit);
  const holds = (n) => (circuits[n.id]?.parts ?? []).some((p) => { const d = defOf(p.type); return d?.kind === 'board' && sys.nodes.some((q) => lc(q.id) === lc(p.label || p.id) && q.board === d.board); });
  return cs.find((n) => n.circuit === BENCH_PATH) ?? cs.find(holds) ?? null;
}

/**
 * A System document `sys` (normalized) migrated onto its bench (#6431): { path (the bench's), model (the bench, its parts
 * carrying their nodes' settings), warnings } or { error }. `circuits`: { node id: its circuit, normalized } (its circuit
 * nodes'). The bench is the circuit node at `bench.circ.json`, else the one whose circuit holds the System's boards,
 * else a new one at `bench.circ.json`. Each FPGA and microcontroller node's settings go onto its board part (the
 * part labelled with its id on its board), a board not on the bench placed to the right of its parts; a terminal or a
 * broker node becomes its part; each link a cable (an MQTT link its broker's). `defOf(type)`: a part's definition;
 * `boardType(board)`: the part type of a board, or null when it has none; `lang`: a new bench's language.
 */
export function benchFromSystem(sys, circuits = {}, { defOf, boardType, lang = 'vhdl' }) {
  const at = benchNodeOf(sys, circuits, defOf), path = at?.circuit ?? BENCH_PATH, warnings = [];
  const m0 = at ? circuits[at.id] : null;
  const m = { format: 'silinx-circuit', version: 1, name: m0?.name ?? benchNodeId(path), lang: m0?.lang ?? (lang === 'verilog' ? 'verilog' : 'vhdl'),
    ...(m0 ?? {}), parts: [...(m0?.parts ?? [])].map((p) => ({ ...p })), wires: [...(m0?.wires ?? [])], cables: [...(m0?.cables ?? [])] };
  if (at?.spiHz) m.spiHz = at.spiHz;
  for (const n of sys.nodes.filter((x) => x.circuit && x !== at)) warnings.push(`${n.id}: a circuit of no board, not on the bench (${n.circuit})`);
  const used = new Set([...m.parts, ...m.wires, ...m.cables].map((x) => lc(x.id)));
  const freeId = (pfx) => { let k = 1; while (used.has(lc(`${pfx}${k}`))) k++; used.add(lc(`${pfx}${k}`)); return `${pfx}${k}`; };
  // (a new part to the right of the bench's parts, its top on the bench's first row)
  const right = () => Math.ceil(Math.max(0, ...m.parts.map((p) => (p.x ?? 0) + (defOf(p.type)?.size?.x1 ?? 6) + 4)));
  const settings = (n, kind) => Object.fromEntries(NODE_PROPS[kind].filter((k) => k !== 'links' && n[k] != null).map((k) => [k, n[k]]));
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.board)) {
    // (a device's own chip, #11297: a node with no board, its part told by its type)
    const chip = !n.board && n.chip ? `chip:${lc(n.chip)}` : null;
    const i = m.parts.findIndex((p) => lc(p.label || p.id) === lc(n.id) && (chip ? lc(p.type) === chip : defOf(p.type)?.board === n.board));
    if (i >= 0) { m.parts[i] = { ...m.parts[i], label: n.id, ...settings(n, n.kind) }; continue; }
    const type = chip && defOf(chip) ? chip : n.board && boardType(n.board);
    if (!type) return { error: `${n.id}: its board ${n.board ?? '(none)'} has no part to place on the bench` };
    const d = defOf(type);
    m.parts.push({ id: freeId(d?.prefix ?? 'X'), type, x: Math.ceil(right() - (d?.size?.x0 ?? 0)), y: Math.round(-(d?.size?.y0 ?? 0)), label: n.id, ...settings(n, n.kind) });
  }
  const mqtt = sys.links.filter((l) => l.kind === 'mqtt');
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.part)) {
    const k = PART_KINDS[n.kind], type = k.part, i = m.parts.findIndex((p) => p.type === type && lc(p.label || p.id) === lc(n.id));
    const links = k.network ? mqtt.filter((l) => [l.a, l.b].some((e) => lc(linkEnd(e)?.node) === lc(n.id))).map(({ id, a, b }) => ({ id, a, b })) : null;
    const props = { label: n.id, ...settings(n, n.kind), ...(links?.length ? { links } : {}) };
    if (i >= 0) m.parts[i] = { ...m.parts[i], ...props };
    else m.parts.push({ id: freeId(k.prefix), type, x: right(), y: 0, ...props });
  }
  for (const l of sys.links.filter((x) => x.kind !== 'mqtt')) if (!m.cables.some((c) => lc(c.id) === lc(l.id))) m.cables.push({ id: l.id, a: l.a, b: l.b, ...(l.shifter ? { shifter: true } : {}) });
  if (!m.cables.length) delete m.cables;
  return { path, model: m, warnings };
}

// ------------------------------------------------------------------ a bench-only project's System (#6433)
/** A bench part's definition as a System reads it, without the parts' library (core/circuit-parts.js, out of the page's
 *  start-up): a microcontroller's board part (its type its board's id), an FPGA board's (`fpga-<board>`), a device's own
 *  chip (`chip:<part>-<package>`, #6840, #7657: an FPGA node, not dropped), an instrument's (a Terminal, an MQTT broker);
 *  null for any other part. */
export function benchPartDef(type) {
  const t = String(type ?? '');
  if (mcuBoard(t)) return { kind: 'board', board: t };
  // (a microcontroller's chip, #7662: its board's)
  if (/^chip:[a-z0-9][a-z0-9-]*-[a-z]+\d+[a-z]*$/i.test(t)) return { kind: 'chip', ...(MCU_CHIP_BOARDS[t.toLowerCase()] ? { board: MCU_CHIP_BOARDS[t.toLowerCase()] } : {}) };
  const f = /^fpga-(.+)$/.exec(t);
  if (f) return { kind: 'board', board: f[1] };
  const node = Object.keys(INSTRUMENT_PARTS).find((k) => INSTRUMENT_PARTS[k] === t);
  return node ? { kind: 'node', node, prefix: PART_KINDS[node].prefix } : null;
}

// (a node's chip one its board takes, #10068: never replaced by the board's unsaid)
function chipRefusal(system) {
  const n = system.nodes.find((x) => mcuError(x));
  return n ? `device ${n.id}: ${mcuError(n)}` : null;
}

// a bench's System, read as a System document's (its node ids identifiers)
function readBench(m, path, project) {
  // (its System's name its own, `system`, a migrated document's; else after its project when it is known, as a new System
  // project's document was)
  const system = benchModelOf(m, { path, name: m.system ? String(m.system) : project ? String(project).replace(/\W/g, '_') : String(m.name ?? benchNodeId(path)), defOf: benchPartDef });
  const bad = system.nodes.find((n) => !isName(n.id));
  const why = bad ? nodeIdError(bad.id) : chipRefusal(system);
  return why ? { error: why } : { system };
}

/** Whether `path` is a project's bench (#6433; a System document of before is read only by its migration, #7925). */
export const isSystemSource = (path) => path === BENCH_PATH || path === FOLDER_BENCH_PATH || path === OLD_BENCH_PATH;
/** A processor board's single device project's bench of before (#5898, #6477): renamed bench.circ.json when the project
 *  opens (#6788, core/bench-migrate.js renameOldBench); read as its bench till then. */
export const OLD_BENCH_PATH = 'shield/shield.circ.json';

/** A project's bench (`files` its paths): `bench.circ.json` (#6431, #6433), a processor board's bench of before
 *  (`shield/shield.circ.json`, #6477, till it opens, #6788); null when it has none. A System document of before
 *  (`.sys.json`) is never it: only the migration reads one (core/bench-migrate.js, #7925), and one it refused is shown as
 *  a file, nothing run from it. */
export const benchFileOf = (files = []) => [BENCH_PATH, FOLDER_BENCH_PATH, OLD_BENCH_PATH].find((p) => files.includes(p)) ?? null;

/** A System's text as written to its file `path` (#6477): a System document's (writeSystem), or a bench-only project's
 *  bench's (`text` the bench's now; the System editor's save on it till it is retired): each node's settings written onto
 *  its part (its part's of before replaced), a new node's part placed, a removed node's part gone, a new link a cable, a
 *  broker's MQTT links its part's; the bench's other parts, wires and cables as they are. `defOf`: a part's definition
 *  (core/circuit-parts.js partDef: a new part placed by its size; the light one by default); `cables`: the System's links
 *  are all of the bench's cables (the System editor's model), a cable none of them is gone. */
export function systemFileText(path, system, text = '', { defOf = benchPartDef, cables = false } = {}) {
  if (!/\.circ\.json$/i.test(String(path ?? ''))) return writeSystem(system);
  const m0 = JSON.parse(text || 'null') ?? { format: 'silinx-circuit', version: 1, name: benchNodeId(path), parts: [], wires: [] };
  const id = benchNodeId(path), sys0 = normalizeSystem(system);
  const sys = sys0.nodes.some((n) => n.circuit === path) ? sys0 : { ...sys0, nodes: [...sys0.nodes, { id, kind: 'circuit', circuit: path, interfaces: [] }] };
  const r = benchFromSystem(sys, { [id]: m0 }, { defOf, boardType: (b) => (mcuBoard(b) ? b : b ? `fpga-${b}` : null) });
  if (r.error) throw new Error(r.error);
  const KEYS = new Set(Object.values(NODE_PROPS).flat()), ids = new Set(sys.nodes.map((n) => lc(n.id)));
  const parts = r.model.parts.filter((p) => !partNodeKind(p, benchPartDef(p.type)) || ids.has(lc(p.label || p.id))).map((p) => {
    const kind = partNodeKind(p, benchPartDef(p.type)), n = kind && sys.nodes.find((x) => x.kind === kind && lc(x.id) === lc(p.label || p.id));
    if (!n) return p;
    const out = Object.fromEntries(Object.entries(p).filter(([k]) => !KEYS.has(k)));
    for (const k of NODE_PROPS[kind]) {
      if (k === 'links') { const ls = sys.links.filter((l) => l.kind === 'mqtt' && [l.a, l.b].some((e) => lc(linkEnd(e)?.node) === lc(n.id))).map(({ id: lid, a, b }) => ({ id: lid, a, b })); if (ls.length) out.links = ls; }
      else if (n[k] != null && !(typeof n[k] === 'object' && !Array.isArray(n[k]) && !Object.keys(n[k]).length)) out[k] = n[k];
    }
    return out;
  });
  // (its links all of its cables, the System editor's: a cable its link is no more, gone)
  const kept = cables ? (r.model.cables ?? []).filter((c) => sys.links.some((l) => lc(l.id) === lc(c.id))) : r.model.cables;
  const out = { ...r.model, parts, ...(kept?.length ? { cables: kept } : {}) };
  if (!kept?.length) delete out.cables;
  return `${JSON.stringify(out, null, 2)}\n`;
}
