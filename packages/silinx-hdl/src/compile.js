// Front-end driver: parse a set of sources and build the library; elaborate a top.
import { parse as parseVerilog } from './verilog/parser.js';
import { parse as parseVhdl } from './vhdl/parser.js';
import { buildLibrary, elaborate, implRoots, topCandidates } from './elaborate.js';
import { Simulator } from './simulator.js';
import { MATH_REAL_SOURCE, usesMathReal } from './vhdl/math-real.js';
import { flattenInterfaces } from './verilog/sv-interfaces-lazy.js';   // (loaded on first use, #8034: loadPrimitives loads it)

export function langOfPath(p) {
  return /\.(vhd|vhdl)$/i.test(p) ? 'vhdl' : /\.(v|vh|sv)$/i.test(p) ? 'verilog' : null;
}

// sources: [{ path, text, lang?, role? }]
// A parser that throws (a bug of Silinx's, not of the design) is the file's error: the project still
// opens, and the message names the file instead of failing the whole compile (#395).
function parseOne(lang, s, parse) {
  try { return parse(); } catch (e) {
    return { lang, file: s.path, units: [], errors: [{ file: s.path, line: 1, col: 1, message: `internal error reading this file: ${e.message}`, severity: 'error' }] };
  }
}

// The parses kept (#4773): a file's parse used again while its text, its language, the texts it includes and the
// SystemVerilog package types it was read with are the same, so that a live check as one types parses the file
// changed only (compile's keep, the live check's). The last KEEP files' (by path and language); each compile gets a
// copy of its own (structuredClone, about a third of a parse's time): what compile adds to a parse, and what
// buildLibrary and the elaboration change in its units (an entity's declarations with its architecture's), never
// reach the parse kept.
const KEEP = 512;
const parses = new Map();   // `${lang}\0${path}\0${types}` -> { text, includes: [[name, text]], result }, the oldest first
const stats = { parsed: 0, reused: 0 };
/** How many files compile parsed and how many parses it used again (tests). */
export const parseStats = () => ({ ...stats });

function parseKept(lang, s, include, typeNames) {
  const key = `${lang}\0${s.path}\0${typeNames ? [...typeNames].sort().join(',') : ''}`;
  const kept = parses.get(key);
  parses.delete(key);
  if (kept && kept.text === s.text && kept.includes.every(([name, text]) => include(name) === text)) {
    parses.set(key, kept);
    stats.reused++;
    return structuredClone(kept.result);
  }
  const includes = [];
  const inc = name => { const text = include(name); includes.push([name, text]); return text; };
  inc.path = include.path;
  const result = parseOne(lang, s, () => (lang === 'vhdl' ? parseVhdl(s.text, s.path) : parseVerilog(s.text, s.path, typeNames ? { include: inc, typeNames } : { include: inc })));
  stats.parsed++;
  parses.set(key, { text: s.text, includes, result: structuredClone(result) });
  while (parses.size > KEEP) parses.delete(parses.keys().next().value);
  return result;
}

