// Silinx HLS against the host's C compiler (#9760): a random C program (test/corpus/writers-c-gen.mjs) compiled and run,
// in the C simulation (core/c-interp.js), and its function as hardware in VHDL and in Verilog, co-simulated against the
// C simulation (core/c-cosim.js): the same results in all four.
import { simulateC } from '../../core/c-interp.js';
import { cosimulate } from '../../core/c-cosim.js';
import { compiledRun } from '../c-helpers.js';
import { cDesign } from './writers-c-gen.mjs';
import { KNOWN_HLS } from './writers-known.mjs';

const shown = (v) => (typeof v === 'bigint' ? `0x${v.toString(16)}` : String(v));
const firstLine = (s) => String(s).split('\n')[0];

/** check(design, { alter, langs }): alter(text, lang) -> text changes the hardware's HDL (the tests: a fault put in on purpose). */
export function checkHls(design, { alter = null, langs = design.langs || ['vhdl', 'verilog'] } = {}) {
  let ref;
  try { ref = compiledRun(design.text); } catch (e) { return { status: 'invalid', kind: 'design', reason: `the C compiler refuses it: ${String(e.stderr || e.message).split('\n').find((l) => /error/.test(l)) || e.message}` }; }
  if (ref.exitCode !== 0) return { status: 'invalid', kind: 'design', reason: `the compiled program ends with ${ref.exitCode}` };
  let sim;
  try { sim = simulateC(design.text, { file: design.path }); } catch (e) { return { status: 'fault', kind: 'exception', reason: `the C simulation stopped: ${firstLine(e.message)}`, report: e.stack }; }
  if (sim.error) return { status: 'fault', kind: 'run', reason: `the C simulation fails: line ${sim.error.line}: ${sim.error.message}` };
  if (!sim.ok) return { status: 'refused', reason: `the C simulation: ${sim.diagnostics.find((x) => x.severity === 'error')?.message}` };
  if (sim.output !== ref.output) {
    const want = ref.output.split('\n'), got = sim.output.split('\n'), k = want.findIndex((x, i) => x !== got[i]);
    return { status: 'fault', kind: 'c-value', reason: `call ${k + 1}: ${want[k]} compiled, ${got[k]} in the C simulation` };
  }
  for (const lang of langs) {
    const name = lang === 'vhdl' ? 'VHDL' : 'Verilog';
    let r;
    try { r = cosimulate(design.text, { file: design.path, lang, alter: alter && ((hdl) => alter(hdl, lang)) }); } catch (e) { return { status: 'fault', kind: 'exception', reason: `the ${name}: Silinx HLS stopped: ${firstLine(e.message)}`, report: e.stack }; }
    // (a function it does not make: its message has the source's line; HDL that does not compile names the HDL's file)
    if (!r.gen.ok) return { status: 'refused', reason: `the ${name}: ${r.gen.diagnostics.find((x) => x.severity === 'error')?.message}` };
    if (r.errors.length) return { status: 'fault', kind: `${lang}-run`, reason: `the ${name}: ${firstLine(r.errors[0])}` };
    if (!r.pass) {
      const m = r.mismatches[0];
      return { status: 'fault', kind: `${lang}-value`, reason: `the ${name}${m.call ? `, call ${m.call}` : ''}, ${m.port}: ${shown(m.expected)} in C, ${shown(m.got)} in the hardware` };
    }
  }
  return { status: 'pass' };
}

// (a check of a float's design takes about a second: the simulator on the soft-float units, #2599)
export const hls = { name: 'hls', title: 'Silinx HLS', known: KNOWN_HLS, steps: 80, design: cDesign, check: checkHls };
