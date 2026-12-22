// A digital circuit's part modules (#4216): its generated HDL (core/circuit-hdl.js) holds the circuit's own module and,
// before it, an entity or module of each of its ICs (core/circuit-hdl-ics.js: <circuit>_sn74ls47…), which only the
// circuit instantiates. Those are the circuit's, not modules of the project: no row of the Design pane, no entry of a
// module picker (Instantiate module, a test bench's module to test, the schematic's symbols; the MCP's test_bench_wizard,
// rename_module, convert_module); synthesis and simulation compile the file as it is. A circuit's HDL is known by its
// header (its first lines: its module, its description, the circuit editor its generator). And every module of a project
// a part of the circuits' (#6839), below. Isomorphic module.
import { dip } from './circuit-ics.js';
import { blockMarkOf } from './schdoc-hdl.js';
import { composition } from './symlib.js';
import { BENCH_NOT_MODULE, deviceHolders } from './bench-flatten.js';

// the project's bench's circuit (#7780: core/bench-doc.js BENCH_PATH's)
const BENCH_FILE = 'bench.circ.json';

// (a description of several lines, its others indented, #6315)
const HEADER = /^(?:--|\/\/)=+\r?\n(?:--|\/\/) (?:Entity|Module) +: ([A-Za-z][A-Za-z0-9_]*)\r?\n(?:--|\/\/) Description : the digital circuit [^\n]*\r?\n(?:(?:--|\/\/) {2,}[^\n]*\r?\n)*(?:--|\/\/) Generator +: Silinx circuit editor\b/;

// (its devices' line, #7716: core/circuit-hdl.js's)
const DEVICES = /^(?:--|\/\/) Devices +: \S/m;
// whether a generated HDL text is a circuit's holding devices: by the project's circuits (`holders`, core/bench-flatten.js
// deviceHolders), its own devices' and its sub-circuits' (#7772: a sub-circuit changed leaves its parents' HDL as it was); by its header's Devices line, its own
// devices' alone, when its circuit is not among them
const holdsDevices = (text, holders) => {
  const name = circuitModuleOf(text);
  return name != null && (holders(name) ?? DEVICES.test(String(text).split(/\r?\n(?:--|\/\/)=+\r?\n/)[0] ?? ''));
};

/** The circuit's module a generated HDL text is of (its header's), or null for any other text. */
export function circuitModuleOf(text) {
  const r = HEADER.exec(String(text ?? ''));
  return r ? r[1] : null;
}

/** The part modules of the circuits' HDL among `sources` ([{ path, text }]) in the compiled `lib`: a Set of their names
 *  in lower case (every module of such a file but the circuit's own). */
export function circuitPartModules(lib, sources) {
  const own = new Map();
  for (const s of sources || []) { const top = circuitModuleOf(s.text); if (top) own.set(s.path, top.toLowerCase()); }
  const out = new Set();
  if (!own.size) return out;
  for (const m of lib?.modules?.values() || []) {
    const top = own.get(m.file);
    if (top && m.kind !== 'package' && m.name.toLowerCase() !== top) out.add(m.name.toLowerCase());
  }
  return out;
}

/** The modules of `lib` that are the project's: without the circuits' part modules (circuitPartModules). */
export function projectModulesOf(lib, sources) {
  const parts = circuitPartModules(lib, sources);
  return [...(lib?.modules?.values() || [])].filter((m) => !parts.has(m.name.toLowerCase()));
}

// ------------------------------------------------------------------ the project's modules as parts (#6839)
// Every module of a project is a part of the Circuit editor (#6839; Pedro: a module, HDL, FSM, ASM, Petri net…, exists
// as a part inside the circuit too, made on its own and ready to use): a chip of its own, a DIP, its inputs on its bottom
// row and its outputs on its top row, a pin a bit (a vector port's bits each a pin, seg[6] … seg[0]), its name on its
// body. It is modelled by its module, as a KiCad part modelled by one (#4283, kind 'model'): the circuit's HDL instantiates
// it, Try it runs it live (core/circuit-live-model.js). Made again from the project's modules as they change.

/** A module part's type: module:<the module's name, in lower case>. */
export const modulePartType = (name) => `module:${String(name).toLowerCase()}`;
/** Whether a part's type is a module's. */
export const isModulePart = (type) => /^module:/.test(String(type ?? ''));

// a port's indexes, left to right: its type's range (VHDL's (7 downto 0), (0 to 7)), else its width's, msb first
function indexes({ width = 1, type = '' }) {
  const m = /\(\s*(\d+)\s+(downto|to)\s+(\d+)\s*\)/i.exec(String(type));
  const [l, r] = m ? [Number(m[1]), Number(m[3])] : [width - 1, 0];
  const out = [];
  for (let i = l; ; i += l > r ? -1 : 1) { out.push(i); if (i === r) break; }
  return out;
}

/**
 * The part of the module `mod` ({ name, ports: [{ name, dir, width, type? }] }, core/schdoc-from-hdl.js
 * modulesFromLibrary's) from the file `file`: { def } or { error } (a port neither an input nor an output, no port but a
 * circuit's holding devices, `circuit`, #7716).
 */
