// A digital circuit's part modules (#4216): its generated HDL (core/circuit-hdl.js) holds the circuit's own module and,
// before it, an entity or module of each of its ICs (core/circuit-hdl-ics.js: <circuit>_sn74ls47…), which only the
// circuit instantiates. Those are the circuit's, not modules of the project: no row of the Design pane, no entry of a
// module picker (Instantiate module, a test bench's module to test, the schematic's symbols; the MCP's test_bench_wizard,
// rename_module, convert_module); synthesis and simulation compile the file as it is. A circuit's HDL is known by its
// header (its first lines: its module, its description, the circuit editor its generator). And every module of a project
// a part of the circuits' (#6839), below. Isomorphic module.
import { dip } from './circuit-ics.js';
import { blockMarkOf } from './schdoc-hdl.js';
import { composition, moduleHdls } from './symlib.js';

// (a description of several lines, its others indented, #6315)
const HEADER = /^(?:--|\/\/)=+\r?\n(?:--|\/\/) (?:Entity|Module) +: ([A-Za-z][A-Za-z0-9_]*)\r?\n(?:--|\/\/) Description : the digital circuit [^\n]*\r?\n(?:(?:--|\/\/) {2,}[^\n]*\r?\n)*(?:--|\/\/) Generator +: Silinx circuit editor\b/;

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
 * modulesFromLibrary's) from the file `file`: { def } or { error } (a port neither an input nor an output, no port).
 */
export function modulePart(mod, file = '') {
  const ports = mod.ports ?? [];
  const odd = ports.find((p) => p.dir !== 'in' && p.dir !== 'out');
  if (odd) return { error: `its port ${odd.name} is ${odd.dir}: a module part's pins are inputs or outputs` };
  if (!ports.length) return { error: 'it has no port' };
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
// (core/schdoc-hdl.js blockMarkOf: CNT2 for a schematic's counter), or null
function blockComposition(name, text) {
  const blk = text ? blockMarkOf(text, name) : null;
  return blk ? composition(blk.type, blk.params) : null;
}

// the levels of a composition below its top (INC2, HA under CNT2), each a part (#7052): its module the level's, its HDL
// generated from the composition (every level it holds, the lowest first), written into the circuit's HDL by core/circuit-hdl.js
function levelParts(comp) {
  const out = [];
  const below = (name, seen = new Set()) => {
    if (seen.has(name)) return seen;
    seen.add(name);
    for (const s of comp.modules.find((m) => m.name === name).doc.symbols) if (s.type === 'module') below(s.params.module, seen);
    return seen;
  };
  let hdl = null;
  const hdlOf = () => (hdl ??= { vhdl: moduleHdls(comp, 'vhdl'), verilog: moduleHdls(comp, 'verilog') });
  for (const m of comp.modules.filter((x) => x.name !== comp.top)) {
    const r = modulePart({ name: m.name, ports: m.ports.map(({ side, ...q }) => q) });   // eslint-disable-line no-unused-vars
    if (r.error) continue;
    const names = below(m.name);
    Object.assign(r.def, { fromModule: `${comp.symbol}'s composition`, level: comp.symbol });
    r.def.kicad = { value: m.name, description: `${m.name}, a level of the ${comp.symbol} symbol's composition` };
    // (its HDL and its levels', the lowest first: each { name, vhdl, verilog }, made when the circuit's HDL is)
    Object.defineProperty(r.def, 'hdls', { enumerable: true, get: () => hdlOf().vhdl.filter((x) => names.has(x.name)).map((x) => ({ name: x.name, vhdl: x.code, verilog: hdlOf().verilog.find((y) => y.name === x.name).code })) });
    out.push(r.def);
  }
  return out;
}

/**
 * The parts of a project's modules (`modules`: { name: { ports, file? } }, modulesFromLibrary's): { defs, skipped: [{
 * module, reason }] }. `exclude`: the modules left out (a circuit's own module: a circuit never holds itself), by name in
 * lower case. `sources` ({ path: text }, its HDL files' texts): a palette block of a schematic (#7052, as the Design pane
 * shows it) named by its symbol (CNT2: what is placed is its module), its composition's levels below it (INC2, HA) parts
 * of their own, after the modules (a project's module of the same name kept).
 */
/** Why a C / C++ source's module is no part of a bench or a circuit (#7194, the project model #7189's Compatibility: it runs in a
 *  microcontroller, or in an FPGA through HLS). */
export const C_ON_BENCH = 'a C / C++ source runs in a microcontroller, or in an FPGA through HLS: not on a bench nor in a circuit';
const C_SOURCE = /\.(c|cpp|cc|cxx)$/i;

export function moduleParts(modules = {}, { exclude = [], sources = null } = {}) {
  const out = new Set(exclude.map((x) => String(x).toLowerCase())), defs = [], skipped = [], levels = new Map();
  for (const [name, mod] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
    if (out.has(name.toLowerCase())) continue;
    // (a C / C++ source's: not a chip of the bench, #7194)
    if (C_SOURCE.test(String(mod.file ?? ''))) { skipped.push({ module: name, reason: C_ON_BENCH }); continue; }
    const r = modulePart({ ...mod, name: mod.name ?? name }, mod.file ?? '');
    if (r.error) { skipped.push({ module: name, reason: r.error }); continue; }
    const comp = sources ? blockComposition(mod.name ?? name, sources[mod.file]) : null;
    if (comp) {
      Object.assign(r.def, { title: comp.symbol, palette: { symbol: comp.symbol, module: r.def.module } });
      r.def.kicad = { value: comp.symbol, description: `${comp.symbol}, the palette's symbol, the project's module ${r.def.module}${mod.file ? ` (${mod.file})` : ''}` };
      for (const d of levelParts(comp)) if (!levels.has(d.type)) levels.set(d.type, d);
    }
    defs.push(r.def);
  }
  const taken = new Set(defs.map((d) => d.type));
  return { defs: [...defs, ...[...levels.values()].filter((d) => !taken.has(d.type))], skipped };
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
