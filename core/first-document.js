// Silinx - the document a new project made from an example opens on (#6786): its circuit. Its top's circuit (an FPGA
// example's breadboard), else the bench (bench.circ.json: every project's since #6834; shield/shield.circ.json, a
// single device project's of before till it opens, #6788), else in a Circuit project its first circuit; none for a project with
// none (a processor board's program, as before); a simulation-only example's, its test bench (#9116). New Project's (web/js/wizards.js, web/js/processor-new.js) and the MCP's
// new_project_from_example.
import { benchFileOf } from './bench-doc.js';

const CIRCUIT = /\.circ\.json$/i;

/** The path of the circuit a project made from an example opens on, or null. `files`: its files' paths; `top`: its top;
 *  `circuitProject`: a project with no device on its bench (its drawings its design, core/project-devices.js noDevice);
 *  `testBench`: a simulation-only example's test bench (#9116), its file opened before any circuit. */
export function firstDocument(files = [], { top = '', circuitProject = false, testBench = '' } = {}) {
  const tb = testBench && files.find((f) => /^sim\/[^/]+\.(sv|v|vhd|vhdl)$/i.test(f) && f.replace(/^.*\//, '').replace(/\.[^.]*$/, '') === testBench);
  if (tb) return tb;
  const bench = benchFileOf(files);
  const circuits = files.filter((f) => CIRCUIT.test(f) && f !== bench).sort();
  // (its top's circuit first, the bench else: every project has one since #6834, an FPGA example's Basys2 alone on it)
  return (top && circuits.find((f) => f.replace(/^.*\//, '').replace(CIRCUIT, '') === top)) || bench || (circuitProject ? circuits[0] : null) || null;
}

/** What the MCP's new_project_from_example says of it (for open_in_editor): '' when none. */
export const opensText = (opens) => (opens ? ` New Project opens it on ${opens}.` : '');
