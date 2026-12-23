// Convert to Schematic of a circuit's tests (#3901): a circuit converted with elkjs, its schematic's HDL generated, and
// proved to do what the circuit's digital model does (core/circuit-digital.js, the reference).
import ELK from 'elkjs/lib/elk.bundled.js';
import { circuitToSchematic } from '../core/circuit-to-sch.js';
import { generateHdl, modulesFromLibrary, normalizeDoc } from '../core/schdoc.js';
import { compile } from '../core/compile.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { synthesisSources, synthesisText } from '../core/translate-off.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const elk = new ELK();
export const convert = (m, o = {}) => circuitToSchematic(m, { layout: (g) => elk.layout(g), ...o });

/** The conversion's schematic's HDL: { sources (its ICs' modules' first), diagnostics }. */
export function schematicHdl(r, lang) {
  const ext = lang === 'verilog' ? '.v' : '.vhd', own = r.modules.map((x) => ({ path: x.path, text: x.text, lang }));
  const modules = modulesFromLibrary(compile(own), { sources: Object.fromEntries(own.map((x) => [x.path, x.text])) });
  const g = generateHdl(normalizeDoc(r.doc), { lang, modules });
  return { sources: [...own, { path: `src/${r.doc.name}${ext}`, text: g.code, lang }], diagnostics: g.diagnostics.map((d) => `${d.severity}: ${d.message}`) };
}

/** The circuit `m` converted in the language `lang` against its digital model: { r (the conversion), diagnostics, compiled
 *  (its HDL's messages), status, warnings (the proof's) }. */
export async function proved(m0, lang) {
  const m = { ...m0, lang }, r = await convert(m);
  if (r.errors) return { r };
  const { sources, diagnostics } = schematicHdl(r, lang), lib = compile(sources);
  // (both as synthesis reads them: a chip's Verilog has an always block of the simulation's alone, #9741)
  const v = await verifyEquivalence(synthesisSources(sources), { top: r.doc.name, reference: m.name, depth: 8, run: yosysNode,
    referenceSources: [{ path: `ref${lang === 'verilog' ? '.v' : '.vhd'}`, text: synthesisText(generateCircuit(m, lang).code), lang }] });
  return { r, diagnostics, compiled: lib.errors.map((e) => e.message), status: v.status, warnings: v.warnings ?? [], why: v.errors ?? v.differs };
}
/** The conversion's symbols: { type: how many } (a module's `module <name>`). */
export const symbolsOf = (r) => { const n = {}; for (const s of r.doc.symbols) { const k = s.type === 'module' ? `module ${s.params.module}` : s.type; n[k] = (n[k] || 0) + 1; } return n; };