/** keep: the parses kept from one compile to the next (#4773: the live check's worker). */
export function compile(sources, { keep = false } = {}) {
  // ieee.math_real: its VHDL part (constants, UNIFORM) compiled with the design that uses it
  if (sources.some(s => (s.lang || langOfPath(s.path)) === 'vhdl' && s !== MATH_REAL_SOURCE && usesMathReal(s.text)) && !sources.includes(MATH_REAL_SOURCE)) sources = [MATH_REAL_SOURCE, ...sources];
  // SystemVerilog's interfaces and modports, flattened (#8034): the sources rewritten, their errors the library's
  const flat = flattenInterfaces(sources.map(s => ({ ...s, lang: s.lang || langOfPath(s.path) })));
  const original = new Map(flat.sources.map((s, k) => [s, sources[k]]));
  sources = flat.sources;
  const parsed = [];
  // Verilog `include "name": a project file of that path (or base name); a library's file, of its folder (its incdir:
  // Accellera's UVM's src/, #8665, whose base names repeat)
  // (include.path(name): that file's path, which its errors and locations name, #8884)
  const fileOf = name => {
    const base = name.split(/[\\/]/).pop();
    return sources.find(x => x.path === name) || sources.find(x => x.incdir && x.path === `${x.incdir}/${name}`) || sources.find(x => String(x.path).split(/[\\/]/).pop() === base);
  };
  const include = name => fileOf(name)?.text ?? null;
  include.path = name => fileOf(name)?.path ?? null;
  for (const s of sources) {
    const lang = s.lang || langOfPath(s.path);
    if ((lang !== 'vhdl' && lang !== 'verilog') || s.header) continue;   // (a header: included, not compiled alone)
    const r = keep ? parseKept(lang, s, include) : parseOne(lang, s, () => (lang === 'vhdl' ? parseVhdl(s.text, s.path) : parseVerilog(s.text, s.path, { include })));
    r.role = s.role || 'design';
    if (s.netlist) r.netlist = true;
    r.text = original.get(s)?.text ?? s.text;   // (design checks: suppression comments, use clauses; a file as written)
    const used = flat.uses.get(s.path);
    if (used) r.sv = [...(r.sv || []), ...used].sort((a, b) => a.line - b.line);
    r.src = s;
    parsed.push(r);
  }
  // SystemVerilog packages' type names, for the files that use them (`w_t x;` after `import p::*;`
  // reads as a declaration only when w_t is known to be a type): those files are read again
  // (again while new names appear: a package that uses another package's types is read whole only
  // once those are known)
  const typeNames = new Set();
  for (let round = 0; round < 8; round++) {
    const n0 = typeNames.size;
    for (const r of parsed) if (r.lang === 'verilog') for (const u of r.units) if (u.kind === 'package') for (const d of u.decls) if (d.kind === 'type' || d.kind === 'class' || d.kind === 'classfwd') typeNames.add(d.name);   // (a package's classes too, #8804)
    if (typeNames.size === n0) break;
    for (let k = 0; k < parsed.length; k++) {
      const r = parsed[k];
      // (and a port `w_t a` read as an interface's while w_t was not known to be a type, #8034)
      const typedPort = r.units.some(u => (u.ports || []).some(p => p.iface && typeNames.has(p.iface)));
      if (r.lang !== 'verilog' || (!typedPort && !r.errors.some(e => e.severity === 'error'))) continue;
      const again = keep ? parseKept('verilog', r.src, include, typeNames) : parseOne('verilog', r.src, () => parseVerilog(r.src.text, r.src.path, { include, typeNames }));
      Object.assign(again, { role: r.role, text: r.text, src: r.src, ...(r.netlist ? { netlist: true } : {}) });
      parsed[k] = again;
    }
  }
  for (const r of parsed) delete r.src;
  for (const r of parsed) if (r.netlist) for (const u of r.units) u.netlist = true;   // (a simulation model's: architectures.js, #10264)
  for (const r of parsed) if (r.role === 'library') for (const u of r.units) u.library = true;   // (a library's, UVM's: sv-class.js's checkClasses, #8665)
  for (const e of flat.errors) parsed.find(r => r.file === e.file)?.errors.push(e);
  // (a port of an interface no source defines: the parser's interface port, left as it is; one of an interface defined,
  // left by its error, said once)
  for (const r of parsed) for (const u of r.units) for (const p of u.ports || []) if (p.iface && !flat.names?.has(p.iface)) r.errors.push({ file: r.file, line: p.loc?.line || 1, col: p.loc?.col || 1, severity: 'error', message: `module ${u.name}: its port '${p.name}' is of interface '${p.iface}', which no source defines` });
  const lib = buildLibrary(parsed);
  lib.parsed = parsed;
  return lib;
}

export { elaborate, implRoots, topCandidates };

// Convenience: compile + elaborate + simulate (used by tests and the CLI).
export function simulate(sources, top, { until = Infinity, files, maxDeltas, plusargs } = {}) {
  const lib = compile(sources);
  // (an elaboration that throws, a bug of Silinx's such as a stack overflow: the design's error, not thrown, #2577)
  let design;
  try { design = elaborate(lib, top); } catch (e) {
    design = { top: null, signals: [], procs: [], diags: [{ file: sources[0]?.path ?? '', line: 1, col: 1, message: `internal error elaborating '${top}': ${e.message}`, severity: 'error' }] };
  }
  const errors = [...lib.errors, ...design.diags].filter(d => d.severity === 'error');
  if (errors.length) return { lib, design, errors, sim: null };
  const fileMap = new Map(files || sources.map(s => [s.path, s.text]));
  const sim = new Simulator(design, { files: fileMap, maxDeltas, ...(plusargs ? { plusargs } : {}) });   // (the run's plusargs, #9140)
  const status = sim.run(until);
  return { lib, design, errors, sim, status };
}
