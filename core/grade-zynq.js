// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading of a Zynq whose processors run (#9996), a device of an exercise's bench (core/grade-bench.js): its
// PS's program taken from the submission's `<id>/ps/`, checked as Simulate Bench runs it (Silinx's C interpreter,
// core/zynq-ps-sim.js), with its PS–PL register map and its EMIO lines, the submission's own as its module's ports and
// pins are; its function in the PL (its `psFn`) made by Silinx HLS as its build makes it, before any test; where a pin an
// expectation names is, on the PL's module, on an EMIO line or a PS LED on the MIO. Isomorphic.
import { isFpga } from './bench-constraints.js';
import { checkC } from './c-check.js';
import { nodePs } from './zynq-ps-clocks.js';
import { psProblems } from './zynq-ps.js';
import { emioPin, nodeEmio, psEmioProblems, psFnProblems, psMapProblems, psNodeId } from './zynq-ps-map.js';

/** Does the bench's device `n` run a Zynq's processors? */
export const runsPs = n => isFpga(n) && !!n.ps && !!nodePs(n);

/** The PS's LEDs of the device `n` on the MIO, as its board names them (the Zybo Z7's LD4): none when its processors do not run. */
export const psLeds = n => (runsPs(n) ? (nodePs(n).gpio ?? []).filter(g => g.dir === 'out').map(g => g.name) : []);

/** Where the run has the PS's pin `name` of the device `n`: { node, pin } of its PS's node, or null (no PS LED, and no EMIO
 *  line on the package pin `loc`). */
export function psPinOf(n, name, loc) {
  if (!runsPs(n)) return null;
  const led = psLeds(n).find(l => l.toLowerCase() === String(name).toLowerCase());
  if (led) return { node: psNodeId(n.id), pin: led };
  const line = loc && nodeEmio(n).find(x => x.loc === loc);
  return line ? { node: psNodeId(n.id), pin: emioPin(line.line) } : null;
}

/** Why the submission's device `node`, with no top module, is refused (`want`: the exercise's): a Zynq that runs a program needs
 *  none when it is complete without (core/project-devices.js psAlone, #10419), so what it lacks for that is said. */
export function noModule(node, want) {
  if (!runsPs(want)) return `${node.id}: no top module`;
  if (node.psMap) return `${node.id}: no top module, which its PS register map ${node.psMap} needs`;
  const lacks = [!node.ps && 'PS program', !Object.keys(node.psEmio ?? {}).length && 'EMIO lines'].filter(Boolean);
  return `${node.id}: no top module, and a Zynq without one needs a PS program and EMIO lines: it has no ${lacks.join(' and no ')}`;
}

const said = (d, file) => `${d.file || file}:${d.line}:${d.col}: ${d.message}`;

/**
 * The processors of the submission's device `node`, `want` the exercise's, `files` the submission's texts by path, `allowed`
 * the exercise's languages (null: any): { verdict: null | 'CE' | 'IE', messages, warnings, files: [[path, text]] (what its
 * run reads), fields (the device's, its own) }; its function in the PL is prepareFunction's. A device neither has a program for has nothing.
 */
export function prepareZynq(node, want, files, allowed = null) {
  const res = { verdict: null, messages: [], warnings: [], files: [], fields: {} };
  const fail = (verdict, messages) => Object.assign(res, { verdict, messages });
  if (!runsPs(want) && !node.ps) return res;
  if (!node.ps) return fail('IE', [`${node.id}: no program of its processing system, which this exercise's device runs`]);
  if (!runsPs(want)) return fail('IE', [`${node.id}: a program of its processing system, which this exercise's device does not run`]);
  if (allowed && !allowed.includes('c')) return fail('IE', ['C is not allowed in this exercise']);
  const paths = [...files.keys()], wrong = [...psProblems(node, paths), ...psMapProblems(node, paths, Object.fromEntries(files)), ...psFnProblems(node, paths), ...psEmioProblems(node)];
  if (wrong.length) return fail('CE', wrong);
  // (what the interpreter that runs it refuses: an error of the program at its line, not a Runtime Error)
  const { diagnostics } = checkC(files.get(node.ps), node.ps, { program: true });
  const errors = diagnostics.filter(d => d.severity === 'error' && !/^no function to synthesize/.test(d.message));
  res.warnings.push(...diagnostics.filter(d => d.severity === 'warning').map(d => said(d, node.ps)));
  if (errors.length) return fail('CE', errors.map(d => said(d, node.ps)));
  const { ps, psMap, psFn, psEmio, psClocks, psMem } = node;
  res.fields = Object.fromEntries(Object.entries({ ps, psMap, psFn, psEmio, psClocks, psMem }).filter(([, v]) => v !== undefined));
  res.files = [ps, psMap].filter(Boolean).map(p => [p, files.get(p)]);
  return res;
}

/**
 * The function of its program the submission's device `node` has in the PL, `text` its HLS source, made into hardware as its
 * build and Simulate Bench make it (`yosys`: Yosys's run): { fn, netlist } (core/bench-run.js systemInputs' `plFns`, plain
 * data: the page's bench worker compiles nothing), or { error }. Silinx HLS is loaded when a submission has one.
 */
export async function prepareFunction(node, text, yosys) {
  const { plFunction, runNetlist } = await import('./zynq-pl-fn.js'), made = plFunction(node, text);
  if (made.error) return { error: made.error };
  try {
    const { name, base, aw, regs } = made;
    return { fn: { name, base, aw, regs }, netlist: await runNetlist(made, yosys) };
  } catch (e) { return { error: `${node.id}: its PL function ${made.name} does not compile: ${e.message}` }; }
}

/** The device `n` without its processors' fields: the exercise's, in whose place the submission's are (but psEngine: the C
 *  interpreter runs every graded program, #4690, its compiled one needing Compile PS Program's ELF). */
export const withoutPs = ({ ps, psEngine, psMap, psFn, psEmio, psClocks, psMem, ...n }) => n;   // eslint-disable-line no-unused-vars

/** A PS's program that does nothing, for a starter project. */
export const emptyPsProgram = (path, own) => `/* ${path.split('/').pop()}: ${own} */\n#include <stdint.h>\n\nint main(void) {\n    for (;;) {\n    }\n}\n`;
