// Silinx - the HDL front end's part of the open synthesis (#1674, the toolchain's separation, #1651): an elaborated
// design (core/elaborate.js) as the toolchain's synthesis input, one flat SystemVerilog module (core/synth-verilog.js)
// with its hints, which packages/silinx-fpga/src/synth-open.js synthesizeVerilog synthesizes with Yosys; and the open flow's front end
// (flowFrontEnd, its io.frontEnd, #1675).
//
//   synthesisInput(design) = { text, top, warnings, recursive, shiftArrays, bitStarts, instances, ranges, idle, gates }
//   const r = await synthesizeOpen(design, { family: 'spartan3e', run, onLine })   (r: synthesizeVerilog's)
import { compile, elaborate } from './compile.js';
import { primitiveSources } from './unisim.js';
import { synthesisSources } from './translate-off.js';
import { toVerilog } from './synth-verilog.js';
import { resolveTristates } from '../packages/silinx-hdl/src/synth-tristate.js';
import { dropIdleDrivers, idleInouts } from '../packages/silinx-hdl/src/synth-idle-inouts.js';
import { pullsToPads } from '../packages/silinx-hdl/src/pull-cells.js';
import { designChecks } from './lint.js';
import { vhdlTypeErrors } from './lint-vhdl-types.js';
import { gateAssignments, synthesizeVerilog } from '../packages/silinx-fpga/src/index.js';

// the flat Verilog (text, its top module), the front end's warnings, the arrays of registers written as shift
// registers (Yosys's warning on them expected), the registers of VHDL's type bit with no value written (bitStarts, the
// Spartan-3E's start at 0, packages/silinx-fpga/src/synth-bit-starts.js, #11567), the functions that call themselves (what a crash of
// Yosys is), the primitives' instances with their lines (an error on one, #10882), the ports' own ranges (the flat module's are
// [n-1:0], #11628), the bits of its inout buses that nothing drives beside others that are (idle, #11647), and the gates of the
// design's single-bit assignments (a design written as gates gets its carry chains recovered, packages/silinx-fpga/src/carry-chain.js, #77)
export function synthesisInput(given) {
  const pulls = pullsToPads(given), kept = dropIdleDrivers(pulls.design), { design: resolved, warnings: tri } = resolveTristates(kept.design, { idle: kept.idle }), { design, idle } = idleInouts(resolved), said = [...pulls.warnings, ...tri];
  const { text, top, warnings, recursive, shiftArrays = [], bitStarts = [], instances = [], ranges } = toVerilog(design);
  return { text, top, warnings: [...said, ...warnings], recursive, shiftArrays, bitStarts, instances, ...(ranges && { ranges }), ...(idle.length && { idle }), gates: gateAssignments(design) };
}

// Synthesize an elaborated design: its synthesis input, synthesized by synthesizeVerilog (its options and its result)
export async function synthesizeOpen(design, options = {}) {
  return synthesizeVerilog(synthesisInput(design), options);
}

// The open flow's front end (packages/silinx-fpga/src/open-flow-core.js io.frontEnd, #1675): the sources ([{ path, lang, text }]) compiled with
// the UNISIM primitives they use and `top` elaborated (with these generics); { errors: ['file:line message'] of the
// sources and the elaboration, input(): the design's synthesis input (synthesisInput) }; the sources as synthesis reads
// them (no translate_off region, core/translate-off.js, #3901); warnings: ['"file" line N: message'] of the sources and the
// elaboration, each once, none of a primitive's (#11158: no Check Syntax said them, or runFlow's spec.checked)
export function flowFrontEnd(sources, top, { generics } = {}) {
  const srcs = synthesisSources(sources);
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  const design = generics ? elaborate(lib, top, { generics }) : elaborate(lib, top);
  // (a signal driven twice, or an input driven, #10415, and VHDL whose expressions have the wrong types, #9697: refused here
  // too, with their lines, for a bench's device and a build with no Check Syntax before it; one message for a line, its
  // drivers'. Of two drivers that are the same thing the synthesis gets one. The sources do not say their standards)
  const spare = new Set(), driven = designChecks(lib, design, { lint: false, spare }).filter(d => d.check === 'multi-driver' || d.check === 'mode-in');
  const types = vhdlTypeErrors(lib, design).filter(e => !driven.some(d => d.file === e.file && d.line === e.line));
  const errors = [...lib.errors, ...design.diags, ...driven, ...types].filter(d => d.severity === 'error').map(e => `${e.file}:${e.line} ${e.message}`);
  const own = new Set(sources.map(s => s.path));
  const warnings = [...new Set([...lib.errors, ...design.diags].filter(d => d.severity === 'warning' && own.has(d.file)).map(e => `"${e.file}" line ${e.line}: ${e.message}`))];
  return { errors, warnings, input: () => synthesisInput(spare.size ? { ...design, procs: design.procs.filter(p => !spare.has(p)) } : design) };
}
