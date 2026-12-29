// Silinx - the names an instance has in a VHDL file's Verilog (#11676): its module's, its ports' and its parameters', as the unit it is of
// has them. VHDL does not tell the case of a name, Verilog does, and a file's names are spelled as that file first writes them. Loaded with the
// translation of a source (core/translate.js), not at the page's start: the primitives' library is here. Isomorphic ES module.
import { langOfPath } from './compile.js';
import { parse as parseVerilog } from './verilog/parser.js';
import { spellings } from './translate-source.js';
import { reservedInVerilog } from './translate-util.js';
import { UNISIM_SOURCE, isUnisimPrimitive, primitiveSources, usesUnisim } from './unisim.js';

const bare = text => text.replace(/--.*$/gm, '');
// the text of a declaration of `name` ('entity' or 'component'), or null
const declared = (text, kind, name) => new RegExp(`\\b${kind}\\s+${name}\\b[\\s\\S]*?\\bend\\b`, 'i').exec(bare(text))?.[0] ?? null;
const firstOf = (sources, kind, name) => { for (const s of sources) { const t = declared(s.text, kind, name); if (t) return spellings(t); } return null; };

// a module's of a Verilog source of the project
function inVerilog(sources, name) {
  for (const s of sources) {
    if (langOfPath(s.path) !== 'verilog' || !new RegExp(`\\b${name}\\b`, 'i').test(s.text)) continue;
    let units = [];
    try { units = parseVerilog(s.text, s.path).units || []; } catch { /* a source with errors: its own check says them */ }
    const m = units.find(u => u.kind === 'module' && u.name.toLowerCase() === name);
    if (m) return new Map([m, ...(m.ports || []), ...(m.params || [])].map(x => [x.name.toLowerCase(), x.name]));
  }
  return null;
}

/** The spelling, a function of a name in lower case, of the names of the unit `name` that an instance is of; null when nothing declares it.
 *  file: the text of the design's file where its entity is, or null; sources: the project's, the translated one's first. In this order: an
 *  entity of the project (as its own translation writes it, a reserved word renamed), a module of a Verilog source, a primitive of the
 *  library that the design uses, a component declared for something else (a netlist's). */
export function namesOf(name, { file, sources }) {
  if (file != null) {
    const spell = spellings(file);
    return n => (reservedInVerilog(spell(n)) ? `${spell(n)}_` : spell(n));
  }
  const module = inVerilog(sources, name);
  if (module) return n => module.get(n) ?? n;
  const vhdl = sources.filter(s => langOfPath(s.path) === 'vhdl');
  const library = firstOf([...primitiveSources(vhdl), ...(isUnisimPrimitive(name) ? [UNISIM_SOURCE] : [])], 'entity', name);
  if (library) return library;
  const component = firstOf(vhdl, 'component', name);
  // (a primitive with no model here: Xilinx's are all in capitals)
  return component ?? (vhdl.some(s => usesUnisim(s.text)) ? n => n.toUpperCase() : null);
}