export function modulePart(mod, file = '', { circuit = false } = {}) {
  const ports = mod.ports ?? [];
  const odd = ports.find((p) => p.dir !== 'in' && p.dir !== 'out');
  if (odd) return { error: `its port ${odd.name} is ${odd.dir}: a module part's pins are inputs or outputs` };
  // (a circuit's holding devices may have none, #7716: a sub-circuit of the bench holding devices alone, a box of its own)
  if (!ports.length && !circuit) return { error: 'it has no port' };
  const bits = (dir) => ports.filter((p) => p.dir === dir).flatMap((p) => ((p.width ?? 1) > 1
    ? indexes(p).map((i) => ({ name: `${p.name}[${i}]`, dir, port: p.name, bit: i }))
    : [{ name: p.name, dir, port: p.name }]));
  const ins = bits('in'), outs = bits('out');
  const n = 2 * Math.max(ins.length, outs.length, 2), at = dip(n);
  // (its inputs on the bottom row, pin 1 on its left; its outputs on the top row, left to right: pins n, n-1…)
  const pins = [...ins.map((q, k) => ({ n: k + 1, ...q, ...at(k + 1) })), ...outs.map((q, j) => ({ n: n - j, ...q, ...at(n - j) }))].sort((a, b) => a.n - b.n);
  const name = String(mod.name);
  // (its ports and their bits' indexes, left to right: a vector's Verilog concatenation's order, joinBits)
  const vectors = Object.fromEntries(ports.filter((p) => (p.width ?? 1) > 1).map((p) => [p.name, indexes(p)]));
  return { def: { type: modulePartType(name), title: name, kind: 'model', module: name, fromModule: file || true, behaves: null, dip: n, pins, vectors,
    kicad: { value: name, description: `The project's module ${name}${file ? ` (${file})` : ''}` } } };
}

// a palette block's composition (#7052): the composition of the symbol a module of `file`'s text was drawn as
// (core/schdoc-hdl.js blockMarkOf: CNT2 for a schematic's counter), or null: Silinx's, no part of the project's (#7488)
function blockComposition(name, text) {
  const blk = text ? blockMarkOf(text, name) : null;
  return blk ? composition(blk.type, blk.params) : null;
}


/**
 * The parts of a project's modules (`modules`: { name: { ports, file? } }, modulesFromLibrary's): { defs, skipped: [{
 * module, reason }] }. `exclude`: the modules left out (a circuit's own module: a circuit never holds itself), by name in
 * lower case. `sources` ({ path: text }, its HDL files' texts): a palette block of a schematic left out, its HDL Silinx's,
 * and its composition's levels (#7488, the Modules' rule, #7397; #7052 listed them). `circuits` ({ path: text or model }, its
 * drawings' texts, the .circ.json read): which circuits with no port hold devices, themselves or through their
 * sub-circuits (#7772).
 */
/** Why a C / C++ source's module is no part of a bench or a circuit (#7194, the project model #7189's Compatibility: it runs in a
 *  microcontroller, or in an FPGA through HLS). */
export const C_ON_BENCH = 'a C / C++ source runs in a microcontroller, or in an FPGA through HLS: not on a bench nor in a circuit';

const benchSource = (file, text) => file === BENCH_FILE || (!String(file ?? '').includes('/') && /^(?:--|\/\/) Description : the digital circuit bench\.circ\.json\s*$/m.test(String(text ?? '')));
const C_SOURCE = /\.(c|cpp|cc|cxx)$/i;

/** Why a palette block's module is no project module's part (#7488): its HDL Silinx's, made for a schematic's symbol. */
const PALETTE_BLOCK = 'a palette block of a schematic: its HDL is Silinx\'s, made for its symbol';

export function moduleParts(modules = {}, { exclude = [], sources = null, circuits = null } = {}) {
  const out = new Set(exclude.map((x) => String(x).toLowerCase())), defs = [], skipped = [], holders = deviceHolders(circuits);
  for (const [name, mod] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
    if (out.has(name.toLowerCase())) continue;
    // (a C / C++ source's: not a chip of the bench, #7194)
    if (C_SOURCE.test(String(mod.file ?? ''))) { skipped.push({ module: name, reason: C_ON_BENCH }); continue; }
    // (the bench's own: the project's root, no part, #7780)
    if (benchSource(mod.file, sources?.[mod.file])) { skipped.push({ module: name, reason: BENCH_NOT_MODULE }); continue; }
    const r = modulePart({ ...mod, name: mod.name ?? name }, mod.file ?? '', { circuit: !!sources && holdsDevices(sources[mod.file], holders) });
    if (r.error) { skipped.push({ module: name, reason: r.error }); continue; }
    // (a palette block of a schematic, its HDL Silinx's: no part of the project's, nor its composition's levels, #7488: the
    // Modules' rule, #7397)
    if (sources && blockComposition(mod.name ?? name, sources[mod.file])) { skipped.push({ module: name, reason: PALETTE_BLOCK }); continue; }
    defs.push(r.def);
  }
  return { defs, skipped };
}

/** A module part's pin's key in its live model's inputs and outputs: its port, or port[bit]. */
export const pinKey = (q) => (q.bit == null ? q.port : `${q.port}[${q.bit}]`);

/**
 * A port map's associations (`map`: [[formal, actual]], a bit's formal port[bit]) in `lang` ('vhdl' | 'verilog'): VHDL's
 * a bit each, seg(6) => n6; Verilog's a vector port's bits joined in its declaration's order (`vectors`: a module part's,
 * its ports' indexes left to right), .seg({n6, …, n0}): the pairs [formal, actual] to write.
 */
export function joinBits(map, lang, vectors = {}) {
  const out = [], at = new Map();
  for (const [f, a] of map) {
    const m = /^([A-Za-z][A-Za-z0-9_]*)\[(\d+)\]$/.exec(f);
    if (!m) { out.push([f, a]); continue; }
    if (lang === 'vhdl') { out.push([`${m[1]}(${m[2]})`, a]); continue; }
    if (!at.has(m[1])) { at.set(m[1], out.length); out.push([m[1], new Map()]); }
    out[at.get(m[1])][1].set(Number(m[2]), a);
  }
  return out.map(([f, a]) => [f, a instanceof Map ? `{${(vectors[f] ?? [...a.keys()].sort((x, y) => y - x)).map((i) => a.get(i)).join(', ')}}` : a]);
}
